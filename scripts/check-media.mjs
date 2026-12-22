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
const dir = await mkdtemp(join(runtime, 'pg-media-'));
const load = (name) => import(pathToFileURL(join(dir, name + '.mjs')).href);
after(() => rm(dir, { recursive: true, force: true }));

// Only replace the connection. Exercise the actual membership and save queries.
await writeFile(join(dir, 'account-db.mjs'), `
  import { PGlite } from '@electric-sql/pglite';
  export const db = new PGlite();
  export async function query(sql, args) { return (await db.query(sql, args)).rows; }
`);
for (const name of ['api-utils', 'account-family', 'family-media']) {
  const source = await readFile(join(root, 'lib', name + '.ts'), 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText.replace(/['"]\.\/(account-db|api-utils|account-family)['"]/g, "'./$1.mjs'");
  await writeFile(join(dir, name + '.mjs'), compiled);
}
const { db, query } = await load('account-db');
after(() => db.close());
const { resolveFamily, readFamily, saveFamily, familyAction } = await load('account-family');
await db.exec(await readFile(join(root, 'supabase/migrations/202612220001_accounts.sql'), 'utf8'));
await db.exec(await readFile(join(root, 'supabase/migrations/202612220002_runtime.sql'), 'utf8'));
const mediaSQL = await readFile(join(root, 'supabase/migrations/202612220004_media.sql'), 'utf8');
await db.exec(mediaSQL);
await db.exec(mediaSQL);
await db.exec('SET ROLE moajip_runtime');

const owner = crypto.randomUUID();
const child = crypto.randomUUID();
const other = crypto.randomUUID();
for (const [id, username] of [[owner, 'parent01'], [child, 'child01'], [other, 'other01']]) {
  await query("INSERT INTO moajip.users (id, username, password_hash) VALUES ($1, $2, 'fixture')", [id, username]);
}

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

const { readMedia, uploadMedia, deleteMedia } = await load('family-media');
const req = (f, headers = {}) => new Request('https://example.com/', { headers: { 'x-moa-family': f.scope, ...headers } });
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMB/axcZ7sAAAAASUVORK5CYII=', 'base64');
const voice = Buffer.from('1a45dfa39f4286810142f7810142f28104', 'hex');
async function upload(f, kind = 'photos', data = kind === 'photos' ? png : voice) {
  const res = await uploadMedia(req(f), f, kind, kind === 'photos' ? 'image/png' : 'audio/webm', data);
  assert.equal(res.status, 201);
  return res.json();
}

test('private media shared with invited family only, including after revocation', async () => {
  const home = await resolveFamily(owner), neighbor = await resolveFamily(other);
  const photo = await upload(home);
  const { token } = await invite();
  await action(child, 'join', { code: token });
  const guest = await resolveFamily(child);
  const audio = await upload(guest, 'voice');
  const state = { photos:[photo], story:{photos:[{id:photo.id, comments:[{voiceId:audio.id}]}]} };
  assert.equal(await saveFamily(guest, state, 1), true);
  const result = await readMedia(req(guest), guest, 'photos', photo.id);
  assert.equal(result.headers.get('cache-control'), 'private, no-store');
  assert.deepEqual(Buffer.from(await result.arrayBuffer()), png);
  assert.equal((await readMedia(req(neighbor), neighbor, 'photos', photo.id)).status, 404);
  assert.equal((await readMedia(req(home), home, 'voice', photo.id)).status, 404);
  assert.equal((await deleteMedia(req(home), home, 'photos', photo.id)).status, 409);
  assert.equal((await deleteMedia(req(neighbor), neighbor, 'photos', photo.id)).status, 200);
  assert.equal((await readMedia(req(home), home, 'photos', photo.id)).status, 200);
  await action(child, 'leave');
  assert.equal((await readMedia(req(guest), guest, 'voice', audio.id)).status, 404);
  assert.equal((await deleteMedia(req(guest), guest, 'photos', photo.id)).status, 409);
  assert.equal((await uploadMedia(req(guest), home, 'photos','image/png',png)).status, 409);
  assert.equal((await uploadMedia(req(guest), guest, 'photos','image/png',png)).status, 409);
});

test('attachment, stale save, failed save, shared references and final unlink are atomic', async () => {
  const home = await resolveFamily(owner), neighbor = await resolveFamily(other);
  const photo = await upload(home), audio = await upload(home,'voice');
  const guestbook = [{voiceId:audio.id}];
  const state = { photos:[photo], story:{guestbook,photos:[{id:photo.id, comments:guestbook}]} };
  await assert.rejects(saveFamily(neighbor, state, 0), { code:'P1001' });
  await assert.rejects(saveFamily(home, {photos:[{...photo,url:photo.url+'0'}]}, 1), { code:'P1001' });
  await assert.rejects(saveFamily(home, {photos:[{id:audio.id,url:'/api/photos/'+audio.id}]}, 1), { code:'P1001' });
  assert.equal(await saveFamily(home,state,1), true);
  assert.equal(await saveFamily(home,{},1), false);
  assert.equal((await readMedia(req(home),home,'photos',photo.id)).status,200);
  assert.equal(await saveFamily(home,{story:{guestbook}},2),true);
  assert.equal((await readMedia(req(home),home,'photos',photo.id)).status,404);
  assert.equal((await readMedia(req(home),home,'voice',audio.id)).status,200);
  assert.equal(await saveFamily(home,{},3),true);
  assert.equal((await readMedia(req(home),home,'voice',audio.id)).status,404);
  assert.equal((await deleteMedia(req(home),home,'voice',audio.id)).status,200);
  await assert.rejects(saveFamily(home,state,4), {code:'P1001'});
  assert.equal((await (await readFamily(home)).json()).version,4);
});

test('sound playback supports byte ranges, rejected ranges and suffixes',async()=>{
  const home = await resolveFamily(owner), {id} = await upload(home,'voice');
  const play = range => readMedia(req(home,{range}),home,'voice',id);
  for(const [range,start,end] of [['bytes=0-1',0,2],['bytes=2-',2,voice.length],['bytes=-6',voice.length-6,voice.length]]) {
    const res = await play(range);
    assert.equal(res.status,206);
    assert.equal(res.headers.get('content-range'),'bytes '+start+'-'+(end-1)+'/'+voice.length);
    assert.deepEqual(Buffer.from(await res.arrayBuffer()),voice.subarray(start,end));
  }
  assert.equal((await play('bytes=10000-')).status,416);
  assert.equal((await deleteMedia(req(home),home,'voice',id)).status,200);
  assert.equal((await play('bytes=0-1')).status,404);
});

test('unfinished uploads are bounded independently of saved memories',async()=>{
  const home = await resolveFamily(owner);
  const p=await upload(home);
  for(let i=1;i<8;i++) await upload(home);
  assert.equal((await uploadMedia(req(home),home,'photos','image/png',png)).status,429);
  assert.equal(await saveFamily(home,{photos:[p]},1),true);
  await upload(home);
  assert.equal((await query('SELECT count(*)::int n FROM moajip.family_media'))[0].n,9);
});
