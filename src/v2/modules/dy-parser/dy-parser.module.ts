import { Common } from '../../common.ts'

import type { ApiHandler } from '../../core/context.ts'

class ServiceDyParser {
  handle(): ApiHandler {
    return async () => new Response()
  }
}

export const serviceKfc = new ServiceDyParser()
