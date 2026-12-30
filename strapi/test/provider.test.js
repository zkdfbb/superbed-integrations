'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { Readable } = require('node:stream');
const { init } = require('../index');
const ID = '7b6e230f-4c86-4ee5-aed8-882df7c21401';
const NEXT_ID = '7b6e230f-4c86-4ee5-aed8-882df7c21402';
const FOLDER = '7b6e230f-4c86-4ee5-aed8-882df7c21403';
const KEY = 'synthetic-unit-test-token';
const imageBytes = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==',
  'base64'
);
const config = (overrides = {}) => ({ apiKey: KEY, publicAssets: true, ...overrides });
const file = (overrides = {}) => ({ hash: 'test_image_a123', mime: 'image/png', buffer: imageBytes, sizeInBytes: imageBytes.length, ...overrides });
const url = (id) => `https://pic.superbed.example/i/${id}.png`;
const uploaded = (id = ID) => ({
  success: true, total: 1, succeed: 1, failed: 0, files: [{ id, url: url(id) }],
});
const trashed = (id = ID) => ({
  trashed_count: 1, failed_count: 0, results: { trashed: [id], failed: [], total: 1 },
});
const json = (body, status = 200) => new Response(JSON.stringify(body), {status, headers:{'Content-Type':'application/json'}});
const metadata = (id = ID, region = 'international') => ({superbedVersion:1, superbedRegion:region, superbedFileId:id});
function useFetch(t, fn) {
  const original = global.fetch;
  global.fetch = fn;
  t.after(() => { global.fetch = original; });
}

test('valid configuration; rejects private/unknown options, malformed key, region and folder', () => {
  assert.throws(() => init({ apiKey: KEY }), /publicAssets/);
  for (const option of [{private:true}, {baseURL:'https://example.org'}, {acl:'private'}]) {
    assert.throws(() => init(config(option)), /Unsupported provider option/);
  }
  assert.throws(() => init(config({ region: '__proto__' })), /region/);
  assert.throws(() => init(config({ apiKey: 'a\nb' })), /API key/);
  assert.throws(() => init(config({ folderId: 'abc' })), /folderId/);
  assert.throws(() => init(config({maxBytes:999999999})), /maxBytes/);
  assert.equal(init(config()).isPrivate(), false);
  const f = file();
  assert.equal(init(config()).getSignedUrl(f), f);
});

test('buffer upload sends exact native multipart bytes, header, and metadata', async (t) => {
  let requests = 0;
  useFetch(t, async (endpoint, options) => {
    requests++;
    assert.equal(endpoint, 'https://api.superbed.cc/api/v1/upload/');
    assert.equal(options.method, 'POST');
    assert.equal(options.redirect, 'error');
    assert.equal(options.headers['X-API-Key'], KEY);
    assert.ok(options.body instanceof FormData);
    const value = options.body.get('files');
    assert.deepEqual(Buffer.from(await value.arrayBuffer()), imageBytes);
    assert.equal(value.name, 'test_image_a123.png');
    assert.equal(value.type, 'image/png');
    assert.equal(options.body.get('folder_id'), FOLDER);
    assert.equal(options.body.get('token'), null);
    return json(uploaded());
  });
  const f = file({name:'ignored-local-file.png',ext:'.weird'});
  await init(config({folderId:FOLDER})).upload(f);
  assert.equal(requests, 1);
  assert.equal(f.url, url(ID));
  assert.deepEqual(f.provider_metadata, metadata());
});

test('stream upload and generated formats use China endpoint, distinct remote IDs', async (t) => {
  let requests = 0;
  useFetch(t, async (endpoint, options) => {
    assert.equal(endpoint, 'https://api.superbed.cn/api/v1/upload/');
    const value = options.body.get('files');
    assert.deepEqual(Buffer.from(await value.arrayBuffer()), imageBytes);
    return json(uploaded(requests++ ? NEXT_ID : ID));
  });
  const provider = init(config({region:'china'}));
  const a = file({stream:Readable.from([imageBytes.slice(0,5), imageBytes.slice(5)])});
  const b = file({hash:'thumbnail_test_image_a123',stream:Readable.from([imageBytes])});
  await Promise.all([provider.uploadStream(a), provider.uploadStream(b)]);
  assert.notEqual(a.provider_metadata.superbedFileId,b.provider_metadata.superbedFileId);
  assert.equal(a.provider_metadata.superbedRegion,'china');
});

