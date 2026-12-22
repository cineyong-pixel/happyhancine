import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

async function moduleURL(name, dependencies = {}) {
  const source = await readFile(new URL(name + '.ts', import.meta.url), 'utf8');
  let text = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText;
  for (const [path, url] of Object.entries(dependencies)) text = text.replaceAll("'" + path + "'", "'" + url + "'");
  return 'data:text/javascript;base64,' + Buffer.from(text).toString('base64');
}
const { saveUpload, savePhotos, discardPhotos, preparePhoto, directPhotoLimit, maxPhotoInput } = await import(
  await moduleURL('./story-upload', { './api-utils': await moduleURL('./api-utils') })
);

const familyScope = 'alice:invitation';
const file = new Blob(['sample family attachment'], { type: 'audio/mp4' });
const upload = { id: 'v1', url: '/api/voice/v1' };
const stateResult = story => Response.json({ scope: familyScope, state: { photos: [], story } });

test('a failed save cleans up an unattached voice using the same family scope', async t => {
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    requests.push([url, options.method || 'GET', options.headers?.['x-moa-family']]);
    if (url === '/api/state') return stateResult({});
    if (options.method === 'DELETE') return Response.json({ deleted: true });
    assert.equal(options.body.get('file').type, 'audio/mp4');
    return Response.json(upload);
  });
  const pending = { current: null };
  const result = await saveUpload('voice', file, pending, { familyScope }, async () => false);
  assert.equal(result, null);
  assert.equal(pending.current, null);
  assert.deepEqual(requests, [
    ['/api/voice', 'POST', familyScope], ['/api/state', 'GET', undefined], ['/api/voice/v1', 'DELETE', familyScope],
  ]);
});

test('a lost response is reconciled before retrying and never removes live voice attachments', async t => {
  for (const story of [{ guestbook: [{ voiceId: 'v1' }] }, { photos: [{ comments: [{ voiceId: 'v1' }] }] }]) {
    const pending = { current: null };
    let reads = 0, synced = false;
    const connection = { familyScope, onSync: async () => { synced = true; } };
    const network = t.mock.method(globalThis, 'fetch', async (url, options) => {
      if (options.method === 'POST') return Response.json(upload);
      assert.equal(url, '/api/state');
      if (++reads === 1) throw Error('offline');
      return stateResult(story);
    });
    const send = () => saveUpload('voice', file, pending, connection, async () => false);
    await assert.rejects(send(), /offline/);
    assert.deepEqual(pending.current, upload);
    assert.deepEqual(await send(), upload);
    assert.equal(network.mock.callCount(), 3);
    assert.equal(synced, true);
    assert.equal(pending.current, null);
    network.mock.restore();
  }
});

test('changed household, unauthenticated state and missing state are never evidence for deletion', async t => {
  const photo = { id: 'p1', url: '/api/photos/p1' };
  const results = [Response.json({ scope: 'bob', state: { photos: [] } }), new Response(null, { status: 401 }),
    Response.json({ scope: familyScope, state: null }), Response.json({ scope: familyScope, state: { photos: [photo] } })];
  const network = t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (options.method === 'POST') return Response.json(photo);
    assert.equal(url, '/api/state');
    return results.shift();
  });
  const pending = { current: null };
  const send = () => saveUpload('photos', file, pending, { familyScope }, async () => false);
  for (let n = 0; n < 3; n++) await assert.rejects(send());
  assert.deepEqual(await send(), photo);
  assert.equal(network.mock.callCount(), 5);
});

test('rejects upload responses with mismatched IDs before updating family state', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ ...upload, url: '/api/voice/other' }));
  const attach = t.mock.fn(async () => true);
  await assert.rejects(saveUpload('voice', file, { current: null }, { familyScope }, attach));
  assert.equal(attach.mock.callCount(), 0);
});

