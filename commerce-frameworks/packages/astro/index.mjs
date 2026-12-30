/** Astro global remote image service integration (opt in; do not use on local image builds). */
import { fileURLToPath } from 'node:url'
export default function superbedImages(options={}) {
  return {
    name: 'astro-superbed-image',
    hooks: {
      'astro:config:setup': ({ updateConfig }) => {
        updateConfig({ image: {service:{entrypoint:fileURLToPath(new URL('./service.mjs',import.meta.url)),config:{baseURL:options.baseURL,allowedOrigins:options.allowedOrigins||[]}}} })
      },
    },
  }
}
