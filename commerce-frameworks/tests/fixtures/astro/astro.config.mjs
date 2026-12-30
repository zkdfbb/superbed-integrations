import { defineConfig } from 'astro/config'
import superbed from './plugin/index.mjs'
export default defineConfig({integrations:[superbed()]})
