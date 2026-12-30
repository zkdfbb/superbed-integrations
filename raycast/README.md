# Superbed Image Uploader

Upload chosen images to Superbed directly from Raycast for macOS, and copy their HTTPS URLs or Markdown image links. No PicGo, helper app, separate Node installation, or additional backend is needed by users installing through Raycast.

## Requirements

- Raycast for macOS.
- Your own Superbed account and an API-enabled subscription (Lite or higher).
  The extension and public store distribution are free; Superbed's upload API
  is a paid service. See the current [account and plan options](https://www.superbed.cc/?utm_source=raycast&utm_medium=extension).
- An internet connection for uploads.

Open Extension Preferences and explicitly enter your Superbed .cc API key
in the native password preference. Credentials from earlier previews are
not reused automatically. See [Superbed API documentation](https://www.superbed.cc/help?utm_source=raycast&utm_medium=extension).

## Commands

- **Upload Images**: choose local files using Raycast's file picker.
- **Upload Selected Images**: start with image files selected in Finder.
- **Upload Clipboard Image**: copy a local image file in Finder, then run the
  command. It reads only the current clipboard as a file reference. Raw
  screenshot clipboard bitmaps and copied web links are not supported; save
  screenshots as local image files first.

For each command:

1. Select up to 10 PNG, JPEG, GIF, WebP, AVIF or BMP files, no more than
   20 MiB each.
2. Select **Review Images**. Review the selected filenames and sizes
   and the fixed .cc destination.
3. Select **Upload All Images…** and confirm that these images are intended to
   be shared. Images are uploaded sequentially.
4. Copy a returned direct URL or Markdown link from the result list. After a
   partial failure, confirmed uploads remain visible; the batch stops without
   automatic retries. If a request failed or was canceled, check your account
   before retrying because the server might have saved the image.

The selected files are read without modification; changes after review,
symlinks, directories, and files with mismatched image signatures are rejected.
No clipboard content is overwritten unless you explicitly choose a copy action.

## Privacy and network

Only after confirmation does the extension send the selected image bytes,
embedded metadata, sanitized filename, media type and selected API key to the
fixed HTTPS API:
- `https://api.superbed.cc/api/v1/upload/`

The key goes in the `X-API-Key` header. The extension uses Raycast's built-in
password preferences, which Raycast documents as encrypted local storage.
It never writes a key to a file, prints raw request errors, follows redirects,
uploads in the background, monitors your clipboard, scans folders, or sends
telemetry. No other server receives upload requests. Validated HTTPS links are returned
exactly as the API supplies them, with no host, path or query rewriting. Returning a link may
make the image public, including embedded metadata. Do not upload confidential
material. See the [service privacy policy](https://www.superbed.cc/privacy?lang=en-US)
and [terms](https://www.superbed.cc/terms). Optional account/docs links carry
only a static referral label, and open only when you choose them.

## Development

Use a development machine with supported Node.js and npm. Install Raycast on
macOS for native testing.

```sh
npm ci
npm test
npm run typecheck
npm run build
npm run lint
npm run dev
```

The build command uses Raycast's official distribution builder. Tests execute
all three bundled source command entry points using a simulated Raycast host and
a mock API; no network access or real credentials are required. Native client
testing is separate.

This extension is an independent Superbed integration and is not a first-party
Raycast product. Contact support@superbed.cn for Superbed API questions.

MIT License.
