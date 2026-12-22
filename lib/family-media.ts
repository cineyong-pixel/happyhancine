import { Buffer } from 'node:buffer';
import { query } from './account-db';
import { permission } from './account-family';
import { json, privateHeaders } from './api-utils';

type Family = { userId: string; scope: string };
type Kind = 'photos' | 'voice';
const ext: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp',
  'audio/mp4': 'm4a', 'audio/webm': 'webm',
};
const validId = (id: string) => /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id);
const changed = () => json({ error: '가족 연결이 바뀌었어요. 새로고침해 주세요.', code: 'FAMILY_CHANGED' }, 409);
const missing = () => json({ error: '이 파일을 찾을 수 없어요.' }, 404);
const unavailable = () => json({ error: '가족 저장소에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.' }, 503);

export async function uploadMedia(request: Request, family: Family, kind: Kind, mime: string, bytes: Uint8Array) {
  if (request.headers.get('x-moa-family') !== family.scope) return changed();
  const { sql, params } = permission(family);
  const n = params.length;
  try {
    // Abandoned uploads can never evict attached memories. Reap in small batches.
    await query(`DELETE FROM moajip.family_media WHERE pending_slot IS NOT NULL AND id IN
      (SELECT id FROM moajip.family_media WHERE pending_slot IS NOT NULL
       AND created_at < now() - interval '1 hour' ORDER BY created_at LIMIT 32 FOR UPDATE SKIP LOCKED)`);
    const [row] = await query<{ allowed: boolean; id: string | null }>(
      `WITH access AS (${sql}), home AS (
          SELECT owner FROM access JOIN moajip.family_states ON user_id = owner
        ), uploaded AS (
          INSERT INTO moajip.family_media (owner_id, kind, mime, content, pending_slot)
          SELECT owner, $${n+1}, $${n+2}, decode($${n+3}::text,'base64'), slot
          FROM home CROSS JOIN generate_series(1,8) AS slots(slot)
          WHERE NOT EXISTS (SELECT FROM moajip.family_media WHERE owner_id = owner AND pending_slot = slot)
          ORDER BY slot LIMIT 1 ON CONFLICT DO NOTHING RETURNING id
        ) SELECT EXISTS (SELECT FROM home) AS allowed, (SELECT id FROM uploaded) AS id`,
      [...params, kind, mime, Buffer.from(bytes).toString('base64')],
    );
    if (!row?.allowed) return changed();
    if (!row.id) return json({ error: '올리는 중인 파일이 많아요. 잠시 후 다시 시도해 주세요.' }, 429);
    return json({ id: row.id, url: '/api/' + kind + '/' + row.id }, 201);
  } catch { return unavailable(); }
}

// Safari probes a recording with a small byte range before playback.
function serve(request: Request, mime: string, bytes: Uint8Array) {
  const size = bytes.byteLength;
  const headers = new Headers({
    ...privateHeaders, 'Content-Type': mime, 'Accept-Ranges': 'bytes',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Content-Disposition': `inline; filename="memory.${ext[mime]}"`,
  });
  const range = request.headers.get('range')?.match(/^bytes=(\d*)-(\d*)$/i);
  let start = 0, end = size - 1;
  if (range) {
    start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    if (range[1] && range[2]) end = Math.min(end, Number(range[2]));
    if (start > end) {
      headers.set('Content-Range', 'bytes */' + size);
      return new Response(null, { status: 416, headers });
    }
    headers.set('Content-Range', `bytes ${start}-${end}/${size}`);
  }
  headers.set('Content-Length', String(end - start + 1));
  const data = new ReadableStream({
    pull(controller) {
      const next = Math.min(start + 65536, end + 1);
      controller.enqueue(bytes.subarray(start, next));
      start = next;
      if (start > end) controller.close();
    },
  });
  return new Response(data, { status: range ? 206 : 200, headers });
}

export async function readMedia(request: Request, family: Family, kind: Kind, id: string) {
  if (!validId(id)) return missing();
  const { sql, params } = permission(family);
  const n = params.length;
  try {
    const [row] = await query<{ mime: string; content: Uint8Array }>(
      `WITH access AS (${sql})
       SELECT mime, content FROM moajip.family_media JOIN access ON owner_id = owner
       WHERE id = $${n+1} AND kind = $${n+2}
         AND (pending_slot IS NULL OR created_at > now() - interval '1 hour')`,
      [...params, id, kind],
    );
    return row ? serve(request, row.mime, row.content) : missing();
  } catch { return unavailable(); }
}

export async function deleteMedia(request: Request, family: Family, kind: Kind, id: string) {
  if (request.headers.get('x-moa-family') !== family.scope) return changed();
  if (!validId(id)) return missing();
  const { sql, params } = permission(family);
  const n = params.length;
  try {
    // Attached files are retired by sync_family_media after the last reference
    // disappears. The client may safely retry a cleanup request at any time.
    const [row] = await query<{ allowed: boolean; attached: boolean }>(
      `WITH access AS (${sql}), removed AS (
         DELETE FROM moajip.family_media USING access
         WHERE owner_id = owner AND id = $${n+1} AND kind = $${n+2} AND pending_slot IS NOT NULL
       )
       SELECT EXISTS(SELECT FROM access) AS allowed, EXISTS(
         SELECT FROM moajip.family_media JOIN access ON owner_id = owner
         WHERE id = $${n+1} AND kind = $${n+2} AND pending_slot IS NULL
       ) AS attached`,
      [...params, id, kind],
    );
    if (!row.allowed) return changed();
    if (row.attached) return json({ error: '아직 가족 이야기에서 쓰고 있는 파일이에요.' }, 409);
    return json({ deleted: true });
  } catch { return unavailable(); }
}
