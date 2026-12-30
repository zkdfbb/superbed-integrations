# Superbed File Provider for Medusa

A **public raster image** file provider for Medusa v2. It uploads to Superbed from the server using the existing API, returns the image URL and an opaque signed file key, and supports retrieval and owned-file trash operations.

## Installation

```sh
npm install medusa-plugin-superbed-file
```

Register it under the File Module in `medusa-config.ts`. Keep credentials in server-only environment variables.

```ts
import { defineConfig, Modules } from '@medusajs/framework/utils'

export default defineConfig({
  modules: {
    [Modules.FILE]: {
      resolve: '@medusajs/medusa/file',
      options: {
        providers: [{
          resolve: 'medusa-plugin-superbed-file',
          id: 'superbed',
          options: {
            apiKey: process.env.SUPERBED_CC_API_KEY,
            signingSecret: process.env.SUPERBED_SIGNING_SECRET,
          },
        }],
      },
    },
  },
})
```

Preserve other project settings when editing this example. Create a stable unique secret of at least 32 characters, e.g. using `openssl rand -hex 32`. Back it up securely; changing it invalidates existing signed keys. The upload API is fixed to api.superbed.cc for this e-commerce integration, and typically returns direct pic1.imgdd.cc links. Configure an API key issued for that host. No China API or fallback is available; the API-supplied URL is retained without domain rewriting. The old draft international signing format is preserved. Previous draft China signed keys are not recognized. Optional settings: `folderId` (UUID), `maxBytes` (at most 20 MiB), `timeoutMs`, and `allowedOrigins` (explicit trusted HTTPS delivery origins).

## Use and limitations

Explicitly request `access: "public"` when uploading through the File Module. Only JPEG, PNG, GIF, WebP and BMP are accepted; this is not a general-purpose replacement for storage of private documents or CSV imports. No direct browser/presigned upload, streaming upload, signed-private URL, or automatic migration. Downloads are bounded and buffered; do not deploy as the only file provider if your other workflows need these unsupported capabilities. Validate the Admin and custom upload workflows before deployment. Deletion requires a signed file key issued by the same installation and a confirmed trash response; failures are reported rather than implied successful.

Validated with Medusa framework 2.25.7 using the actual ModuleProvider and AbstractFileProviderService with a synthetic API. Full Medusa Admin flow and real credentials have not been tested. Free source package; a Superbed account and API-enabled plan are required, and service usage may cost money.

[Superbed](https://www.superbed.cc/?utm_source=medusa&utm_medium=plugin&utm_campaign=superbed_integrations) · [Medusa file provider documentation](https://docs.medusajs.com/resources/infrastructure-modules/file)
