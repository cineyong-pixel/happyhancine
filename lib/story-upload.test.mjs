import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const source = await readFile(new URL('./story-upload.ts', import.meta.url), 'utf8');
const moduleText = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
}).outputText;
const { saveUpload, preparePhoto, directPhotoLimit } = await import('data:text/javascript;base64,' + Buffer.from(moduleText).toString('base64'));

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

test('Sites and files within the direct upload limit retain their bytes', async () => {
  const medium = new Blob([new Uint8Array(directPhotoLimit)]);
  const large = new Blob([medium, 'extra']);
  assert.equal(await preparePhoto(medium, true), medium);
  assert.equal(await preparePhoto(large, false), large);
});

test('photo compression keeps dimensions when a lower JPEG quality is enough', async t => {
  const previous = { Image: globalThis.Image, document: globalThis.document };
  t.after(() => {
    if (previous.Image) globalThis.Image = previous.Image;
    else delete globalThis.Image;
    if (previous.document) globalThis.document = previous.document;
    else delete globalThis.document;
  });
  const source = new File([new Uint8Array(5 * 1024 * 1024)], 'memory.jpg', { type: 'image/jpeg' });
  const dimensions = [];
  globalThis.Image = class { naturalWidth = 4032; naturalHeight = 3024; async decode() {} };
  globalThis.document = { createElement: () => ({
    getContext: () => ({ drawImage: () => {} }),
    toBlob(resolve, mime, quality) {
      dimensions.push([this.width, this.height, mime]);
      resolve(quality > .9 ? source : new Blob(['compressed jpeg'], { type: mime }));
    },
  }) };
  const result = await preparePhoto(source, true);
  assert.ok(result.size <= directPhotoLimit);
  assert.deepEqual(dimensions, [[4032, 3024, 'image/jpeg'], [4032, 3024, 'image/jpeg']]);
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
