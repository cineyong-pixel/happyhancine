import { z } from 'zod';
import { DAY_MS, opaqueIdSchema, porchDb, postgresPorch, PorchError, porchFailure, porchJson, porchOwner, privateLight, readPorchJson, requirePorchOrigin, type LightRow } from '@/lib/porch-server';

export const dynamic = 'force-dynamic';
const payloadSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('on'), targetId: opaqueIdSchema }).strict(),
  z.object({ action: z.literal('off'), lightId: opaqueIdSchema }).strict(),
]);

export async function POST(request: Request) {
  try {
    const owner = await porchOwner();
    requirePorchOrigin(request);
    const parsed = payloadSchema.safeParse(await readPorchJson(request));
    if (!parsed.success) throw new PorchError('응원등을 다시 선택해 주세요.', 400, 'INVALID_REQUEST');
    if (postgresPorch()) return await (await import('@/lib/porch-pg')).changeLight(request, owner, parsed.data);
    const db = porchDb();
    const now = new Date();
    const stamp = now.toISOString();
    if (parsed.data.action === 'off') {
      await db.prepare('UPDATE porch_lights SET closed_at = ? WHERE id = ? AND owner_id = ? AND closed_at IS NULL').bind(stamp, parsed.data.lightId, owner.userId).run();
      return porchJson({ ok: true });
    }
    const targetId = parsed.data.targetId;
    const family = await db.prepare('SELECT state_json FROM family_states WHERE user_id = ?').bind(owner.userId).first<{ state_json: string }>();
    if (!family) throw new PorchError('우리 가족을 먼저 만들면 응원등을 켤 수 있어요.', 409, 'FAMILY_REQUIRED');
    const familyData = JSON.parse(family.state_json) as { members?: { id?: string }[] };
    if (targetId !== 'all' && !familyData.members?.some(member => member.id === targetId)) {
      throw new PorchError('응원받을 가족을 다시 골라 주세요.', 400, 'INVALID_TARGET');
    }
    const id = crypto.randomUUID();
    const expiresAt = new Date(now.getTime() + DAY_MS).toISOString();
    // D1 batch executes transactionally. The partial unique index also guards simultaneous clicks.
    await db.batch([
      db.prepare('UPDATE porch_lights SET closed_at = expires_at WHERE owner_id = ? AND target_id = ? AND closed_at IS NULL AND expires_at <= ?').bind(owner.userId, targetId, stamp),
      db.prepare(`INSERT OR IGNORE INTO porch_lights (id, owner_id, target_id, created_at, expires_at, closed_at)
        SELECT ?, f.user_id, ?, ?, ?, NULL FROM family_states AS f
        WHERE f.user_id = ? AND (? = 'all' OR EXISTS (SELECT 1 FROM json_each(f.state_json, '$.members') AS member WHERE json_extract(member.value, '$.id') = ?))
        AND NOT EXISTS (SELECT 1 FROM porch_lights AS active WHERE active.owner_id = f.user_id AND active.target_id = ? AND active.closed_at IS NULL)
      `).bind(id, targetId, stamp, expiresAt, owner.userId, targetId, targetId, targetId),
    ]);
    const light = await db.prepare(`SELECT l.id, l.owner_id, l.target_id, l.created_at, l.expires_at, l.closed_at FROM porch_lights AS l
      JOIN family_states AS f ON f.user_id = l.owner_id
      WHERE l.owner_id = ? AND l.target_id = ? AND l.closed_at IS NULL AND l.expires_at > ?
      AND (? = 'all' OR EXISTS (SELECT 1 FROM json_each(f.state_json, '$.members') AS member WHERE json_extract(member.value, '$.id') = ?))
      LIMIT 1`).bind(owner.userId, targetId, stamp, targetId, targetId).first<LightRow>();
    if (!light) throw new PorchError('가족 정보가 바뀌었어요. 새로고침 후 응원등을 켜 주세요.', 409, 'LIGHT_UNAVAILABLE');
    return porchJson({ ok: true, light: privateLight(light, stamp) });
  } catch (error) { return porchFailure(error); }
}
