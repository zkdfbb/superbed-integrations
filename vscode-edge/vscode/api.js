/* Shared Superbed uploader; no third-party runtime dependencies. */
'use strict';
(function () {
  const ENDPOINTS = Object.freeze({
    international: 'https://api.superbed.cc/api/v1/upload/',
    china: 'https://api.superbed.cn/api/v1/upload/'
  });
  const TYPES = Object.freeze({png:'image/png', jpg:'image/jpeg', jpeg:'image/jpeg', gif:'image/gif', webp:'image/webp', avif:'image/avif', bmp:'image/bmp', tif:'image/tiff', tiff:'image/tiff'});
  const MAX_BYTES = 32 * 1024 * 1024;
  const MAX_FILES = 30;
  function safeName(name) {
    const part = String(name || '').split(/[\\/]/).pop().replace(/[\u0000-\u001f\u007f]/g,'_');
    if (!part || !TYPES[part.split('.').pop().toLowerCase()]) throw new Error('Unsupported image format.');
    return part;
  }
  function imageType(name) {
    return TYPES[safeName(name).split('.').pop().toLowerCase()];
  }
  function imageBytes(bytes, mime) {
    const a = new Uint8Array(bytes);
    const eq = (idx, str) => Array.from(str).every((c,n)=>a[idx+n] === c.charCodeAt(0));
    if (mime === 'image/png') return a.length >= 8 && a[0]===137 && eq(1,'PNG') && a[4]===13 && a[5]===10 && a[6]===26 && a[7]===10;
    if (mime === 'image/jpeg') return a.length >= 3 && a[0]===255 && a[1]===216 && a[2]===255;
    if (mime === 'image/gif') return eq(0,'GIF87a') || eq(0,'GIF89a');
    if (mime === 'image/webp') return eq(0,'RIFF') && eq(8,'WEBP');
    if (mime === 'image/avif') {
      if (!eq(4,'ftyp')) return false;
      for (let i=8;i+3<Math.min(a.length,64);i+=4) if (eq(i,'avif') || eq(i,'avis')) return true;
      return false;
    }
    if (mime === 'image/bmp') return eq(0,'BM');
    if (mime === 'image/tiff') return (eq(0,'II')&&a[2]===42&&a[3]===0) || (eq(0,'MM')&&a[2]===0&&a[3]===42);
    return false;
  }
  function publicUrl(value) {
    if (typeof value !== 'string' || /[\u0000-\u001f\u007f]/.test(value)) throw new Error('Invalid image URL returned.');
    let u;
    try { u = new URL(value); } catch { throw new Error('Invalid image URL returned.'); }
    if (u.protocol !== 'https:' || u.username || u.password) throw new Error('Invalid image URL returned.');
    return u.href;
  }
  function md(name, url) {
    // Markdown syntax is inserted as a single literal line; escape bracket syntax.
    const alt = safeName(name).replace(/([\\\[\]])/g,'\\$1');
    return '![' + alt + '](<' + publicUrl(url).replace(/</g,'%3C').replace(/>/g,'%3E') + '>)';
  }
  function html(name, url) {
    const esc = s => String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    return '<img src="' + esc(publicUrl(url)) + '" alt="' + esc(safeName(name)) + '">';
  }
  async function upload({region, apiKey, name, bytes, folderId, signal, fetchImpl = globalThis.fetch}) {
    const endpoint = ENDPOINTS[region];
    if (!Object.hasOwn(ENDPOINTS, region) || !endpoint) throw new Error('Select a supported service region.');
    if (typeof apiKey !== 'string' || !apiKey.trim() || /[\r\n]/.test(apiKey)) throw new Error('Set an API key first.');
    const filename = safeName(name);
    if (!bytes || !bytes.byteLength || bytes.byteLength > MAX_BYTES) throw new Error('Image must be between 1 byte and 32 MiB.');
    const mime = imageType(filename);
    if (!imageBytes(bytes, mime)) throw new Error('Image content does not match its filename.');
    const form = new FormData();
    form.append('files',new Blob([bytes],{type:mime}),filename);
    if (folderId) {
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(folderId)) throw new Error('Folder ID must be a UUID.');
      form.append('folder_id',folderId);
    }
    const timeout = AbortSignal.timeout(120000);
    const joined = signal ? AbortSignal.any([signal,timeout]) : timeout;
    let response;
    try {
      response = await fetchImpl(endpoint,{method:'POST',headers:{'X-API-Key':apiKey.trim()},body:form,redirect:'error',credentials:'omit',referrerPolicy:'no-referrer',signal:joined});
    } catch {
      if (signal && signal.aborted) throw new Error('Upload cancelled; check your account before retrying.');
      throw new Error('Image upload could not be confirmed. Check your connection and account before retrying.');
    }
    if (response.status === 401 || response.status === 403) throw new Error('API access denied. Check your API key, region, and plan.');
    if (response.status === 429) throw new Error('Upload limit reached. Try again later.');
    if (!response.ok) throw new Error('Superbed returned HTTP ' + response.status + '.');
    let data;
    try { data = await response.json(); } catch { throw new Error('Invalid upload response.'); }
    const result = data?.files?.[0];
    if (data?.success !== true || data?.succeed !== 1 || data?.failed !== 0 || data?.files?.length !== 1 || typeof result?.id !== 'string' || !result.id) {
      throw new Error('Superbed did not confirm this image upload. Check your account before retrying.');
    }
    return {id:result.id,url:publicUrl(result.url),name:filename};
  }
  const api = { ENDPOINTS,TYPES,MAX_BYTES,MAX_FILES, safeName,imageType,imageBytes,publicUrl,md,html,upload };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.SuperbedAPI = api;
})();
