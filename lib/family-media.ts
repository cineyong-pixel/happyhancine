import { Buffer } from 'node:buffer';
import { query } from './account-db';
import { permission } from './account-family';
import { serverStorage } from './server-storage';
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

// This is server-only work. Call after a successful family save, during media
// requests, or from a scheduled maintenance job. No caller supplies object keys.
export async function flushMediaDeletes(): Promise<void> {
  try {
    // Abandoned uploads can never evict attached memories.
    await query(`DELETE FROM moajip.family_media WHERE pending_slot IS NOT NULL AND id IN
      (SELECT id FROM moajip.family_media WHERE pending_slot IS NOT NULL
       AND created_at < now() - interval '1 hour' ORDER BY created_at LIMIT 32 FOR UPDATE SKIP LOCKED)`);
    const store = serverStorage();
    if (!store) return;
    // Short leases prevent parallel workers from processing the same batch.
    const jobs = await query<{ object_key: string }>(
      `WITH due AS (
         SELECT object_key FROM moajip.media_deletes d WHERE retry_after <= now()
           AND NOT EXISTS (SELECT FROM moajip.family_media m WHERE m.object_key=d.object_key)
         ORDER BY retry_after LIMIT 32 FOR UPDATE SKIP LOCKED
       )
       UPDATE moajip.media_deletes SET retry_after=now()+interval '45 seconds'
       WHERE object_key IN (SELECT object_key FROM due) RETURNING object_key`,
    );
    if (!jobs.length) return;
    const keys = jobs.map(job => job.object_key);
    await store.remove(keys);
    await query(`DELETE FROM moajip.media_deletes
      WHERE object_key IN (SELECT jsonb_array_elements_text($1::text::jsonb))`, [JSON.stringify(keys)]);
  } catch {
    // Successful family saves stay successful. Pending jobs survive network
    // failures, timeouts, process interruptions and temporarily missing keys.
  }
}

export async function uploadMedia(request: Request, family: Family, kind: Kind, mime: string, bytes: Uint8Array) {
  if (request.headers.get('x-moa-family') !== family.scope) return changed();
  const { sql, params } = permission(family);
  const n = params.length;
  try {
    const store = serverStorage();
    const id = crypto.randomUUID();
    const key = store ? family.userId + '/' + kind + '/' + id : null;
    // Reserve the upload under its final immutable key before doing network
    // I/O. A dead worker leaves a bounded pending row for the next sweep.
    const reserve = () => query<{ allowed: boolean; id: string | null }>(
      `WITH access AS (${sql}), home AS (
          SELECT owner FROM access JOIN moajip.family_states ON user_id = owner
        ), uploaded AS (
          INSERT INTO moajip.family_media
            (owner_id, id, kind, mime, content, object_key, storage_bytes, storage_ready, pending_slot)
          SELECT owner, $${n+1}, $${n+2}, $${n+3}, decode($${n+4}::text,'base64'),
                 $${n+5}::text, $${n+6}::integer, $${n+5}::text IS NULL, slot
          FROM home CROSS JOIN generate_series(1,8) AS slots(slot)
          WHERE NOT EXISTS (SELECT FROM moajip.family_media WHERE owner_id = owner AND pending_slot = slot)
          ORDER BY random() LIMIT 1 ON CONFLICT DO NOTHING RETURNING id
        ) SELECT EXISTS (SELECT FROM home) AS allowed, (SELECT id FROM uploaded) AS id`,
      [...params, id, kind, mime, store ? null : Buffer.from(bytes).toString('base64'), key, store ? bytes.length : null],
    );
    // Saves and explicit deletions already drain the cleanup queue. Only
    // wait for cleanup here if this household ran out of slots. Another
    // concurrent photo can also win the randomly selected slot, so retry.
    let [row] = await reserve();
    if (row?.allowed && !row.id) {
      await flushMediaDeletes();
      [row] = await reserve();
    }
    if (!row?.allowed) return changed();
    if (!row.id) return json({ error: '올리는 중인 파일이 많아요. 잠시 후 다시 시도해 주세요.' }, 429);
    if (store && key) {
      let ready = false;
      try {
        await store.put(key, mime, bytes);
        const saved = await query(
          `WITH access AS (${sql}) UPDATE moajip.family_media SET storage_ready=true FROM access
           WHERE owner_id=owner AND id=$${n+1} AND NOT storage_ready RETURNING id`,
          [...params, id],
        );
        ready = !!saved.length;
        if (!ready) return changed();
      } finally {
        // Never remove an object that was made visible by a committed update.
        if (!ready) await query(
          'DELETE FROM moajip.family_media WHERE id=$1 AND object_key=$2 AND NOT storage_ready', [id, key],
        );
      }
    }
    return json({ id, url: '/api/' + kind + '/' + id }, 201);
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
    const [row] = await query<{
      mime: string; content: Uint8Array | null; object_key: string | null; storage_bytes: number;
    }>(
      `WITH access AS (${sql})
       SELECT mime, content, object_key, storage_bytes
       FROM moajip.family_media JOIN access ON owner_id = owner
       WHERE id = $${n+1} AND kind = $${n+2}
         AND storage_ready AND (pending_slot IS NULL OR created_at > now() - interval '1 hour')`,
      [...params, id, kind],
    );
    if (!row) return missing();
    if (row.content) return serve(request, row.mime, row.content);
    const store = serverStorage();
    if (!store || row.object_key !== family.userId + '/' + kind + '/' + id) return unavailable();
    const bytes = await store.get(row.object_key, row.storage_bytes);
    // A guest could have left, been removed, or the object detached during a
    // slow download. Check again before returning any bytes to the browser.
    const [current] = await query(
      `WITH access AS (${sql})
       SELECT 1 FROM moajip.family_media JOIN access ON owner_id=owner
       WHERE id=$${n+1} AND object_key=$${n+2} AND storage_ready
         AND (pending_slot IS NULL OR created_at > now() - interval '1 hour')`,
      [...params, id, row.object_key],
    );
    return current ? serve(request, row.mime, bytes) : missing();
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
    await flushMediaDeletes();
    return json({ deleted: true });
  } catch { return unavailable(); }
}
