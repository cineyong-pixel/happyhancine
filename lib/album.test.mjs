import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';

async function load(name) {
  const source = await readFile(new URL('./' + name + '.ts',import.meta.url),'utf8');
  const code = ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
  return import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
}
const {selectPhotos, allPhotos, filePhotos}=await load('album');
const {restoreViewer}=await load('viewer');
const members=[{id:'a',name:'아빠',role:'adult'},{id:'b',name:'첫째',role:'child'}];
const photos=[
  {id:'first', date:'2026-02-03', memberId:'a', caption:'우리의 겨울'},
  {id:'second',date:'2026-01-02', memberId:'a', caption:'새해'},
  {id:'older', date:'2026-01-01', memberId:'a', caption:'가족 여행'},
];
const notes=[
  {id:'first', favorite:true, album:'겨울 여행', members:['b'], comments:[{memberId:'b',text:'눈사람 만들기'}]},
  {id:'second', members:[], link:'task:1', album:'겨울 여행'},
];
const index = new Map(notes.map(n=>[n.id,n]));
const links=[{title:'방 청소',kind:'약속',value:'task:1'}];
function matches(filter) {
  return selectPhotos(photos, index, members, links, {...allPhotos,...filter}).filtered.map(p=>p.id);
}

test('all and named viewers survive reloads, absent and removed choices are distinct',()=>{
  assert.equal(restoreViewer(members,null),'b');
  assert.equal(restoreViewer(members,null,'a'),'a');
  assert.equal(restoreViewer(members,'all','b'),'all');
  assert.equal(restoreViewer([...members].reverse(),'a','b'),'a');
  assert.equal(restoreViewer(members,'deleted','a'),'all');
});

test('album filters combine tags, everyone, legacy uploaders, dates and favorites',()=>{
  assert.deepEqual(matches({member:'a'}),['second','older']);
  assert.deepEqual(matches({member:'b'}),['first','second']);
  assert.deepEqual(matches({member:'b',month:'2026-01'}),['second']);
  assert.deepEqual(matches({favorites:true}),['first']);
  assert.deepEqual(matches({album:'겨울 여행'}),['first','second']);
  const {albums,months,favorites}=selectPhotos(photos,index,members,links,allPhotos);
  assert.equal(albums.get('겨울 여행'),2);
  assert.deepEqual([...months.keys()],['2026-02','2026-01']);
  assert.equal(favorites,1);
});

test('photo search includes family, normalized captions, notes and linked promises',()=>{
  assert.deepEqual(matches({query:'첫째'}),['first','second']);
  assert.deepEqual(matches({query:'우리의겨울'.normalize('NFD')}),['first']);
  assert.deepEqual(matches({query:'눈사람'}),['first']);
  assert.deepEqual(matches({query:'방청소'}),['second']);
});

test('batch filing preserves previous data and supports removal without deleting memories',()=>{
  const filed=filePhotos(notes,['first','older','older'],' 캠핑 ');
  assert.equal(filed.length,3);
  assert.equal(notes[0].album,'겨울 여행');
  assert.deepEqual(filed[0],{...notes[0],album:'캠핑'});
  assert.deepEqual(filed[1],notes[1]);
  assert.deepEqual(filed[2],{id:'older',album:'캠핑'});
  const undone=filePhotos(filed,['first'],'');
  assert.deepEqual(undone[0],{...notes[0],album:undefined});
  assert.equal(undone[2].album,'캠핑');
});
