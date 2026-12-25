import { defineConfig } from 'cf/config'

export default defineConfig({
  worker: {
    name: '60s',
    entrypoint: './cf-worker.ts',
    compatibilityDate: '2026-12-23',
    compatibilityFlags: ['nodejs_compat'],
    observability: {
      logs: {
        enabled: true,
        invocationLogs: false,
      },
    },
  },
})
