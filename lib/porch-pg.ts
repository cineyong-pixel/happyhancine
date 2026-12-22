import { query } from './account-db';
import {
  DAILY_SEND_LIMIT, LIGHT_CARD_LIMIT, hashPorchSecret, newVisitor, PorchError, porchJson,
  privateCard, privateLight, secretFromCookie, type CardRow, type LightRow,
} from './porch-server';
import type { PrivatePorchResponse, PublicPorchResponse } from './porch';

type Family = { userId: string; scope: string };
type LightAction = { action: 'on'; targetId: string } | { action: 'off'; lightId: string };

function changed(): never {
  throw new PorchError('가족 연결이 바뀌었어요. 새로고침해 주세요.', 409, 'FAMILY_CHANGED');
}

// scope comes from getFamilyUser, never from a request header. The header only
// guards against a stale tab writing into a different session or household.
function identity(family: Family | null, write?: Request) {
  if (write && write.headers.get('x-moa-family') !== (family?.scope ?? null)) changed();
  const [actor, invitation] = family?.scope.split(':') ?? [];
  return [family?.userId ?? null, actor ?? null, invitation ?? null];
}

// Recheck the invitation in the same statement as every read or mutation.
// FOR SHARE prevents a simultaneous removal from passing the membership check.
const access = `WITH access AS (
  SELECT $1::uuid AS owner WHERE $1::uuid IS NULL
    OR ($3::uuid IS NULL AND $1 = $2::uuid AND NOT EXISTS (
      SELECT FROM moajip.family_invitations WHERE guest = $2
    ))
    OR EXISTS (
      SELECT FROM moajip.family_invitations WHERE owner = $1 AND guest = $2 AND id = $3 FOR SHARE
    )
)`;
const available = `l.closed_at IS NULL AND l.expires_at > now()
  AND l.owner_id IS DISTINCT FROM access.owner AND l.owner_id IS DISTINCT FROM $2::uuid
  AND (l.target_id = 'all' OR f.state_json->'members' @> jsonb_build_array(jsonb_build_object('id',l.target_id)))`;
const today = `(now() AT TIME ZONE 'Asia/Seoul')::date`;
const sentToday = `(SELECT count(*)::int FROM moajip.porch_postcards WHERE visitor_hash = $4 AND sent_day = ${today})`;

function invalidVisitor(): never {
  throw new PorchError('현관을 새로 열고 다시 카드를 보내 주세요.', 403, 'VISITOR_SESSION_REQUIRED');
}

// A shared device may switch accounts. Signed-in senders have a stable private
// key per account. Anonymous visitors keep their 24-hour HttpOnly capability.
async function visitor(request: Request, family: Family | null, issue = false): Promise<{ hash: string; cookie?: string }> {
  if (family) return { hash: await hashPorchSecret('porch:' + family.scope.split(':')[0]) };
  const secret = secretFromCookie(request);
  if (secret) {
    const hash = await hashPorchSecret(secret);
    if (!issue || (await query('SELECT 1 FROM moajip.porch_visitors WHERE token_hash = $1 AND expires_at > now()', [hash])).length) {
      return { hash };
    }
  }
  if (!issue) invalidVisitor();
  const next = await newVisitor();
  await query(`WITH expired AS (DELETE FROM moajip.porch_visitors WHERE expires_at <= now())
    INSERT INTO moajip.porch_visitors (token_hash) VALUES ($1)`, [next.hash]);
  return next;
}

export async function publicPorch(request: Request, family: Family | null) {
  const { hash, cookie } = await visitor(request, family, true);
  const [result] = await query<{ lights: { id: string; sent: boolean }[]; used: number }>(
    `${access}
     SELECT ${sentToday} AS used, coalesce((
       SELECT jsonb_agg(b) FROM (
         SELECT l.id, EXISTS (SELECT FROM moajip.porch_postcards WHERE visitor_hash = $4 AND light_id = l.id) AS sent
         FROM moajip.porch_lights l JOIN moajip.family_states f ON f.user_id = l.owner_id
         WHERE ${available} AND (SELECT count(*) FROM moajip.porch_postcards WHERE light_id = l.id) < $5
         ORDER BY sent, random() LIMIT 12
       ) b
     ), '[]') AS lights FROM access`,
    [...identity(family), hash, LIGHT_CARD_LIMIT],
  );
  if (!result) changed();
  const response: PublicPorchResponse = {
    lights: result.lights.map(({ id }) => ({ id })),
    sentLightIds: result.lights.filter(light => light.sent).map(light => light.id),
    remainingToday: DAILY_SEND_LIMIT - result.used,
  };
  return porchJson(response, 200, cookie);
}

