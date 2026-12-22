import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import ts from 'typescript';

const source=await readFile(new URL('./invite-link.ts',import.meta.url),'utf8');
const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {invitationHref,readInvitation,invitationRequest}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const origin='https://moa.example';
test('a link retains all token bytes, with no secrets in request path or query',()=>{
  for(let i=0;i<60;i++){
    const token=randomBytes(16).toString('hex');
    const href=invitationHref(origin,token);
    const url=new URL(href);
    assert.equal(url.pathname+url.search,'/?join=1');
    assert.match(url.hash,/^#[A-Za-z0-9_-]{22}$/);
    assert.equal(readInvitation(href,origin),token);
    assert.equal(readInvitation(token.toUpperCase(),origin),token);
  }
});
test('broken, cross-origin and unrelated URLs cannot be redeemed',()=>{
  const link=invitationHref(origin,randomBytes(16).toString('hex'));
  for(const bad of [origin+'/?join=1',link.replace('moa.','other.'),link+'x',link.slice(0,-2),link.replace('join=1','join=2'),link.replace('/?','/other?'),'abcd','javascript:alert(1)']){
    assert.equal(readInvitation(bad,origin),'');
  }
});
test('preview never joins implicitly and requests go only to the family API',async t=>{
  const token=randomBytes(16).toString('hex');
  const fetcher=t.mock.method(globalThis,'fetch',async(url,init)=>{
    assert.equal(url,'/api/family-link');
    assert.equal(init.method,'POST');
    assert.equal(init.cache,'no-store');
    assert.deepEqual(JSON.parse(init.body),{action:'preview',code:token,expectedUserId:'owner'});
    return Response.json({familyName:'테스트 가족',expires:12345});
  });
  assert.equal((await invitationRequest('preview',{code:token,expectedUserId:'owner'})).familyName,'테스트 가족');
  assert.equal(fetcher.mock.callCount(),1);
});
