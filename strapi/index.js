'use strict';

const { Buffer } = require('node:buffer');
const { Readable } = require('node:stream');

const ENDPOINTS = Object.freeze({
  international: 'https://api.superbed.cc',
  china: 'https://api.superbed.cn',
});

const EXTENSIONS = Object.freeze({
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/gif': '.gif',
  'image/webp': '.webp',
  'image/avif': '.avif',
});
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MiB = 1024 * 1024;
const ERROR_PREFIX = 'Superbed: ';
const fail = (message) => new Error(ERROR_PREFIX + message);

function integer(value, fallback, min, max, label) {
  if (value === undefined) return fallback;
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw fail(`${label} must be an integer between ${min} and ${max}`);
  }
  return value;
}

function configuration(options) {
  if (options === null || typeof options !== 'object' || Array.isArray(options)) {
    throw fail('providerOptions are required');
  }
  const allowed = new Set(['apiKey', 'region', 'folderId', 'publicAssets', 'maxBytes', 'timeoutMs', 'maxConcurrent', 'maxQueued']);
  for (const key of Object.keys(options)) {
    if (!allowed.has(key)) throw fail('Unsupported provider option; use only the documented options');
  }
  if (typeof options.apiKey !== 'string' || !options.apiKey.trim() || !/^[!-~]+$/.test(options.apiKey)) {
    throw fail('A valid server-side API key is required');
  }
  if (options.publicAssets !== true) {
    throw fail('Set publicAssets: true only for media intended to be publicly accessible');
  }
  const region = options.region ?? 'international';
  if (!Object.hasOwn(ENDPOINTS, region)) throw fail('region must be international or china');
  const folderId = options.folderId;
  if (folderId !== undefined && (typeof folderId !== 'string' || !UUID.test(folderId))) {
    throw fail('folderId must be a UUID');
  }
  return {
    apiKey: options.apiKey,
    region,
    folderId,
    baseURL: ENDPOINTS[region],
    maxBytes: integer(options.maxBytes, 20 * MiB, 1, 100 * MiB, 'maxBytes'),
    timeoutMs: integer(options.timeoutMs, 60_000, 100, 300_000, 'timeoutMs'),
    maxConcurrent: integer(options.maxConcurrent, 4, 1, 8, 'maxConcurrent'),
    maxQueued: integer(options.maxQueued, 32, 0, 128, 'maxQueued'),
  };
}

function makeLimiter(maxConcurrent, maxQueued, timeoutMs) {
  let active = 0;
  const queue = [];
  const release = () => {
    if (queue.length) {
      const next = queue.shift();
      clearTimeout(next.timer);
      next.resolve(release);
    } else active--;
  };
  return async () => {
    if (active < maxConcurrent) {
      active++;
      return release;
    }
    if (queue.length >= maxQueued) throw fail('Too many concurrent operations; try again later');
    return new Promise((resolve, reject) => {
      const item = { resolve, timer: null };
      item.timer = setTimeout(() => {
        const index = queue.indexOf(item);
        if (index >= 0) queue.splice(index, 1);
        reject(fail('Queued operation timed out'));
      }, timeoutMs);
      queue.push(item);
    });
  };
}

function imageMime(file) {
  const mime = file?.mime;
  if (typeof mime !== 'string' || !Object.hasOwn(EXTENSIONS, mime)) {
    throw fail('Only JPEG, PNG, GIF, WebP, and AVIF images are supported');
  }
  return mime;
}

function uploadName(file) {
  const extension = EXTENSIONS[imageMime(file)];
  // Strapi supplies a unique hash for originals and every generated format.
  // Never use its raw original filename or its extension for the remote path.
  const hash = file?.hash;
  if (typeof hash !== 'string' || !/^[\p{L}\p{N}_. -]{1,200}$/u.test(hash) || /^\.+$/.test(hash)) {
    throw fail('Invalid Strapi file hash');
  }
  return hash + extension;
}

