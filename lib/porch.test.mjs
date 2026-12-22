import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir, mkdtemp, rm, readdir } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import ts from 'typescript';

const root = resolve(new URL('..', import.meta.url).pathname);
await mkdir(join(root, '.sites-runtime'), { recursive: true });
const temp = await mkdtemp(join(root, '.sites-runtime', 'porch-tests-'));
after(() => rm(temp, { recursive: true, force: true }));
await writeFile(join(temp, 'package.json'), '{"type":"module"}');
await writeFile(join(temp, 'test-env.js'), 'export const env = {};');
await writeFile(join(temp, 'test-auth.js'), 'let user = null; export const setUser = value => user = value; export const getChatGPTUser = async () => user;');

function compile(source) {
  return ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText
    .replace(/from ['"]cloudflare:workers['"]/g, "from './test-env.js'")
    .replace(/from ['"]@\/app\/chatgpt-auth['"]/g, "from './test-auth.js'")
    .replace(/from ['"](?:@\/lib\/|\.\/)(porch-server|porch|api-utils|data)['"]/g, (_match, name) => `from './${name}.js'`);
}
for (const file of ['porch', 'porch-server', 'api-utils', 'data']) {
  await writeFile(join(temp, `${file}.js`), compile(await readFile(join(root, 'lib', `${file}.ts`), 'utf8')));
}
for (const name of ['public', 'private', 'light', 'send']) {
  await writeFile(join(temp, `route-${name}.js`), compile(await readFile(join(root, 'app/api/porch', name, 'route.ts'), 'utf8')));
}
const { env } = await import(pathToFileURL(join(temp, 'test-env.js')));
const { setUser } = await import(pathToFileURL(join(temp, 'test-auth.js')));
const { makeEmptyState } = await import(pathToFileURL(join(temp, 'data.js')));
const { PRESET_POSTCARDS } = await import(pathToFileURL(join(temp, 'porch.js')));
const { PORCH_COOKIE, hashPorchSecret, koreaDayBounds } = await import(pathToFileURL(join(temp, 'porch-server.js')));
const routes = {};
for (const name of ['public', 'private', 'light', 'send']) routes[name] = await import(pathToFileURL(join(temp, `route-${name}.js`)));
const migrationNames = (await readdir(join(root, 'drizzle'))).filter(name => /^\d+.*\.sql$/.test(name)).sort();
const migrations = await Promise.all(migrationNames.map(name => readFile(join(root, 'drizzle', name), 'utf8')));

function d1(database) {
  function prepare(sql, params = []) {
    return {
      sql, params,
      bind(...values) { return prepare(sql, values); },
      async first() { const row = database.prepare(sql).get(...params); return row ? { ...row } : null; },
      async all() { return { results: database.prepare(sql).all(...params).map(row => ({ ...row })), success: true, meta: {} }; },
      async run() { const result = database.prepare(sql).run(...params); return { results: [], success: true, meta: { changes: Number(result.changes) } }; },
    };
  }
  return {
    prepare,
    async batch(statements) {
      database.exec('BEGIN IMMEDIATE');
      try {
        const results = statements.map(({ sql, params }) => {
          if (/^\s*SELECT/i.test(sql)) return { results: database.prepare(sql).all(...params).map(row => ({ ...row })), success: true, meta: { changes: 0 } };
          const result = database.prepare(sql).run(...params);
          return { results: [], success: true, meta: { changes: Number(result.changes) } };
        });
        database.exec('COMMIT'); return results;
      } catch (error) { database.exec('ROLLBACK'); throw error; }
    },
  };
}
function setup() {
  const database = new DatabaseSync(':memory:');
  for (const migration of migrations) database.exec(migration);
  env.DB = d1(database); setUser(null);
  return database;
}
function owner(id = 'owner-a') { setUser(id ? { userId: id, email: `${id}@example.test`, displayName: 'Private Person' } : null); }
function family(database, id = 'owner-a', members = 4) {
  const state = makeEmptyState('PRIVATE FAMILY NAME');
  state.members[0].name = 'PRIVATE CHILD NAME';
  while (state.members.length < members) state.members.push({ id: `member${state.members.length}`, name: 'SECRET NAME', role: 'child', avatar: 'cat', birthday: '2015-01-01', mood: '좋아요' });
  const json = JSON.stringify(state);
  database.prepare('INSERT INTO family_states(user_id,state_json,version,updated_at) VALUES(?,?,1,?)').run(id, json, new Date().toISOString());
  return state;
}
function request(path, method = 'GET', body, cookie, extraHeaders = {}) {
  const headers = { ...(method !== 'GET' ? { 'content-type': 'application/json', origin: 'https://moajip.test', 'sec-fetch-site': 'same-origin' } : {}), ...(cookie ? { cookie } : {}), ...extraHeaders };
  return new Request(`https://moajip.test/api/porch/${path}`, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
}
async function turnOn(targetId = 'all') { return routes.light.POST(request('light', 'POST', { action: 'on', targetId })); }
async function session() {
  const response = await routes.public.GET(request('public'));
  assert.equal(response.status, 200);
  const header = response.headers.get('set-cookie');
  assert.ok(header);
  return { cookie: header.split(';')[0], header, body: await response.json() };
}
async function send(lightId, cookie, messageId = PRESET_POSTCARDS[0].id, headers = {}) {
  return routes.send.POST(request('send', 'POST', { lightId, messageId }, cookie, { 'x-moajip-intent': 'postcard', ...headers }));
}
const cardCount = (database, lightId) => Number(database.prepare('SELECT COUNT(*) AS n FROM porch_postcards WHERE light_id = ?').get(lightId).n);

test('private endpoints require identity; valid lights preserve family data and one active target', async () => {
  const database = setup();
  try {
    assert.equal((await routes.private.GET()).status, 401);
    assert.equal((await routes.private.PATCH(request('private', 'PATCH', { ids: [] }))).status, 401);
    assert.equal((await turnOn()).status, 401);
    owner();
    assert.equal((await turnOn()).status, 409);
    const state = family(database);
    assert.equal((await turnOn('missing-member')).status, 400);
    const attempts = await Promise.all(Array.from({ length: 8 }, () => turnOn('dad')));
    const bodies = await Promise.all(attempts.map(r => r.json()));
    assert.ok(attempts.every(r => r.status === 200));
    assert.equal(new Set(bodies.map(x => x.light.id)).size, 1);
    const light = bodies[0].light;
    assert.equal(light.targetId, 'dad'); assert.equal(light.status, 'on');
    assert.equal(new Date(light.expiresAt).getTime() - new Date(light.createdAt).getTime(), 86400000);
    assert.equal(database.prepare('SELECT COUNT(*) AS n FROM porch_lights WHERE closed_at IS NULL').get().n, 1);
    assert.deepEqual(JSON.parse(database.prepare('SELECT state_json FROM family_states WHERE user_id=?').get('owner-a').state_json), state);
  } finally { database.close(); }
});

test('public projection contains only opaque ids and caller state; own lights excluded', async () => {
  const database = setup();
  try {
    family(database, 'owner-a'); family(database, 'owner-b');
    owner('owner-a'); const a = (await (await turnOn('kid1')).json()).light;
    owner('owner-b'); const b = (await (await turnOn('all')).json()).light;
    owner(null); const visitor = await session();
    assert.deepEqual(Object.keys(visitor.body).sort(), ['lights', 'remainingToday', 'sentLightIds']);
    for (const light of visitor.body.lights) assert.deepEqual(Object.keys(light), ['id']);
    const raw = JSON.stringify(visitor.body);
    for (const secret of ['owner-a', 'owner-b', 'kid1', 'PRIVATE', 'targetId', 'createdAt', 'expiresAt', 'ownerId', 'visitorHash', 'email', 'birthday']) assert.equal(raw.includes(secret), false);
    assert.equal(visitor.body.lights.length, 2);
    owner('owner-a');
    const signed = await (await routes.public.GET(request('public', 'GET', undefined, visitor.cookie))).json();
    assert.deepEqual(signed.lights, [{ id: b.id }]);
    assert.equal((await send(a.id, visitor.cookie)).status, 409);
    assert.equal((await routes.private.GET()).status, 200);
  } finally { database.close(); }
});

test('visitor capability is random, HttpOnly, Strict, secure, 24h, and stored only as hash', async () => {
  const database = setup();
  try {
    const first = await session(); const second = await session();
    assert.notEqual(first.cookie, second.cookie);
    assert.match(first.header, /HttpOnly/); assert.match(first.header, /Secure/); assert.match(first.header, /SameSite=Strict/); assert.match(first.header, /Max-Age=86400/); assert.match(first.header, /Path=\//);
    const secret = first.cookie.split('=')[1]; assert.match(secret, /^[a-f0-9]{64}$/);
    const stored = database.prepare('SELECT * FROM porch_visitors WHERE token_hash=?').get(await hashPorchSecret(secret));
    assert.ok(stored); assert.notEqual(stored.token_hash, secret);
    assert.equal(new Date(stored.expires_at) - new Date(stored.created_at), 86400000);
    assert.deepEqual(Object.keys(stored).sort(), ['created_at', 'expires_at', 'token_hash']);
    const reused = await routes.public.GET(request('public', 'GET', undefined, first.cookie));
    assert.equal(reused.headers.get('set-cookie'), null);
  } finally { database.close(); }
});

test('preset-only send rejects malformed body, missing origin/header/cookie, and forged/expired session', async () => {
  const database = setup();
  try {
    family(database); owner(); const light = (await (await turnOn()).json()).light; owner(null); const visitor = await session();
    assert.equal((await send(light.id, visitor.cookie, 'arbitrary-message')).status, 400);
    assert.equal((await routes.send.POST(request('send', 'POST', { lightId: light.id, messageId: 'held-on', text: 'FREE TEXT' }, visitor.cookie, { 'x-moajip-intent': 'postcard' }))).status, 400);
    assert.equal((await send(light.id, visitor.cookie, 'held-on', { origin: 'https://other.test' })).status, 403);
    assert.equal((await send(light.id, visitor.cookie, 'held-on', { origin: '' })).status, 403);
    assert.equal((await send(light.id, visitor.cookie, 'held-on', { 'sec-fetch-site': 'same-site' })).status, 403);
    assert.equal((await send(light.id, visitor.cookie, 'held-on', { 'x-moajip-intent': '' })).status, 403);
    assert.equal((await send(light.id)).status, 403);
    assert.equal((await send(light.id, `${PORCH_COOKIE}=${'a'.repeat(64)}`)).status, 403);
    database.prepare('UPDATE porch_visitors SET expires_at=?').run('2000-01-01T00:00:00.000Z');
    assert.equal((await send(light.id, visitor.cookie)).status, 403);
    assert.equal(cardCount(database, light.id), 0);
  } finally { database.close(); }
});

test('simultaneous sends are once-per-light; private inbox and seen updates stay owner-scoped', async () => {
  const database = setup();
  try {
    family(database); family(database, 'owner-b'); owner(); const light = (await (await turnOn('kid1')).json()).light;
    owner(null); const visitor = await session();
    const responses = await Promise.all(Array.from({ length: 8 }, () => send(light.id, visitor.cookie)));
    assert.equal(responses.filter(r => r.status === 200).length, 1);
    assert.equal(responses.filter(r => r.status === 409).length, 7);
    assert.equal(cardCount(database, light.id), 1);
    const publicAfter = await (await routes.public.GET(request('public', 'GET', undefined, visitor.cookie))).json();
    assert.deepEqual(publicAfter.sentLightIds, [light.id]); assert.equal(publicAfter.remainingToday, 9);
    owner(); const own = await (await routes.private.GET()).json();
    assert.equal(own.cards.length, 1); assert.equal(own.unreadCount, 1);
    const card = own.cards[0]; assert.equal(card.targetId, 'kid1');
    assert.deepEqual(Object.keys(card).sort(), ['createdAt', 'id', 'lightId', 'messageId', 'seenAt', 'targetId']);
    owner('owner-b'); assert.deepEqual((await (await routes.private.GET()).json()).cards, []);
    await routes.private.PATCH(request('private', 'PATCH', { ids: [card.id] }));
    assert.equal(database.prepare('SELECT seen_at FROM porch_postcards WHERE id=?').get(card.id).seen_at, null);
    await routes.light.POST(request('light', 'POST', { action: 'off', lightId: light.id }));
    assert.equal(database.prepare('SELECT closed_at FROM porch_lights WHERE id=?').get(light.id).closed_at, null);
    owner(); await routes.private.PATCH(request('private', 'PATCH', { ids: [card.id, card.id] }));
    assert.equal((await (await routes.private.GET()).json()).unreadCount, 0);
  } finally { database.close(); }
});

test('off and expiry are enforced at write; reopening gets a new opaque id and preserves received cards', async () => {
  const database = setup();
  try {
    family(database); owner(); const first = (await (await turnOn()).json()).light;
    owner(null); const initial = await session(); assert.equal((await send(first.id, initial.cookie)).status, 200);
    const secondVisitor = await session();
    owner(); await routes.light.POST(request('light', 'POST', { action: 'off', lightId: first.id }));
    owner(null); assert.equal((await send(first.id, secondVisitor.cookie)).status, 409);
    assert.equal((await (await routes.public.GET(request('public', 'GET', undefined, secondVisitor.cookie))).json()).lights.length, 0);
    owner(); const next = (await (await turnOn()).json()).light; assert.notEqual(next.id, first.id);
    database.prepare('UPDATE porch_lights SET expires_at=? WHERE id=?').run('2000-01-01T00:00:00.000Z', next.id);
    owner(null); assert.equal((await send(next.id, secondVisitor.cookie)).status, 409);
    owner(); const third = (await (await turnOn()).json()).light; assert.notEqual(third.id, next.id);
    const inbox = await (await routes.private.GET()).json();
    assert.equal(inbox.cards.length, 1);
    assert.equal(inbox.lights.find(l => l.id === first.id).status, 'off');
    assert.equal(inbox.lights.find(l => l.id === next.id).status, 'expired');
    assert.equal(inbox.lights.filter(l => l.status === 'on').length, 1);
  } finally { database.close(); }
});

test('concurrent daily quota allows exactly ten, uses Korea midnight, and never duplicates a light', async () => {
  const database = setup();
  try {
    const state = family(database, 'owner-a', 11); owner();
    const lights = [];
    for (const member of state.members) lights.push((await (await turnOn(member.id)).json()).light);
    owner(null); const visitor = await session();
    const results = await Promise.all(lights.map(light => send(light.id, visitor.cookie)));
    assert.equal(results.filter(r => r.status === 200).length, 10);
    assert.equal(results.filter(r => r.status === 429).length, 1);
    assert.equal(database.prepare('SELECT COUNT(*) AS n FROM porch_postcards').get().n, 10);
    const afterQuota = await (await routes.public.GET(request('public', 'GET', undefined, visitor.cookie))).json();
    assert.equal(afterQuota.remainingToday, 0);
    const { start } = koreaDayBounds();
    database.prepare('UPDATE porch_postcards SET created_at=?').run(new Date(new Date(start).getTime() - 1).toISOString());
    const unsent = lights[results.findIndex(r => r.status === 429)];
    assert.equal((await send(unsent.id, visitor.cookie)).status, 200);
    assert.equal((await send(lights[results.findIndex(r => r.status === 200)].id, visitor.cookie)).status, 409);
  } finally { database.close(); }
});

test('concurrent per-light quota caps at fifty across independent visitor capabilities', async () => {
  const database = setup();
  try {
    family(database); owner(); const light = (await (await turnOn()).json()).light; owner(null);
    const visitors = [];
    for (let i = 0; i < 53; i++) visitors.push(await session());
    const results = await Promise.all(visitors.map(visitor => send(light.id, visitor.cookie)));
    assert.equal(results.filter(r => r.status === 200).length, 50);
    assert.equal(results.filter(r => r.status === 409).length, 3);
    assert.equal(cardCount(database, light.id), 50);
    assert.equal((await (await routes.public.GET(request('public', 'GET', undefined, visitors[0].cookie))).json()).lights.length, 0);
  } finally { database.close(); }
});

test('public list is bounded and fixed preset language has no personalized content', async () => {
  const database = setup();
  try {
    const state = family(database, 'owner-a', 16); owner();
    for (const member of state.members) await turnOn(member.id);
    owner(null); const visitor = await session(); assert.equal(visitor.body.lights.length, 12);
    assert.deepEqual(PRESET_POSTCARDS.map(p => p.text), ['오늘도 잘 버텼어요.', '좋은 소식이 오길 바라요.', '잠깐 쉬어가도 괜찮아요.', '작은 한 걸음도 충분히 멋져요.', '오늘의 당신을 응원해요.', '따뜻한 순간이 찾아오길 바라요.']);
    assert.equal(new Set(PRESET_POSTCARDS.map(p => p.id)).size, 6);
    assert.deepEqual(koreaDayBounds(new Date('2026-11-19T15:00:00Z')), { start: '2026-11-19T15:00:00.000Z', end: '2026-11-20T15:00:00.000Z' });
  } finally { database.close(); }
});

test('removed target disappears publicly and atomic writes recheck an off race', async () => {
  const database = setup();
  try {
    const state = family(database); owner(); const removed = (await (await turnOn('kid1')).json()).light;
    owner(null); const visitor = await session();
    state.members = state.members.filter(member => member.id !== 'kid1');
    database.prepare('UPDATE family_states SET state_json=? WHERE user_id=?').run(JSON.stringify(state), 'owner-a');
    assert.equal((await send(removed.id, visitor.cookie)).status, 409);
    const visible = await (await routes.public.GET(request('public', 'GET', undefined, visitor.cookie))).json();
    assert.equal(visible.lights.some(light => light.id === removed.id), false);
    owner(); const raced = (await (await turnOn('all')).json()).light; owner(null);
    const original = env.DB;
    env.DB = { ...original, prepare(sql) {
      const statement = original.prepare(sql);
      if (!sql.includes('INSERT OR IGNORE INTO porch_postcards')) return statement;
      return { ...statement, bind(...values) {
        const bound = statement.bind(...values);
        return { ...bound, async run() {
          // The switch is turned off after the request has validated its capability.
          database.prepare('UPDATE porch_lights SET closed_at=? WHERE id=?').run(new Date().toISOString(), raced.id);
          return bound.run();
        } };
      } };
    } };
    assert.equal((await send(raced.id, visitor.cookie)).status, 409);
    assert.equal(cardCount(database, raced.id), 0);
  } finally { database.close(); }
});
