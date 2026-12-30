'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {JSDOM}=require('/tmp/superbed-vsce-tools/node_modules/jsdom');
const dir=path.resolve(__dirname,'../edge');
const html=fs.readFileSync(path.join(dir,'uploader.html'),'utf8');
const dom=new JSDOM(html,{runScripts:'outside-only',url:'https://extension-test.invalid/'});
const w=dom.window;
const mem={}, requests=[];
let delayedGet=null;
Object.assign(w,{
  AbortSignal,AbortController,FormData,Blob,
  fetch:async(url,o)=>{
    requests.push({url,o});
    assert.equal(url,'https://api.superbed.cc/api/v1/upload/');
    assert.equal(o.headers['X-API-Key'],'synthetic-test-key');
    assert.equal(o.body.get('files').name,'test.png');
    return new Response(JSON.stringify({success:true,succeed:1,failed:0,files:[{id:'fake',url:'https://images.example.org/test.png'}]}));
  },
  chrome:{storage:{session:{async get(keys){if(delayedGet&&Array.isArray(keys)){await delayedGet;}const result={};for(const k of Array.isArray(keys)?keys:[keys])if(k in mem)result[k]=mem[k];return result;},
    async set(values){Object.assign(mem,values);},async remove(k){delete mem[k];}
  }}}
});
Object.defineProperty(w.navigator,'clipboard',{value:{async writeText(s){w.lastClipboard=s;}}});
for(const name of ['api.js','uploader.js'])w.eval(fs.readFileSync(path.join(dir,name),'utf8'));
const $=id=>w.document.getElementById(id);
const tick=async()=>{for(let i=0;i<10;i++)await new Promise(r=>setImmediate(r));};
(async()=>{
 await tick();
 assert.equal($('upload').disabled,true);
 $('key').value='synthetic-test-key';$('save').click();await tick();
 assert.equal(mem['key.international'],'synthetic-test-key');
 assert.equal($('key').value,'');
 const bytes=Uint8Array.from([137,80,78,71,13,10,26,10]);
 const image={name:'test.png',size:8,arrayBuffer:async()=>bytes.buffer};
 Object.defineProperty($('files'),'files',{value:[image]});
 $('files').dispatchEvent(new w.Event('change'));
 assert.equal($('upload').disabled,false);assert.equal(requests.length,0);
 $('upload').click();await tick();
 assert.equal(requests.length,1);
 assert.equal($('output').value,'https://images.example.org/test.png');
 assert.equal($('status').textContent,'1 uploaded; 0 failed.');
 $('format').value='markdown';$('format').dispatchEvent(new w.Event('change'));
 assert.equal($('output').value,'![test.png](<https://images.example.org/test.png>)');
 $('copy').click();await tick();assert.equal(w.lastClipboard,$('output').value);
 // Delay region load and trigger the old bug while queued file and old folder exist.
 $('files').dispatchEvent(new w.Event('change'));
 $('folder').value='12345678-1234-1234-1234-123456789abc';
 let release;delayedGet=new Promise(r=>release=r);
 $('region').value='china';$('region').dispatchEvent(new w.Event('change'));
 assert.equal($('folder').value,'');assert.equal($('upload').disabled,true);
 $('upload').dispatchEvent(new w.Event('click'));await tick();assert.equal(requests.length,1);
 release();delayedGet=null;await tick();
 assert.equal($('upload').disabled,false);
 assert.equal(requests.length,1);
 assert.match($('keyInfo').textContent,/No API key saved/);
 assert.ok(!('key.china' in mem));
 $('region').value='international';$('region').dispatchEvent(new w.Event('change'));await tick();
 assert.match($('keyInfo').textContent,/API key saved/);
 $('forget').click();await tick();assert.ok(!('key.international' in mem));
 console.log('Edge UI synthetic DOM: file selection gated by explicit Upload, multipart request, output formats, copy, session region isolation and Forget all PASS');
 dom.window.close();
})().catch(e=>{console.error(e);dom.window.close();process.exitCode=1;});
