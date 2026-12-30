import shared from './client.cjs'
import { basename } from 'node:path/posix'
const { client }=shared;
function validatePath(path) {
  if(typeof path!=='string'||path.length>1024||!path||path.startsWith('/')||path.includes('\\')||
    path.split('/').some(s=>!s||s==='.'||s==='..'||/[\x00-\x1f\x7f]/.test(s))) throw Error('Invalid Payload storage path')
  return path
}
function filePath(prefix,filename){
  if(typeof filename!=='string'||filename!==basename(filename)||filename.includes('\\')) throw Error('Invalid file name')
  return validatePath(prefix?prefix+'/'+filename:filename)
}
function representation(doc,filename,isOriginal){
  if(!doc) return null;
  if(isOriginal&&doc.original?.filename===filename)return doc.original;
  if(doc.filename===filename)return doc;
  if(doc.original?.filename===filename)return doc.original;
  return Object.values(doc.variants||doc.sizes||{}).find(f=>f?.filename===filename)||null
}
export function createSuperbedAdapter(options, fetchImpl=globalThis.fetch) {
  if(options?.publicOnly!==true) throw Error('Set publicOnly:true only on intentionally public image collections')
  const api=client(options,fetchImpl)
  const registry=options.registry
  for(const method of ['get','putIfAbsent','claimDelete','finishDelete','resetDelete']) {
    if(typeof registry?.[method]!=='function') throw Error('A persistent registry is required: '+method)
  }
  const namespace=options.namespace
  if(typeof namespace!=='string'||!namespace||namespace.length>100) throw Error('Stable storage namespace required')
  return ({collection,prefix=''})=>{
    if(!collection?.slug) throw Error('Missing collection')
    if(prefix) validatePath(prefix)
    // Use Payload's non-composite path mode. If a document's stored prefix is
    // present it is already the effective location; no prefix guessing.
    const key=storageFilePath=>JSON.stringify([api.region,namespace,collection.slug,validatePath(storageFilePath)]);
    const put=async ({storageFilePath,bytes,filename,mimeType,owner})=>{
      const k=key(storageFilePath)
      if(await registry.get(k)) throw Error('Destination already exists; use unique filenames or a distinct object path')
      const record=await api.upload({bytes,filename,mimeType})
      // Atomic uniqueness guard. Do not remove possibly committed uploads on ambiguous DB failure.
      if (!await registry.putIfAbsent(k,{...record,mime:mimeType,owner})) {
        await api.trash([record.id])
        throw Error('Destination was concurrently created')
      }
      return record
    }
    const remove=async ({storageFilePath,doc})=>{
      const k=key(storageFilePath)
      const row=await registry.get(k)
      if(!row) return // No owned mapping; do not delete anything
      if(doc?.id===undefined||row.owner!==String(doc.id)) throw Error('Storage asset belongs to a different document')
      if(!await registry.claimDelete(k,row.id)) throw Error('Storage deletion is already in progress')
      try {await api.trash([row.id]);await registry.finishDelete(k,row.id)}
      catch(err) {
        // Restoration leaves a retriable record if the API reports failure.
        await registry.resetDelete(k,row.id)
        throw err
      }
    }
    return {
      name:'superbed',supportsTempFiles:false,
      async handleUpload({file,storageFilePath,data}) {
        if(!file?.buffer||file.tempFilePath)throw Error('Server-buffered public image uploads only')
        if(data?.id===undefined) throw Error('Upload must belong to a persisted Payload document')
        await put({storageFilePath,bytes:file.buffer,filename:file.filename,mimeType:file.mimeType,owner:String(data.id)})
      },
      handleDelete:remove,
      // Do not define generateURL: Payload retains its own authorized media
      // endpoint URL. After the endpoint authorizes the request, redirect to
      // the registered public CDN URL. Direct CDN URLs are public by design.
      async staticHandler(req,{doc,params:{filename,isOriginal,prefix:requestedPrefix}}) {
        if(!doc){
          // Some public collections skip document resolution in Payload's
          // endpoint. Resolve through the normal access-checked Local API.
          const clauses=[{filename:{equals:filename}},...(typeof collection.upload==='object'?(collection.upload.imageSizes||[]).map(size=>({['sizes.'+size.name+'.filename']:{equals:filename}})):[])]
          if(typeof req?.payload?.find!=='function') return new Response(null,{status:404})
          const found=await req.payload.find({collection:collection.slug,where:{or:clauses},overrideAccess:false,req,depth:0,limit:2,showHiddenFields:true})
          // Ambiguous filenames are not authorized for redirect.
          if(found.docs?.length!==1) return new Response(null,{status:404})
          doc=found.docs[0]
        }
        const rep=representation(doc,filename,isOriginal)
        if(!rep) return new Response(null,{status:404})
        if(requestedPrefix && requestedPrefix!==doc.prefix) return new Response(null,{status:404})
        let row; try {
          const {getStorageFilePath}=await import('@payloadcms/plugin-cloud-storage/utilities')
          const resolved=await getStorageFilePath({collection,collectionPrefix:prefix,doc,filename,req,useCompositePrefixes:false})
          row=await registry.get(key(resolved))
        } catch {return new Response(null,{status:404})}
        if(!row||row.state!=='ready'||row.owner!==String(doc.id))return new Response(null,{status:404})
        return Response.redirect(api.validateURL(row.url),302)
      },
    }
  }
}
