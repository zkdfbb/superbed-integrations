import { defineProvider } from '@nuxt/image/runtime'
import { transformedURL } from './urls.mjs'
/** @nuxt/image v2 custom provider, browser/server-safe. */
export default defineProvider({
  getImage(src, { modifiers = {}, baseURL, allowedOrigins = [] } = {}) {
    return { url: transformedURL(src, modifiers, { baseURL, allowedOrigins }) }
  },
})
