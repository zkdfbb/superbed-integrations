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
    apiKey: process.env.SUPERBED_API_KEY,
    region: 'international',
    publicOnly: true,
    namespace: 'unique-store-id',
    registry,
    collections: { media: { prefix: 'media' } },
  })],
})
```

Node >=22.13 required for node:sqlite; tested with Node 24. Keep the registry on permanent storage and back it up along with Payload's database. Use a unique namespace and independent API credentials per deployment. The registry records actual API file IDs and Payload owner IDs, and never derives deletion IDs from supplied URLs or file names. For distributed deployments, implement a durable shared registry with atomic compare-and-set semantics; do not use isolated local copies of SQLite.

Only intentionally public images; no private objects, client upload, temporary-file streaming, or arbitrary content. Use unique file names/paths, no overwrite or automatic migration. Use the standard non-composite prefix mode. Existing media are not imported automatically. The network API and Payload DB cannot share a transaction; orphaned uploads or deletion ambiguity are possible on interruption and require admin reconciliation. Do not activate on an existing production collection until migration and failure handling are verified.

Server-side plugin registration, actual Payload cloud storage hooks, persistent registry, redirects and owner-checked deletion were verified with Payload 3.97.0 and a synthetic image API. Full running CMS, image variants and replacement flows have not yet been end-to-end tested. This free adapter requires a Superbed API-enabled plan.

[Superbed](https://www.superbed.cn/?utm_source=payload&utm_medium=plugin&utm_campaign=superbed_integrations) · [Payload storage adapter documentation](https://payloadcms.com/docs/upload/storage-adapters)
