import { z } from 'zod';
import { opaqueIdSchema, porchDb, postgresPorch, PorchError, porchFailure, porchJson, porchOwner, privateCard, privateLight, readPorchJson, requirePorchOrigin, type CardRow, type LightRow } from '@/lib/porch-server';
import type { PrivatePorchResponse } from '@/lib/porch';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const owner = await porchOwner();
    if (postgresPorch()) return await (await import('@/lib/porch-pg')).readPorch(owner);
    const db = porchDb();
    const now = new Date().toISOString();
    const rows = await db.batch([
      db.prepare('SELECT id, owner_id, target_id, created_at, expires_at, closed_at FROM porch_lights WHERE owner_id = ? ORDER BY created_at DESC').bind(owner.userId),
      db.prepare('SELECT id, light_id, target_id, message_id, created_at, seen_at FROM porch_postcards WHERE owner_id = ? ORDER BY created_at DESC').bind(owner.userId),
    ]);
    const lights = (rows[0].results as unknown as LightRow[]).map(row => privateLight(row, now));
    const cards = (rows[1].results as unknown as CardRow[]).map(privateCard);
    const result: PrivatePorchResponse = { lights, cards, unreadCount: cards.filter(card => !card.seenAt).length, serverTime: now };
    return porchJson(result);
  } catch (error) { return porchFailure(error); }
}

export async function PATCH(request: Request) {
  try {
    const owner = await porchOwner();
    requirePorchOrigin(request);
    const parsed = z.object({ ids: z.array(opaqueIdSchema).max(500) }).strict().safeParse(await readPorchJson(request));
    if (!parsed.success) throw new PorchError('확인할 카드를 다시 골라 주세요.', 400, 'INVALID_REQUEST');
    const ids = [...new Set(parsed.data.ids)];
    if (postgresPorch()) return await (await import('@/lib/porch-pg')).markSeen(request, owner, ids);
    if (!ids.length) return porchJson({ ok: true });
    const db = porchDb();
    const now = new Date().toISOString();
    const statements: D1PreparedStatement[] = [];
    for (let start = 0; start < ids.length; start += 50) {
      const chunk = ids.slice(start, start + 50);
      statements.push(db.prepare(`UPDATE porch_postcards SET seen_at = COALESCE(seen_at, ?) WHERE owner_id = ? AND id IN (${chunk.map(() => '?').join(',')})`).bind(now, owner.userId, ...chunk));
    }
    await db.batch(statements);
    return porchJson({ ok: true });
  } catch (error) { return porchFailure(error); }
}