test('rejects unsupported MIME, path traversal, per-file overrides, and unsupported storage path', async (t) => {
  useFetch(t, () => { throw new Error('network not expected'); });
  const provider = init(config());
  await assert.rejects(provider.upload(file({mime:'image/svg+xml'})), /Only JPEG/);
  await assert.rejects(provider.upload(file({hash:'../foo'})), /Invalid Strapi file hash/);
  await assert.rejects(provider.upload(file(), {folderId:FOLDER}), /Per-file/);
  await assert.rejects(provider.upload(file({path:'foo'})), /Per-file storage paths/);
});

test('checkFileSize preserves Strapi limit and enforces provider limit', () => {
  const p = init(config({maxBytes:100}));
  assert.throws(() => p.checkFileSize(file({sizeInBytes:101})), /size limit/);
  assert.throws(() => p.checkFileSize(file({sizeInBytes:51}),{sizeLimit:50}), /size limit/);
  assert.doesNotThrow(() => p.checkFileSize(file({sizeInBytes:50}),{sizeLimit:50}));
});

test('buffer limits enforce measured bytes even with false declared size', async (t) => {
  useFetch(t, () => { assert.fail('no PUT expected'); });
  const p = init(config({maxBytes:2}));
  await assert.rejects(p.upload(file({sizeInBytes:1})), /size limit/);
  await assert.rejects(p.upload(file({sizeInBytes:0,buffer:Buffer.alloc(0)})), /Empty/);
});

test('stream rejects oversized content, zero byte content and errors without network', async (t) => {
  useFetch(t, () => { assert.fail('no PUT expected'); });
  const p = init(config({maxBytes:2}));
  await assert.rejects(p.uploadStream(file({sizeInBytes:1,stream:Readable.from([Buffer.from([1,2]),Buffer.from([3])])})), /size limit/);
  await assert.rejects(p.uploadStream(file({sizeInBytes:0,stream:Readable.from([])})), /Empty/);
  const errStream = new Readable({read(){this.destroy(new Error('secret details of stream'));}});
  await assert.rejects(p.uploadStream(file({sizeInBytes:1,stream:errStream})), /Could not read image stream/);
});

test('HTTP errors and partial successes do not mutate the file or reflect upstream body', async (t) => {
  let requests = 0;
  useFetch(t, async () => requests++ ? json({...uploaded(),failed:1}) : json({secret:KEY},429));
  const p = init(config());
  const f = file();
  await assert.rejects(p.upload(f), {message:'Superbed: Request failed (HTTP 429)'});
  assert.equal(f.url,undefined);
  assert.equal(f.provider_metadata,undefined);
  await assert.rejects(p.upload(f), /not confirmed/);
  assert.equal(f.url,undefined);
});

test('invalid UUID and insecure URLs do not mutate file', async (t) => {
  const replies = [
    json({...uploaded(),files:[{id:'bad',url:url(ID)}]}),
    json({...uploaded(),files:[{id:ID,url:'http://invalid.example/a.png'}]}),
    json({...uploaded(),files:[{id:ID,url:'https://user:pw@invalid.example/a.png'}]}),
  ];
  useFetch(t, async () => replies.shift());
  const p = init(config());
  const f = file();
  await assert.rejects(p.upload(f), /file ID/);
  await assert.rejects(p.upload(f), /Invalid HTTPS/);
  await assert.rejects(p.upload(f), /Invalid HTTPS/);
  assert.equal(f.url,undefined);
});

test('invalid JSON and oversized JSON fail safely', async (t) => {
  let requests = 0;
  useFetch(t, async () => requests++ ? new Response('x'.repeat(1024*1024+1)) : new Response('not json'));
  const p = init(config());
  await assert.rejects(p.upload(file()), /Invalid JSON/);
  await assert.rejects(p.upload(file()), /Response body exceeded/);
});

test('delete uses recorded UUID and exact confirmed move to recycle bin', async(t) => {
  let calls = 0;
  useFetch(t, async (endpoint,options) => {
    calls++;
    assert.equal(endpoint,'https://api.superbed.cc/api/v1/files/batch/delete');
    assert.equal(options.headers['Content-Type'],'application/json');
    assert.equal(options.headers['X-API-Key'],KEY);
    assert.deepEqual(JSON.parse(options.body),{file_ids:[ID]});
    return json(trashed());
  });
  await init(config()).delete({provider_metadata:metadata(),url:'https://unrelated.example'});
  assert.equal(calls,1);
});

