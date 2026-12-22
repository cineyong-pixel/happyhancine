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
for (const name of ['api-utils', 'account-family', 'family-media', 'server-storage']) {
  const source = await readFile(join(root, 'lib', name + '.ts'), 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText.replace(/['"]\.\/(account-db|api-utils|account-family|server-storage)['"]/g, "'./$1.mjs'");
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
const storageSQL = await readFile(join(root, 'supabase/migrations/202612220005_storage.sql'), 'utf8');
await db.exec(storageSQL);
await db.exec(storageSQL);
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
  delete process.env.MOAJIP_STORAGE_SECRET;
  delete process.env.MOAJIP_SUPABASE_URL;
  await query('DELETE FROM moajip.family_states');
  await query('DELETE FROM moajip.media_deletes');
  assert.equal(await saveFamily(await resolveFamily(owner), { name: '우리 가족' }, 0), true);
});

const { readMedia, uploadMedia, deleteMedia, flushMediaDeletes } = await load('family-media');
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

// Exercise the production REST adapter while only replacing its remote server.
function mockStorage(t) {
  process.env.MOAJIP_SUPABASE_URL = 'https://example.supabase.co';
  process.env.MOAJIP_STORAGE_SECRET = 'sb_secret_' + crypto.randomUUID();
  const state = { files: new Map(), public: false, beforePut: null, beforeGet: null, refuseDelete: false };
  state.fetch = t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url.origin, 'https://example.supabase.co');
    assert.equal(url.search, '');
    assert.equal(init.cache,'no-store');
    assert.equal(init.redirect,'error');
    assert.equal(init.headers.get('apikey'), process.env.MOAJIP_STORAGE_SECRET);
    assert.equal(init.headers.get('authorization'), null);
    if (url.pathname === '/storage/v1/bucket/moajip-family') {
      return Response.json({ id:'moajip-family', public:state.public });
    }
    if (init.method === 'POST') {
      assert.equal(init.headers.get('x-upsert'),'false');
      const key = url.pathname.split('/storage/v1/object/moajip-family/')[1];
      assert.equal(state.files.has(key), false);
      if (state.beforePut) await state.beforePut(key);
      state.files.set(key, Buffer.from(init.body));
      return Response.json({ Key:'moajip-family/' + key });
    }
    if (init.method === 'DELETE') {
      assert.equal(url.pathname,'/storage/v1/object/moajip-family');
      if (state.refuseDelete) return new Response(null, { status:503 });
      const { prefixes } = JSON.parse(init.body);
      for (const key of prefixes) state.files.delete(key);
      return Response.json([]);
    }
    const key = url.pathname.split('/storage/v1/object/authenticated/moajip-family/')[1];
    assert.ok(state.files.has(key));
    if (state.beforeGet) await state.beforeGet();
    return new Response(state.files.get(key));
  });
  return state;
}
async function retryQueue() {
  await query('UPDATE moajip.media_deletes SET retry_after=now()');
  await flushMediaDeletes();
}

test('Storage keeps legacy records accessible and serves household-only photos and voice in private mode', async t => {
  const home = await resolveFamily(owner), neighbor = await resolveFamily(other);
  const legacy = await upload(home);
  const {token} = await invite();
  await action(child,'join',{code:token});
  const guest = await resolveFamily(child);
  const store = mockStorage(t);
  const photo = await upload(home), audio = await upload(guest,'voice');
  assert.equal(store.files.size,2);
  assert.deepEqual(store.files.get(owner+'/photos/'+photo.id),png);
  assert.deepEqual(store.files.get(owner+'/voice/'+audio.id),voice);
  assert.deepEqual(Object.keys(photo).sort(), ['id','url']);
  const stored = await query('SELECT content,storage_bytes,storage_ready FROM moajip.family_media WHERE id=$1',[audio.id]);
  assert.deepEqual(stored,[{content:null,storage_bytes:voice.length,storage_ready:true}]);
  assert.equal(await saveFamily(guest,{photos:[photo,legacy],story:{guestbook:[{voiceId:audio.id}]}},1),true);
  const initial = store.fetch.mock.callCount();
  assert.equal((await readMedia(req(neighbor),neighbor,'photos',photo.id)).status,404);
  assert.equal((await deleteMedia(req(home),home,'photos',photo.id)).status,409);
  const bytes = await readMedia(req(guest),guest,'photos',legacy.id);
  assert.deepEqual(Buffer.from(await bytes.arrayBuffer()),png);
  assert.equal(store.fetch.mock.callCount(),initial);
  const image = await readMedia(req(guest),guest,'photos',photo.id);
  assert.equal(image.headers.get('cache-control'),'private, no-store');
  assert.deepEqual(Buffer.from(await image.arrayBuffer()),png);
  const stream = await readMedia(req(home,{range:'bytes=1-3'}),home,'voice',audio.id);
  assert.equal(stream.status,206);
  assert.deepEqual(Buffer.from(await stream.arrayBuffer()),voice.subarray(1,4));
  store.beforeGet = () => action(child,'leave');
  assert.equal((await readMedia(req(guest),guest,'photos',photo.id)).status,404);
  store.beforeGet = null;
  assert.equal((await readMedia(req(guest),guest,'photos',photo.id)).status,404);
  await assert.rejects(saveFamily(home,{photos:[{id:audio.id,url:'/api/photos/'+audio.id}]},2),{code:'P1001'});
  await flushMediaDeletes();
  assert.equal(store.files.size,2);
  assert.equal(await saveFamily(home,{photos:[legacy,photo]},2),true);
  await flushMediaDeletes();
  assert.equal(store.files.size,1);
  assert.deepEqual(store.files.get(owner+'/photos/'+photo.id),png);
  await query('DELETE FROM moajip.family_states WHERE user_id=$1',[owner]);
  await flushMediaDeletes();
  assert.equal(store.files.size,0);
});

