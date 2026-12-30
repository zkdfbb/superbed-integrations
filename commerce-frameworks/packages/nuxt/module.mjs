import { defineNuxtModule, createResolver, installModule, hasNuxtModule } from '@nuxt/kit'

export default defineNuxtModule({
  meta: {
    name: 'nuxt-superbed-image',
    configKey: 'superbedImage',
    compatibility: { nuxt: '^3.17.0 || ^4.0.0' },
  },
  defaults: { allowedOrigins: [] },
  async setup(options, nuxt) {
    const { resolve } = createResolver(import.meta.url)
    const provider = {
      name: 'superbed',
      provider: resolve('./provider.mjs'),
      options: { baseURL: options.baseURL, allowedOrigins: options.allowedOrigins },
    }
    // Register before @nuxt/image processes its provider templates. The module can
    // install @nuxt/image if absent. Place this module before @nuxt/image.
    nuxt.options.image = nuxt.options.image || {}
    nuxt.options.image.providers = nuxt.options.image.providers || {}
    if (nuxt.options.image.providers.superbed) throw new Error('Superbed provider already registered')
    nuxt.options.image.providers.superbed = provider
    if (!hasNuxtModule('@nuxt/image', nuxt)) await installModule('@nuxt/image')
  },
})