const MiB = 1024 * 1024;
const jpegHeader = Buffer.from('ffd8ffe0','hex');
const jpeg = (size, type='image/jpeg') => new File([jpegHeader,new Uint8Array(size-jpegHeader.length)],'memory.jpg',{type});
const heic = new File([Buffer.from('000000186674797068656963000000006d696631','hex')],'phone.heic',{type:'image/heic'});

// Native codecs and scaling use browser APIs. Keep these tests deterministic
// and assert their inputs/outputs without reading anyone's camera roll.
function mockBrowser(t, { width=4032, height=3024, decode=true, encode, resize } = {}) {
  const keys = ['Image','document','createImageBitmap'];
  const previous = Object.getOwnPropertyDescriptors(globalThis);
  t.after(() => {
    for (const key of keys) {
      if (previous[key]) Object.defineProperty(globalThis,key,previous[key]);
      else delete globalThis[key];
    }
  });
  const frames = [], sources = [];
  globalThis.Image = class {
    naturalWidth = width;
    naturalHeight = height;
    set src(value) { if(value)queueMicrotask(() => decode ? this.onload() : this.onerror()); }
  };
  if (resize) globalThis.createImageBitmap = resize;
  globalThis.document = { createElement: () => ({
    getContext: () => ({ drawImage: source => sources.push(source) }),
    toBlob(resolve, mime, quality) {
      frames.push([this.width, this.height, mime]);
      resolve(encode ? encode(mime,quality) : new Blob(['encoded'],{type:mime}));
    },
  }) };
  return { frames, sources };
}

test('Sites and files within the direct upload limit retain their bytes', async () => {
  const medium = jpeg(directPhotoLimit);
  const large = jpeg(5 * MiB);
  assert.equal(await preparePhoto(medium, true), medium);
  assert.equal(await preparePhoto(large, false), large);
});

test('missing and incorrect mobile MIME types use file headers', async () => {
  const png = Buffer.from('89504e470d0a1a0a','hex');
  for (const [head,type] of [[jpegHeader,'image/jpeg'],[png,'image/png'],[Buffer.from('RIFFxxxxWEBP'),'image/webp']]) {
    const result = await preparePhoto(new File([head],'1234',{type:'application/octet-stream'}),true);
    assert.equal(result.type,type);
    assert.deepEqual(Buffer.from(await result.arrayBuffer()),head);
  }
  assert.equal((await preparePhoto(jpeg(50,''),true)).type,'image/jpeg');
  await assert.rejects(preparePhoto(new File(['broken'],'false.png',{type:'image/png'})),/JPG/);
  await assert.rejects(preparePhoto(new File([],'empty.jpg')),/빈 파일/);
  await assert.rejects(preparePhoto({size:maxPhotoInput+1}),/30MB/);
});

test('photo compression keeps dimensions when a lower JPEG quality is enough', async t => {
  const source = jpeg(5 * MiB);
  const { frames } = mockBrowser(t,{encode:(mime,quality)=>quality > .9 ? source : new Blob(['compressed jpeg'],{type:mime})});
  const result = await preparePhoto(source,true);
  assert.ok(result.size <= directPhotoLimit);
  assert.deepEqual(frames, [[4032, 3024, 'image/jpeg'], [4032, 3024, 'image/jpeg']]);
});

test('large camera shots are resized before upload, preserving portrait orientation', async t => {
  let closed = false;
  const bitmap = {close(){closed=true}};
  const requests = [];
  const {frames,sources} = mockBrowser(t,{width:6048,height:8064,resize:async (source,opts)=>{
    requests.push(opts); return bitmap;
  }});
  const prepared = await preparePhoto(jpeg(8 * MiB),true);
  assert.deepEqual(requests,[{resizeWidth:3464,resizeHeight:4619,resizeQuality:'high'}]);
  assert.deepEqual(frames,[[3464,4619,'image/jpeg']]);
  assert.strictEqual(sources[0],bitmap);
  assert.equal(closed,true);
  assert.equal(prepared.type,'image/jpeg');
  assert.ok(prepared.size<=directPhotoLimit);
  const pending = {current:null};
  const saved = {id:'test',url:'/api/photos/test'};
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    assert.equal(url,'/api/photos');
    assert.equal(options.headers['x-moa-family'],familyScope);
    assert.equal(await options.body.get('file').text(),'encoded');
    return Response.json(saved,{status:201});
  });
  assert.deepEqual(await saveUpload('photos',prepared,pending,{familyScope},async ()=>true),saved);
});

