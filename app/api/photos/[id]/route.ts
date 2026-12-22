import { env } from 'cloudflare:workers';
import { getFamilyUser } from '../../../chatgpt-auth';
import { checkOrigin, json, ownerPrefix, privateHeaders } from '@/lib/api-utils';

export const dynamic = 'force-dynamic';
type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: RouteContext) {
  const user = await getFamilyUser();
  if (!user) return json({ error: '사진을 보려면 로그인해 주세요.' }, 401);
  const { id } = await context.params;
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(id)) return json({ error: '사진을 찾을 수 없어요.' }, 404);
  if (!env.DB) return (await import('@/lib/family-media')).readMedia(_request, user, 'photos', id);
  if (!env.BUCKET) return json({ error: '사진 저장 공간을 연결하지 못했어요.' }, 503);
  try {
    const object = await env.BUCKET.get(`photos/${await ownerPrefix(user.userId)}/${id}`);
    if (!object) return json({ error: '사진을 찾을 수 없어요.' }, 404);
    const type = object.httpMetadata?.contentType ?? 'application/octet-stream';
    const extension = type === 'image/png' ? 'png' : type === 'image/webp' ? 'webp' : 'jpg';
    return new Response(object.body, { headers: { ...privateHeaders, 'Content-Type': type, 'Content-Disposition': `inline; filename="memory.${extension}"` } });
  } catch {
    return json({ error: '사진을 불러오지 못했어요.' }, 500);
  }
}

export async function DELETE(request: Request, context: RouteContext) {
  const user = await getFamilyUser();
  if (!user) return json({ error: '사진을 지우려면 로그인해 주세요.' }, 401);
  if (!checkOrigin(request)) return json({ error: '이 앱 안에서 다시 시도해 주세요.' }, 403);
  const { id } = await context.params;
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(id)) return json({ error: '사진을 찾을 수 없어요.' }, 404);
  if (!env.DB) return (await import('@/lib/family-media')).deleteMedia(request, user, 'photos', id);
  if (!env.BUCKET) return json({ error: '사진 저장 공간을 연결하지 못했어요.' }, 503);
  try {
    await env.BUCKET.delete(`photos/${await ownerPrefix(user.userId)}/${id}`);
    return json({ deleted: true });
  } catch {
    return json({ error: '사진을 지우지 못했어요. 다시 시도해 주세요.' }, 500);
  }
}
