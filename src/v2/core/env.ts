import type { IncomingMessage, ServerResponse } from 'node:http'

export interface AppEnv {
  Bindings: {
    incoming?: IncomingMessage
    outgoing?: ServerResponse
  }
  Variables: {
    encoding: string | undefined
    requestId: string
  }
}
