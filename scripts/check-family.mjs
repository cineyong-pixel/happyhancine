// Purely local PostgreSQL regression tests. No app credentials or remote service.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { after, beforeEach, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const root = fileURLToPath(new URL('../', import.meta.url));
const runtime = join(root, '.sites-runtime');
await mkdir(runtime, { recursive: true });
const dir = await mkdtemp(join(runtime, 'pg-family-'));
const load = (name) => import(pathToFileURL(join(dir, name + '.mjs')).href);
after(() => rm(dir, { recursive: true, force: true }));

// Only replace the connection. Exercise the actual membership and save queries.
await writeFile(join(dir, 'account-db.mjs'), `
  import { PGlite } from '@electric-sql/pglite';
  export const db = new PGlite();
  export async function query(sql, args) { return (await db.query(sql, args)).rows; }
`);
for (const name of ['api-utils', 'account-family']) {
  const source = await readFile(join(root, 'lib', name + '.ts'), 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText.replace(/['"]\.\/(account-db|api-utils)['"]/g, "'./$1.mjs'");
  await writeFile(join(dir, name + '.mjs'), compiled);
}
const { db, query } = await load('account-db');
after(() => db.close());
const { resolveFamily, readFamily, saveFamily, familyAction } = await load('account-family');
await db.exec(await readFile(join(root, 'supabase/migrations/202612220001_accounts.sql'), 'utf8'));
await db.exec(await readFile(join(root, 'supabase/migrations/202612220002_runtime.sql'), 'utf8'));
await db.exec('SET ROLE moajip_runtime');

const owner = crypto.randomUUID();
const child = crypto.randomUUID();
const other = crypto.randomUUID();
for (const [id, username] of [[owner, 'parent01'], [child, 'child01'], [other, 'other01']]) {
  await query("INSERT INTO moajip.users (id, username, password_hash) VALUES ($1, $2, 'fixture')", [id, username]);
}

const read = async (family) => (await readFamily(family)).json();
async function action(actor, action, extra = {}, expectedStatus = 200) {
  const result = await familyAction(actor, { action, ...extra });
  assert.equal(result.status, expectedStatus);
  return result.json();
}
const invite = (label = '아빠') => action(owner, 'invite', { label });

beforeEach(async () => {
  await query('DELETE FROM moajip.family_states');
  assert.equal(await saveFamily(await resolveFamily(owner), { name: '우리 가족' }, 0), true);
});

test('accounts start isolated and writes use compare-and-swap', async () => {
  const home = await resolveFamily(owner);
  const own = await resolveFamily(child);
  assert.notEqual(own.scope, home.scope);
  assert.deepEqual(await read(own), { scope: own.scope, state: null, version: 0 });
  assert.equal(await saveFamily(own, { name: '내 기록' }, 0), true);
  assert.equal(await saveFamily(own, { name: '덮어쓰기' }, 0), false);
  const wins = await Promise.all(['A', 'B'].map(name => saveFamily(home, { name }, 1)));
  assert.deepEqual(wins.sort(), [false, true]);
  assert.equal((await read(home)).version, 2);
  assert.deepEqual((await read(own)).state, { name: '내 기록' });
});

test('single-use invitation, shared save, removal, rejoin and stale-tab rejection', async () => {
  const home = await resolveFamily(owner);
  const own = await resolveFamily(child);
  await saveFamily(own, { name: '내 기록' }, 0);
  const { token, links } = await invite();
  const [link] = links;
  assert.equal(typeof link.expires, 'number');
  assert.match(token, /^[0-9a-f]{32}$/);
  const [stored] = await query('SELECT digest FROM moajip.family_invitations WHERE id = $1', [link.id]);
  assert.notEqual(stored.digest, token);
  assert.equal('digest' in link, false);
  await action(owner, 'join', { code: token }, 409);
  await action(child, 'join', { code: token.toUpperCase() });
  await action(other, 'join', { code: token }, 409);
  await action(child, 'invite', { label: '재초대' }, 409);
  const joined = await resolveFamily(child);
  assert.equal(joined.userId, owner);
  assert.notEqual(joined.scope, home.scope);
  assert.equal((await read(joined)).state.name, '우리 가족');
  assert.equal(await saveFamily(own, { name: '오래된 창' }, 1), false);
  assert.equal(await saveFamily(joined, { name: '공유한 기록' }, 1), true);
  assert.equal((await read(home)).state.name, '공유한 기록');
  await action(other, 'remove', { id: link.id });
  assert.equal((await read(joined)).state.name, '공유한 기록');
  await action(owner, 'remove', { id: link.id });
  assert.equal((await readFamily(joined)).status, 409);
  assert.equal(await saveFamily(joined, { name: '종료된 초대' }, 2), false);
  assert.equal((await read(own)).state.name, '내 기록');
  await action(child, 'join', { code: (await invite()).token });
  assert.notEqual((await resolveFamily(child)).scope, joined.scope);
  assert.equal(await saveFamily(joined, { name: '이전 연결' }, 2), false);
  await action(child, 'leave');
  assert.deepEqual(await resolveFamily(child), own);
});

test('expiry, validation and invitation limit', async () => {
  await action(child, 'invite', { label: '가족 없음' }, 409);
  await action(owner, 'invite', { label: ' ' }, 400);
  await action(child, 'join', { code: 'invalid' }, 400);
  const { token } = await invite();
  await query("UPDATE moajip.family_invitations SET expires = now() - interval '1 second'");
  await action(child, 'join', { code: token }, 409);
  assert.deepEqual((await action(owner, 'list')).links, []);
  for (let n = 0; n < 16; n++) await invite('가족 ' + n);
  await action(owner, 'invite', { label: '17번째' }, 409);
  assert.equal((await action(owner, 'list')).links.length, 16);
});
