import { baseService } from 'astro/assets'
import { deliveryURL, transformedURL } from './urls.mjs'
/** Astro external Image Service. Explicitly rejects local sources. */
export default {
  validateOptions(options, config) {
    if(!options || typeof options.src!=='string') throw Error('Superbed Astro service requires remote Superbed images, not local imports')
    deliveryURL(options.src,config?.service?.config)
    // Do not infer an unsupported format from Astro defaults.
    if(!Number.isFinite(Number(options.width))||!Number.isFinite(Number(options.height))||Number(options.width)<=0||Number(options.height)<=0) throw Error('Provide positive width and height for a remote image')
    return options
  },
  getURL(options, config) {
    return transformedURL(options.src,options,config?.service?.config)
  },
  getHTMLAttributes: baseService.getHTMLAttributes,
  getSrcSet: baseService.getSrcSet,
}
