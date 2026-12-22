import { imageType } from './api-utils';
import type { FamilyState } from './types';
import type { StoryData } from './story-schema';

type Kind = 'photos' | 'voice';
export type StoryConnection = { familyScope?: string; onSync?: () => Promise<void> };
export type Upload = { id: string; url: string };

const headers = (scope?: string) => scope ? { 'x-moa-family': scope } : undefined;

export function hasVoice(story: StoryData | undefined, id: string) {
  return !!(story?.guestbook?.some(n => n.voiceId === id) ||
    story?.photos?.some(p => p.comments?.some(n => n.voiceId === id)));
}

export async function deleteUpload(kind: Kind, id: string, scope?: string) {
  try {
    const response = await fetch('/api/' + kind + '/' + encodeURIComponent(id), {
      method: 'DELETE', headers: headers(scope),
    });
    return response.ok || response.status === 404;
  } catch {
    return false;
  }
}

// The PUT can commit even when the browser loses the response. Check the
// authenticated household before removing anything or posting a second copy.
async function reconcile(kind: Kind, id: string, { familyScope, onSync }: StoryConnection) {
  const response = await fetch('/api/state', { cache: 'no-store' });
  if (!response.ok) throw Error();
  const { scope, state } = await response.json() as { scope?: string; state?: FamilyState };
  if ((scope ?? '') !== (familyScope ?? '') || !Array.isArray(state?.photos)) throw Error();
  const saved = kind === 'voice' ? hasVoice(state.story, id) :
    state.photos.some(p => p.id === id || p.url === '/api/photos/' + id);
  if (saved) await onSync?.();
  else if (!await deleteUpload(kind, id, familyScope)) throw Error();
  return saved;
}

async function sendFile(kind: Kind, file: Blob, connection: StoryConnection): Promise<Upload> {
  const form = new FormData();
  form.append('file', file, kind === 'photos' ? 'memory' : file.type.includes('mp4') ? 'voice.m4a' : 'voice.webm');
  const response = await fetch('/api/' + kind, {
    method: 'POST', body: form, headers: headers(connection.familyScope),
  });
  const result = await response.json().catch(() => null) as (Upload & { error?: string }) | null;
  if (!response.ok || !result?.id || !/^[a-zA-Z0-9_-]{1,80}$/.test(result.id) ||
      result.url !== '/api/' + kind + '/' + result.id) {
    if (response.status === 503 && result?.error?.includes('준비하고 있어요')) {
      throw Error('이전 버전의 사진 저장 화면이에요. 모아집을 새로고침하고 다시 골라 주세요.');
    }
    if (response.status === 413 && kind === 'photos') {
      throw Error('사진 용량이 커서 올리지 못했어요. 더 작은 사진을 골라 주세요.');
    }
    throw Error(result?.error || '파일을 올리지 못했어요. 잠시 후 다시 시도해 주세요.');
  }
  return result;
}

export async function saveUpload(
  kind: Kind,
  file: Blob,
  pending: { current: Upload | null },
  connection: StoryConnection,
  attach: (upload: Upload) => Promise<boolean>,
): Promise<Upload | null> {
  // An unresolved previous attempt belongs to this selection/recording only.
  if (pending.current) {
    const previous = pending.current;
    const saved = await reconcile(kind, previous.id, connection);
    pending.current = null;
    if (saved) return previous;
  }
  const result = await sendFile(kind, file, connection);
  pending.current = result;
  const saved = await attach(result).catch(() => false) || await reconcile(kind, result.id, connection);
  pending.current = null;
  return saved ? result : null;
}

export const maxPhotoBatch = 4;

// Only the current composer owns these references. No local persistence, no
// requests before the user presses Save, one family update for the whole set.
export type PhotoBatch = {
  uploaded: Map<Blob, Upload>;
  checking?: boolean;
};

export async function discardPhotos(batch: PhotoBatch, scope?: string) {
  // An uncertain PUT may already have attached all these photos. Never delete
  // them on an ambiguous response, including on the older Sites backend.
  if (batch.checking) return;
  await Promise.all(Array.from(batch.uploaded.values(), p => deleteUpload('photos', p.id, scope)));
  batch.uploaded.clear();
}

export async function savePhotos(
  files: Blob[], batch: PhotoBatch, connection: StoryConnection,
  attach: (photos: Upload[]) => Promise<boolean>,
  onProgress: (sent: number) => void,
): Promise<Upload[] | null> {
  if (!files.length || files.length > maxPhotoBatch) throw Error('사진을 1~4장 골라 주세요.');
  // A timed-out state update might have committed. A retry must not attach a
  // second set or clean up any photos belonging to a different household.
  async function checkSaved() {
    const response = await fetch('/api/state', { cache: 'no-store' });
    if (!response.ok) throw Error('저장 결과를 확인하지 못했어요. 다시 눌러 확인해 주세요.');
    const { scope, state } = await response.json() as { scope?: string; state?: FamilyState };
    if ((scope ?? '') !== (connection.familyScope ?? '') || !Array.isArray(state?.photos)) {
      throw Error('우리집 연결을 확인한 뒤 다시 시도해 주세요.');
    }
    const attached = files.map(f => batch.uploaded.get(f)!).filter(p =>
      state.photos.some(record => record.id === p.id || record.url === p.url));
    if (attached.length) await connection.onSync?.();
    batch.checking = false;
    if (attached.length) batch.uploaded.clear();
    return attached;
  }

  if (batch.checking) {
    const saved = await checkSaved();
    if (saved.length) return saved;
  }
  // At most two requests and only one image decoder are active on the phone.
  // Retry just the missing files after an interrupted transfer.
  onProgress(batch.uploaded.size);
  const missing = files.filter(f => !batch.uploaded.has(f));
  for (let i = 0; i < missing.length; i += 2) {
    const pair = await Promise.allSettled(missing.slice(i, i + 2).map(async file => {
      batch.uploaded.set(file, await sendFile('photos', file, connection));
      onProgress(batch.uploaded.size);
    }));
    const failure = pair.find(result => result.status === 'rejected');
    if (failure) throw failure.reason;
  }
  const uploaded = files.map(f => batch.uploaded.get(f)!);
  batch.checking = true;
  if (!await attach(uploaded).catch(() => false)) {
    const saved = await checkSaved();
    if (saved.length) return saved;
    await discardPhotos(batch, connection.familyScope);
    return null;
  }
  batch.uploaded.clear();
  batch.checking = false;
  return uploaded;
}

