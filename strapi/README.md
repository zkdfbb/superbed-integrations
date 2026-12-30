# Superbed Upload Provider for Strapi

A free, independent, open-source upload provider that sends supported public images
from Strapi's Media Library to Superbed. Store images on the China mainland or
international service, optionally in a particular Superbed folder. Strapi remembers
each remote image's ID and URL.

**Service requirements:** The code is MIT-licensed and free to install, with no
license key or separate plugin charge. The integration requires a Superbed API key
and a Superbed plan that includes uploading via API (Lite or higher); Superbed's service fees, quotas
and terms still apply. The provider is not affiliated with or endorsed by Strapi.

- [Superbed (international)](https://superbed.cc/?utm_source=strapi&utm_medium=plugin)
- [Superbed (China)](https://www.superbed.cn/?utm_source=strapi&utm_medium=plugin)
- [Terms of service](https://www.superbed.cn/terms)
- [API documentation](https://www.superbed.cn/help?utm_source=strapi&utm_medium=plugin)
- [Contact and issue reporting](https://www.superbed.cn/contact)

## Requirements and capabilities

- Strapi 5.68.0 or later within the v5 series and Node.js 22 or later (use a supported
  Strapi/Node version combination). Older Strapi versions may delete an existing
  image before attempting replacement; they are not supported.
- JPEG, PNG, GIF, WebP and AVIF images only. Non-image files, SVG and private assets
  are not supported. No external runtime dependencies.
- Works with Strapi's image sizes and responsive formats: each generated image is
  uploaded separately. Uses multipart `files` and `X-API-Key`.
- Uploads only files Strapi passes into the provider. No site scanning, pre-existing
  media migration, tracking code, or background sync.

## Install

After the package is published (or use the local package tarball for development):

```bash
npm install strapi-provider-upload-superbed
# Local testing: npm install /path/to/strapi-provider-upload-superbed-1.0.0.tgz
```

Create an API key in your Superbed account and configure the provider in
`config/plugins.ts` (or `.js` with the equivalent CommonJS export).

```ts
export default ({ env }) => ({
  upload: {
    config: {
      provider: 'strapi-provider-upload-superbed',
      providerOptions: {
        apiKey: env('SUPERBED_API_KEY'),
        region: env('SUPERBED_REGION', 'international'),
        publicAssets: true,
        maxBytes: 20 * 1024 * 1024,
        timeoutMs: 60_000,
        maxConcurrent: 4,
        maxQueued: 32,
        // folderId: env('SUPERBED_FOLDER_ID'), // optional UUID of a folder
      },
      sizeLimit: 20 * 1024 * 1024,
      actionOptions: {
        upload: {},
        uploadStream: {},
        replace: {},
        replaceStream: {},
        delete: {},
      },
    },
  },
});
```

Store `SUPERBED_API_KEY` only in a server-side environment variable or your hosting
platform's secret manager. Do not commit it, include it in admin/front-end bundles,
or place it in URLs. A project-specific Superbed folder and credential are recommended;
retain the credential separately from the Strapi database backup. Set Strapi's incoming
HTTP body limits and reverse-proxy limits to match your desired maximum upload size.

Open the Media Library and upload a non-sensitive test image. Strapi sends the original
and any generated thumbnails/responsive formats to the configured Superbed API. The
provider records a distinct file ID for each image in Strapi's `provider_metadata`.

### Displaying remote thumbnails

Strapi's default content-security policy may block remote images in the admin panel.
Add **only the real image delivery host(s)** returned by your Superbed account to the
existing `strapi::security` middleware's `img-src` directive, retaining the existing
middleware configuration and all other directives. For example, if the only returned
host is `https://cdn.example.com`, append that origin to the existing list (rather than
copying a placeholder or allowing every host).

See the official [Strapi Media Library providers documentation](https://docs.strapi.io/cms/configurations/media-library-providers)
and the [Strapi security middleware documentation](https://docs.strapi.io/cms/configurations/middlewares#security).
If remote image editing is required, also check that your actual delivery host permits
the CORS requests required by your Strapi deployment. Do not disable browser security
restrictions.

## Options

| Option | Required | Default | Description |
| --- | --- | --- | --- |
| `apiKey` | Yes | — | Server-side Superbed API key. |
| `publicAssets` | Yes | — | Must be `true`. Public URLs are accessible without signing. |
| `region` | No | `international` | `international` uses `https://api.superbed.cc`; `china` uses `https://api.superbed.cn`. |
| `folderId` | No | root folder | Superbed folder UUID. This is independent of Strapi Media Library folders. |
| `maxBytes` | No | 20 MiB | Per-image bytes allowed (1–100 MiB). The lower of Strapi's size limit and provider limit applies during size precheck. |
| `timeoutMs` | No | 60,000 | Max wait for a queued operation, and separately for its execution (milliseconds). |
| `maxConcurrent` | No | 4 | Parallel active operations (1–8). |
| `maxQueued` | No | 32 | Additional queued operations (0–128). |

Each stream is bounded and buffered for native multipart encoding; set concurrency and
size limits based on available server memory, particularly for generated responsive
formats. All requests use fixed HTTPS service endpoints and disallow redirects.
Unknown provider options and arbitrary per-file paths/options are rejected.

## Image lifecycle and limitations

- **Upload:** Strapi gets the returned public HTTPS URL and remote UUID only after
  Superbed confirms the individual file succeeded. Public links are suitable for
  publication, not for confidential assets, even if a Strapi content entry is private.
- **Delete:** the provider moves the associated remote UUID to Superbed's recycle bin
  using the file delete endpoint. It rejects missing IDs, incompatible regions
  and unconfirmed responses. Strapi's normal asset deletion triggers deletion for the
  original and its variants. An uncertain timeout is not automatically retried; check
  the account before repeating it.
- **Replace:** Superbed's upload API returns a new ID and URL. The provider implements
  `replace` and `replaceStream` to upload the replacement first and does **not** delete
  the previous matched image. This is **not** a stable-URL or atomic in-place
  overwrite. Strapi updates its media record to the returned new URL. Hard-coded or
  copied URL references outside that record may continue to serve the previous image.
  Strapi itself may delete old responsive sizes no longer present on the replacement;
  keep a backup and verify your formats/reference behavior. Review the old asset
  periodically in the configured Superbed folder; only delete it manually after
  references have been updated and you have confirmed it is no longer needed.
  When stable URLs matter, create a new media asset and update references instead.
- Do not switch regions or replace the underlying Superbed account without a migration
  plan. The provider deliberately refuses deletions when stored metadata is missing or
  points to the other service region; it never derives a deletion target from a URL.
- Like other remote upload providers, the Superbed request and Strapi's database write
  are not one transaction. A network timeout or database failure can leave an
  unreferenced asset. Review the configured folder before retrying uncertain writes.
- Switching providers is not a migration. Existing local images remain local and
  need their own migration workflow. No attempt is made to rehost them.
- Superbed service/account quotas and availability apply. No automatic outbound
  telemetry is included. Each authenticated API request identifies this integration
  with the static User-Agent `superbed-strapi-provider/1.0.0`; it makes no analytics
  requests and collects no Strapi secrets.

## Security and support

This server-side package sends selected image bytes, a Strapi-generated filename,
optional folder ID, and your Superbed credential only to the configured Superbed API.
It does not send credentials to delivery domains or follow redirects. It does not print
upstream bodies or secret values. The provider returns ordinary, non-tracking public
image URLs without requiring front-end access to the key.

Report issues through [Superbed support](https://www.superbed.cn/contact) or
support@superbed.cn. Include Node.js and Strapi versions and a sanitized error message;
never include API keys, private images, or confidential account information.

From the source repository, run `npm test` to verify the dependency-free provider locally. The test suite uses
synthetic fixtures and simulated API responses, including actual multipart serialization
against a loopback server. No API account is required for tests.
