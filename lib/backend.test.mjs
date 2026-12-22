import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

const root = resolve(new URL('..', import.meta.url).pathname);
await mkdir(join(root, '.sites-runtime'), { recursive: true });
const temp = await mkdtemp(join(root, '.sites-runtime', 'backend-tests-'));
after(() => rm(temp, { recursive: true, force: true }));
await writeFile(join(temp, 'package.json'), '{"type":"module"}');
for (const file of ['story-schema', 'data', 'validation', 'api-utils']) {
  const source = await readFile(join(root, 'lib', `${file}.ts`), 'utf8');
  const result = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText.replace("from './story-schema'", "from './story-schema.js'").replace(/from ['"]\.\/data['"]/g, "from './data.js'");
  await writeFile(join(temp, `${file}.js`), result);
}
const { koreaDate, makeEmptyState, makeDemoState, todayTasks, pointsFor, moneyFor } = await import(pathToFileURL(join(temp, 'data.js')));
const { familyStateSchema, validateRelationships } = await import(pathToFileURL(join(temp, 'validation.js')));
const { imageType, boundedBody, checkOrigin } = await import(pathToFileURL(join(temp, 'api-utils.js')));

test('Korea date handles UTC day rollover', () => {
  assert.equal(koreaDate(new Date('2026-11-11T14:59:59Z')), '2026-11-11');
  assert.equal(koreaDate(new Date('2026-11-11T15:00:00Z')), '2026-11-12');
});
test('empty and demo states validate, with only real profile references', () => {
  for (const state of [makeEmptyState(), makeDemoState()]) {
    assert.equal(familyStateSchema.safeParse(state).success, true);
    assert.equal(validateRelationships(state), null);
  }
});
test('weekday repetition and start dates determine visible tasks', () => {
  const state = makeEmptyState();
  state.tasks = [{ id: 't', title: '연습', memberId: 'kid1', kind: 'task', date: '2026-11-09', repeat: 'weekdays', points: 10, completions: [] }];
  assert.equal(todayTasks(state, '2026-11-08').length, 0);
  assert.equal(todayTasks(state, '2026-11-09').length, 1);
  assert.equal(todayTasks(state, '2026-11-14').length, 0);
  assert.equal(todayTasks(state, '2026-11-09', 'dad').length, 0);
});
test('points cannot be minted by duplicate/future/incorrect dates or family rules', () => {
  const state = makeEmptyState();
  state.tasks = [
    { id: 'a', title: '읽기', memberId: 'kid1', kind: 'task', date: '2020-01-01', repeat: 'once', points: 10, completions: ['2020-01-01', '2020-01-01', '2020-01-02'] },
    { id: 'b', title: '가족 약속', memberId: 'all', kind: 'rule', date: '2020-01-01', repeat: 'daily', points: 100, completions: ['2020-01-01'] },
    { id: 'c', title: '미래', memberId: 'kid1', kind: 'task', date: '2099-01-01', repeat: 'daily', points: 100, completions: ['2099-01-01'] },
  ];
  assert.equal(pointsFor(state, 'kid1'), 10);
  assert.equal(pointsFor(state, 'all'), 10);
  assert.ok(validateRelationships(state));
});
test('saving/withdrawal moves funds instead of creating money', () => {
  const state = makeEmptyState();
  state.transactions = [
    { id: '1', memberId: 'kid1', type: 'income', amount: 30000, note: '', date: '2020-01-01' },
    { id: '2', memberId: 'kid1', type: 'saving', amount: 10000, note: '', date: '2020-01-01' },
    { id: '3', memberId: 'kid1', type: 'expense', amount: 2000, note: '', date: '2020-01-01' },
    { id: '4', memberId: 'kid1', type: 'withdraw', amount: 5000, note: '', date: '2020-01-01' },
  ];
  assert.deepEqual(moneyFor(state, 'kid1'), { balance: 23000, saved: 5000 });
  assert.equal(validateRelationships(state), null);
  state.transactions.push({ id: '5', memberId: 'kid1', type: 'withdraw', amount: 6000, note: '', date: '2020-01-01' });
  assert.match(validateRelationships(state), /부족/);
});
test('malformed dates, foreign photo URLs, and unknown keys are rejected', () => {
  const state = makeEmptyState();
  state.members[0].birthday = '2025-02-30';
  assert.equal(familyStateSchema.safeParse(state).success, false);
  state.members[0].birthday = '';
  state.photos.push({ id: 'p', url: 'https://foreign.test/photo', caption: '', date: '2020-01-01', memberId: 'all' });
  assert.equal(familyStateSchema.safeParse(state).success, false);
  state.photos = [];
  assert.equal(familyStateSchema.safeParse({ ...state, admin: true }).success, false);
});
test('missing family references and overspent points are rejected', () => {
  const state = makeEmptyState();
  state.messages.push({ id: 'm', fromId: 'unknown', toId: 'all', text: 'hello', kind: 'message', createdAt: '2020-01-01T00:00:00Z' });
  assert.ok(validateRelationships(state));
  state.messages = [];
  state.redemptions.push({ id: 'r', rewardId: 'reward-1', title: '간식', cost: 30, memberId: 'kid1', date: '2020-01-01', status: 'requested' });
  assert.match(validateRelationships(state), /도토리/);
});
test('upload type is sniffed; SVG and fake MIME are not trusted', () => {
  assert.equal(imageType(new Uint8Array([255, 216, 255, 0])), 'image/jpeg');
  assert.equal(imageType(new Uint8Array([137,80,78,71,13,10,26,10])), 'image/png');
  assert.equal(imageType(new TextEncoder().encode('RIFF0000WEBP')), 'image/webp');
  assert.equal(imageType(new TextEncoder().encode('<svg onload="alert(1)">')), null);
});
test('request bodies are bounded and cross-site mutations rejected', async () => {
  await assert.rejects(() => boundedBody(new Request('https://app.test', { method: 'POST', body: '123456' }), 5), /TOO_LARGE/);
  assert.equal(checkOrigin(new Request('https://app.test/api', { headers: { origin: 'https://elsewhere.test' } })), false);
  assert.equal(checkOrigin(new Request('https://app.test/api', { headers: { origin: 'https://app.test' } })), true);
});

test('state endpoint scopes data by identity and rejects stale writes atomically', async () => {
  const { DatabaseSync } = await import('node:sqlite');
  const database = new DatabaseSync(':memory:');
  database.exec(await readFile(join(root, 'drizzle', '0000_colorful_gertrude_yorkes.sql'), 'utf8'));
  await writeFile(join(temp, 'test-env.js'), 'export const env = {};');
  await writeFile(join(temp, 'test-auth.js'), 'let user = null; export const setUser = value => user = value; export const getFamilyUser = async () => user;');
  const routeSource = await readFile(join(root, 'app/api/state/route.ts'), 'utf8');
  const compiled = ts.transpileModule(routeSource, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText
    .replace("from 'cloudflare:workers'", "from './test-env.js'")
    .replace("from '../../chatgpt-auth'", "from './test-auth.js'")
    .replace("from '@/lib/api-utils'", "from './api-utils.js'")
    .replace("from '@/lib/validation'", "from './validation.js'");
  await writeFile(join(temp, 'state-route.js'), compiled);
  const { env } = await import(pathToFileURL(join(temp, 'test-env.js')));
  const { setUser } = await import(pathToFileURL(join(temp, 'test-auth.js')));
  const route = await import(pathToFileURL(join(temp, 'state-route.js')));
  env.DB = { prepare(sql) {
    const statement = database.prepare(sql);
    return { bind(...values) {
      return { async first() { return statement.get(...values) ?? null; }, async run() { const result = statement.run(...values); return { success: true, meta: { changes: Number(result.changes) } }; } };
    } };
  } };
  const put = (state, version) => route.PUT(new Request('https://app.test/api/state', { method: 'PUT', headers: { 'content-type': 'application/json', origin: 'https://app.test' }, body: JSON.stringify({ state, version }) }));
  try {
    assert.equal((await route.GET()).status, 401);
    assert.equal((await put(makeEmptyState(), 0)).status, 401);
    setUser({ userId: 'first-family', email: 'first@example.test' });
    assert.deepEqual(await (await route.GET()).json(), { state: null, version: 0 });
    assert.deepEqual(await (await put(makeEmptyState('첫 가족'), 0)).json(), { version: 1 });
    assert.equal((await put(makeEmptyState('덮어쓰기 시도'), 0)).status, 409);
    assert.deepEqual(await (await put(makeEmptyState('바뀐 이름'), 1)).json(), { version: 2 });
    assert.equal((await put(makeEmptyState('오래된 창'), 1)).status, 409);
    const first = await (await route.GET()).json();
    assert.equal(first.version, 2);
    assert.equal(first.state.family.name, '바뀐 이름');
    setUser({ userId: 'second-family', email: 'second@example.test' });
    assert.deepEqual(await (await route.GET()).json(), { state: null, version: 0 });
    assert.deepEqual(await (await put(makeEmptyState('두 번째 가족'), 0)).json(), { version: 1 });
    setUser({ userId: 'first-family', email: 'first@example.test' });
    assert.equal((await (await route.GET()).json()).state.family.name, '바뀐 이름');
    const invalid = makeEmptyState('유효하지 않은 기록');
    invalid.members = [];
    assert.equal((await put(invalid, 2)).status, 400);
    assert.equal((await (await route.GET()).json()).version, 2);
    const crossSite = await route.PUT(new Request('https://app.test/api/state', { method: 'PUT', headers: { 'content-type': 'application/json', origin: 'https://attacker.test' }, body: JSON.stringify({ state: makeEmptyState(), version: 2 }) }));
    assert.equal(crossSite.status, 403);
  } finally { database.close(); }
});