function checkDeclaredSize(file, limit) {
  if (typeof file?.sizeInBytes === 'number' && (!Number.isFinite(file.sizeInBytes) || file.sizeInBytes < 0 || file.sizeInBytes > limit)) {
    throw fail('Image exceeds configured size limit');
  }
  // Strapi's size field is kB, but may be rounded after optimization.
  if (typeof file?.size === 'number' && (!Number.isFinite(file.size) || file.size < 0 || (file.sizeInBytes === undefined && file.size * 1000 > limit))) {
    throw fail('Image exceeds configured size limit');
  }
}

async function boundedStream(stream, maxBytes, signal) {
  if (!(stream instanceof Readable)) throw fail('Expected a Node.js readable stream');
  const abort = () => stream.destroy(fail('Operation timed out'));
  if (signal.aborted) throw fail('Operation timed out');
  signal.addEventListener('abort', abort, { once: true });
  try {
    const chunks = [];
    let byteCount = 0;
    for await (const chunk of stream) {
      if (!(chunk instanceof Uint8Array)) throw fail('Invalid stream chunk');
      byteCount += chunk.byteLength;
      if (byteCount > maxBytes) throw fail('Image exceeds configured size limit');
      chunks.push(chunk);
    }
    if (byteCount === 0) throw fail('Empty images cannot be uploaded');
    return Buffer.concat(chunks, byteCount);
  } catch (err) {
    stream.destroy();
    if (err instanceof Error && err.message.startsWith(ERROR_PREFIX)) throw err;
    throw fail('Could not read image stream');
  } finally {
    signal.removeEventListener('abort', abort);
  }
}

async function limitedJson(response) {
  // Keep malformed or oversized remote replies from exhausting the Strapi process.
  if (!response.body) throw fail('Response body is missing');
  const chunks = [];
  let bytes = 0;
  for await (const chunk of response.body) {
    bytes += chunk.byteLength;
    if (bytes > MiB) throw fail('Response body exceeded the limit');
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks, bytes).toString('utf8'));
  } catch {
    throw fail('Invalid JSON response');
  }
}

function parseUrl(value) {
  if (typeof value !== 'string' || value.length > 8192) throw fail('Invalid public URL in upload response');
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.hash) throw new Error();
    return url.href;
  } catch {
    throw fail('Invalid HTTPS public URL in upload response');
  }
}

function parseUpload(body) {
  if (body?.success !== true || body?.total !== 1 || body?.succeed !== 1 || body?.failed !== 0 ||
      !Array.isArray(body.files) || body.files.length !== 1) {
    throw fail('Image upload was not confirmed');
  }
  const file = body.files[0];
  if (typeof file?.id !== 'string' || !UUID.test(file.id)) throw fail('Missing or invalid uploaded file ID');
  return { id: file.id, url: parseUrl(file.url) };
}

function getMetadata(file, region) {
  const metadata = file?.provider_metadata;
  if (metadata?.superbedVersion !== 1 ||
      metadata.superbedRegion !== region ||
      typeof metadata.superbedFileId !== 'string' ||
      !UUID.test(metadata.superbedFileId)) {
    throw fail('Missing or incompatible Superbed file metadata; no file was deleted');
  }
  return metadata;
}

function confirmDelete(body, id) {
  if (body?.trashed_count !== 1 || body?.failed_count !== 0 || body?.results?.total !== 1 ||
      !Array.isArray(body.results.trashed) || body.results.trashed.length !== 1 ||
      (typeof body.results.trashed[0] !== 'string' || body.results.trashed[0].toLowerCase() !== id.toLowerCase()) ||
      !Array.isArray(body.results.failed) || body.results.failed.length !== 0) {
    throw fail('Remote deletion could not be confirmed; check the Superbed recycle bin before retrying');
  }
}

