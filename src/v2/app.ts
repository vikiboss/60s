import { Hono } from 'hono'

import { buildVersionInfo } from '../api-info.ts'
import { V2_DEPRECATION } from '../config.ts'
import type { AppEnv } from './core/env.ts'
import { blacklist } from './middlewares/blacklist.ts'
import { cors } from './middlewares/cors.ts'
import { deprecation } from './middlewares/deprecation.ts'
import { requestLog } from './middlewares/request-log.ts'
import { encoding } from './middlewares/encoding.ts'
import { notFoundResponse } from './middlewares/not-found.ts'
import { createV2Router, v2Routes } from './routes.ts'

// v2 is a deprecated compatibility layer only. All legacy behavior lives under src/v2.
export function createV2App(): Hono<AppEnv> {
  const app = new Hono<AppEnv>()

  app.use(deprecation())
  app.use(requestLog())
  app.use(blacklist())
  app.use(cors())
  app.use(encoding())

  const versionInfo = buildVersionInfo(
    'v2',
    v2Routes.map(({ path }) => `/v2${path}`),
  )

  app.get('/', (c) =>
    c.json({
      ...versionInfo,
      deprecated: true,
      sunset: V2_DEPRECATION.deadline,
      migration: '/skill.md',
      notice: V2_DEPRECATION.message,
    }),
  )

  app.route('/', createV2Router())
  app.all('*', notFoundResponse)

  return app
}