function asLight(row: LightRow) {
  return privateLight({
    ...row, created_at: new Date(row.created_at).toISOString(), expires_at: new Date(row.expires_at).toISOString(),
    closed_at: row.closed_at && new Date(row.closed_at).toISOString(),
  });
}

export async function readPorch(family: Family) {
  const [result] = await query<{ lights: LightRow[]; cards: CardRow[] }>(
    `${access}, own AS (SELECT l.* FROM moajip.porch_lights l JOIN access ON access.owner = l.owner_id)
     SELECT coalesce((SELECT jsonb_agg(l ORDER BY l.created_at DESC) FROM own l), '[]') AS lights,
       coalesce((SELECT jsonb_agg(c ORDER BY c.created_at DESC) FROM (
         SELECT p.id, p.light_id, l.target_id, p.message_id, p.created_at, p.seen_at
         FROM moajip.porch_postcards p JOIN own l ON l.id = p.light_id
       ) c), '[]') AS cards
     FROM access`, identity(family),
  );
  if (!result) changed();
  const cards = result.cards.map(row => privateCard({
    ...row, created_at: new Date(row.created_at).toISOString(), seen_at: row.seen_at && new Date(row.seen_at).toISOString(),
  }));
  const response: PrivatePorchResponse = {
    lights: result.lights.map(asLight), cards, unreadCount: cards.filter(card => !card.seenAt).length,
    serverTime: new Date().toISOString(),
  };
  return porchJson(response);
}

export async function markSeen(request: Request, family: Family, ids: string[]) {
  const result = await query(
    `${access}, seen AS (
       UPDATE moajip.porch_postcards p SET seen_at = now() FROM moajip.porch_lights l, access
       WHERE l.owner_id = access.owner AND p.light_id = l.id AND p.seen_at IS NULL
         AND p.id::text IN (SELECT jsonb_array_elements_text($4::text::jsonb))
     ) SELECT 1 FROM access`,
    [...identity(family, request), JSON.stringify(ids)],
  );
  if (!result.length) changed();
  return porchJson({ ok: true });
}

export async function changeLight(request: Request, family: Family, action: LightAction) {
  const params = identity(family, request);
  if (action.action === 'off') {
    const result = await query(
      `${access}, closed AS (
         UPDATE moajip.porch_lights SET closed_at = now() FROM access
         WHERE owner_id = access.owner AND id::text = $4 AND closed_at IS NULL
       ) SELECT 1 FROM access`, [...params, action.lightId],
    );
    if (!result.length) changed();
    return porchJson({ ok: true });
  }

  // A fresh light gets a new ID. Close the expired row first, keeping its
  // postcards attached. The partial unique index serializes repeated taps.
  const [result] = await query<{ exists: boolean; light: LightRow | null }>(
    `${access}, home AS (
       SELECT f.user_id, f.state_json FROM moajip.family_states f JOIN access ON access.owner = f.user_id FOR SHARE OF f
     ), target AS (
       SELECT user_id FROM home WHERE $4::text = 'all'
         OR state_json->'members' @> jsonb_build_array(jsonb_build_object('id',$4::text))
     ), expired AS (
       UPDATE moajip.porch_lights SET closed_at = expires_at FROM target
       WHERE owner_id = target.user_id AND target_id = $4 AND closed_at IS NULL AND expires_at <= now() RETURNING id
     ), active AS (
       INSERT INTO moajip.porch_lights (owner_id,target_id)
       SELECT user_id, $4 FROM target LEFT JOIN expired ON true
       ON CONFLICT (owner_id,target_id) WHERE closed_at IS NULL DO UPDATE SET closed_at = NULL
       RETURNING *
     )
     SELECT EXISTS (SELECT FROM home) AS exists, (SELECT to_jsonb(active) FROM active) AS light FROM access`,
    [...params, action.targetId],
  );
  if (!result) changed();
  if (!result.exists) throw new PorchError('우리 가족을 먼저 만들면 응원등을 켤 수 있어요.', 409, 'FAMILY_REQUIRED');
  if (!result.light) throw new PorchError('응원받을 가족을 다시 골라 주세요.', 400, 'INVALID_TARGET');
  return porchJson({ ok: true, light: asLight(result.light) });
}

