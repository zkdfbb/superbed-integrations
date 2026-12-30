import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { createRequire } from 'node:module'
import { transformedURL } from './fixtures/astro/plugin/urls.mjs'
import { superbedStorage, createSuperbedAdapter, SqliteRegistry } from './fixtures/payload/index.mjs'
const require=createRequire(import.meta.url)
const {makeService}=require('./fixtures/medusa/service.cjs')
const {AbstractFileProviderService}=require('@medusajs/framework/utils')
const medusaRegistration=require('./fixtures/medusa/index.cjs')
const {client}=require('./fixtures/medusa/client.cjs')
const {client:payloadClient}=require('./fixtures/payload/client.cjs')
const bytes=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aUIQAAAAASUVORK5CYII=','base64')
const apiKey='synthetic-not-a-real-key'
const options={apiKey,signingSecret:'synthetic-stable-test-only-secret-long-enough'}
const URL_ORIGIN='https://pic1.imgdd.cc/i/'
function transport({fail=false,expectedKey=apiKey}={}){
  const calls=[];const records=new Map()
  const fake=async (url,init)=>{
    calls.push({url,init})
    if(init.method==='GET'){
      const id=String(url).slice(URL_ORIGIN.length,-4)
      return records.has(id)?new Response(records.get(id),{status:200}):new Response('',{status:404})
    }
    assert.equal(init.headers['X-API-Key'],expectedKey)
    assert.equal(init.redirect,'error')
    assert.ok(/^https:\/\/api.superbed\.(cc|cn)\/api\/v1\//.test(url))
    if(url.endsWith('/upload/')){
      const files=init.body.getAll('files')
      assert.equal(files.length,1)
      assert.equal(files[0].type,'image/png')
      const uploaded=Buffer.from(await files[0].arrayBuffer())
      assert.deepEqual(uploaded,bytes)
      const id=randomUUID()
      records.set(id,uploaded)
      return Response.json({success:true,files:[{id,url:URL_ORIGIN+id+'.png'}],total:1,succeed:1,failed:0})
    }
    if(url.endsWith('/batch/delete')){
      const ids=JSON.parse(init.body).file_ids
      if(fail)return Response.json({trashed_count:0,failed_count:1,results:{trashed:[]}})
      for(const id of ids){assert.ok(records.has(id));records.delete(id)}
      return Response.json({trashed_count:ids.length,failed_count:0,results:{trashed:ids}})
    }
    throw Error('unexpected transport URL')
  }
  return {calls,records,fake}
}
test('actual Medusa ModuleProvider exposes public image service',async()=>{
  assert.equal(medusaRegistration.module,'file');assert.ok(medusaRegistration.services[0].prototype instanceof AbstractFileProviderService)
  const t=transport();const Service=makeService(AbstractFileProviderService,t.fake)
  const service=new Service({},options)
  const image=await service.upload({filename:'a.png',mimeType:'image/png',content:bytes.toString('base64'),access:'public'})
  assert.equal(await service.getPresignedDownloadUrl({fileKey:image.key}),image.url)
  assert.deepEqual(await service.getAsBuffer({fileKey:image.key}),bytes)
  const chunks=[];for await (const chunk of await service.getDownloadStream({fileKey:image.key})) chunks.push(chunk)
  assert.deepEqual(Buffer.concat(chunks),bytes)
  await assert.rejects(()=>service.delete({fileKey:image.key+'.forged'}),/Invalid file key/)
  await service.delete({fileKey:image.key})
  assert.equal(t.records.size,0)
})
test('Medusa binary input, privacy and invalid MIME are fail closed',async()=>{
  const t=transport();const Service=makeService(AbstractFileProviderService,t.fake)
  const s=new Service({},options)
  await assert.rejects(()=>s.upload({filename:'a.png',mimeType:'image/png',content:bytes.toString('base64'),access:'private'}),/public/i)
  await assert.rejects(()=>s.upload({filename:'a.jpg',mimeType:'image/jpeg',content:bytes.toString('base64'),access:'public'}),/MIME/)
  assert.equal(t.calls.length,0)
  await s.upload({filename:'a.png',mimeType:'image/png',content:bytes.toString('latin1'),access:'public'})
  await assert.rejects(()=>s.getUploadStream(),/unsupported/i)
  await assert.rejects(()=>s.getPresignedUploadUrl(),/unsupported/i)
})
test('Superbed unconfirmed deletion and upload response reject',async()=>{
  const t=transport({fail:true});const api=client(options,t.fake)
  const r=await api.upload({bytes,filename:'a.png',mimeType:'image/png'})
  await assert.rejects(()=>api.trash([r.id]),/did not confirm/)
  await assert.rejects(()=>client(options,async()=>Response.json({success:true,files:[],succeed:0,total:1,failed:1})).upload({bytes,filename:'a.png',mimeType:'image/png'}),/did not confirm/)
})
test('Nuxt/Astro transformation preserves safe routing; no network',()=>{
  assert.equal(transformedURL('https://pic1.imgdd.cc/i/x.png?other=z',{width:320,height:100,quality:80,format:'jpg',fit:'fill'}),'https://pic1.imgdd.cc/i/x.png?other=z&w=320&h=100&fit=stretch&fmt=jpeg&q=80')
  assert.equal(transformedURL('/i/x.png',{width:320},{baseURL:'https://cdn.example.com'}),'https://cdn.example.com/i/x.png?w=320')
  for(const src of ['https://pic1.imgdd.cc.attacker.example/i/x','http://pic1.imgdd.cc/i/x','https://evil@pic1.imgdd.cc/i/x','//evil.test/i/x','file:///etc/passwd','https://pic1.imgdd.cc/admin'])assert.throws(()=>transformedURL(src,{width:1}))
  assert.throws(()=>transformedURL('/i/x.png',{format:'avif'},{baseURL:'https://cdn.example.com'}),/format/)
  assert.throws(()=>transformedURL('/i/x.png',{width:-10},{baseURL:'https://cdn.example.com'}),/width/)
})
test('Payload actual storage plugin config hooks + persistent registry, owned delete',async()=>{
  const t=transport(),original=globalThis.fetch;globalThis.fetch=t.fake
  const dir=await mkdtemp(join(tmpdir(),'superbed-payload-test-'));const dbPath=join(dir,'registry.sqlite')
  let registry=new SqliteRegistry(dbPath)
  try{
    const settings={...options,publicOnly:true,namespace:'test',registry,collections:{media:{prefix:'public'}}}
    const plugin=superbedStorage(settings)
    const conf=plugin({collections:[{slug:'media',fields:[],upload:{imageSizes:[]}}]})
    const col=conf.collections[0]
    assert.equal(col.upload.adapter,'superbed')
    assert.equal(col.upload.disableLocalStorage,true)
    const doc={id:42,filename:'example.png',mimeType:'image/png',prefix:'public',_objectKey:'obj42'}
    const req={context:{},file:{data:bytes,size:bytes.length},payload:{logger:{error:e=>{throw Error(String(e?.message||e))}}}}
    await col.hooks.afterChange[0]({doc,req,operation:'create'})
    let row=await registry.get(JSON.stringify(['international','test','media','public/obj42/example.png']))
    assert.ok(row);assert.equal(row.owner,'42')
    const response=await col.upload.handlers[0](req,{doc,params:{filename:'example.png'}})
    assert.equal(response.status,302)
    assert.equal(response.headers.get('location'),row.url)
    const denied=await col.upload.handlers[0](req,{doc:{...doc,id:43},params:{filename:'example.png'}})
    assert.equal(denied.status,404)
    const adapter=createSuperbedAdapter(settings,t.fake)({collection:{slug:'media'},prefix:'public'})
    await assert.rejects(()=>adapter.handleDelete({doc:{id:43},storageFilePath:'public/obj42/example.png'}),/different document/)
    assert.equal(t.records.size,1)
    const china=createSuperbedAdapter({...settings,region:'china',apiKey:'separate-cn-key'},async()=>{throw Error('must not touch CC object from CN')})({collection:{slug:'media'},prefix:'public'})
    await china.handleDelete({doc:{id:42},storageFilePath:'public/obj42/example.png'})
    assert.equal(t.records.size,1)
    registry.close();registry=new SqliteRegistry(dbPath)
    assert.equal((await registry.get(JSON.stringify(['international','test','media','public/obj42/example.png']))).id,row.id)
    const second=createSuperbedAdapter({...settings,registry},t.fake)({collection:{slug:'media'},prefix:'public'})
    await second.handleDelete({doc:{id:42},storageFilePath:'public/obj42/example.png'})
    assert.equal(t.records.size,0)
    assert.equal(await registry.get(JSON.stringify(['international','test','media','public/obj42/example.png'])),null)
    assert.throws(()=>createSuperbedAdapter({...settings,publicOnly:false}),/publicOnly/)
  }finally{registry.close();globalThis.fetch=original}
})

test('CC default and optional China route use explicit independent keys, no regional fallback',async()=>{
 const cc=transport(),cn=transport({expectedKey:'different-cn-test-key'})
 const international=client(options,cc.fake)
 assert.throws(()=>client({...options,region:'china',apiKey:'different-cn-test-key'},cn.fake),/only api.superbed.cc/)
 const china=payloadClient({...options,region:'china',apiKey:'different-cn-test-key'},cn.fake)
 const image=await international.upload({bytes,filename:'a.png',mimeType:'image/png'})
 await china.upload({bytes,filename:'b.png',mimeType:'image/png'})
 assert.equal(cc.calls[0].url,'https://api.superbed.cc/api/v1/upload/')
 assert.equal(cn.calls[0].url,'https://api.superbed.cn/api/v1/upload/')
 const exact='https://Pic1.imgdd.cc/i/example.png?fmt=original%2f'
 assert.equal(international.validateURL(exact),exact)
 assert.equal(china.validateURL(exact),exact)
 assert.throws(()=>international.validateURL(' '+exact),/Invalid delivery URL/)
 assert.throws(()=>china.signer(options.signingSecret).verify(international.signer(options.signingSecret).make(image)),/Unrecognized/)
 let attempts=[]
 await assert.rejects(()=>payloadClient({...options,region:'china',apiKey:'different-cn-test-key'},async(url)=>{attempts.push(url);return new Response('',{status:503})}).upload({bytes,filename:'x.png',mimeType:'image/png'}),/503/)
 assert.deepEqual(attempts,['https://api.superbed.cn/api/v1/upload/'])
})
