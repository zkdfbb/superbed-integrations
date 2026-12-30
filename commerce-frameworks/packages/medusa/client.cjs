'use strict';
const { createHmac, timingSafeEqual } = require('node:crypto');
const { basename } = require('node:path');
const endpoint = 'https://api.superbed.cc';
const validUUID = id=>typeof id==='string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id);
const mimeTypes = new Set(['image/jpeg','image/png','image/gif','image/webp','image/bmp','image/x-ms-bmp']);
const MAX_BYTES = 20*1024*1024;
function client(options = {}, fetchImpl = globalThis.fetch) {
  const { apiKey, folderId, maxBytes=MAX_BYTES, timeoutMs=30000, allowedOrigins=[] } = options;
  if (Object.hasOwn(options,'region') && options.region!=='international') throw Error('Medusa uses only api.superbed.cc. Configure a key issued for that API.');
  if (typeof apiKey !== 'string' || !apiKey.trim() || /[\r\n]/.test(apiKey)) throw Error('Superbed API key required');
  if (folderId != null && !validUUID(folderId)) throw Error('Invalid folderId');
  if (!Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>MAX_BYTES) throw Error('maxBytes must be within 1..20MiB');
  if (!Number.isSafeInteger(timeoutMs)||timeoutMs<1000||timeoutMs>120000) throw Error('Invalid timeoutMs');
  if (!Array.isArray(allowedOrigins)) throw Error('Invalid allowedOrigins');
  const hostAllowlist=allowedOrigins.map(value=>{
    const u=new URL(value);
    if (u.protocol!=='https:'||u.username||u.password||u.port||u.pathname!=='/'||u.search||u.hash) throw Error('Invalid allowedOrigins');
    return u.origin;
  });
  function validateURL(value) {
    if(typeof value!=='string'||value.length>2048||/[\x00-\x20\x7f\\]/.test(value)) throw Error('Invalid delivery URL');
    const u=new URL(value);
    if(u.protocol!=='https:'||u.username||u.password||u.hash||u.port||!/^\/i\/.+/.test(u.pathname)||
      !(hostAllowlist.includes(u.origin)||['superbed.cc','superbed.cn','imgdd.cc','imgdb.cn'].some(d=>u.hostname===d||u.hostname.endsWith('.'+d)))) throw Error('Unexpected Superbed delivery URL');
    return value;
  }
  async function request(path, body, type) {
    const response=await fetchImpl(endpoint+path,{method:'POST',headers:{'X-API-Key':apiKey,...(type?{'Content-Type':type}:{})},body,redirect:'error',signal:AbortSignal.timeout(timeoutMs)});
    if (!response.ok) { throw Error('Superbed request failed (HTTP '+response.status+')'); }
    try{return await response.json()}catch{throw Error('Invalid Superbed JSON response')}
  }
  async function upload({bytes, filename, mimeType}) {
    if (!mimeTypes.has(mimeType)) throw Error('Only public raster images are supported');
    if (!(bytes instanceof Uint8Array)||bytes.byteLength<1||bytes.byteLength>maxBytes) throw Error('Image missing or exceeds size limit');
    if(typeof filename!=='string'||!filename.trim()) throw Error('Missing filename');
    const name=basename(filename.replaceAll('\\','/')).replace(/[\x00-\x1f\x7f]/g,'');
    if(!name||name==='.'||name==='..'||name.length>250) throw Error('Invalid filename');
    const form=new FormData();
    form.append('files',new Blob([bytes],{type:mimeType}),name);
    if(folderId) form.append('folder_id',folderId);
    const r=await request('/api/v1/upload/',form);
    if(r?.success!==true||r.succeed!==1||r.failed!==0||r.total!==1||!Array.isArray(r.files)||r.files.length!==1||!validUUID(r.files[0].id)) throw Error('Superbed did not confirm exactly one image upload');
    const {id,url}=r.files[0];
    return {id:id.toLowerCase(),url:validateURL(url)};
  }
  async function trash(ids) {
    if(!Array.isArray(ids)||ids.length<1||ids.length>100||ids.some(x=>!validUUID(x))) throw Error('Invalid file IDs');
    const unique=[...new Set(ids.map(id=>id.toLowerCase()))];
    const r=await request('/api/v1/files/batch/delete',JSON.stringify({file_ids:unique}),'application/json');
    if(r?.trashed_count!==unique.length||r.failed_count!==0||!Array.isArray(r.results?.trashed)||r.results.trashed.length!==unique.length||!unique.every(x=>r.results.trashed.includes(x))) throw Error('Superbed did not confirm all requested files were moved to trash');
  }
  // Sign opaque provider keys. A dedicated stable per-integration secret prevents forged deletion IDs or read URLs.
  function signer(secret) {
    if(typeof secret!=='string'||secret.length<32) throw Error('A stable signingSecret of at least 32 characters is required');
    const sign = value => createHmac('sha256',secret).update('superbed:international:'+value).digest('base64url');
    const make = ({id,url})=>{
      if(!validUUID(id)) throw Error('Invalid ID');
      const body=Buffer.from(JSON.stringify({id,url:validateURL(url)})).toString('base64url');
      return 'sbd1.'+body+'.'+sign(body);
    };
    const verify = key=>{
      if(typeof key!=='string'||key.length>4096) throw Error('Invalid file key');
      const [type,body,mac,extra]=key.split('.');
      if(type!=='sbd1'||!body||!mac||extra!==undefined) throw Error('Invalid file key');
      const expected=Buffer.from(sign(body));const supplied=Buffer.from(mac);
      if(expected.length!==supplied.length||!timingSafeEqual(expected,supplied)) throw Error('Unrecognized Superbed file key');
      let value; try{value=JSON.parse(Buffer.from(body,'base64url').toString('utf8'));}catch{throw Error('Invalid file key');}
      if(!validUUID(value.id)) throw Error('Invalid file ID');
      return {id:value.id,url:validateURL(value.url)};
    };
    return {make,verify};
  }
  async function download(url) {
    const response=await fetchImpl(validateURL(url),{method:'GET',redirect:'error',signal:AbortSignal.timeout(timeoutMs)});
    if(!response.ok || !response.body) throw Error('Superbed download failed (HTTP '+response.status+')');
    const length=response.headers.get('Content-Length');
    if(length && Number(length)>maxBytes) { await response.body.cancel(); throw Error('Download exceeds size limit'); }
    const reader=response.body.getReader(); const chunks=[]; let total=0;
    try {
      while(true){const {done,value}=await reader.read(); if(done) break;
        total+=value.byteLength; if(total>maxBytes) {await reader.cancel();throw Error('Download exceeds size limit');}
        chunks.push(Buffer.from(value));}
    }finally{reader.releaseLock();}
    return Buffer.concat(chunks,total);
  }
  return {upload,trash,validateURL,signer,download,maxBytes,region:"international"};
}
module.exports={client,validUUID};
