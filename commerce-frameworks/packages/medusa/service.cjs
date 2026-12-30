'use strict';
const { Readable } = require('node:stream');
const { client } = require('./client.cjs');
function isImage(bytes, type) {
  if(type==='image/png')return bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
  if(type==='image/jpeg')return bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
  if(type==='image/gif')return /^GIF8[79]a$/.test(bytes.subarray(0,6).toString());
  if(type==='image/webp')return bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP';
  if(['image/bmp','image/x-ms-bmp'].includes(type))return bytes.subarray(0,2).toString()==='BM';
  return false;
}
function decodeImage(value,type,maxBytes) {
  if (typeof value!=='string'||!value||value.length>Math.ceil(maxBytes/3)*4+4) throw Error('Missing image or size limit exceeded');
  // Medusa DTO defines base64; its own local provider also accepts binary (latin-1) content.
  const b64=Buffer.from(value,'base64');
  if (b64.toString('base64')===value && b64.length<=maxBytes && isImage(b64,type)) return b64;
  if ([...value].some(c=>c.codePointAt(0)>255)) throw Error('Invalid binary image data');
  const raw=Buffer.from(value,'latin1');
  if(raw.length>maxBytes||!isImage(raw,type)) throw Error('MIME type or image bytes are invalid');
  return raw;
}
const makeService = (AbstractFileProviderService, fetchImpl=globalThis.fetch) => class SuperbedFileProviderService extends AbstractFileProviderService {
  static identifier='superbed';
  static validateOptions(options) {const c=client(options,fetchImpl); c.signer(options.signingSecret);}
  constructor(_dependencies,options) {
    super();
    this.api=client(options,fetchImpl);
    this.keys=this.api.signer(options.signingSecret);
  }
  async upload(file) {
    if(file?.access!=='public') throw Error('Superbed provider supports explicit public images only');
    const bytes=decodeImage(file.content,file.mimeType,this.api.maxBytes);
    const image=await this.api.upload({bytes,filename:file.filename,mimeType:file.mimeType});
    return {url:image.url,key:this.keys.make(image)};
  }
  async delete(files) {
    const values=Array.isArray(files)?files:[files];
    const ids=values.map(f=>this.keys.verify(f.fileKey).id);
    for(let i=0;i<ids.length;i+=100) await this.api.trash(ids.slice(i,i+100));
  }
  async getPresignedDownloadUrl(file) { return this.keys.verify(file.fileKey).url; }
  async getAsBuffer(file) {return this.api.download(this.keys.verify(file.fileKey).url);}
  async getDownloadStream(file) {return Readable.from([await this.getAsBuffer(file)]);}
  async getUploadStream() {throw Error('Streaming upload is unsupported because Superbed allocates file keys after upload; use upload()');}
  async getPresignedUploadUrl() {throw Error('Direct/presigned upload is unsupported; use server-side upload()');}
};
module.exports={makeService,decodeImage};
