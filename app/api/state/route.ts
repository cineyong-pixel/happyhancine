import { env } from 'cloudflare:workers';
import { getFamilyUser } from '../../chatgpt-auth';
import { boundedBody, checkOrigin, json } from '@/lib/api-utils';
import { stateUpdateSchema, validateRelationships } from '@/lib/validation';

export const dynamic = 'force-dynamic';
const MAX_STATE_BYTES = 1024 * 1024;

export async function GET() {
  const user = await getFamilyUser();
  if (!user) return json({ error: '가족 기록을 보려면 로그인해 주세요.' }, 401);
  try {
    if (!env.DB) return await (await import('@/lib/account-family')).readFamily(user);
    const row = await env.DB.prepare('SELECT state_json, version FROM family_states WHERE user_id = ?').bind(user.userId).first<{ state_json: string; version: number }>();
    return json({ ...(user.scope?{scope:user.scope}:{}),state: row ? JSON.parse(row.state_json) : null, version: row?.version ?? 0 });
  } catch {
    return json({ error: '가족 기록을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.' }, 500);
  }
}

export async function PUT(request: Request) {
  const user = await getFamilyUser();
  if (!user) return json({ error: '가족 기록을 저장하려면 로그인해 주세요.' }, 401);
  if ((user.scope||'') !== (request.headers.get('x-moa-family')||'')) return json({error:'가족 연결이 바뀌었어요. 새로고침해 주세요.'},409);
  if (!checkOrigin(request)) return json({ error: '이 앱 안에서 다시 시도해 주세요.' }, 403);
  if (!request.headers.get('content-type')?.includes('application/json')) return json({ error: '기록 형식이 올바르지 않아요.' }, 415);
  let data: unknown;
  try {
    const bytes = await boundedBody(request, MAX_STATE_BYTES);
    data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch (error) {
    return json({ error: error instanceof Error && error.message === 'TOO_LARGE' ? '기록 용량이 너무 커요. 불필요한 기록을 정리해 주세요.' : '기록을 읽지 못했어요. 입력 내용을 확인해 주세요.' }, error instanceof Error && error.message === 'TOO_LARGE' ? 413 : 400);
  }
  const parsed = stateUpdateSchema.safeParse(data);
  if (!parsed.success) return json({ error: '입력한 기록의 형식이나 길이를 확인해 주세요.', field: parsed.error.issues[0]?.path.join('.') }, 400);
  const { state, version } = parsed.data;
  const relationshipError = validateRelationships(state);
  if (relationshipError) return json({ error: relationshipError }, 400);
  try {
    const saved = !env.DB
      ? await (await import('@/lib/account-family')).saveFamily(user, state, version)
      : await saveSitesFamily(env.DB, user.userId, JSON.stringify(state), version);
    if (!saved) return json({ error: '다른 창에서 가족 기록이 바뀌었어요. 새로고침 후 다시 시도해 주세요.', code: 'VERSION_CONFLICT' }, 409);
    if (!env.DB && process.env.MOAJIP_STORAGE_SECRET) {
      // The transaction has already queued removed files durably. Don't make
      // each tap wait for the storage sweep, or report a failed save on cleanup.
      const cleanup = async () => {
        const { flushMediaDeletes } = await import('@/lib/family-media');
        await flushMediaDeletes();
      };
      try {
        const { after } = await import('next/server');
        after(cleanup);
      } catch {
        await cleanup().catch(() => {}); // Runtimes without a request lifecycle
      }
    }
    return json({ version: version + 1 });
  } catch (error) {
    if ((error as { code?: string })?.code === 'P1001') {
      return json({ error: '사진이나 녹음을 확인하지 못했어요. 다시 올려 주세요.', code: 'INVALID_MEDIA' }, 400);
    }
    return json({ error: '저장하지 못했어요. 입력 내용은 그대로 두고 다시 시도해 주세요.' }, 500);
  }
}

async function saveSitesFamily(db: D1Database, userId: string, serialized: string, version: number) {
  const now = new Date().toISOString();
  const result = version === 0
    ? await db.prepare('INSERT INTO family_states (user_id, state_json, version, updated_at) VALUES (?, ?, 1, ?) ON CONFLICT(user_id) DO NOTHING').bind(userId, serialized, now).run()
    : await db.prepare('UPDATE family_states SET state_json = ?, version = version + 1, updated_at = ? WHERE user_id = ? AND version = ?').bind(serialized, now, userId, version).run();
  return result.meta.changes === 1;
}