test('a missing bitmap resizer falls back to native canvas, including on Sites',async t=>{
  const {frames,sources} = mockBrowser(t,{width:9000,height:6000,resize:async()=>{throw Error()}});
  const result = await preparePhoto(jpeg(6 * MiB),false);
  assert.ok(result.size<=5 * MiB);
  assert.ok(sources[0] instanceof Image);
  assert.equal(frames[0][2],'image/jpeg');
});

test('HEIC is converted to JPEG even when smaller than the server limit',async t=>{
  const {frames}=mockBrowser(t);
  const output = await preparePhoto(heic,true);
  assert.deepEqual(frames,[[4032,3024,'image/jpeg']]);
  assert.equal(output.type,'image/jpeg');
});

test('an unsupported HEIC codec gives an actionable error',async t=>{
  mockBrowser(t,{decode:false});
  await assert.rejects(preparePhoto(heic,true),/HEIC.*JPG/);
});

test('an oversized proxy response gives size guidance and never attaches the photo',async t=>{
  t.mock.method(globalThis,'fetch',async()=>new Response('Payload Too Large',{status:413}));
  const update=t.mock.fn(async()=>true);
  await assert.rejects(saveUpload('photos',jpeg(20),{current:null},{familyScope},update),/용량/);
  assert.equal(update.mock.callCount(),0);
});

test('successful Sites upload only needs one request and the existing file field', async t => {
  const photo = { id: 'first', url: '/api/photos/first' };
  const image = new File(['some image'], 'image.png', { type: 'image/png' });
  const network = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, '/api/photos');
    assert.equal(options.method, 'POST');
    assert.equal(options.headers, undefined);
    assert.equal(options.body.get('file').type, image.type);
    assert.equal(await options.body.get('file').text(), await image.text());
    return Response.json(photo, { status: 201 });
  });
  const pending = { current: null };
  assert.deepEqual(await saveUpload('photos', image, pending, {}, async () => true), photo);
  assert.equal(pending.current, null);
  assert.equal(network.mock.callCount(), 1);
});

test('album copies fit 2048 pixels, preserve portrait orientation and do not grow smaller files', async t => {
  const previews=[];
  const album = { onPreview: url=>previews.push(url) };
  const {frames} = mockBrowser(t,{width:3024,height:4032});
  const jpegInput = jpeg(3*MiB);
  const fast = await preparePhoto(jpegInput, true, album);
  assert.deepEqual(frames,[[1536,2048,'image/jpeg']]);
  assert.ok(fast.size < jpegInput.size);
  assert.equal(previews.length,1);
  assert.match(previews[0],/^blob:/);
  const small = jpeg(256*1024);
  assert.equal(await preparePhoto(small, true, album),small);
  assert.equal(frames.length,1);
  const pngInput = new File([Buffer.from('89504e470d0a1a0a','hex'),new Uint8Array(2*MiB)],'transparent.png',{type:'image/png'});
  const png = await preparePhoto(pngInput, true, album);
  assert.equal(png.type,'image/webp');
  assert.deepEqual(frames.at(-1),[1536,2048,'image/webp']);
});

test('a browser without an encoder can send an otherwise supported unmodified camera file', async t => {
  const input=jpeg(MiB);
  mockBrowser(t,{encode:()=>null});
  assert.equal(await preparePhoto(input,true,{onPreview(){}}),input);
});

const batchFiles = Array.from({length:4},(_,i)=>new Blob([String(i)],{type:'image/jpeg'}));
const uploaded = id=>({id,url:'/api/photos/'+id});
const picker = ()=>({ uploaded:new Map() });

