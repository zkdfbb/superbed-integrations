'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),Module=require('node:module');
const png=Uint8Array.from([137,80,78,71,13,10,26,10]);
async function fixture() {
  const commands=new Map(), secrets=new Map(), state=new Map(), notifications=[],clipboard=[],edits=[];
  const doc={languageId:'markdown',version:1,isClosed:false};
  const selection={active:{line:0,character:0},isEqual(other){return other===this;}};
  const editor={document:doc,selection,async edit(fn){fn({insert:(position,text)=>edits.push({position,text})});return true;}};
  const picks=[], inputs=[], confirms=[], files=[],responseChoices=[];
  let fetchCalls=0;
  const vscode={
    commands:{registerCommand:(id,fn)=>{commands.set(id,fn);return {dispose(){}};}},
    FileType:{File:1},ProgressLocation:{Notification:1},
    window:{
      activeTextEditor:editor,
      showQuickPick:async()=>picks.shift(),showInputBox:async()=>inputs.shift(),showOpenDialog:async()=>files.shift(),
      showWarningMessage:async(msg,...args)=>{notifications.push(msg);return args.length?confirms.shift():undefined;},
      showInformationMessage:async(msg,...args)=>{notifications.push(msg);return args.length?responseChoices.shift():undefined;},
      showErrorMessage:async(msg)=>notifications.push(msg),
      withProgress:async(opts,fn)=>fn({report(){}},{isCancellationRequested:false,onCancellationRequested(){return {dispose(){}};}})
    },
    workspace:{fs:{stat:async()=>({type:1,size:png.byteLength}),readFile:async()=>png}},
    env:{clipboard:{writeText:async t=>clipboard.push(t)}}
  };
  const context={
    subscriptions:[],
    secrets:{store:async(k,v)=>secrets.set(k,v),get:async k=>secrets.get(k),delete:async k=>secrets.delete(k)},
    globalState:{get:(k,d)=>state.get(k)??d,update:async(k,v)=>state.set(k,v)}
  };
  const old=Module._load;
  Module._load=function(id,...args){return id==='vscode'?vscode:old.call(this,id,...args)};
  delete require.cache[require.resolve('../vscode/extension')];
  try{require('../vscode/extension').activate(context);}finally{Module._load=old;}
  const savedFetch=globalThis.fetch;
  let afterFetch=()=>{};
  globalThis.fetch=async(url,opts)=>{
    assert.equal(url,'https://api.superbed.cc/api/v1/upload/');
    assert.equal(opts.headers['X-API-Key'],'synthetic-key');
    fetchCalls++;
    afterFetch();
    return new Response(JSON.stringify({success:true,succeed:1,failed:0,files:[{id:'test-id',url:'https://images.example.org/test.png'}]}));
  };
  return {vscode,doc,context,secrets,state,clipboard,edits,notifications,picks,inputs,confirms,files,responseChoices,run:id=>commands.get(id)(),count:()=>fetchCalls,afterFetch:fn=>afterFetch=fn,cleanup:()=>globalThis.fetch=savedFetch};
}
async function config(f) {
 f.inputs.push('synthetic-key','');await f.run('superbed.configure');
}
test('VS Code configure command uses secret storage, fixed CC key',async()=>{
 const f=await fixture();try{
  await config(f);
  assert.equal(f.secrets.get('superbed.apiKey.cc'),'synthetic-key');
  assert.equal(f.state.get('superbed.folder.cc'),'');
  assert.ok(!JSON.stringify([...f.state]).includes('synthetic-key'));
  await f.run('superbed.clearApiKey');
  assert.equal(f.secrets.size,0);
 }finally{f.cleanup();}
});
test('VS Code selected files are transferred only with explicit confirmation, then Markdown inserted',async()=>{
 const f=await fixture();try{
  await config(f);
  f.files.push([{path:'/home/test.png'}]);f.confirms.push(undefined);
  await f.run('superbed.uploadAndInsert');assert.equal(f.count(),0);
  f.files.push([{path:'/home/test.png'}]);f.confirms.push('Upload selected images');
  await f.run('superbed.uploadAndInsert');
  assert.equal(f.count(),1);assert.equal(f.edits.length,1);
  assert.equal(f.edits[0].text,'![test.png](<https://images.example.org/test.png>)');
 }finally{f.cleanup();}
});
test('VS Code changed editor does not write; explicit copy option preserves result',async()=>{
 const f=await fixture();try{
  await config(f);f.files.push([{path:'/home/test.png'}]);f.confirms.push('Upload selected images');
  f.afterFetch(()=>{f.doc.version++;});
  f.responseChoices.push('Copy uploaded links');
  await f.run('superbed.uploadAndInsert');
  assert.equal(f.count(),1);assert.equal(f.edits.length,0);assert.equal(f.clipboard[0],'![test.png](<https://images.example.org/test.png>)');
 }finally{f.cleanup();}
});
test('VS Code copy command supports explicit file picker even without active editor',async()=>{
 const f=await fixture();try{
  await config(f);f.vscode.window.activeTextEditor=undefined;f.files.push([{path:'/home/test.png'}]);f.confirms.push('Upload selected images');
  await f.run('superbed.uploadAndCopy');
  assert.equal(f.count(),1);assert.equal(f.edits.length,0);assert.equal(f.clipboard[0],'![test.png](<https://images.example.org/test.png>)');
 }finally{f.cleanup();}
});

test('VS Code configure and forget cannot alter destination during upload consent',async()=>{
 const f=await fixture();try{
  await config(f); f.files.push([{path:'/home/test.png'}]);
  let release,entered; const waiting=new Promise(r=>entered=r);
  const original=f.vscode.window.showWarningMessage;
  f.vscode.window.showWarningMessage=async(msg,...args)=>{if(args[0]?.modal){entered();return new Promise(r=>release=r);}return original(msg,...args);};
  const upload=f.run('superbed.uploadAndCopy');await waiting;
  f.picks.push({value:'china'});f.inputs.push('other-synthetic-key','12345678-1234-1234-1234-123456789abc');
  await f.run('superbed.configure');await f.run('superbed.clearApiKey');
  assert.equal(f.state.get('superbed.folder.cc'),'');assert.equal(f.secrets.get('superbed.apiKey.cc'),'synthetic-key');
  assert.equal(f.secrets.has('superbed.apiKey.china'),false);release('Upload selected images');await upload;assert.equal(f.count(),1);
 }finally{f.cleanup();}
});

test('Legacy China or region key never used for fixed CC endpoint',async()=>{
 const f=await fixture();try{
  f.state.set('superbed.region','china');f.secrets.set('superbed.apiKey.china','legacy-cn-key');f.secrets.set('superbed.apiKey.international','legacy-cc-key');
  f.files.push([{path:'/home/test.png'}]);f.confirms.push('Upload selected images');await f.run('superbed.uploadAndCopy');assert.equal(f.count(),0);
  await config(f);await f.run('superbed.uploadAndCopy');assert.equal(f.count(),1);
 }finally{f.cleanup();}
});
