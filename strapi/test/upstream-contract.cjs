'use strict';

// Optional compatibility test against the actual compiled service inside an
// installed/extracted @strapi/upload@5.68.0 npm package. The surrounding app,
// database, image-derivative generation, and remote API are mocked; this is
// a narrow contract test, not a full Strapi server integration.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { Readable } = require('node:stream');
const { init } = require('../index');

const servicePath = process.argv[2];
if (!servicePath) {
  throw new Error('Pass the compiled @strapi/upload 5.68.0 dist/server/services/provider.js path');
}

async function run() {
  // @strapi/utils is only used for a buffer fallback, not supported here.
  // If Strapi were to invoke the fallback, fail the test rather than emulating it.
  const upstream = { exports: {} };
  vm.runInNewContext(fs.readFileSync(servicePath, 'utf8'), {
    module: upstream,
    require(id) {
      assert.equal(id, '@strapi/utils');
      return {file:{streamToBuffer() { assert.fail('Unexpected buffer fallback'); }}};
    },
  }, {filename: servicePath});

  const ID = 'f669caba-a287-4b78-83df-f8159c03fdf0';
  const REPLACEMENT = 'f669caba-a287-4b78-83df-f8159c03fdf1';
  const provider = init({apiKey:'synthetic-fixture-key',publicAssets:true});
  const service = upstream.exports({strapi:{
    config:{get(key) {assert.equal(key,'plugin::upload');return{sizeLimit:1024};}},
    plugin(name){assert.equal(name,'upload');return{provider};},
  }});
  let calls=0;
  const savedFetch=global.fetch;
  global.fetch=async(endpoint,options)=>{
    assert.equal(endpoint,'https://api.superbed.cc/api/v1/upload/');
    assert.equal(options.headers['X-API-Key'],'synthetic-fixture-key');
    assert.equal(options.body.get('files').name,'strapi_hash.png');
    assert.equal(options.redirect,'error');
    const id=calls++===0?ID:REPLACEMENT;
    return new Response(JSON.stringify({success:true, total:1,succeed:1, failed:0,files:[{id,url:'https://images.example/'+id+'.png'}]}));
  };
  try {
    const mk=()=>({mime:'image/png',hash:'strapi_hash',size:0.005,sizeInBytes:5,getStream:()=>Readable.from([Buffer.from('bytes')]),filepath:'/unused'});
    const original=mk();
    await service.checkFileSize(original);
    await service.upload(original);
    assert.equal(original.provider_metadata.superbedFileId, ID);
    assert.equal(original.stream, undefined);
    assert.equal(original.filepath, undefined);
    const replacement=mk();
    await service.checkFileSize(replacement);
    await service.replace(replacement,original);
    assert.equal(replacement.provider_metadata.superbedFileId, REPLACEMENT);
    assert.equal(original.provider_metadata.superbedFileId, ID);
    assert.equal(replacement.stream,undefined);
    assert.equal(replacement.filepath,undefined);
    assert.equal(calls,2);
    console.log('PASS: actual Strapi 5.68.0 provider service invokes uploadStream/replaceStream; cleanup and ID mapping verified, two upload requests, no delete.');
  } finally {
    global.fetch=savedFetch;
  }
}
run().catch(err=>{console.error(err);process.exitCode=1;});
