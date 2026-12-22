import { z } from 'zod';
import { DAILY_SEND_LIMIT, koreaDayBounds, opaqueIdSchema, optionalPorchOwner, porchDb, postgresPorch, PorchError, porchFailure, porchJson, presetIds, readPorchJson, remainingForVisitor, requirePorchOrigin, visitorSession } from '@/lib/porch-server';

export const dynamic = 'force-dynamic';
const payloadSchema = z.object({ lightId: opaqueIdSchema, messageId: z.string().min(1).max(40) }).strict();

export async function POST(request: Request) {
  try {
    requirePorchOrigin(request, true);
    const parsed = payloadSchema.safeParse(await readPorchJson(request));
    if (!parsed.success || !presetIds.has(parsed.data.messageId)) {
      throw new PorchError('준비된 여섯 장의 카드 중 하나를 골라 주세요.', 400, 'PRESET_REQUIRED');
    }
    if (postgresPorch()) return await (await import('@/lib/porch-pg')).sendPostcard(request, await optionalPorchOwner(), parsed.data);
    const db = porchDb();
    const now = new Date();
    const stamp = now.toISOString();
    const visitor = await visitorSession(db, request, false, now);
    const owner = await optionalPorchOwner();
    const { lightId, messageId } = parsed.data;
    const { start, end } = koreaDayBounds(now);
    // Every availability, uniqueness, session-expiry and quota check is in this single write.
    const result = await db.prepare(`INSERT OR IGNORE INTO porch_postcards (id, light_id, owner_id, target_id, visitor_hash, message_id, created_at, seen_at)
      SELECT ?, l.id, l.owner_id, l.target_id, ?, ?, ?, NULL
      FROM porch_lights AS l JOIN porch_visitors AS visitor ON visitor.token_hash = ? JOIN family_states AS family ON family.user_id = l.owner_id
      WHERE l.id = ? AND l.closed_at IS NULL AND l.expires_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now') AND visitor.expires_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
      AND (? = '' OR l.owner_id <> ?)
      AND (l.target_id = 'all' OR EXISTS (SELECT 1 FROM json_each(family.state_json, '$.members') AS member WHERE json_extract(member.value, '$.id') = l.target_id))
      AND NOT EXISTS (SELECT 1 FROM porch_postcards AS same WHERE same.light_id = l.id AND same.visitor_hash = ?)
      AND (SELECT COUNT(*) FROM porch_postcards AS received WHERE received.light_id = l.id) < 50
      AND (SELECT COUNT(*) FROM porch_postcards AS sent WHERE sent.visitor_hash = ? AND sent.created_at >= ? AND sent.created_at < ?) < 10
    `).bind(crypto.randomUUID(), visitor.hash, messageId, stamp, visitor.hash, lightId, owner?.userId ?? '', owner?.userId ?? '', visitor.hash, visitor.hash, start, end).run();
    if (result.meta.changes !== 1) {
      const duplicate = await db.prepare('SELECT id FROM porch_postcards WHERE light_id = ? AND visitor_hash = ?').bind(lightId, visitor.hash).first();
      if (duplicate) throw new PorchError('이 응원등에는 이미 따뜻한 마음을 보냈어요.', 409, 'ALREADY_SENT');
      const remaining = await remainingForVisitor(db, visitor.hash, now);
      if (remaining <= 0) throw new PorchError(`오늘은 ${DAILY_SEND_LIMIT}장의 마음을 모두 전했어요. 내일 다시 만나요.`, 429, 'DAILY_LIMIT');
      throw new PorchError('지금은 이 응원등에 카드를 보낼 수 없어요. 다른 응원등을 골라 주세요.', 409, 'LIGHT_UNAVAILABLE');
    }
    return porchJson({ ok: true, remainingToday: await remainingForVisitor(db, visitor.hash, now) });
  } catch (error) { return porchFailure(error); }
}
