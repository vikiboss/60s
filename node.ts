import { serve } from '@hono/node-server'

import { app } from './src/app.ts'
import { config } from './src/config.ts'

console.log(`service is running at http://localhost:${config.port}`)

serve({
  fetch: app.fetch,
  hostname: config.host,
  port: config.port,
})
