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

type LinkInput = { action?: unknown; label?: unknown; code?: unknown; id?: unknown };

export async function familyAction(me: string, input: LinkInput) {
  const { action, label, code, id } = input;
  if (action === 'leave') {
    await query('DELETE FROM moajip.family_invitations WHERE guest = $1', [me]);
    return json({ ok: true });
  }
  const [linked] = await query('SELECT id FROM moajip.family_invitations WHERE guest = $1', [me]);
  if (linked) {
    return action === 'list'
      ? json({ joined: true, links: [] })
      : json({ error: '현재 공유 중인 집에서 나간 뒤 다시 시도해 주세요.' }, 409);
  }

  let token = '';
  if (action === 'invite') {
    if (typeof label !== 'string' || !label.trim() || label.length > 32) {
      return json({ error: '가족 이름을 적어 주세요.' }, 400);
    }
    token = crypto.randomUUID().replaceAll('-', '');
    await query('DELETE FROM moajip.family_invitations WHERE owner = $1 AND guest IS NULL AND expires <= now()', [me]);
    // The (owner, slot) unique constraint enforces the cap even across concurrent requests.
    const added = await query(
      `INSERT INTO moajip.family_invitations (id, owner, digest, expires, label, slot)
       SELECT $2, $1, $3, now() + interval '15 minutes', $4, slot_no
       FROM generate_series(1, 16) slots(slot_no)
       WHERE EXISTS (SELECT 1 FROM moajip.family_states WHERE user_id = $1)
         AND NOT EXISTS (SELECT 1 FROM moajip.family_invitations WHERE guest = $1)
         AND NOT EXISTS (SELECT 1 FROM moajip.family_invitations WHERE owner = $1 AND slot = slot_no)
       ORDER BY slot_no LIMIT 1 ON CONFLICT DO NOTHING RETURNING id`,
      [me, crypto.randomUUID(), await ownerPrefix(token), label.trim()],
    );
    if (!added.length) return json({ error: '우리집을 먼저 만들고 초대는 16명까지 해주세요.' }, 409);
  } else if (action === 'join') {
    if (typeof code !== 'string' || !/^[0-9a-f]{32}$/i.test(code)) {
      return json({ error: '코드를 다시 확인해 주세요.' }, 400);
    }
    try {
      const joined = await query(
        `UPDATE moajip.family_invitations SET guest = $1
         WHERE digest = $2 AND guest IS NULL AND owner <> $1 AND expires > now()
           AND NOT EXISTS (SELECT 1 FROM moajip.family_invitations WHERE guest = $1)
         RETURNING id`, [me, await ownerPrefix(code.toLowerCase())],
      );
      if (joined.length) return json({ ok: true });
    } catch (error) {
      // A competing request may already have assigned this guest.
      if ((error as { code?: string }).code !== '23505') throw error;
    }
    return json({ error: '초대가 만료되었거나 사용할 수 없는 코드예요.' }, 409);
  } else if (action === 'remove' && typeof id === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) {
    await query('DELETE FROM moajip.family_invitations WHERE id = $1 AND owner = $2', [id, me]);
  } else if (action !== 'list') {
    return json({ error: '요청을 확인해 주세요.' }, 400);
  }

  const links = await query(
    `SELECT id, label, (EXTRACT(EPOCH FROM expires) * 1000)::double precision AS expires,
            (guest IS NOT NULL)::integer AS connected
     FROM moajip.family_invitations WHERE owner = $1 AND (guest IS NOT NULL OR expires > now())
     ORDER BY expires DESC`, [me],
  );
  return json({ links, joined: false, token });
}
