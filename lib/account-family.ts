import { query } from './account-db';
import { json, ownerPrefix } from './api-utils';

type Family = { userId: string; scope: string };

// The actor is the account from the verified session. The owner controls where
// the family is stored. Each new invitation gets its own scope, even on rejoin.
export async function resolveFamily(userId: string): Promise<Family> {
  const [link] = await query<{ id: string; owner: string }>(
    'SELECT id, owner FROM moajip.family_invitations WHERE guest = $1', [userId],
  );
  return link
    ? { userId: link.owner, scope: userId + ':' + link.id }
    : { userId, scope: userId };
}

// Only the server-resolved scope is used here. Recheck membership in the state
// query and hold a shared lock so removal cannot race an authorized write.
export function permission({ userId, scope }: Family) {
  if (scope === userId) {
    return {
      sql: 'SELECT $1::uuid AS owner WHERE NOT EXISTS (SELECT 1 FROM moajip.family_invitations WHERE guest = $1)',
      params: [userId],
    };
  }
  const [actor, invitation] = scope.split(':');
  return {
    sql: 'SELECT owner FROM moajip.family_invitations WHERE owner = $1 AND guest = $2 AND id = $3 FOR SHARE',
    params: [userId, actor, invitation],
  };
}

export async function readFamily(family: Family) {
  const { sql, params } = permission(family);
  const [row] = await query<{ state: unknown; version: number }>(
    `WITH access AS (${sql})
     SELECT s.state_json AS state, COALESCE(s.version, 0) AS version
       FROM access LEFT JOIN moajip.family_states s ON s.user_id = access.owner`,
    params,
  );
  if (!row) return json({ error: '가족 연결이 바뀌었어요. 새로고침해 주세요.' }, 409);
  return json({ scope: family.scope, state: row.state, version: row.version });
}

export async function saveFamily(family: Family, state: unknown, version: number) {
  if (version === 0 && family.userId !== family.scope) return false;
  const { sql, params } = permission(family);
  const payload = '$' + (params.length + 1) + '::text::jsonb';
  const update = version === 0
    ? `INSERT INTO moajip.family_states (user_id, state_json, version)
       SELECT owner, ${payload}, 1 FROM access ON CONFLICT (user_id) DO NOTHING`
    : `UPDATE moajip.family_states SET state_json = ${payload}, version = version + 1, updated_at = now()
       WHERE user_id IN (SELECT owner FROM access) AND version = $${params.length + 2}`;
  const rows = await query(`WITH access AS (${sql}) ${update} RETURNING version`,
    [...params, JSON.stringify(state), ...(version ? [version] : [])]);
  return rows.length === 1;
}

type LinkInput = { action?: unknown; label?: unknown; code?: unknown; id?: unknown; expectedUserId?: unknown };

export async function familyAction(me: string, input: LinkInput) {
  const { action, label, code, id, expectedUserId } = input;
  // This value only detects an account change between opening and confirming.
  // All access checks use the actor authenticated by the server.
  if (expectedUserId !== undefined && expectedUserId !== me) {
    return json({ error: '로그인한 계정이 바뀌었어요. 초대 링크를 다시 열어 주세요.', code: 'ACCOUNT_CHANGED' }, 409);
  }
  if (action === 'leave') {
    await query('DELETE FROM moajip.family_invitations WHERE guest = $1', [me]);
    return json({ ok: true });
  }
  const [linked] = await query('SELECT id FROM moajip.family_invitations WHERE guest = $1', [me]);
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
    const token = crypto.randomUUID().replaceAll('-', '');
    await query('DELETE FROM moajip.family_invitations WHERE owner = $1 AND guest IS NULL AND expires <= now()', [me]);
    // The (owner, slot) unique constraint enforces the cap even across concurrent requests.
    const [added] = await query<{ id: string; expires: number }>(
      `INSERT INTO moajip.family_invitations (id, owner, digest, expires, label, slot)
       SELECT $2, $1, $3, now() + interval '15 minutes', $4, slot_no
       FROM generate_series(1, 16) slots(slot_no)
       WHERE EXISTS (SELECT 1 FROM moajip.family_states WHERE user_id = $1)
         AND NOT EXISTS (SELECT 1 FROM moajip.family_invitations WHERE guest = $1)
         AND NOT EXISTS (SELECT 1 FROM moajip.family_invitations WHERE owner = $1 AND slot = slot_no)
       ORDER BY slot_no LIMIT 1 ON CONFLICT DO NOTHING
       RETURNING id, floor(EXTRACT(EPOCH FROM expires) * 1000)::double precision AS expires`,
      [me, crypto.randomUUID(), await ownerPrefix(token), label.trim()],
    );
    if (!added) return json({ error: '우리집을 먼저 만들고 초대는 16명까지 해주세요.' }, 409);
    invitation = { invitationId: added.id, expires: added.expires, token };
  } else if (action === 'preview' || action === 'join') {
    if (typeof code !== 'string' || !/^[0-9a-f]{32}$/i.test(code)) {
      return json({ error: '올바른 초대 링크가 아니에요. 가족에게 링크를 다시 받아 주세요.', code: 'INVALID_INVITE' }, 400);
    }
    const digest = await ownerPrefix(code.toLowerCase());
    const unavailable = () => json({
      error: '만료되었거나 이미 사용한 초대예요. 가족에게 새 링크를 받아 주세요.', code: 'INVITE_UNAVAILABLE',
    }, 409);
    // A preview is read-only. No profile, account ID, private label or other
    // family state leaves the database before acceptance.
    const [pending] = await query<{ own: boolean; name: string; expires: number }>(
      `SELECT i.owner = $1 AS own, f.state_json #>> '{family,name}' AS name,
              floor(EXTRACT(EPOCH FROM i.expires) * 1000)::double precision AS expires
       FROM moajip.family_invitations i JOIN moajip.family_states f ON f.user_id = i.owner
       WHERE i.digest = $2 AND i.guest IS NULL AND i.expires > now()`, [me, digest],
    );
    if (!pending) return unavailable();
    if (pending.own) return json({ error: '내가 만든 초대 링크예요. 함께할 가족에게 보내 주세요.', code: 'OWN_INVITE' }, 409);
    if (action === 'preview') return json({ familyName: pending.name || '우리집', expires: pending.expires });
    // Recheck all conditions atomically. Two previews must never grant two seats.
    try {
      const joined = await query(
        `UPDATE moajip.family_invitations SET guest = $1
         WHERE digest = $2 AND guest IS NULL AND owner <> $1 AND expires > now()
           AND NOT EXISTS (SELECT 1 FROM moajip.family_invitations WHERE guest = $1)
         RETURNING id`, [me, digest],
      );
      if (joined.length) return json({ ok: true });
    } catch (error) {
      // A competing request may already have assigned this guest.
      if ((error as { code?: string }).code !== '23505') throw error;
    }
    return unavailable();
  } else if (action === 'remove' && typeof id === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) {
    await query('DELETE FROM moajip.family_invitations WHERE id = $1 AND owner = $2', [id, me]);
  } else if (action !== 'list') {
    return json({ error: '요청을 확인해 주세요.' }, 400);
  }

  const links = await query(
    `SELECT id, label, floor(EXTRACT(EPOCH FROM expires) * 1000)::double precision AS expires,
            (guest IS NOT NULL)::integer AS connected
     FROM moajip.family_invitations WHERE owner = $1 AND (guest IS NOT NULL OR expires > now())
     ORDER BY expires DESC`, [me],
  );
  return json({ links, joined: false, ...invitation });
}
