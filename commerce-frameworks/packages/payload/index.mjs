import { cloudStoragePlugin } from '@payloadcms/plugin-cloud-storage'
import { createSuperbedAdapter } from './adapter.mjs'
export { SqliteRegistry } from './registry.mjs'
export { createSuperbedAdapter } from './adapter.mjs'

/**
 * Payload config plugin for intentionally public image collections.
 * The local registry path must survive restarts. Only activate for collections
 * using non-composite prefixes and whose media has no privacy expectation.
 */
export function superbedStorage(options) {
  const adapter=createSuperbedAdapter(options)
  if(!options.collections||!Object.keys(options.collections).length)throw Error('At least one public collection is required')
  const collections=Object.fromEntries(Object.entries(options.collections).map(([slug,settings])=>[
    slug,{
      adapter,
      ...(settings?.prefix?{prefix:settings.prefix}:{}),
      disableLocalStorage:true,
      disablePayloadAccessControl:false,
    },
  ]))
  return cloudStoragePlugin({collections,enabled:true,useCompositePrefixes:false})
}