// Strapi dynamically loads CommonJS providers and calls their init function.
function init(providerOptions) {
  const settings = configuration(providerOptions);
  const acquire = makeLimiter(settings.maxConcurrent, settings.maxQueued, settings.timeoutMs);

  async function operation(fn) {
    const release = await acquire();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), settings.timeoutMs);
    try {
      return await fn(controller.signal);
    } finally {
      clearTimeout(timer);
      release();
    }
  }

  async function request(path, body, signal, json = false) {
    try {
      const headers = {
        'X-API-Key': settings.apiKey,
        'Accept': 'application/json',
        'User-Agent': 'superbed-strapi-provider/1.0.0',
      };
      if (json) headers['Content-Type'] = 'application/json';
      const response = await fetch(settings.baseURL + path, {
        method: 'POST',
        headers,
        body: json ? JSON.stringify(body) : body,
        signal,
        redirect: 'error',
        cache: 'no-store',
      });
      if (!response.ok) {
        await response.body?.cancel();
        // Never reflect an upstream response body, credential or request data.
        throw fail(`Request failed (HTTP ${response.status})`);
      }
      return await limitedJson(response);
    } catch (err) {
      if (err instanceof Error && err.message.startsWith(ERROR_PREFIX)) throw err;
      if (signal.aborted) throw fail('Request timed out; upload outcome may be uncertain');
      throw fail('Network or invalid response error; operation outcome may be uncertain');
    }
  }

  async function uploadInternal(file, streamMode, customOptions) {
    if (customOptions && Object.keys(customOptions).length !== 0) {
      throw fail('Per-file upload options are not supported');
    }
    if (file?.path) throw fail('Per-file storage paths are not supported; use folderId in providerOptions');
    const mime = imageMime(file);
    const name = uploadName(file);
    checkDeclaredSize(file, settings.maxBytes);
    return operation(async (signal) => {
      const bytes = streamMode
        ? await boundedStream(file.stream, settings.maxBytes, signal)
        : file.buffer;
      if (!Buffer.isBuffer(bytes)) throw fail('Expected an image Buffer');
      if (bytes.byteLength === 0) throw fail('Empty images cannot be uploaded');
      if (bytes.byteLength > settings.maxBytes) throw fail('Image exceeds configured size limit');
      const form = new FormData();
      form.set('files', new Blob([bytes], { type: mime }), name);
      if (settings.folderId) form.set('folder_id', settings.folderId);
      const uploaded = parseUpload(await request('/api/v1/upload/', form, signal));
      // Commit URL and durable provider ID only after a confirmed upload.
      file.url = uploaded.url;
      file.provider_metadata = {
        superbedVersion: 1,
        superbedRegion: settings.region,
        superbedFileId: uploaded.id,
      };
    });
  }

  async function upload(file, customOptions) {
    return uploadInternal(file, false, customOptions);
  }
  async function uploadStream(file, customOptions) {
    try {
      return await uploadInternal(file, true, customOptions);
    } catch (err) {
      // Strapi may have opened a file descriptor before the request was rejected.
      if (file?.stream instanceof Readable) file.stream.destroy();
      throw err;
    }
  }

  async function replace(newFile, oldFile, customOptions) {
    getMetadata(oldFile, settings.region);
    // Superbed has no stable, in-place replacement API. Keep the old asset
    // (and URL) usable if Strapi fails to save its new media record.
    return upload(newFile, customOptions);
  }
  async function replaceStream(newFile, oldFile, customOptions) {
    getMetadata(oldFile, settings.region);
    return uploadStream(newFile, customOptions);
  }

  async function remove(file, customOptions) {
    if (customOptions && Object.keys(customOptions).length !== 0) {
      throw fail('Per-file delete options are not supported');
    }
    const { superbedFileId } = getMetadata(file, settings.region);
    await operation(async (signal) => {
      const body = await request('/api/v1/files/batch/delete', { file_ids: [superbedFileId] }, signal, true);
      confirmDelete(body, superbedFileId);
    });
  }

  return {
    upload,
    uploadStream,
    delete: remove,
    replace,
    replaceStream,
    checkFileSize(file, { sizeLimit } = {}) {
      imageMime(file);
      const limit = typeof sizeLimit === 'number' && Number.isFinite(sizeLimit) && sizeLimit > 0
        ? Math.min(sizeLimit, settings.maxBytes) : settings.maxBytes;
      checkDeclaredSize(file, limit);
    },
    isPrivate: () => false,
    getSignedUrl(file) { return file; },
  };
}

module.exports = { init };
