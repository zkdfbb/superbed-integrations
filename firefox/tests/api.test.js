const test = require('node:test');
const assert = require('node:assert/strict');
const api = require('../extension/api');
const png = Uint8Array.from([137,80,78,71,13,10,26,10]);
const ok = () => new Response(JSON.stringify({success:true,succeed:1,failed:0,files:[{id:'test-id',url:'https://pic.example.com/a.png'}]}));
test('multipart field, exact host/header, filename path and redirect protections', async()=>{
  let calls=0;
  const result=await api.upload({apiKey:'test-token',name:'secret/path/picture.png',bytes:png,folderId:'22345678-1234-1234-1234-123456789012',fetchImpl:async(url,o)=>{
    calls++;
    assert.equal(url,'https://api.superbed.cc/api/v1/upload/');
    assert.equal(o.headers['X-API-Key'],'test-token');
    assert.equal(o.method,'POST');assert.equal(o.redirect,'error');assert.equal(o.credentials,'omit');
    assert.equal(o.body.get('files').name,'picture.png');
    assert.equal(o.body.get('files').type,'image/png');
    assert.equal(o.body.get('folder_id'),'22345678-1234-1234-1234-123456789012');
    assert.deepEqual(new Uint8Array(await o.body.get('files').arrayBuffer()),png);
    return ok();
  }});
  assert.equal(calls,1);assert.deepEqual(result,{id:'test-id',url:'https://pic.example.com/a.png',name:'picture.png'});
});
test('fixed CC host ignores caller-supplied alternate region; response URL exact', async()=>{
  const exact='https://pic1.imgdd.cc/i/path%2fimage.png?X=%2B&Y=1';
  const result=await api.upload({region:'china',apiKey:'synthetic',name:'pic.png',bytes:png,fetchImpl:async(url)=>{assert.equal(url,'https://api.superbed.cc/api/v1/upload/');return new Response(JSON.stringify({success:true,succeed:1,failed:0,files:[{id:'test',url:exact}]}));}});
  assert.equal(result.url,exact);assert.equal(api.publicUrl(exact),exact);
});
test('malformed keys rejected before sending',async()=>{
  for(const apiKey of ['bad\nkey','']) await assert.rejects(api.upload({apiKey,name:'pic.png',bytes:png,fetchImpl:()=>assert.fail('network called')}));
});
test('invalid image, folder or empty rejected before sending',async()=>{
  for(const v of [{name:'bad.svg',bytes:png},{name:'text.png',bytes:new TextEncoder().encode('not an image')},{name:'pic.png',bytes:png,folderId:'bad'},{name:'pic.png',bytes:new Uint8Array()}])
    await assert.rejects(api.upload({apiKey:'k',...v,fetchImpl:()=>assert.fail('network called')}));
});
test('fails closed on HTTP status or application failure, no response body exposed',async()=>{
  for(const [response,pattern] of [
    [new Response('secret-response',{status:401}),/API access denied/],
    [new Response('secret-response',{status:429}),/Upload limit/],
    [new Response('secret-response',{status:503}),/503/],
    [new Response(JSON.stringify({success:true,succeed:1,failed:1,files:[{id:'x',url:'https://pic.example.com/x.png'}]})),/did not confirm/],
    [new Response(JSON.stringify({success:true,succeed:1,failed:0,files:[{id:'x',url:'http://pic.example.com/x.png'}]})),/Invalid image URL/],
    [new Response('secret-response'),/Invalid upload response/]
  ]) await assert.rejects(api.upload({apiKey:'k',name:'x.png',bytes:png,fetchImpl:async()=>response}),pattern);
});
test('no automatic network retry',async()=>{
 let calls=0;
 await assert.rejects(api.upload({apiKey:'k',name:'pic.png',bytes:png,fetchImpl:async()=>{calls++;throw new Error('secret-key');}}),/could not be confirmed/);
 assert.equal(calls,1);
});
test('safe output',()=>{
  assert.equal(api.md('evil[1].png','https://pic.example.com/a(1).png'),'![evil\\[1\\].png](<https://pic.example.com/a(1).png>)');
  assert.equal(api.html('<a>.png','https://pic.example.com/a.jpg?a=1&b=2'),'<img src="https://pic.example.com/a.jpg?a=1&amp;b=2" alt="&lt;a&gt;.png">');
  for(const url of ['http://host/x','javascript:alert(1)','https://a:b@host/x','https://host/x\n#']){
    assert.throws(()=>api.publicUrl(url),/Invalid image URL/);
  }
});
test('aborted signal propagates',async()=>{
 const c=new AbortController();c.abort();
 await assert.rejects(api.upload({apiKey:'k',name:'pic.png',bytes:png,signal:c.signal,fetchImpl:async(url,o)=>{assert.equal(o.signal.aborted,true);throw new Error('aborted');}}),/cancelled/);
});
