# Superbed Image for Nuxt

Use Superbed's existing public CDN images with Nuxt Image, including responsive image URLs with width, height, format, fit and quality.

```sh
npm install nuxt-superbed-image @nuxt/image
```

```ts
// nuxt.config.ts
export default defineNuxtConfig({
  modules: ['nuxt-superbed-image', '@nuxt/image'],
  superbedImage: {
    baseURL: 'https://pic1.imgdd.cc', // optional, for /i/... paths
    allowedOrigins: [], // add only your own trusted custom HTTPS CDN origin(s)
  },
})
```

Place this module before Nuxt Image. The provider is selected explicitly, so other Nuxt Image providers remain usable.

```vue
<NuxtImg
  provider="superbed"
  src="https://pic1.imgdd.cc/i/example.png"
  width="640" height="400"
  format="webp" quality="80"
  fit="cover"
  alt="Product photo"
/>
```

Use actual public Superbed image URLs. Supported formats JPEG, PNG, WebP. Supported fits cover, contain, pad, stretch, smart (Nuxt fill maps to stretch); unsupported transforms fail rather than silently changing semantics. No API key or uploader is needed; this does not migrate or optimize local files or arbitrary external URLs. CDN delivery remains subject to account and usage limits.

Generated and inspected a static fixture with Nuxt 4.7.1 and Nuxt Image 2.2.1; no live CDN fetch was needed. Nuxt 3 compatibility is declared but not independently smoke tested.

[Superbed](https://www.superbed.cn/?utm_source=nuxt&utm_medium=plugin&utm_campaign=superbed_integrations) · [Nuxt Image provider docs](https://image.nuxt.com/advanced/custom-provider)
