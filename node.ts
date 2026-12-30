import { readFileSync } from 'node:fs'
import { serve } from '@hono/node-server'

import { createApp } from './src/app.ts'
import { config } from './src/config.ts'

const skillMd = readFileSync(new URL('./skills/60s/SKILL.md', import.meta.url), 'utf8')
const app = createApp(skillMd)

console.log(`service is running at http://localhost:${config.port}`)

serve({
  fetch: app.fetch,
  hostname: config.host,
  port: config.port,
})
