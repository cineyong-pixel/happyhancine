import { env } from 'cloudflare:workers';
import { getChatGPTUser } from '../../chatgpt-auth';
import { checkOrigin, json, boundedBody, ownerPrefix } from '@/lib/api-utils';

export const dynamic = 'force-dynamic';

type LinkInput = { action?: unknown; label?: unknown; code?: unknown; id?: unknown; expectedUserId?: unknown };

export async function POST(request: Request) {
  const user = await getChatGPTUser();
  if (!user) return json({ error: '로그인 후 이용해 주세요.' }, 401);
  if (!checkOrigin(request) || !request.headers.get('content-type')?.includes('application/json')) {
    return json({ error: '올바른 요청이 아니에요.' }, 403);
  }

  let input: LinkInput;
  try {
    input = JSON.parse(new TextDecoder().decode(await boundedBody(request, 2048)));
    if (!input || typeof input !== 'object') throw new Error();
  } catch {
    return json({ error: '요청을 확인해 주세요.' }, 400);
  }
  try {
    if (env.DB) return await sitesFamilyAction(env.DB, user.userId, input);
    return await (await import('@/lib/account-family')).familyAction(user.userId, input);
  } catch {
    return json({ error: '잠시 후 다시 시도해 주세요.' }, 503);
  }
}

async function sitesFamilyAction(db: D1Database, me: string, input: LinkInput) {
  const { action, label, code, id, expectedUserId } = input;
  if (expectedUserId !== undefined && expectedUserId !== me) {
    return json({ error: '로그인한 계정이 바뀌었어요. 초대 링크를 다시 열어 주세요.', code: 'ACCOUNT_CHANGED' }, 409);
  }
  if (action === 'leave') {
    await db.prepare('DELETE FROM family_invitations WHERE guest=?').bind(me).run();
    return json({ ok: true });
  }
  const linked = await db.prepare('SELECT id FROM family_invitations WHERE guest=?').bind(me).first();
  if (linked) {
    return action === 'list'
      ? json({ joined: true, links: [] })
      : json({ error: '이미 다른 집에 참여하고 있어요. 가족 관리에서 현재 집을 나간 뒤 다시 시도해 주세요.', code: 'ALREADY_JOINED' }, 409);
  }

  let invitation: { invitationId: string; expires: number; token: string } | undefined;
  if (action === 'invite') {
    if (typeof label !== 'string' || !label.trim() || label.length > 32) {
      return json({ error: '가족 이름을 적어 주세요.' }, 400);
    }
    const now = Date.now();
    const token = crypto.randomUUID().replaceAll('-', '');
    const invitationId = crypto.randomUUID();
    const expires = now + 15 * 60 * 1000;
    await db.prepare('DELETE FROM family_invitations WHERE owner=? AND guest IS NULL AND expires<=?').bind(me, now).run();
    const added = await db.prepare(
      `INSERT INTO family_invitations(id,owner,digest,expires,label)
       SELECT ?,?,?,?,? WHERE EXISTS(SELECT 1 FROM family_states WHERE user_id=?)
       AND NOT EXISTS(SELECT 1 FROM family_invitations WHERE guest=?)
       AND (SELECT count(*) FROM family_invitations WHERE owner=?)<16`,
    ).bind(invitationId, me, await ownerPrefix(token), expires, label.trim(), me, me, me).run();
    if (!added.meta.changes) return json({ error: '우리집을 먼저 만들고 초대는 16명까지 해주세요.' }, 409);
    invitation = { invitationId, expires, token };
  } else if (action === 'preview' || action === 'join') {
    if (typeof code !== 'string' || !/^[0-9a-f]{32}$/i.test(code)) {
      return json({ error: '올바른 초대 링크가 아니에요. 가족에게 링크를 다시 받아 주세요.', code: 'INVALID_INVITE' }, 400);
    }
    const digest = await ownerPrefix(code.toLowerCase());
    const unavailable = () => json({
      error: '만료되었거나 이미 사용한 초대예요. 가족에게 새 링크를 받아 주세요.', code: 'INVITE_UNAVAILABLE',
    }, 409);
    const pending = await db.prepare(
      `SELECT i.owner = ? AS own, json_extract(f.state_json, '$.family.name') AS name, i.expires
       FROM family_invitations i JOIN family_states f ON f.user_id = i.owner
       WHERE i.digest = ? AND i.guest IS NULL AND i.expires > ?`,
    ).bind(me, digest, Date.now()).first<{ own: number; name: string; expires: number }>();
    if (!pending) return unavailable();
    if (pending.own) return json({ error: '내가 만든 초대 링크예요. 함께할 가족에게 보내 주세요.', code: 'OWN_INVITE' }, 409);
    if (action === 'preview') return json({ familyName: pending.name || '우리집', expires: pending.expires });
    const result = await db.prepare(
      `UPDATE family_invitations SET guest=?
       WHERE digest=? AND guest IS NULL AND owner<>? AND expires>?
       AND NOT EXISTS(SELECT 1 FROM family_invitations WHERE guest=?)`,
    ).bind(me, digest, me, Date.now(), me).run();
    return result.meta.changes === 1 ? json({ ok: true }) : unavailable();
  } else if (action === 'remove' && typeof id === 'string') {
    await db.prepare('DELETE FROM family_invitations WHERE id=? AND owner=?').bind(id, me).run();
  } else if (action !== 'list') {
    return json({ error: '요청을 확인해 주세요.' }, 400);
  }
  const links = await db.prepare(
    `SELECT id, label, expires, guest IS NOT NULL AS connected FROM family_invitations
     WHERE owner=? AND (guest IS NOT NULL OR expires>?) ORDER BY expires DESC`,
  ).bind(me, Date.now()).all();
  return json({ links: links.results, joined: false, ...invitation });
}
