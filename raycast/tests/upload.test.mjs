import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,writeFile,readFile,symlink,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {configuration,reviewPaths,uploadOne,uploadBatch,markdown} from "../src/upload.ts";
import {choosePaths} from "../src/entrypoints.ts";
const id="12345678-1234-1234-1234-123456789abc";
const url="https://Pic1.imgdd.cc/images/test.jpg?format=original%2f";
const ok=()=>new Response(JSON.stringify({success:true,total:1,succeed:1,failed:0,files:[{id,url}]}),{status:200});
const config=configuration({ccApiKey:"synthetic-key"});
const jpg=Buffer.from([255,216,255,217]);
async function fixture(t,name="image.jpg",bytes=jpg){
  const d=await mkdtemp(join(tmpdir(),"raycast-superbed-test-"));t.after(()=>rm(d,{recursive:true,force:true}));
  const file=join(d,name);await writeFile(file,bytes);return {d,file};
}
test("selected local file is not modified; correct multipart request and no redirects",async t=>{
 const {file}=await fixture(t); const [s]=await reviewPaths([file]);
 let calls=0;
 const result=await uploadOne(s,config,new AbortController().signal,async (dest,options)=>{
   calls++; assert.equal(dest,"https://api.superbed.cc/api/v1/upload/"); assert.equal(options.redirect,"error"); assert.equal(options.credentials,"omit");
   assert.equal(options.headers["X-API-Key"],"synthetic-key");
   const request=new Request(dest,options);assert.equal(request.redirect,"error");
   const form=await request.formData();const part=form.get("files");assert.equal(part.name,"image.jpg");assert.equal(part.type,"image/jpeg");assert.deepEqual(Buffer.from(await part.arrayBuffer()),jpg);assert.deepEqual([...form.keys()],["files"]);return ok();
 });
 assert.equal(calls,1); assert.equal(result.url,url); assert.equal(markdown([result]),"![image](<"+url+">)");assert.deepEqual(await readFile(file),jpg);
});
test("new .cc key required; legacy region credentials ignored",()=>{
 assert.equal(configuration({ccApiKey:"cc-new",region:"china",chinaKey:"cn-old",internationalKey:"intl-old"}).key,"cc-new");
 assert.throws(()=>configuration({region:"china",chinaKey:"cn-old"}));
 assert.throws(()=>configuration({region:"international",internationalKey:"intl-old"}));
 assert.equal(configuration({ccApiKey:"cc-new"}).endpoint,"https://api.superbed.cc/api/v1/upload/");
});
test("clipboard uses only explicit file, never text or remote links, and Finder is isolated",async()=>{
 let clipboard=0,finder=0;
 const host={selected:async()=>{finder++;return [{path:"/test.jpg"}]},clipboard:async()=>{clipboard++;return {text:"https://remote.test/img.jpg"}}};
 assert.deepEqual(await choosePaths("finder",host),["/test.jpg"]);assert.equal(clipboard,0);
 assert.deepEqual(await choosePaths("clipboard",host),[]);assert.equal(finder,1);
 assert.deepEqual(await choosePaths("clipboard",{...host,clipboard:async()=>({file:"/chosen.png"})}),["/chosen.png"]);
 await assert.rejects(reviewPaths(["https://remote.test/img.jpg"]));
});
test("reject symlink, wrong type, directory, over-limit and duplicate paths",async t=>{
 const {d,file}=await fixture(t); const link=join(d,"link.jpg");await symlink(file,link);
 await assert.rejects(reviewPaths([link])); await assert.rejects(reviewPaths([d])); await assert.rejects(reviewPaths(Array(11).fill(file)));
 assert.equal((await reviewPaths([file,file])).length,1);
 const wrong=join(d,"wrong.jpg");await writeFile(wrong,Buffer.from("not-an-image"));
 const [bad]=await reviewPaths([wrong]);await assert.rejects(uploadOne(bad,config,new AbortController().signal,async()=>assert.fail("no network")));
});
test("changes after review never upload",async t=>{
 const {file}=await fixture(t);const [s]=await reviewPaths([file]);await writeFile(file,jpg.subarray(0,2));
 await assert.rejects(uploadOne(s,config,new AbortController().signal,async()=>assert.fail("no network")),/changed/);
});
test("fail closed on aborted, foreign destinations, server failures and invalid returned URLs",async t=>{
 const {file}=await fixture(t);const [s]=await reviewPaths([file]);const c=new AbortController();c.abort();
 await assert.rejects(uploadOne(s,config,c.signal,async()=>assert.fail("no network")));
 const fail=async response=>assert.rejects(uploadOne(s,config,new AbortController().signal,async()=>response));
 await fail(new Response("",{status:302}));await fail(new Response("",{status:401}));await fail(new Response("",{status:429}));
 await fail({ok:true,status:200,url:"https://other.test/",redirected:true,json:async()=>({})});
 await fail(new Response(JSON.stringify({success:true,total:1,succeed:1,failed:0,files:[{id,url:"file:///private.txt"}]})));
 await fail(new Response(JSON.stringify({success:true,total:1,succeed:0,failed:1,files:[{id,url}]})));
});
test("batch stops after failure and retains confirmed result",async t=>{
 const {d,file}=await fixture(t);let second=join(d,"second.jpg"),third=join(d,"third.jpg");await writeFile(second,jpg);await writeFile(third,jpg);
 let calls=0;const outcome=await uploadBatch(await reviewPaths([file,second,third]),config,new AbortController().signal,async()=>++calls===1?ok():new Response("",{status:429}));
 assert.equal(calls,2); assert.equal(outcome.results.length,1);assert.match(outcome.error,/limit/i);
});