// D1 accepts arbitrary opaque IDs. On PostgreSQL leave the indexed UUID column
// untouched and treat legacy or malformed identifiers as unavailable lights.
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
type SendResult = { valid: boolean; duplicate: boolean; used: number; delivered: boolean };
export async function sendPostcard(request: Request, family: Family | null, card: { lightId: string; messageId: string }) {
  const params = identity(family, request);
  const { hash } = await visitor(request, family);
  const lightId = uuid.test(card.lightId) ? card.lightId : null;
  // Slots, not a prior count, enforce hard limits even on different workers.
  // Retry if concurrent writers happened to pick the same previously free slot.
  for (let attempt = 0; attempt < 4; attempt++) {
    let result: SendResult;
    try {
      [result] = await query<SendResult>(
        `${access}, sender AS (
           SELECT owner FROM access WHERE owner IS NOT NULL
             OR EXISTS (SELECT FROM moajip.porch_visitors WHERE token_hash = $4 AND expires_at > now())
         ), destination AS (
           SELECT l.id FROM moajip.porch_lights l JOIN moajip.family_states f ON f.user_id = l.owner_id, sender access
           WHERE l.id = $5::uuid AND ${available} FOR SHARE OF l, f
         ), daily AS (
           SELECT slot FROM generate_series(1, $7::int) slot
           WHERE NOT EXISTS (SELECT FROM moajip.porch_postcards WHERE visitor_hash = $4 AND sent_day = ${today} AND day_slot = slot)
           ORDER BY random() LIMIT 1
         ), capacity AS (
           SELECT slot FROM destination, generate_series(1, $8::int) slot
           WHERE NOT EXISTS (SELECT FROM moajip.porch_postcards WHERE light_id = destination.id AND light_slot = slot)
           ORDER BY random() LIMIT 1
         ), delivered AS (
           INSERT INTO moajip.porch_postcards (light_id, visitor_hash, message_id, day_slot, light_slot)
           SELECT destination.id, $4, $6, daily.slot, capacity.slot FROM destination, daily, capacity
           ON CONFLICT (visitor_hash, light_id) DO NOTHING RETURNING id
         )
         SELECT EXISTS (SELECT FROM sender) AS valid, ${sentToday} AS used,
           EXISTS (SELECT FROM moajip.porch_postcards WHERE visitor_hash = $4 AND light_id = $5) AS duplicate,
           EXISTS (SELECT FROM delivered) AS delivered FROM access`,
        [...params, hash, lightId, card.messageId, DAILY_SEND_LIMIT, LIGHT_CARD_LIMIT],
      );
    } catch (error) {
      if ((error as { code?: string }).code === '23505') continue;
      throw error;
    }
    if (!result) changed();
    if (!result.valid) invalidVisitor();
    if (result.delivered) return porchJson({ ok: true, remainingToday: DAILY_SEND_LIMIT - result.used - 1 });
    if (result.duplicate) throw new PorchError('이 응원등에는 이미 따뜻한 마음을 보냈어요.', 409, 'ALREADY_SENT');
    if (result.used >= DAILY_SEND_LIMIT) {
      throw new PorchError(`오늘은 ${DAILY_SEND_LIMIT}장의 마음을 모두 전했어요. 내일 다시 만나요.`, 429, 'DAILY_LIMIT');
    }
    break;
  }
  throw new PorchError('지금은 이 응원등에 카드를 보낼 수 없어요. 다른 응원등을 골라 주세요.', 409, 'LIGHT_UNAVAILABLE');
}
