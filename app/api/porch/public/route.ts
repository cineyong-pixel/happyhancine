import { optionalPorchOwner, porchDb, postgresPorch, porchFailure, porchJson, remainingForVisitor, visitorSession } from '@/lib/porch-server';
import type { PublicPorchResponse } from '@/lib/porch';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    if (postgresPorch()) return await (await import('@/lib/porch-pg')).publicPorch(request, await optionalPorchOwner());
    const db = porchDb();
    const now = new Date();
    const owner = await optionalPorchOwner();
    const visitor = await visitorSession(db, request, true, now);
    const rows = await db.prepare(`SELECT l.id FROM porch_lights AS l JOIN family_states AS family ON family.user_id = l.owner_id
      WHERE l.closed_at IS NULL AND l.expires_at > ? AND (? = '' OR l.owner_id <> ?)
      AND (l.target_id = 'all' OR EXISTS (SELECT 1 FROM json_each(family.state_json, '$.members') AS member WHERE json_extract(member.value, '$.id') = l.target_id))
      AND (SELECT COUNT(*) FROM porch_postcards AS c WHERE c.light_id = l.id) < 50
      ORDER BY CASE WHEN EXISTS (SELECT 1 FROM porch_postcards AS s WHERE s.light_id = l.id AND s.visitor_hash = ?) THEN 1 ELSE 0 END, random()
      LIMIT 12`).bind(now.toISOString(), owner?.userId ?? '', owner?.userId ?? '', visitor.hash).all<{ id: string }>();
    const lights = (rows.results ?? []).map(row => ({ id: row.id }));
    let sentLightIds: string[] = [];
    if (lights.length) {
      const placeholders = lights.map(() => '?').join(',');
      const sent = await db.prepare(`SELECT light_id FROM porch_postcards WHERE visitor_hash = ? AND light_id IN (${placeholders})`).bind(visitor.hash, ...lights.map(light => light.id)).all<{ light_id: string }>();
      sentLightIds = (sent.results ?? []).map(row => row.light_id);
    }
    const result: PublicPorchResponse = { lights, sentLightIds, remainingToday: await remainingForVisitor(db, visitor.hash, now) };
    return porchJson(result, 200, visitor.cookie);
  } catch (error) { return porchFailure(error); }
}
