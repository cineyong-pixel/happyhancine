// Run the actual four route handlers and PostgreSQL migrations without network access.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { after, beforeEach, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const root = fileURLToPath(new URL('../', import.meta.url));
const runtime = join(root, '.sites-runtime');
await mkdir(runtime, { recursive: true });
const dir = await mkdtemp(join(runtime, 'pg-porch-'));
const load = name => import(pathToFileURL(join(dir, name + '.mjs')).href);
after(() => rm(dir, { recursive: true, force: true }));
await writeFile(join(dir, 'account-db.mjs'), `
  import { PGlite } from '@electric-sql/pglite';
  export const db = new PGlite();
  export async function query(sql, args) {
    try { return (await db.query(sql, args)).rows; }
    catch (e) { console.error(e.message); throw e; }
  }
`);
await writeFile(join(dir, 'auth.mjs'), `
  export const env = {};
  let family = null;
  export const setFamily = value => family = value;
  export const getFamilyUser = async () => family;
`);
const routes = {};
const names = ['light', 'private', 'public', 'send'];
for (const name of ['account-family', 'api-utils', 'porch-server', 'porch-pg', 'porch', 'data', ...names]) {
  const file = names.includes(name) ? 'app/api/porch/' + name + '/route.ts' : 'lib/' + name + '.ts';
  const compiled = ts.transpileModule(await readFile(join(root, file), 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText.replace(/['"](?:cloudflare:workers|@\/app\/chatgpt-auth)['"]/g, "'./auth.mjs'")
    .replace(/['"](?:@\/lib\/|\.\/)([a-z-]+)['"]/g, "'./$1.mjs'");
  await writeFile(join(dir, name + '.mjs'), compiled);
}
for (const name of names) routes[name] = await load(name);
const { db, query } = await load('account-db');
after(() => db.close());
const { setFamily } = await load('auth');
const { resolveFamily, saveFamily, familyAction } = await load('account-family');
const { PORCH_COOKIE, hashPorchSecret } = await load('porch-server');
for (const file of ['01_accounts', '02_runtime', '03_porch', '03_porch']) {
  await db.exec(await readFile(join(root, 'supabase/migrations/2026122200' + file + '.sql'), 'utf8'));
}
await db.exec('SET ROLE moajip_runtime');
const [a, b, c] = [1, 2, 3].map(() => crypto.randomUUID());
const members = Array.from({ length: 13 }, (_, i) => ({ id: 'child' + i, name: 'Private name' }));
const makeHome = id => saveFamily({ userId: id, scope: id }, { members }, 0);

beforeEach(async () => {
  await db.exec('DELETE FROM moajip.users; DELETE FROM moajip.porch_visitors;');
  for (const id of [a, b, c]) {
    await query("INSERT INTO moajip.users (id, username, password_hash) VALUES ($1,$2,'fixture')", [id, 'user' + id.slice(0, 8)]);
  }
  await makeHome(a);
  await makeHome(b);
});

async function call(user, name, method = 'GET', data, headers = {}, status = 200) {
  const family = typeof user === 'string' ? await resolveFamily(user) : user;
  setFamily(family);
  const request = new Request('https://localhost:3000/api/porch/' + name, {
    method, headers: {
      host: 'moajip.test', origin: 'https://moajip.test', 'sec-fetch-site': 'same-origin',
      'content-type': 'application/json', 'x-moajip-intent': 'postcard',
      ...(family && method !== 'GET' ? { 'x-moa-family': family.scope } : {}), ...headers,
    },
    body: JSON.stringify(data),
  });
  const response = await routes[name][method](request);
  const body = await response.json();
  assert.equal(response.status, status, JSON.stringify(body));
  assert.match(response.headers.get('cache-control'), /no-store/);
  return { body, header: response.headers.get('set-cookie') };
}
const on = async (user, targetId = 'all') => (await call(user, 'light', 'POST', { action: 'on', targetId })).body.light;
const off = (user, lightId) => call(user, 'light', 'POST', { action: 'off', lightId });
const inbox = async user => (await call(user, 'private')).body;
const send = (user, lightId, status = 200, headers = {}) =>
  call(user, 'send', 'POST', { lightId, messageId: 'cheering-you' }, headers, status);

test('on, account switch, anonymous delivery, private history, ownership and read receipts', async () => {
  await call(null, 'private', 'GET', undefined, {}, 401);
  await call(c, 'light', 'POST', { action: 'on', targetId: 'all' }, {}, 409);
  await call(a, 'light', 'POST', { action: 'on', targetId: 'absent' }, {}, 400);
  const light = await on(a, 'child0');
  assert.equal(new Date(light.expiresAt) - new Date(light.createdAt), 86400000);
  assert.deepEqual(await on(a, 'child0'), light);
  assert.deepEqual((await call(a, 'public')).body.lights, []);
  await send(a, light.id, 409);
  await send(b, 'legacy-id', 409);
  const guest = await call(null, 'public');
  const cookie = guest.header.split(';')[0];
  assert.deepEqual(guest.body, { lights: [{ id: light.id }], remainingToday: 10, sentLightIds: [] });
  await send(null, light.id, 200, { cookie });
  await send(b, light.id, 200, { cookie });
  await send(c, light.id, 200, { cookie });
  await send(b, light.id, 409);
  assert.deepEqual((await call(b, 'public')).body, { lights: [{ id: light.id }], remainingToday: 9, sentLightIds: [light.id] });
  const { cards, unreadCount } = await inbox(a);
  assert.equal(unreadCount, 3);
  assert.equal(cards[0].targetId, 'child0');
  assert.deepEqual(Object.keys(cards[0]).sort(), ['createdAt','id','lightId','messageId','seenAt','targetId']);
  assert.deepEqual((await inbox(b)).cards, []);
  const ids = cards.map(card => card.id);
  await call(b, 'private', 'PATCH', { ids });
  await off(b, light.id);
  assert.equal((await inbox(a)).unreadCount, 3);
  assert.equal((await inbox(a)).lights[0].status, 'on');
  await call(a, 'private', 'PATCH', { ids });
  assert.equal((await inbox(a)).unreadCount, 0);
  await off(a, light.id);
  assert.equal((await inbox(a)).lights[0].status, 'off');
  assert.notEqual((await on(a, 'child0')).id, light.id);
  assert.equal((await inbox(a)).cards.length, 3);
});

test('new invitation, removal, stale browser tab and self-delivery protections', async () => {
  const { token, links } = await (await familyAction(a, { action: 'invite', label: '아이' })).json();
  const previous = await resolveFamily(c);
  await familyAction(c, { action: 'join', code: token });
  const child = await resolveFamily(c);
  const light = await on(child);
  await call(previous, 'light', 'POST', { action: 'on', targetId: 'all' }, {}, 409);
  await send(c, light.id, 409);
  assert.deepEqual((await call(c, 'public')).body.lights, []);
  await send(b, light.id);
  const ids = (await inbox(c)).cards.map(card => card.id);
  await familyAction(a, { action: 'remove', id: links[0].id });
  await call(child, 'private', 'GET', undefined, {}, 409);
  await call(child, 'private', 'PATCH', { ids }, {}, 409);
  await call(child, 'light', 'POST', { action: 'off', lightId: light.id }, {}, 409);
  await send(child, light.id, 409);
  await send(c, light.id, 409, { 'x-moa-family': child.scope });
  await send(null, light.id, 409, { 'x-moa-family': child.scope });
  assert.equal((await inbox(a)).unreadCount, 1);
  assert.equal((await inbox(a)).lights[0].status, 'on');
  assert.deepEqual((await inbox(c)).cards, []);
});

test('guest capability, origin, intent and preset checks survive migration', async () => {
  const { id } = await on(a);
  const { header } = await call(null, 'public');
  assert.match(header, /Path=\/; Max-Age=86400; HttpOnly; Secure; SameSite=Strict/);
  const cookie = header.split(';')[0];
  const hash = await hashPorchSecret(cookie.split('=')[1]);
  assert.deepEqual(await query('SELECT token_hash FROM moajip.porch_visitors'), [{ token_hash: hash }]);
  for (const headers of [
    {}, { cookie: cookie + '; ' + cookie }, { cookie: PORCH_COOKIE + '=' + '0'.repeat(64) },
    { cookie, origin: 'https://outside.test' }, { cookie, origin: '' }, { cookie, 'x-moajip-intent': '' },
  ]) await send(null, id, 403, headers);
  await call(null, 'send', 'POST', { lightId: id, messageId: 'free-text' }, { cookie }, 400);
  await send(b, id, 409, { 'x-moa-family': '' });
  await query('DELETE FROM moajip.porch_visitors');
  await send(null, id, 403, { cookie });
  assert.equal((await inbox(a)).cards.length, 0);
});

test('closed, expired or removed targets cannot receive any new cards', async () => {
  const light = await on(a);
  await off(a, light.id);
  await send(b, light.id, 409);
  const next = await on(a);
  await db.exec("RESET ROLE; UPDATE moajip.porch_lights SET expires_at = now() - interval '1 minute' WHERE closed_at IS NULL; SET ROLE moajip_runtime;");
  await send(b, next.id, 409);
  const fresh = await on(a);
  assert.notEqual(fresh.id, next.id);
  assert.equal((await inbox(a)).lights.find(item => item.id === next.id).status, 'expired');
  const child = await on(a, 'child2');
  await saveFamily(await resolveFamily(a), { members: [] }, 1);
  await send(b, child.id, 409);
  assert.deepEqual((await call(b, 'public')).body.lights, [{ id: fresh.id }]);
});

test('at most 12 public lights and 10 cards a day at Korea midnight', async () => {
  const ids = [];
  for (const member of members) ids.push((await on(a, member.id)).id);
  assert.equal((await call(b, 'public')).body.lights.length, 12);
  await Promise.all(ids.slice(0, 10).map(id => send(b, id)));
  await send(b, ids[10], 429);
  assert.equal((await call(b, 'public')).body.remainingToday, 0);
  await db.exec(`RESET ROLE;
    UPDATE moajip.porch_postcards SET created_at =
      (date_trunc('day', now() AT TIME ZONE 'Asia/Seoul') AT TIME ZONE 'Asia/Seoul') - interval '1 millisecond';
    SET ROLE moajip_runtime;`);
  await send(b, ids[0], 409);
  await send(b, ids[10]);
  assert.equal((await call(b, 'public')).body.remainingToday, 9);
});

test('guest races allow one card per visitor and 50 per light', async () => {
  const { id } = await on(a);
  const { header } = await call(null, 'public');
  const cookie = header.split(';')[0];
  const results = await Promise.all(Array.from({ length: 5 }, () => routes.send.POST(new Request('https://moajip.test/api/porch/send', {
    method: 'POST', headers: {
      'content-type': 'application/json', origin: 'https://moajip.test', 'x-moajip-intent': 'postcard', cookie,
    }, body: JSON.stringify({ lightId: id, messageId: 'little-step' }),
  }))));
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409, 409, 409, 409]);
  for (let i = 1; i < 50; i++) {
    const guest = await call(null, 'public');
    await send(null, id, 200, { cookie: guest.header.split(';')[0] });
  }
  assert.equal((await inbox(a)).cards.length, 50);
  await send(b, id, 409);
  assert.deepEqual((await call(b, 'public')).body.lights, []);
});
