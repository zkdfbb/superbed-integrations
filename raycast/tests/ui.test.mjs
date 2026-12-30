import test from "node:test";
import assert from "node:assert/strict";
import {buildSync} from "esbuild";
import {createRequire} from "node:module";
import {runInNewContext} from "node:vm";
import {mkdtemp,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import React from "react";
import renderer from "react-test-renderer";
const {act,create}=renderer;
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const nativeRequire=createRequire(import.meta.url);
const id="12345678-1234-1234-1234-123456789abc", url="https://Pic1.imgdd.cc/images/test.jpg?format=original%2f";
function component(name) {return props=>React.createElement(name,props,props.actions,props.children);}
function hostHarness(file){
 let clipboard=0,finder=0,upload=0,allowed=true;const pushes=[];
 let preference={ccApiKey:"synthetic-key"};
 const Action=Object.assign(component("Action"),{CopyToClipboard:component("Copy"),SubmitForm:component("Submit"),OpenInBrowser:component("Open")});
 const Form=Object.assign(component("Form"),{Description:component("Description"),FilePicker:component("Picker")});
 const List=Object.assign(component("List"),{Section:component("Section"),Item:component("Item")});
 const api={Action,ActionPanel:component("Actions"),Alert:{ActionStyle:{Default:"default"}},Form,List,Icon:new Proxy({},{get:(_,k)=>k}),
   Toast:{Style:{Failure:"failure"}},getPreferenceValues:()=>preference,openExtensionPreferences:async()=>{},
   getSelectedFinderItems:async()=>{finder++;return [{path:file}]},Clipboard:{read:async()=>{clipboard++;return {file}}},
   confirmAlert:async()=>allowed,showToast:async()=>{},useNavigation:()=>({push:x=>pushes.push(x)})};
 const fetch=async(dest,opt)=>{
   upload++;assert.equal(dest,"https://api.superbed.cc/api/v1/upload/");assert.equal(opt.redirect,"error");
   assert.equal(opt.headers["X-API-Key"],"synthetic-key");
   return new Response(JSON.stringify({success:true,total:1,succeed:1,failed:0,files:[{id,url}]}),{status:200});
 };
 function load(entry){
   const code=buildSync({entryPoints:["src/"+entry+".tsx"],bundle:true,format:"cjs",platform:"node",jsx:"automatic",external:["@raycast/api","react","react/jsx-runtime"],write:false}).outputFiles[0].text;
   const exports={};const module={exports};
   runInNewContext(code,{module,exports,require:name=>name==="@raycast/api"?api:nativeRequire(name),fetch,Buffer,FormData,Blob,AbortSignal,AbortController,URL,Response});
   return module.exports.default;
 }
 return {load,pushes,counts:()=>({clipboard,finder,upload}),cancel:()=>allowed=false,setPreference:v=>preference=v};
}
for(const [entry,source] of [["upload-images","files"],["upload-finder","finder"],["upload-clipboard","clipboard"]]){
 test("actual "+entry+" command reviews, then confirms, then exposes direct/Markdown copy",async t=>{
   const dir=await mkdtemp(join(tmpdir(),"raycast-entry-"));const file=join(dir,"image.jpg");await writeFile(file,Buffer.from([255,216,255,217]));t.after(()=>rm(dir,{recursive:true,force:true}));
   const h=hostHarness(file),Command=h.load(entry);let root,review,result;
   await act(async()=>{root=create(React.createElement(Command))});
   assert.deepEqual(h.counts(),{clipboard:source==="clipboard"?1:0,finder:source==="finder"?1:0,upload:0});
   const picker=root.root.findByType("Picker");
   assert.deepEqual([...picker.props.value],source==="files"?[]:[file]);
   await act(async()=>{await root.root.findByType("Submit").props.onSubmit({images:[file]});});
   assert.equal(h.pushes.length,1);assert.equal(h.counts().upload,0);
   await act(async()=>{review=create(h.pushes[0])});
   const action=review.root.findAllByType("Action").find(item=>item.props.title==="Upload All Images…");
   assert.ok(action);await act(async()=>{await action.props.onAction()});
   assert.equal(h.counts().upload,1);assert.equal(h.pushes.length,2);
   await act(async()=>{result=create(h.pushes[1])});
   const copies=result.root.findAllByType("Copy");
   assert.ok(copies.some(c=>c.props.content===url));
   assert.ok(copies.some(c=>c.props.content==="![image](<"+url+">)"));
   await act(async()=>{root.unmount();review.unmount();result.unmount()});
 });
}
test("canceled confirmation and changed credentials never send a request",async t=>{
 const dir=await mkdtemp(join(tmpdir(),"raycast-entry-"));const file=join(dir,"image.jpg");await writeFile(file,Buffer.from([255,216,255,217]));t.after(()=>rm(dir,{recursive:true,force:true}));
 const h=hostHarness(file),Command=h.load("upload-images");let root,review;
 await act(async()=>{root=create(React.createElement(Command))});
 await act(async()=>{await root.root.findByType("Submit").props.onSubmit({images:[file]})});
 await act(async()=>{review=create(h.pushes[0])});
 const click=()=>review.root.findAllByType("Action").find(item=>item.props.title==="Upload All Images…").props.onAction();
 h.cancel();await act(async()=>{await click()});
 assert.equal(h.counts().upload,0);
 h.setPreference({ccApiKey:"different-key"});await act(async()=>{await click()});
 assert.equal(h.counts().upload,0);
 await act(async()=>{root.unmount();review.unmount()});
});
