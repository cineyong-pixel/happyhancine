// Run with node --test scripts/check-accounts.mjs. No external DB or SMS account is used.
import { after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

process.env.NODE_ENV = 'production';
delete process.env.VERCEL;
const root = fileURLToPath(new URL('..', import.meta.url));
const runtime = join(root, '.sites-runtime');
await mkdir(runtime, { recursive: true });
const temp = await mkdtemp(join(runtime, 'account-tests-'));
const load = name => import(pathToFileURL(join(temp, name + '.mjs')));
const source = (name, content) => writeFile(join(temp, name + '.mjs'), content);
after(async () => { await rm(temp, { recursive: true, force: true }); });

// Compile the actual request handlers. Only replace the DB transport and SMS provider.
for (const name of ['api-utils', 'account-core']) {
  const input = await readFile(join(root, 'lib', name + '.ts'), 'utf8');
  const { outputText } = ts.transpileModule(input, {
    compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
  });
  await source(name, outputText.replace(/['"](?:@\/lib\/|\.\/)(account-db|account-sms|api-utils)['"]/g, "'./$1.mjs'"));
}
await source('account-db', `
  import { PGlite } from '@electric-sql/pglite';
  export const db = new PGlite();
  export const databaseConfigured = () => true;
  export const query = async (sql, params = []) => (await db.query(sql, params)).rows;
`);
await source('account-sms', `
  import { createHash } from 'node:crypto';
  export const messages = [];
  export const smsConfigured = () => true;
  export const phoneDigest = phone => createHash('sha256').update(phone).digest('hex');
  export async function sendCode(phone) {
    const sid = 'VE' + String(messages.length + 1).padStart(32, '0');
    messages.push({ sid, phone });
    return sid;
  }
  export const checkCode = async (sid, code) => messages.some(m => m.sid === sid) && code === '145298';
`);
const { db, query } = await load('account-db');
after(async () => { await db.close(); });
await db.exec(await readFile(join(root, 'supabase/migrations/202612220001_accounts.sql'), 'utf8'));
await db.exec(await readFile(join(root, 'supabase/migrations/202612220002_runtime.sql'), 'utf8'));
await db.exec('SET ROLE moajip_runtime');
const { messages } = await load('account-sms');
const { handleAccount, currentSession } = await load('account-core');
beforeEach(async () => {
  messages.length = 0;
  await db.exec('DELETE FROM moajip.users; DELETE FROM moajip.limits;');
});

const origin = 'https://moajip.example.test';
const user = { username: 'Reader_17', password: 'test password 123' };
const link = { purpose: 'link', phone: '01012345678' };
const recovery = { ...link, purpose: 'recover' };
const changed = { password: 'new test password 789' };
const code = '145298';
const sessionCookie = '__Host-moa-session';
function client() {
  const jar = new Map();
  async function post(action, payload = {}, headers = {}) {
    const cookie = Array.from(jar, ([name, value]) => name + '=' + value).join('; ');
    const response = await handleAccount(new Request(origin + '/api/account', {
      method: 'POST', headers: { origin, cookie, 'content-type': 'application/json', ...headers },
      body: JSON.stringify({ action, ...payload }),
    }));
    for (const header of response.headers.getSetCookie()) {
      const [name, value] = header.split(';', 1)[0].split('=');
      if (value) {
        assert.match(name, /^__Host-moa-/);
        assert.match(header, /;\s*HttpOnly/i);
        assert.match(header, /;\s*Secure/i);
        assert.match(header, /;\s*SameSite=(Strict|Lax)/i);
        assert.match(header, /;\s*Path=\/(;|$)/i);
        assert.doesNotMatch(header, /;\s*Domain=/i);
        jar.set(name, value);
      } else jar.delete(name);
    }
    assert.match(response.headers.get('cache-control') ?? '', /no-store/);
    const body = await response.json();
    if (response.ok) assert.equal(body.ok, true);
    else assert.ok(response.status < 500 && body.error, JSON.stringify(body));
    return { status: response.status, body };
  }
  async function ok(action, payload) {
    const { status, body } = await post(action, payload);
    assert.equal(status, 200, JSON.stringify(body));
    return body;
  }
  return { jar, post, ok, token: () => jar.get(sessionCookie) };
}

test('same-origin signup requires only an ID and password and protects both credentials', async () => {
  const c = client();
  assert.equal((await c.post('signup', user, { origin: 'https://other.example.test' })).status, 403);
  assert.equal((await c.post('signup', { ...user, password: 'tiny' })).status, 400);
  await c.ok('signup', user);
  const session = await currentSession(c.token());
  assert.equal(session.username, 'reader_17');
  assert.equal(session.phoneLinked, false);
  assert.equal(messages.length, 0);
  const duplicate = await client().post('signup', { ...user, username: 'READER_17' });
  assert.equal(duplicate.status, 409);
  const rows = await query('SELECT username, password_hash, phone_digest FROM moajip.users');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].phone_digest, null);
  assert.ok(!rows[0].password_hash.includes(user.password));
  const [row] = await query('SELECT digest FROM moajip.sessions');
  assert.notEqual(row.digest, c.token());
});

test('sessions are independent and fail after logout or expiry', async () => {
  const first = client(), second = client();
  await first.ok('signup', user);
  const original = first.token();
  assert.equal((await second.post('login', { ...user, password: changed.password })).status, 401);
  assert.equal(second.token(), undefined);
  await second.ok('login', { ...user, username: 'READER_17' });
  assert.notEqual(second.token(), original);
  await first.ok('logout');
  assert.equal(first.token(), undefined);
  assert.equal(await currentSession(original), null);
  assert.ok(await currentSession(second.token()));
  await db.exec("UPDATE moajip.sessions SET expires_at = now() - interval '1 second'");
  assert.equal(await currentSession(second.token()), null);
});

test('phone binding and recovery require proof, reset is single use and revokes all sessions', async () => {
  const owner = client(), other = client(), guest = client();
  await owner.ok('signup', user);
  await other.ok('login', user);
  const before = await currentSession(owner.token());
  assert.equal((await guest.post('send', { ...link, password: user.password })).status, 401);
  assert.equal((await owner.post('send', { ...link, password: changed.password })).status, 401);
  assert.equal(messages.length, 0);
  await owner.ok('send', { ...link, password: user.password });
  assert.equal(messages.length, 1);
  assert.equal(messages[0].phone, '+821012345678');
  assert.equal((await currentSession(owner.token())).phoneLinked, false);
  const challenge = owner.jar.get('__Host-moa-challenge');
  other.jar.set('__Host-moa-challenge', challenge);
  assert.equal((await other.post('verify', { ...link, code })).status, 400);
  assert.equal((await owner.post('verify', { ...recovery, code })).status, 400);
  await owner.ok('verify', { ...link, code });
  const linked = await currentSession(owner.token());
  assert.equal(linked.phoneLinked, true);
  assert.equal(linked.auth_version, before.auth_version + 1);
  assert.equal(await currentSession(other.token()), null);
  await other.ok('login', user);
  assert.ok(await currentSession(other.token()));
  assert.notEqual((await query('SELECT phone_digest FROM moajip.users'))[0].phone_digest, link.phone);
  // Simulate waiting for the SMS resend timeout without delaying the test.
  await db.exec('DELETE FROM moajip.limits');
  const receipt = await guest.ok('send', recovery);
  assert.equal(receipt.username, undefined);
  assert.equal(messages.length, 2);
  const oldChallenge = guest.jar.get('__Host-moa-challenge');
  assert.ok((await guest.post('reset', changed)).status >= 400);
  assert.ok((await guest.post('verify', { ...recovery, code: '000000' })).status >= 400);
  const verified = await guest.ok('verify', { ...recovery, code });
  assert.equal(verified.username, 'reader_17');
  const repeat = client();
  repeat.jar.set('__Host-moa-challenge', oldChallenge);
  assert.equal((await repeat.post('verify', { ...recovery, code })).status, 400);
  const replay = client();
  for (const [k, v] of guest.jar) replay.jar.set(k, v);
  await guest.ok('reset', changed);
  assert.equal((await replay.post('reset', user)).status, 400);
  assert.equal(await currentSession(owner.token()), null);
  assert.equal(await currentSession(other.token()), null);
  assert.equal((await guest.post('login', user)).status, 401);
  await guest.ok('login', { ...user, ...changed });
});

test('an unknown phone reveals no ID and incorrect codes exhaust a challenge', async () => {
  const guest = client();
  assert.deepEqual(await guest.ok('send', recovery), { ok: true });
  assert.equal(messages.length, 0);
  assert.equal((await guest.post('verify', { ...recovery, code })).status, 400);
  assert.equal(guest.jar.has('__Host-moa-reset'), false);

  const owner = client();
  await owner.ok('signup', user);
  await db.exec('DELETE FROM moajip.limits');
  await owner.ok('send', { ...link, password: user.password });
  for (let n = 0; n < 5; n++) {
    assert.equal((await owner.post('verify', { ...link, code: '000000' })).status, 400);
  }
  assert.equal((await owner.post('verify', { ...link, code })).status, 400);
  assert.equal((await currentSession(owner.token())).phoneLinked, false);
});

test('verification expires and a rapid resend cannot dispatch another message', async () => {
  const c = client();
  await c.ok('signup', user);
  const request = { ...link, password: user.password };
  await c.ok('send', request);
  assert.equal((await c.post('send', request)).status, 429);
  assert.equal(messages.length, 1);
  await db.exec("UPDATE moajip.challenges SET expires_at = now() - interval '1 second'");
  assert.ok((await c.post('verify', { ...link, code })).status >= 400);
  assert.equal((await currentSession(c.token())).phoneLinked, false);
});

test('one session lookup tracks owner, guest and removal without switching account identity', async () => {
  const owner = client(), guest = client();
  await owner.ok('signup', user);
  await guest.ok('signup', { ...user, username: 'Guest_18' });
  const a = await currentSession(owner.token()), b = await currentSession(guest.token());
  assert.equal(a.familyOwner, a.id);
  assert.equal(b.familyScope, b.id);
  await query("INSERT INTO moajip.family_states (user_id,state_json,version) VALUES ($1,'{}',1)", [a.id]);
  const [{id}] = await query(`INSERT INTO moajip.family_invitations (id,owner,guest,digest,expires,label,slot)
    VALUES (gen_random_uuid(),$1,$2,'local-test',now(),'guest',1) RETURNING id`, [a.id,b.id]);
  const joined = await currentSession(guest.token());
  assert.equal(joined.id, b.id);
  assert.equal(joined.familyOwner, a.id);
  assert.equal(joined.familyScope, b.id + ':' + id);
  await query('DELETE FROM moajip.family_invitations WHERE id=$1', [id]);
  assert.deepEqual(await currentSession(guest.token()), b);
});
