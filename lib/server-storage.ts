// Imported only from server routes. Neither the key nor the object path travels
// to a client. Every object name is immutable and scoped to its household.
const bucket = 'moajip-family';
const uuid = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
const pathPattern = new RegExp(`^${uuid}/(photos|voice)/${uuid}$`);

function checkPath(key: string) {
  if (!pathPattern.test(key)) throw new Error('Invalid media path');
  return key;
}

export function serverStorage() {
  const raw = process.env.MOAJIP_SUPABASE_URL;
  const token = process.env.MOAJIP_STORAGE_SECRET;
  if (raw === undefined && token === undefined) return null;
  const secret = token?.trim();
  const project = raw?.trim();
  if (typeof window !== 'undefined' || !project || !/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(project)
      || !secret || !/^sb_secret_[a-zA-Z0-9_-]+$/.test(secret)) {
    throw new Error('Storage configuration incomplete');
  }

  async function request(path: string, options: RequestInit = {}) {
    const headers = new Headers(options.headers);
    headers.set('apikey', secret!);
    const result = await fetch(new URL('/storage/v1/' + path, project), {
      ...options, headers, cache: 'no-store', redirect: 'error',
      signal: AbortSignal.timeout(options.method === 'DELETE' ? 5000 : 25000),
    });
    if (!result.ok) {
      await result.body?.cancel();
      throw new Error('Storage request failed');
    }
    return result;
  }

  async function checkPrivateBucket() {
    const response = await request('bucket/' + bucket);
    const details = await response.json() as { id?: string; public?: boolean };
    if (details.id !== bucket || details.public !== false) throw new Error('Private storage required');
  }

  return {
    async put(key: string, mime: string, content: Uint8Array) {
      const path = 'object/' + bucket + '/' + checkPath(key);
      await checkPrivateBucket();
      const response = await request(path, {
        method: 'POST',
        // Avoid copying a whole camera file twice. Never send a pooled
        // Buffer's underlying allocation or bytes outside the supplied view.
        body: content.buffer instanceof ArrayBuffer && content.byteOffset === 0 &&
          content.byteLength === content.buffer.byteLength ? content.buffer : Uint8Array.from(content),
        headers: { 'Content-Type': mime, 'x-upsert': 'false', 'Cache-Control': 'max-age=0' },
      });
      await response.body?.cancel();
    },
    async get(key: string, expectedBytes: number) {
      const path = 'object/authenticated/' + bucket + '/' + checkPath(key);
      await checkPrivateBucket();
      const response = await request(path);
      const data = new Uint8Array(await response.arrayBuffer());
      if (data.length !== expectedBytes) throw new Error('Incomplete object');
      return data;
    },
    async remove(keys: string[]) {
      // Bulk removal accepts keys that were already absent on a previous retry.
      const response = await request('object/' + bucket, {
        method: 'DELETE', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prefixes: keys.map(checkPath) }),
      });
      await response.body?.cancel();
    },
  };
}
