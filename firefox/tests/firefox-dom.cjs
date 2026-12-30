'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {JSDOM}=require('jsdom');
const dir=path.resolve(__dirname,'../extension');
const html=fs.readFileSync(path.join(dir,'uploader.html'),'utf8');
const dom=new JSDOM(html,{runScripts:'outside-only',url:'https://extension-test.invalid/'});
const w=dom.window;
const mem={'region':'china','key.china':'legacy-cn-key','folder.china':'12345678-1234-1234-1234-123456789abc','key.international':'legacy-cc-key'}, requests=[];
let delayedGet=null;
let hostPermission=true;
Object.assign(w,{
  AbortSignal,AbortController,FormData,Blob,
  fetch:async(url,o)=>{
    requests.push({url,o});
    assert.equal(url,'https://api.superbed.cc/api/v1/upload/');
    assert.equal(o.headers['X-API-Key'],'synthetic-test-key');
    assert.equal(o.body.get('files').name,'test.png');
    return new Response(JSON.stringify({success:true,succeed:1,failed:0,files:[{id:'fake',url:'https://images.example.org/test.png'}]}));
  },
  browser:{permissions:{async contains(){return hostPermission;}},storage:{session:{async get(keys){if(delayedGet&&Array.isArray(keys)){await delayedGet;}const result={};for(const k of Array.isArray(keys)?keys:[keys])if(k in mem)result[k]=mem[k];return result;},
    async set(values){Object.assign(mem,values);},async remove(keys){for(const k of Array.isArray(keys)?keys:[keys])delete mem[k];}
  }}}
});
Object.defineProperty(w.navigator,'clipboard',{value:{async writeText(s){w.lastClipboard=s;}}});
for(const name of ['api.js','uploader.js'])w.eval(fs.readFileSync(path.join(dir,name),'utf8'));
const $=id=>w.document.getElementById(id);
const tick=async()=>{for(let i=0;i<10;i++)await new Promise(r=>setImmediate(r));};
(async()=>{
 // Legacy CN and CC region keys are ignored; fresh CC key required.
 await tick();
 assert.equal($('upload').disabled,true);assert.equal($('folder').value,'');assert.match($('keyInfo').textContent,/No API key saved/);
 const bytes=Uint8Array.from([137,80,78,71,13,10,26,10]);
 const image={name:'test.png',size:8,arrayBuffer:async()=>bytes.buffer};
 Object.defineProperty($('files'),'files',{value:[image]});
 $('files').dispatchEvent(new w.Event('change'));$('upload').click();await tick();
 assert.equal(requests.length,0);assert.match($('status').textContent,/Save your API key first/);
 $('key').value='synthetic-test-key';$('save').click();await tick();
 assert.equal(mem['key.cc'],'synthetic-test-key');assert.equal($('key').value,'');
 $('upload').click();await tick();
 assert.equal(requests.length,1);
 assert.equal($('output').value,'https://images.example.org/test.png');
 assert.equal($('status').textContent,'1 uploaded; 0 failed.');
 $('format').value='markdown';$('format').dispatchEvent(new w.Event('change'));
 assert.equal($('output').value,'![test.png](<https://images.example.org/test.png>)');
 $('copy').click();await tick();assert.equal(w.lastClipboard,$('output').value);
 // Delay storage load after settings save: uploads remain disabled until load completes.
 $('files').dispatchEvent(new w.Event('change'));
 let release; delayedGet=new Promise(r=>release=r);
 $('save').click(); await tick();assert.equal($('upload').disabled,true);
 $('upload').dispatchEvent(new w.Event('click'));await tick();assert.equal(requests.length,1);
 release();delayedGet=null;await tick();assert.equal($('upload').disabled,false);
 hostPermission=false; $('upload').click(); await tick();assert.equal(requests.length,1);assert.match($('status').textContent,/site permission/);hostPermission=true;
 $('forget').click();await tick();assert.ok(!('key.cc' in mem));assert.ok(!('key.china' in mem));assert.ok(!('key.international' in mem));
 console.log('Firefox UI synthetic DOM: file selection gated by explicit Upload, multipart request, output formats, copy, legacy region key isolation, settings race and Forget all PASS');
 dom.window.close();
})().catch(e=>{console.error(e);dom.window.close();process.exitCode=1;});