test('a set of four photos uploads at most two at once and attaches in order in a single save',async t=>{
  const batch=picker(), sequence=[];
  let active=0, highWater=0;
  const network=t.mock.method(globalThis,'fetch',async(url,init)=>{
    assert.equal(url,'/api/photos');
    assert.equal(init.headers['x-moa-family'],familyScope);
    assert.equal(init.method,'POST');
    highWater=Math.max(highWater,++active);
    const id=await init.body.get('file').text();
    active--;
    return Response.json(uploaded(id));
  });
  const expected=['3','1','0','2'].map(uploaded);
  const files=[3,1,0,2].map(i=>batchFiles[i]);
  const attach=t.mock.fn(async items=>{assert.deepEqual(items,expected);return true});
  const result=await savePhotos(files,batch,{familyScope},attach,n=>sequence.push(n));
  assert.deepEqual(result, expected);
  assert.equal(highWater,2);
  assert.equal(network.mock.callCount(),4);
  assert.equal(attach.mock.callCount(),1);
  assert.equal(batch.uploaded.size,0);
  assert.deepEqual(sequence,[0,1,2,3,4]);
  await assert.rejects(savePhotos([...files,file],batch,{familyScope},attach,()=>{}), /4장/);
  assert.equal(network.mock.callCount(),4);
});

test('partial batch retry reuses the successful files, even if the selected cover changes',async t=>{
  const batch=picker(), ids=[];
  let failed=false;
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    assert.equal(url,'/api/photos');
    const id=await init.body.get('file').text();
    ids.push(id);
    if(!failed&&id==='1'){failed=true;throw Error('offline')}
    return Response.json(uploaded(id));
  });
  const attach=t.mock.fn(async()=>true);
  const run=files=>savePhotos(files,batch,{familyScope},attach,()=>{});
  await assert.rejects(run(batchFiles), /offline/);
  assert.equal(attach.mock.callCount(),0);
  assert.equal(batch.uploaded.size,1);
  assert.deepEqual(await run([...batchFiles].reverse()),['3','2','1','0'].map(uploaded));
  assert.equal(attach.mock.callCount(),1);
  assert.deepEqual(ids.sort(), ['0','1','1','2','3']);
});

test('an ambiguous batch commit is reconciled without deleting live photos or retrying an upload',async t=>{
  const batch=picker(), photos=['0','1'].map(uploaded);
  const responses=[new Response(null,{status:503}),Response.json({scope:'another',state:{photos:[]}}),
    Response.json({scope:familyScope,state:{photos}})];
  const network=t.mock.method(globalThis,'fetch',async(url,init)=>{
    if(url==='/api/state')return responses.shift();
    assert.equal(init.method,'POST');
    return Response.json(uploaded(await init.body.get('file').text()));
  });
  const attach=t.mock.fn(async()=>false), onSync=t.mock.fn(async()=>{});
  const run=()=>savePhotos(batchFiles.slice(0,2),batch,{familyScope,onSync},attach,()=>{});
  await assert.rejects(run());
  assert.equal(batch.checking,true);
  await discardPhotos(batch,familyScope);
  await assert.rejects(run(),/우리집/);
  assert.deepEqual(await run(),photos);
  assert.equal(batch.uploaded.size,0);
  assert.equal(network.mock.callCount(),5);
  assert.equal(attach.mock.callCount(),1);
  assert.equal(onSync.mock.callCount(),1);
});

test('failed household update cleans up only verified unattached photos',async t=>{
  const removed=[];
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    if(url==='/api/state')return stateResult({});
    if(init.method==='POST')return Response.json(uploaded(await init.body.get('file').text()));
    assert.equal(init.headers['x-moa-family'],familyScope);
    removed.push(url);
    return Response.json({deleted:true});
  });
  const batch=picker();
  assert.equal(await savePhotos(batchFiles.slice(0,2),batch,{familyScope},async()=>false,()=>{}),null);
  assert.deepEqual(removed.sort(),['/api/photos/0','/api/photos/1']);
  assert.equal(batch.uploaded.size,0);
});
