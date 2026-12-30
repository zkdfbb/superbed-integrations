# Superbed Storage for Payload CMS

A server-side adapter for **intentionally public image collections**. Payload's media endpoint resolves the owned file and redirects to the public Superbed CDN. The public CDN URL itself is not protected by Payload access control.

```sh
npm install payload-storage-superbed @payloadcms/plugin-cloud-storage@3.97.0
```

```ts
import { buildConfig } from 'payload'
import { superbedStorage, SqliteRegistry } from 'payload-storage-superbed'

const registry = new SqliteRegistry('/persistent-volume/superbed.sqlite')
export default buildConfig({
  // Keep your existing database, secret, and upload-enabled collection config.
  plugins: [superbedStorage({
    apiKey: process.env.SUPERBED_CC_API_KEY,
    region: 'international', // recommended for direct image URLs
    publicOnly: true,
    namespace: 'unique-store-id',
    registry,
    collections: { media: { prefix: 'media' } },
  })],
})
```

Node >=22.13 required for node:sqlite; tested with Node 24. Keep the registry on permanent storage and back it up along with Payload's database. Use a unique namespace and independent API credentials per deployment. Region international (default) uses api.superbed.cc and is recommended for direct URLs such as pic1.imgdd.cc. Optional region china uses api.superbed.cn and may return redirecting URLs. Use the corresponding separate API key (e.g. SUPERBED_CN_API_KEY), not the CC key, and never automatically fall back. The persistent registry includes region in the storage key to prevent cross-region deletion; do not switch an existing collection across regions without a managed migration. The API-supplied URL is not rewritten. The registry records actual API file IDs and Payload owner IDs, and never derives deletion IDs from supplied URLs or file names. For distributed deployments, implement a durable shared registry with atomic compare-and-set semantics; do not use isolated local copies of SQLite.

Only intentionally public images; no private objects, client upload, temporary-file streaming, or arbitrary content. Use unique file names/paths, no overwrite or automatic migration. Use the standard non-composite prefix mode. Existing media are not imported automatically. The network API and Payload DB cannot share a transaction; orphaned uploads or deletion ambiguity are possible on interruption and require admin reconciliation. Do not activate on an existing production collection until migration and failure handling are verified.

Server-side plugin registration, actual Payload cloud storage hooks, persistent registry, redirects and owner-checked deletion were verified with Payload 3.97.0 and a synthetic image API. Full running CMS, image variants and replacement flows have not yet been end-to-end tested. This free adapter requires a Superbed API-enabled plan.

[Superbed](https://www.superbed.cc/?utm_source=payload&utm_medium=plugin&utm_campaign=superbed_integrations) · [Payload storage adapter documentation](https://payloadcms.com/docs/upload/storage-adapters)
