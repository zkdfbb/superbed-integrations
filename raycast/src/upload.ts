import { open, lstat } from "node:fs/promises";
import { constants } from "node:fs";
import { basename, extname, isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";

export const endpoint = "https://api.superbed.cc/api/v1/upload/";
export const destinationLabel = "Superbed (.cc)";
export const maxFiles = 10;
export const maxBytes = 20 * 1024 * 1024;
// Earlier preview preferences are intentionally not read or migrated.
export type Settings = { ccApiKey?: string };
export type Config = { key: string; endpoint: string };
export type Snapshot = {
  path: string;
  filename: string;
  mime: string;
  size: number;
  dev: number;
  ino: number;
  mtimeMs: number;
  ctimeMs: number;
};
export type Result = { filename: string; id: string; url: string };
export class UploadError extends Error {}
const types: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".bmp": "image/bmp",
};

export function configuration(settings: Settings): Config {
  const key = settings.ccApiKey?.trim();
  if (!key || /[\r\n]/.test(key))
    throw new UploadError(
      "Set your Superbed .cc API key in Extension Preferences.",
    );
  return { key, endpoint };
}
function localPath(value: string): string {
  try {
    if (value.startsWith("file:")) value = fileURLToPath(value);
    if (!isAbsolute(value) || value.includes("\0")) throw new Error();
    return value;
  } catch {
    throw new UploadError("Choose a local image file, not a web link.");
  }
}
function safeName(value: string): string {
  return (
    basename(value)
      // eslint-disable-next-line no-control-regex -- sanitize filenames before multipart encoding
      .replace(/[\x00-\x1f\x7f"\\]/g, "_")
      .slice(0, 180) || "image"
  );
}
export async function reviewPaths(values: string[]): Promise<Snapshot[]> {
  if (values.length < 1 || values.length > maxFiles)
    throw new UploadError("Select 1–10 image files.");
  const snapshots: Snapshot[] = [];
  const seen = new Set<string>();
  for (const raw of values) {
    const path = localPath(raw);
    const mime = types[extname(path).toLowerCase()];
    if (!mime)
      throw new UploadError(
        "Supported types: PNG, JPEG, GIF, WebP, AVIF and BMP.",
      );
    let st;
    try {
      st = await lstat(path);
    } catch {
      throw new UploadError("A selected image could not be read.");
    }
    if (
      !st.isFile() ||
      st.isSymbolicLink() ||
      st.size < 1 ||
      st.size > maxBytes
    )
      throw new UploadError(
        "Use regular image files, 1 byte to 20 MiB. Symbolic links and directories are unsupported.",
      );
    const identity = st.dev + ":" + st.ino;
    if (seen.has(identity)) continue;
    seen.add(identity);
    snapshots.push({
      path,
      filename: safeName(path),
      mime,
      size: st.size,
      dev: st.dev,
      ino: st.ino,
      mtimeMs: st.mtimeMs,
      ctimeMs: st.ctimeMs,
    });
  }
  return snapshots;
}
function matches(
  st: {
    size: number;
    dev: number;
    ino: number;
    mtimeMs: number;
    ctimeMs: number;
  },
  s: Snapshot,
) {
  return (
    st.size === s.size &&
    st.dev === s.dev &&
    st.ino === s.ino &&
    st.mtimeMs === s.mtimeMs &&
    st.ctimeMs === s.ctimeMs
  );
}
function imageSignature(bytes: Buffer, mime: string): boolean {
  const ascii = (start: number, end: number) =>
    bytes.toString("ascii", start, end);
  if (mime === "image/png")
    return bytes
      .subarray(0, 8)
      .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (mime === "image/jpeg")
    return bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  if (mime === "image/gif") return ["GIF87a", "GIF89a"].includes(ascii(0, 6));
  if (mime === "image/webp")
    return ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP";
  if (mime === "image/bmp") return ascii(0, 2) === "BM";
  if (mime === "image/avif")
    return (
      ascii(4, 8) === "ftyp" &&
      /avif|avis/.test(ascii(8, Math.min(64, bytes.length)))
    );
  return false;
}
async function readSnapshot(s: Snapshot): Promise<Buffer> {
  try {
    const handle = await open(
      s.path,
      constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
    );
    try {
      const st = await handle.stat();
      if (!st.isFile() || !matches(st, s))
        throw new UploadError(
          "An image changed after review. Select it again.",
        );
      const data = Buffer.alloc(s.size);
      let offset = 0;
      while (offset < s.size) {
        const { bytesRead } = await handle.read(
          data,
          offset,
          s.size - offset,
          offset,
        );
        if (!bytesRead) break;
        offset += bytesRead;
      }
      if (offset !== s.size || !matches(await handle.stat(), s))
        throw new UploadError(
          "An image changed while being read. Select it again.",
        );
      if (!imageSignature(data, s.mime))
        throw new UploadError(
          "One selected file does not match its image type.",
        );
      return data;
    } finally {
      await handle.close();
    }
  } catch (e) {
    if (e instanceof UploadError) throw e;
    throw new UploadError("A selected image could not be read safely.");
  }
}

function validatedUrl(raw: unknown): string {
  if (
    typeof raw !== "string" ||
    !/^https:\/\//i.test(raw) ||
    raw.length > 8192 ||
    // eslint-disable-next-line no-control-regex -- reject unsafe characters in remote URL
    /[\s\x00-\x1f\x7f<>\\]/.test(raw)
  )
    throw new UploadError("Superbed returned an invalid link.");
  try {
    const url = new URL(raw);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.port ||
      url.hash ||
      !url.hostname
    )
      throw new Error();
    return raw;
  } catch {
    throw new UploadError("Superbed did not return a safe HTTPS link.");
  }
}
export async function uploadOne(
  s: Snapshot,
  config: Config,
  signal: AbortSignal,
  transport: typeof fetch = fetch,
): Promise<Result> {
  if (config.endpoint !== endpoint || !config.key || /[\r\n]/.test(config.key))
    throw new UploadError("Invalid upload configuration.");
  signal.throwIfAborted();
  const bytes = await readSnapshot(s);
  signal.throwIfAborted();
  const form = new FormData();
  form.append(
    "files",
    new Blob([new Uint8Array(bytes)], { type: s.mime }),
    s.filename,
  );
  let response: Response;
  try {
    response = await transport(endpoint, {
      method: "POST",
      headers: { "X-API-Key": config.key, Accept: "application/json" },
      body: form,
      redirect: "error",
      credentials: "omit",
      signal: AbortSignal.any([signal, AbortSignal.timeout(120_000)]),
    });
  } catch {
    throw new UploadError(
      signal.aborted
        ? "Upload canceled. Check your account before retrying."
        : "Could not reach Superbed securely. Redirects are not allowed. Check your connection and account before retrying.",
    );
  }
  if (response.redirected || (response.url && response.url !== endpoint))
    throw new UploadError("Unexpected upload destination.");
  if (response.status === 401 || response.status === 403)
    throw new UploadError(
      "API access denied. Check your .cc key and subscription.",
    );
  if (response.status === 429)
    throw new UploadError("Upload limit reached. Check your account.");
  if (!response.ok)
    throw new UploadError("Superbed could not accept the image.");
  let data;
  try {
    data = await response.json();
  } catch {
    throw new UploadError("Unexpected Superbed response.");
  }
  if (
    data?.success !== true ||
    data.total !== 1 ||
    data.succeed !== 1 ||
    data.failed !== 0 ||
    !Array.isArray(data.files) ||
    data.files.length !== 1
  )
    throw new UploadError("Superbed did not confirm a successful upload.");
  const f = data.files[0];
  if (
    typeof f?.id !== "string" ||
    !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(f.id)
  )
    throw new UploadError("Unexpected file identifier.");
  return { filename: s.filename, id: f.id, url: validatedUrl(f.url) };
}
export async function uploadBatch(
  snapshots: Snapshot[],
  config: Config,
  signal: AbortSignal,
  transport: typeof fetch = fetch,
) {
  const results: Result[] = [];
  try {
    if (!snapshots.length || snapshots.length > maxFiles)
      throw new UploadError("Select 1–10 image files.");
    for (const image of snapshots) {
      signal.throwIfAborted();
      results.push(await uploadOne(image, config, signal, transport));
    }
    return { results, error: undefined };
  } catch (e) {
    return {
      results,
      error:
        e instanceof UploadError
          ? e.message
          : "Upload canceled or failed. Check your account before retrying.",
    };
  }
}
export function markdown(results: Result[]): string {
  return results.map((r) => "![image](<" + r.url + ">)").join("\n");
}
