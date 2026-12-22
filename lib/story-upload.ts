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
  const form = new FormData();
  form.append('file', file, kind === 'photos' ? 'memory' : file.type.includes('mp4') ? 'voice.m4a' : 'voice.webm');
  const response = await fetch('/api/' + kind, {
    method: 'POST', body: form, headers: headers(connection.familyScope),
  });
  const result = await response.json().catch(() => null) as (Upload & { error?: string }) | null;
  if (!response.ok || !result?.id || !/^[a-zA-Z0-9_-]{1,80}$/.test(result.id) ||
      result.url !== '/api/' + kind + '/' + result.id) {
    throw Error(result?.error || '파일을 올리지 못했어요. 잠시 후 다시 시도해 주세요.');
  }
  pending.current = result;
  const saved = await attach(result).catch(() => false) || await reconcile(kind, result.id, connection);
  pending.current = null;
  return saved ? result : null;
}

// Leave headroom for multipart framing in Vercel Functions. Smaller files,
// demos and Sites uploads keep their original bytes.
export const directPhotoLimit = 4 * 1024 * 1024;

export async function preparePhoto(file: File, compressLarge?: boolean): Promise<Blob> {
  if (!compressLarge || file.size <= directPhotoLimit) return file;
  const source = URL.createObjectURL(file);
  const canvas = document.createElement('canvas');
  try {
    const image = new Image();
    image.src = source;
    await image.decode();
    const context = canvas.getContext('2d');
    if (!context) throw Error();
    const width = image.naturalWidth, height = image.naturalHeight;
    // Bound memory on mobile. Try the full resolution first when possible.
    const scale = Math.min(1, 8192 / Math.max(width, height), Math.sqrt(16000000 / (width * height)));
    for (const [factor, quality] of [[1, .93], [1, .84], [.8, .9], [.6, .9], [.4, .9], [.25, .9]]) {
      canvas.width = Math.max(1, Math.round(width * scale * factor));
      canvas.height = Math.max(1, Math.round(height * scale * factor));
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const mime = file.type === 'image/jpeg' ? 'image/jpeg' : 'image/webp';
      // Browsers without WebP encoding support return PNG, retaining transparency.
      const output = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, mime, quality));
      if (output?.size && output.size <= directPhotoLimit) return output;
    }
    throw Error();
  } catch {
    throw Error('사진 용량을 줄이지 못했어요. 4MB 이하의 사진으로 다시 시도해 주세요.');
  } finally {
    canvas.width = canvas.height = 0;
    URL.revokeObjectURL(source);
  }
}