// Check the original before decoding it. The smaller output limit accounts for
// multipart framing on Vercel. Other deployments still accept the full 5 MiB.
export const maxPhotoInput = 30 * 1024 * 1024;
export const directPhotoLimit = 4 * 1024 * 1024;
const storedPhotoLimit = 5 * 1024 * 1024;

async function photoType(file: File) {
  // Android document providers don't always supply a MIME type or extension.
  const head = new Uint8Array(await file.slice(0, 32).arrayBuffer());
  const direct = imageType(head);
  if (direct) return direct;
  const brand = new TextDecoder().decode(head.subarray(4, 12));
  if (/^ftyp(heic|heix|hevc|hevx|mif1|msf1|heim|heis)$/.test(brand)) return 'image/heic';
  if (/^ftyp(avis|avif)$/.test(brand)) return 'image/avif';
  throw Error('JPG, PNG, WebP 또는 이 기기에서 열리는 HEIC 사진을 골라 주세요.');
}

// Existing callers keep the original quality policy. For the album, avoid
// sending a full camera file when a screen-sized copy has enough detail.
export async function preparePhoto(
  file: File, vercel = false, album?: { onPreview: (url: string) => void },
): Promise<Blob> {
  if (!file.size) throw Error('빈 파일이에요. 다른 사진을 골라 주세요.');
  if (file.size > maxPhotoInput) throw Error('사진은 한 장에 30MB까지 고를 수 있어요.');
  const type = await photoType(file);
  const input = file.type === type ? file : file.slice(0, file.size, type);
  const limit = vercel ? directPhotoLimit : storedPhotoLimit;
  const convert = type === 'image/heic' || type === 'image/avif';
  const optimize = album && file.size > 512 * 1024;
  const direct = !convert && file.size <= limit;
  if (direct && !optimize) return input;

  const source = URL.createObjectURL(input);
  const canvas = document.createElement('canvas');
  let bitmap: ImageBitmap | undefined;
  try {
    const image = new Image();
    image.decoding = 'async';
    // Read the oriented dimensions before allocating a full camera-size canvas.
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(Error());
      image.src = source;
    });
    const width = image.naturalWidth, height = image.naturalHeight;
    if (!width || !height) throw Error();
    if (album && direct && Math.max(width, height) <= 2048 && file.size <= 1024 * 1024) return input;
    album?.onPreview(source);
    const scale = album
      ? Math.min(1, 2048 / Math.max(width, height))
      : Math.min(1, 8192 / Math.max(width, height), Math.sqrt(16000000 / (width * height)));
    const targetWidth = Math.max(1, Math.round(width * scale));
    const targetHeight = Math.max(1, Math.round(height * scale));
    if (!album && scale < 1 && typeof createImageBitmap === 'function') {
      try {
        bitmap = await createImageBitmap(input, {
          resizeWidth: targetWidth, resizeHeight: targetHeight, resizeQuality: 'high',
        });
      } catch {
        // Some mobile browsers can display a photo without supporting bitmap resize.
      }
    }
    const context = canvas.getContext('2d');
    if (!context) throw Error();
    const mime = type === 'image/jpeg' || type === 'image/heic' ? 'image/jpeg' : 'image/webp';
    const attempts = album
      ? [[1, .88], [.8, .85], [.6, .85], [.4, .85]]
      : [[1, .93], [1, .84], [.8, .9], [.6, .9], [.4, .9], [.25, .9]];
    for (const [factor, quality] of attempts) {
      canvas.width = Math.max(1, Math.round(targetWidth * factor));
      canvas.height = Math.max(1, Math.round(targetHeight * factor));
      context.imageSmoothingQuality = 'high';
      context.drawImage(bitmap ?? image, 0, 0, canvas.width, canvas.height);
      // Browsers without WebP encoding support return PNG, retaining transparency.
      const output = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, mime, quality));
      if (output?.size && output.size <= limit) return direct && input.size <= output.size ? input : output;
    }
    throw Error();
  } catch {
    // Do not block an otherwise supported file if the canvas encoder fails.
    if (direct) return input;
    if (convert) {
      const format = type === 'image/heic' ? 'HEIC' : 'AVIF';
      throw Error('이 브라우저에서 ' + format + ' 사진을 열지 못했어요. 갤러리에서 JPG로 저장한 뒤 다시 골라 주세요.');
    }
    throw Error('사진 용량을 줄이지 못했어요. ' + (vercel ? '4' : '5') + 'MB 이하의 사진으로 다시 시도해 주세요.');
  } finally {
    bitmap?.close();
    canvas.width = canvas.height = 0;
    URL.revokeObjectURL(source);
  }
}