test('unavailable or public bucket fails closed; no credential forwarding or silent fallback',async t=>{
  const home=await resolveFamily(owner), store=mockStorage(t);
  const post=()=>uploadMedia(req(home),home,'photos','image/png',png);
  const secret=process.env.MOAJIP_STORAGE_SECRET;
  delete process.env.MOAJIP_STORAGE_SECRET;
  assert.equal((await post()).status,503);
  process.env.MOAJIP_STORAGE_SECRET=secret;
  for (const origin of ['https://example.supabase.co.fake.local','https://bogus@example.supabase.co','http://example.supabase.co']) {
    process.env.MOAJIP_SUPABASE_URL=origin;
    assert.equal((await post()).status,503);
  }
  assert.equal(store.fetch.mock.callCount(),0);
  process.env.MOAJIP_SUPABASE_URL='https://example.supabase.co';
  store.public=true;
  assert.equal((await post()).status,503);
  assert.equal(store.files.size,0);
  assert.equal((await query('SELECT id FROM moajip.family_media')).length,0);
});

test('in-flight uploads cannot be read or linked; revoked invitation cancels write and queues deletion',async t=>{
  const home=await resolveFamily(owner), store=mockStorage(t);
  const {token}=await invite();
  await action(child,'join',{code:token});
  const guest=await resolveFamily(child);
  store.beforePut=async key=>{
    const id=key.split('/')[2];
    assert.equal((await readMedia(req(home),home,'photos',id)).status,404);
    await assert.rejects(saveFamily(home,{photos:[{id,url:'/api/photos/'+id}]},1),{code:'23514'});
    await action(child,'leave');
  };
  assert.equal((await uploadMedia(req(guest),guest,'photos','image/png',png)).status,409);
  assert.equal((await query('SELECT id FROM moajip.family_media')).length,0);
  assert.equal(store.files.size,1);
  await retryQueue();
  assert.equal(store.files.size,0);
});

test('abandoned upload and failed Storage deletes are eventually cleaned, without touching attached photos',async t=>{
  const home=await resolveFamily(owner), store=mockStorage(t);
  const linked=await upload(home), dropped=await upload(home);
  await saveFamily(home,{photos:[linked]},1);
  await db.exec("RESET ROLE; UPDATE moajip.family_media SET created_at=now()-interval '2 hours'; SET ROLE moajip_runtime");
  store.refuseDelete=true;
  await flushMediaDeletes();
  assert.equal(store.files.size,2);
  assert.equal((await readMedia(req(home),home,'photos',dropped.id)).status,404);
  assert.equal((await query('SELECT object_key FROM moajip.media_deletes')).length,1);
  store.refuseDelete=false;
  await retryQueue();
  assert.equal(store.files.size,1);
  assert.equal((await query('SELECT object_key FROM moajip.media_deletes')).length,0);
  const pending=await upload(home);
  assert.equal((await deleteMedia(req(home),home,'photos',pending.id)).status,200);
  assert.equal(store.files.size,1);
  assert.deepEqual(store.files.get(owner+'/photos/'+linked.id),png);
});

test('uploads reclaim abandoned slots on demand, including a concurrent pair', async t => {
  const home = await resolveFamily(owner), store = mockStorage(t);
  const kept = await upload(home);
  await saveFamily(home,{photos:[kept]},1);
  for(let i=0;i<8;i++) await upload(home);
  await db.exec("RESET ROLE; UPDATE moajip.family_media SET created_at=now()-interval '2 hours'; SET ROLE moajip_runtime");
  const first=await upload(home);
  const pair=await Promise.all([upload(home),upload(home)]);
  assert.equal(await saveFamily(home,{photos:[kept,first,...pair]},2),true);
  await flushMediaDeletes();
  assert.equal(store.files.size,4);
  for(const photo of [kept,first,...pair]) assert.deepEqual(store.files.get(owner+'/photos/'+photo.id),png);
});

test('Storage transmits only bytes within a typed view for both buffers and arrays', async t => {
  const home=await resolveFamily(owner), store=mockStorage(t);
  const pooled=Buffer.concat([Buffer.from('before'),png,Buffer.from('after')]);
  for(const bytes of [pooled.subarray(6,6+png.length),Uint8Array.from(png)]) {
    const photo=await upload(home,'photos',bytes);
    assert.deepEqual(store.files.get(owner+'/photos/'+photo.id),png);
  }
});