test('delete fails closed for missing or incompatible metadata', async(t) => {
  useFetch(t,()=>assert.fail('network not expected'));
  const provider=init(config());
  await assert.rejects(provider.delete({url:url(ID)}), /metadata/);
  await assert.rejects(provider.delete({provider_metadata:metadata(ID,'china')}), /metadata/);
});

test('delete failure, unexpected ID and malformed result are not silently accepted', async(t) => {
  const replies=[
    json({trashed_count:0,failed_count:1,results:{trashed:[],failed:[{file_id:ID,error:'Not found'}],total:1}}),
    json(trashed(NEXT_ID)),
    json({...trashed(),results:{trashed:[null],failed:[],total:1}}),
  ];
  useFetch(t,async()=>replies.shift());
  const p=init(config());
  for(let i=0;i<3;i++) await assert.rejects(p.delete({provider_metadata:metadata()}),/could not be confirmed/);
});

test('replace uploads new image, does not delete old ID, returns new metadata', async (t) => {
  const called = [];
  useFetch(t,async(endpoint)=>{called.push(endpoint);return json(uploaded(NEXT_ID));});
  const old={provider_metadata:metadata(),url:url(ID)};
  const replacement=file();
  await init(config()).replace(replacement,old);
  assert.deepEqual(called,['https://api.superbed.cc/api/v1/upload/']);
  assert.equal(old.url,url(ID));
  assert.equal(replacement.url,url(NEXT_ID));
  assert.deepEqual(replacement.provider_metadata,metadata(NEXT_ID));
});

test('failed replacement never removes previous asset; replacement URL remains unchanged', async (t) => {
  let calls=0;
  useFetch(t,async(endpoint)=>{calls++;assert.match(endpoint,/upload\/$/);return json({},500)});
  const old={provider_metadata:metadata(),url:url(ID)};
  const f=file({stream:Readable.from([imageBytes])});
  await assert.rejects(init(config()).replaceStream(f,old), /HTTP 500/);
  assert.equal(old.url,url(ID));
  assert.equal(f.url,undefined);
  assert.equal(calls,1);
});

test('limiter queues generated formats and bounds in-flight work', async(t) => {
  let active=0,peak=0,requests=0;
  useFetch(t,async()=>{active++;peak=Math.max(active,peak);await new Promise(r=>setTimeout(r,10));active--;requests++;return json(uploaded());});
  const p=init(config({maxConcurrent:2,maxQueued:5}));
  await Promise.all(Array.from({length:6},()=>p.upload(file())));
  assert.equal(peak,2);
  assert.equal(requests,6);
});

test('queue rejects when capacity is crossed',async(t)=>{
  useFetch(t,async()=>{await new Promise(r=>setTimeout(r,10));return json(uploaded());});
  const p=init(config({maxConcurrent:1,maxQueued:0}));
  const first=p.upload(file());
  await assert.rejects(p.upload(file()),/Too many concurrent/);
  await first;
});

test('timeouts cancel requests without leaking credentials or retrying',async(t)=>{
  let calls=0;
  useFetch(t,async(_endpoint,options)=>{
    calls++;
    return new Promise((_,reject)=>options.signal.addEventListener('abort',()=>reject(new Error(KEY)),{once:true}));
  });
  await assert.rejects(init(config({timeoutMs:100})).upload(file()),{message:'Superbed: Request timed out; upload outcome may be uncertain'});
  assert.equal(calls,1);
});

test('real multipart serialization interoperates with local HTTP server (no live key)',async(t)=>{
  const http=require('node:http');
  let server;
  t.after(()=>server?.close());
  server=http.createServer(async(req,res)=>{
    const bufs=[];for await(const b of req)bufs.push(b);
    assert.equal(req.headers['x-api-key'],KEY);
    const nativeRequest=new Request('http://localhost/upload',{method:'POST',headers:req.headers,body:Buffer.concat(bufs)});
    const parsed=await nativeRequest.formData();
    assert.equal(parsed.get('files').name,'test_image_a123.png');
    assert.deepEqual(Buffer.from(await parsed.get('files').arrayBuffer()),imageBytes);
    res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(uploaded()));
  });
  await new Promise((resolve,reject)=>{
    server.once('error',reject);server.listen(0,'127.0.0.1',resolve);
  });
  const nativeFetch=global.fetch;
  useFetch(t,async(endpoint,opts)=>{
    assert.equal(endpoint,'https://api.superbed.cc/api/v1/upload/');
    return nativeFetch(`http://127.0.0.1:${server.address().port}/upload`,opts);
  });
  const f=file();
  await init(config()).upload(f);
  assert.equal(f.url,url(ID));
});
