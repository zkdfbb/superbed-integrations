# Superbed free framework integrations

Four independent installable npm source packages and tarballs, not published. Each package includes configuration and compatibility limitations. All credentials are user-supplied at deployment; validation used synthetic responses only.

| Package | Test result | Free discoverability after publisher release |
| --- | --- | --- |
| medusa-plugin-superbed-file | Actual 2.25.7 module registration and service contracts | [Medusa Integrations](https://medusajs.com/blog/integrations-dec-26) npm prefix and keyword-based catalog: `medusa-plugin-`, `medusa-v2`, `medusa-plugin-integration` |
| nuxt-superbed-image | Actual Nuxt 4.7.1 and Image 2.2.1 static fixture, module-only and explicit Image setup | [Nuxt modules directory](https://github.com/nuxt/modules), submit after public npm/repo |
| astro-superbed-image | Actual Astro 7.5.5 static fixture | [Astro integration catalog](https://docs.astro.build/en/guides/integrations/) npm `astro-integration` keyword |
| payload-storage-superbed | Actual Payload 3.97.0 plugin config, storage hooks and durable SQLite registry | npm discovery, [storage adapter docs](https://payloadcms.com/docs/upload/storage-adapters); no official catalog verified |

Run `bash tests/smoke.sh` in Node 24 with network access for installing exact framework dependencies. The fixture builds fetch no real Superbed files. Published package names still require availability confirmation before release. No marketplace fees or paid submission were incurred.

## Release gates

1. Review source/API contract and assess package namespace, licensing and ownership.
2. Validate Medusa actual Admin/server upload flow and full Payload CMS with variants and replacement on a disposable store; never use private assets with these public-image adapters.
3. Test a disposable account with a real eligible API key only after authorization; do not publish credentials.
4. Publish npm packages and public source repo using verified Superbed publisher identity only after necessary release approval, then submit the free Nuxt directory PR. Verify actual catalog listings and track referrals separately.

The integrations are free source packages. The existing Superbed API-enabled plan is required for server uploads. There is no paid marketplace placement in this package set.

## Region policy (revision 0.1.1)

- Medusa is an e-commerce integration: uploads use fixed api.superbed.cc, typically returning direct pic1.imgdd.cc links. Configure a CC-issued key. CN is not supported and there is no fallback.
- Payload is a content CMS: select international (.cc, default/recommended) or china (.cn, returned links may redirect) with the corresponding isolated key. Its ownership registry is region-bound; do not switch an existing media collection without a managed migration.
- Nuxt and Astro are transform-only; no upload route or key. Both preserve supplied allowlisted public CDN URLs rather than rewriting delivery domains.
- The prior package archives are superseded for Medusa and Payload. Nuxt and Astro remain unchanged at 0.1.0. A fresh locked smoke run passed 6/6 contract tests and the actual Nuxt/Astro static builds.
