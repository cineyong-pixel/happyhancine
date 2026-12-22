import {test, after, beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {resolve, join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {mkdir, mkdtemp, readFile, writeFile, rm, readdir} from 'node:fs/promises';
import ts from 'typescript';

// Exercise the deployed route logic, replacing only the platform bindings.
const root=resolve(new URL('..',import.meta.url).pathname);
const runtime=join(root,'.sites-runtime');
await mkdir(runtime,{recursive:true});
const temp=await mkdtemp(join(runtime,'family-link-tests-'));
const db=new DatabaseSync(':memory:');
after(async()=>{db.close();await rm(temp,{recursive:true,force:true})});
for(const file of (await readdir(join(root,'drizzle'))).filter(f=>f.endsWith('.sql')).sort()){
 db.exec(await readFile(join(root,'drizzle',file),'utf-8'));
}
await writeFile(join(temp,'package.json'),'{"type":"module"}');
await writeFile(join(temp,'platform.js'),`
export const env={};
let account='';
export const switchAccount=(value)=>{account=value};
export async function headers(){
 return new Headers(account?{'oai-authenticated-user-id':account,'oai-authenticated-user-email':account+'@example.test'}:{});
}
export function redirect(){ throw new Error("unexpected redirect") }
`);
const files={
  'api-utils':'lib/api-utils','story-schema':'lib/story-schema',validation:'lib/validation',data:'lib/data',
  auth:'app/chatgpt-auth', share:'app/api/family-link/route', state:'app/api/state/route',
  photo:'app/api/photos/[id]/route', upload:'app/api/photos/route',
};
for(const [name,source] of Object.entries(files)){
 const input=await readFile(join(root,source+'.ts'),'utf8');
 const compiled=ts.transpileModule(input,{compilerOptions:{module:ts.ModuleKind.ES2022,target:ts.ScriptTarget.ES2022}}).outputText
  .replace(/['"](?:cloudflare:workers|next\/headers|next\/navigation)['"]/g,"'./platform.js'")
  .replace(/['"](?:\.\.\/)+chatgpt-auth['"]/g,"'./auth.js'")
  .replace(/['"](?:@\/lib\/|\.\/)(data|validation|api-utils|story-schema)['"]/g,"'./$1.js'");
 await writeFile(join(temp,name+'.js'),compiled);
}
const load=name=>import(pathToFileURL(join(temp,name+'.js')));
const {env,switchAccount:as}=await load('platform');
const {getFamilyUser}=await load('auth');
const {makeEmptyState}=await load('data');
const {ownerPrefix}=await load('api-utils');
const route=await load('share'),store=await load('state'),photo=await load('photo'),upload=await load('upload');
const bucket=new Map();
env.BUCKET={
 async put(k,body,m){bucket.set(k,{body,...m})},
 async get(k){return bucket.get(k)},
 async delete(k){bucket.delete(k)},
};
env.DB={
 prepare(sql){
  const stm=db.prepare(sql);
  return {bind(...params){return {
   async first(){return stm.get(...params)??null},
   async run(){const r=stm.run(...params);return {success:true,meta:{changes:Number(r.changes)}}},
   async all(){return {results:stm.all(...params)}},
  }}};
 },
};
const origin='https://example.test';
const req=(path,payload,method='POST',headers={})=>new Request(origin+path,{method,
 headers:{'content-type':'application/json',origin,...headers},body:JSON.stringify(payload)});
const action=(action,params={},headers={})=>route.POST(req('/api/family-link',{action,...params},'POST',headers));
const read=async()=>await (await store.GET()).json();
const put=(name,version,scope='')=>store.PUT(req('/api/state',{state:makeEmptyState(name),version},'PUT',{'x-moa-family':scope}));
async function call(verb,params={}){
 const r=await action(verb,params);
 const body=await r.json();
 assert.equal(r.status,200,JSON.stringify(body));
 return body;
}
async function invite(person='parent',label='아빠'){
 as(person);
 const {token,links}=await call('invite',{label});
 assert.match(token,/^[a-f0-9]{32}$/);
 const row=links.find(l=>l.label===label && !l.connected);
 assert.ok(row);
 return {token,id:row.id};
}
async function joinAs(person,token){
 as(person);await call('join',{code:token});
 return await getFamilyUser();
}
beforeEach(async()=>{
 db.exec('DELETE FROM family_invitations; DELETE FROM family_states;');bucket.clear();
 as('parent');assert.equal((await put('친구네',0)).status,200);
 as('child');assert.equal((await put('내 기록',0)).status,200);
 as('');
});

test('new invitations need a signed-in owner, a family and a valid origin',async()=>{
 assert.equal(await getFamilyUser(),null);
 assert.equal((await action('list')).status,401);
 assert.equal((await store.GET()).status,401);
 as('newcomer');
 assert.equal((await action('invite',{label:'초대'})).status,409);
 as('parent');
 assert.equal((await action('invite',{label:'상대'}, {origin:'https://other.example.test'})).status,403);
 assert.equal((await action('invite',{label:'   '})).status,400);
 assert.equal((await action('join',{code:'x'})).status,400);
 assert.equal((await action('invalid')).status,400);
 assert.deepEqual((await call('list')).links,[]);
});

test('single-use codes, guest limitations, labels and expiry',async()=>{
 const {token,id}=await invite();
 const digest=db.prepare('SELECT digest FROM family_invitations WHERE id=?').get(id).digest;
 assert.notEqual(token,digest);
 assert.equal(digest,await ownerPrefix(token));
 const listed=await call('list');
 assert.equal(JSON.stringify(listed).includes(token),false);
 assert.equal(JSON.stringify(listed).includes(digest),false);
 assert.equal((await action('join',{code:token})).status,409);
 const auth=await joinAs('child',token.toUpperCase());
 assert.equal(auth.scope,id);assert.equal(auth.userId,'parent');
 assert.equal((await call('list')).joined,true);
 assert.equal((await action('invite',{label:'재초대'})).status,409);
 as('other');
 assert.equal((await action('join',{code:token})).status,409);
 assert.equal((await getFamilyUser()).userId,'other');
 as('parent');
 assert.equal((await call('list')).links[0].connected,1);
 const expired=await invite('parent','기간 만료');
 db.prepare('UPDATE family_invitations SET expires=0').run();
 as('other');assert.equal((await action('join',{code:expired.token})).status,409);
 as('child');assert.equal((await getFamilyUser()).scope,id);
 as('parent');assert.deepEqual((await call('list')).links.map(i=>i.id),[id]);
});

test('shared family uses current scope and rejects a stale tab, version race or foreign revocation',async()=>{
 const {token,id}=await invite();
 await joinAs('child',token);
 const family=await read();
 assert.equal(family.state.family.name,'친구네');
 assert.equal(family.scope,id);assert.equal(family.version,1);
 assert.equal((await put('이전 개인 탭',1)).status,409);
 assert.equal((await put('다른 공유',1,'bad-scope')).status,409);
 assert.equal((await put('함께 쓴 기록',1,id)).status,200);
 assert.equal((await put('동시 변경',1,id)).status,409);
 as('other');await call('remove',{id});
 as('child');assert.equal((await read()).scope,id);
 as('parent');
 assert.equal((await read()).state.family.name,'함께 쓴 기록');
 await call('remove',{id});
 as('child');
 assert.equal((await getFamilyUser()).userId,'child');
 assert.equal((await put('예전 공유 탭',1,id)).status,409);
 const previous=await read();
 assert.equal(previous.state.family.name,'내 기록');assert.equal(previous.version,1);
 assert.equal((await action('join',{code:token})).status,409);
});

test('leaving and rejoining grant fresh scope even for the same family',async()=>{
 const old=await invite();await joinAs('child',old.token);
 await call('leave');
 assert.equal((await read()).state.family.name,'내 기록');
 assert.equal((await action('join',{code:old.token})).status,409);
 const fresh=await invite();await joinAs('child',fresh.token);
 assert.notEqual(old.id,fresh.id);
 assert.equal((await put('다시 참여 전',1,old.id)).status,409);
 assert.equal((await put('다시 참여 후',1,fresh.id)).status,200);
 as('parent');assert.equal((await read()).state.family.name,'다시 참여 후');
});

test('a family photo follows the shared account and access ends when leaving',async()=>{
 const {token}=await invite();
 const form=new FormData();
 form.set('file',new File([new Uint8Array([255,216,255,224,0,1])],'demo.jpg',{type:'image/jpeg'}));
 const result=await upload.POST(new Request(origin+'/api/photos',{method:'POST',headers:{origin},body:form}));
 assert.equal(result.status,201);
 const {id,url}=await result.json();
 const get=()=>photo.GET(new Request(origin+url),{params:Promise.resolve({id})});
 as('child');assert.equal((await get()).status,404);
 await joinAs('child',token);
 const shared=await get();assert.equal(shared.status,200);
 assert.match(shared.headers.get('cache-control'),/private/);
 await call('leave');
 assert.equal((await get()).status,404);
 as('parent');assert.equal((await get()).status,200);
});

test('link preview is private, repeatable, and stops working when revoked or expired', async () => {
  as('parent');
  const started = Date.now();
  const { token, invitationId, expires, links } = await call('invite', { label: '비공개 이름' });
  assert.equal(links[0].id, invitationId);
  assert.equal(links[0].expires, expires);
  assert.ok(expires >= started + 900000 && expires <= Date.now() + 900000);
  const values = { code: token };
  assert.equal((await (await action('preview', values)).json()).code, 'OWN_INVITE');
  as('');
  assert.equal((await action('preview', values)).status, 401);
  as('child');
  assert.equal((await action('preview', { code: 'not-a-link' })).status, 400);
  assert.equal((await action('preview', values, { origin: 'https://other.example.test' })).status, 403);
  for (const method of ['preview', 'join']) {
    const response = await action(method, { ...values, expectedUserId: 'other' });
    assert.equal(response.status, 409);
    assert.equal((await response.json()).code, 'ACCOUNT_CHANGED');
  }
  for (let i = 0; i < 2; i++) {
    const response = await action('preview', { ...values, expectedUserId: 'child' });
    assert.match(response.headers.get('cache-control'), /no-store/);
    assert.deepEqual(await response.json(), { familyName: '친구네', expires });
  }
  assert.equal((await getFamilyUser()).userId, 'child');
  as('parent');
  await call('remove', { id: invitationId });
  as('child');
  assert.equal((await action('preview', values)).status, 409);
  assert.equal((await action('join', values)).status, 409);
  const expired = await invite();
  db.prepare('UPDATE family_invitations SET expires=0 WHERE id=?').run(expired.id);
  as('child');
  assert.equal((await action('preview', { code: expired.token })).status, 409);
});

test('only one person can join after multiple previews', async () => {
  const { token } = await invite();
  const attempt = person => {
    as(person);
    return action('join', { code: token, expectedUserId: person });
  };
  for (const person of ['child','other']) {
    as(person);
    await call('preview', { code: token });
  }
  const responses = await Promise.all([attempt('child'), attempt('other')]);
  assert.deepEqual(responses.map(r => r.status).sort(), [200, 409]);
  const guest = db.prepare('SELECT guest FROM family_invitations WHERE guest IS NOT NULL').get().guest;
  as(guest);
  assert.equal((await (await action('preview', { code: token })).json()).code, 'ALREADY_JOINED');
  as('newcomer');
  assert.equal((await (await action('preview', { code: token })).json()).code, 'INVITE_UNAVAILABLE');
});
