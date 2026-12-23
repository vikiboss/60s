import pkg from '../package.json' with { type: 'json' }

import { config } from './config.ts'

export function buildApiInfo() {
  return {
    name: '60s API',
    description: '提供新闻资讯、热搜榜单、生活工具等聚合 API 服务。',
    version: pkg.version,
    author: config.author,
    links: {
      docs: config.docs,
      github: config.github,
      userGroup: config.group,
    },
    updated: {
      text: pkg.updateTime,
      timestamp: new Date(pkg.updateTime).getTime(),
    },
    versions: {
      v3: {
        baseUrl: '/v3',
        openapi: '/v3/openapi.json',
      },
      v2: {
        baseUrl: '/v2',
      },
    },
  }
}

export function buildVersionInfo(version: 'v2' | 'v3', endpoints: string[], extra: { openapi?: string } = {}) {
  return {
    name: '60s API',
    version,
    baseUrl: `/${version}`,
    ...extra,
    endpoints,
  }
}
