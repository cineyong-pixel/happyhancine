import { env } from 'cloudflare:workers';
import { getFamilyUser } from '../../chatgpt-auth';
import { boundedBody, checkOrigin, imageType, json, ownerPrefix } from '@/lib/api-utils';

export const dynamic = 'force-dynamic';
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export async function POST(request: Request) {
  const user = await getFamilyUser();
  if (!user) return json({ error: '사진을 올리려면 로그인해 주세요.' }, 401);
  if (!checkOrigin(request)) return json({ error: '이 앱 안에서 다시 시도해 주세요.' }, 403);
  if (env.DB && !env.BUCKET) return json({ error: '이 사이트의 사진 저장소가 연결되지 않았어요. 모아집 운영 주소에서 다시 열어 주세요.', code: 'SITES_BUCKET_UNAVAILABLE' }, 503);
  if (!request.headers.get('content-type')?.startsWith('multipart/form-data')) return json({ error: '사진 파일을 선택해 주세요.' }, 415);
  try {
    const body = await boundedBody(request, MAX_IMAGE_BYTES + 65536);
    const form = await new Request(request.url, { method: 'POST', headers: { 'content-type': request.headers.get('content-type')! }, body }).formData();
    const file = form.get('file');
    if (!file || typeof file === 'string' || typeof file.arrayBuffer !== 'function') return json({ error: '사진 파일을 선택해 주세요.' }, 400);
    if (file.size === 0 || file.size > MAX_IMAGE_BYTES) return json({ error: '5MB 이하의 사진을 골라 주세요.' }, 413);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const contentType = imageType(bytes);
    if (!contentType) return json({ error: 'JPG, PNG, WebP 사진만 올릴 수 있어요.' }, 415);
    if (!env.DB) return (await import('@/lib/family-media')).uploadMedia(request, user, 'photos', contentType, bytes);
    const id = crypto.randomUUID();
    const prefix = await ownerPrefix(user.userId);
    await env.BUCKET!.put(`photos/${prefix}/${id}`, bytes, { httpMetadata: { contentType }, customMetadata: { uploadedAt: new Date().toISOString() } });
    return json({ id, url: `/api/photos/${id}` }, 201);
  } catch (error) {
    return json({ error: error instanceof Error && error.message === 'TOO_LARGE' ? '5MB 이하의 사진을 골라 주세요.' : '사진을 올리지 못했어요. 파일을 확인하고 다시 시도해 주세요.' }, error instanceof Error && error.message === 'TOO_LARGE' ? 413 : 500);
  }
}
