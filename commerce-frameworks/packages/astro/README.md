# Superbed Image for Astro

Opt into Astro's remote image service with public Superbed CDN delivery. It constructs image transform URLs at build time without forwarding credentials or proxying image bytes.

```sh
npm install astro-superbed-image
```

```js
// astro.config.mjs
import { defineConfig } from 'astro/config'
import superbedImages from 'astro-superbed-image'
export default defineConfig({
  integrations: [superbedImages({ allowedOrigins: [] })],
})
```

```astro
---
import { Image } from 'astro:assets'
---
<Image
  src="https://pic1.imgdd.cc/i/example.png"
  width={640} height={400}
  alt="Product photo"
  fit="cover" format="webp" quality={80}
/>
```

Use an actual public Superbed URL. Optional configuration includes `baseURL` for root-relative `/i/...` paths and `allowedOrigins` for trusted custom HTTPS origins. Supported formats are JPEG, PNG, WebP; use explicit supported formats for Picture/other components.

This **globally replaces** Astro's image service; it does not coexist with the default local image optimizer. Use only if all Astro-optimized images are public Superbed images. Ordinary HTML img elements are unaffected. Local imported assets, other hosts, unsupported formats and private images are not accepted. This is a free package; Superbed delivery is subject to service terms and plan limits. No uploader or API key is sent to the browser.

Validated with Astro 7.5.5 and inspected actual build HTML. Older declared compatible versions not independently tested.

[Superbed](https://www.superbed.cn/?utm_source=astro&utm_medium=plugin&utm_campaign=superbed_integrations) · [Astro image services](https://docs.astro.build/en/reference/image-service-reference/)
