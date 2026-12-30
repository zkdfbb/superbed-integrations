/** Browser-safe image URL generator. It performs no network requests. */
const domainSuffixes = ['superbed.cc', 'superbed.cn', 'imgdd.cc', 'imgdb.cn'];
const fits = {cover:'cover',contain:'contain',pad:'pad',stretch:'stretch',smart:'smart',fill:'stretch',inside:'contain'};
const formats = {jpeg:'jpeg',jpg:'jpeg',webp:'webp',png:'png'};
const bounded = (v, max, name) => {
  if (typeof v !== 'number' && (typeof v !== 'string' || !/^\d+$/.test(v))) throw new Error('Invalid '+name);
  const n = Number(v);
  if (!Number.isSafeInteger(n) || n<1 || n>max) throw new Error('Invalid '+name);
  return String(n);
};
function originOf(value) {
  const u = new URL(value);
  if (u.protocol !== 'https:' || u.username || u.password || u.port || u.pathname !== '/' || u.search || u.hash) throw new Error('Expected an HTTPS origin');
  return u.origin;
}
export function deliveryURL(value, options = {}) {
  if (typeof value !== 'string' || value.length>2048 || !value) throw new Error('Invalid source image URL');
  const { baseURL, allowedOrigins = [] } = options;
  if (!Array.isArray(allowedOrigins)) throw new Error('allowedOrigins must be an array of HTTPS origins');
  const custom = allowedOrigins.map(originOf);
  if (baseURL) custom.push(originOf(baseURL));
  let u;
  if (/^https:\/\//i.test(value)) u = new URL(value);
  else {
    if (!baseURL || value.startsWith('//') || !/^(?:\/)?i\//.test(value)) throw new Error('Use a Superbed image URL or /i/ path with baseURL');
    u = new URL(value.startsWith('/') ? value : '/'+value, originOf(baseURL));
  }
  const host = u.hostname;
  if (u.protocol !== 'https:' || u.username || u.password || u.port || u.hash || !/^\/i\/.+/.test(u.pathname)
      || !domainSuffixes.some(d=>host===d || host.endsWith('.'+d)) && !custom.includes(u.origin)) {
    throw new Error('Image URL is not an allowed Superbed delivery URL');
  }
  if (/(?:^|\/)(?:\.\.?)(?:\/|$)|%2f|%5c|%00/i.test(u.pathname)) throw new Error('Invalid image path');
  return u;
}
export function transformedURL(src, modifiers = {}, options = {}) {
  const u = deliveryURL(src, options);
  for (const k of ['width','height']) {
    const v = modifiers[k];
    if (v !== undefined && v !== null && v !== 0 && v !== '0') u.searchParams.set(k==='width'?'w':'h',bounded(v,10000,k));
  }
  if (modifiers.fit != null) {
    if (!Object.hasOwn(fits, modifiers.fit)) throw new Error('Unsupported image fit');
    u.searchParams.set('fit',fits[modifiers.fit]);
  }
  if (modifiers.format != null && modifiers.format !== 'auto') {
    if (!Object.hasOwn(formats, modifiers.format)) throw new Error('Unsupported image format; use JPEG, WebP or PNG');
    u.searchParams.set('fmt',formats[modifiers.format]);
  }
  if (modifiers.quality != null && modifiers.quality !== 'auto') u.searchParams.set('q',bounded(modifiers.quality,100,'quality'));
  return u.href;
}
