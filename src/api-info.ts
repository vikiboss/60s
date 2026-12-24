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
      docsBackup: config.docsBackup,
      github: config.github,
      userGroup: config.group,
    },
    formats: {
      available: ['json', 'text', 'markdown'],
      default: 'json',
      usage: '通过 Accept 请求头或 format 查询参数指定响应格式',
      accept: ['Accept: text/plain', 'Accept: text/markdown'],
      format: ['/v3/60s?format=text'],
    },
    entrypoints: {
      v3: '/v3',
      v2: '/v2',
      openapi: '/v3/openapi.json',
    },
    updated: {
      text: pkg.updateTime,
      ts: Math.floor(new Date(pkg.updateTime).getTime() / 1000),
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
    rss: {
      title: '每天 60s 读懂世界',
      url: '/v3/60s/rss',
      type: 'application/rss+xml',
    },
  }
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => {
    const entities: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }
    return entities[char]
  })
}

export function renderApiInfoHtml(info: ReturnType<typeof buildApiInfo>) {
  const entrypointLabels: Record<string, string> = {
    v3: 'v3 接口',
    v2: 'v2 接口',
    openapi: 'OpenAPI 文档',
  }
  const entrypoints = Object.entries(info.entrypoints)
    .map(
      ([key, path]) =>
        `<li><a href="${escapeHtml(path)}">${escapeHtml(entrypointLabels[key] ?? key)}</a></li>`,
    )
    .join('\n        ')

  return `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(info.name)}</title>
    <link rel="alternate" type="${escapeHtml(info.rss.type)}" title="${escapeHtml(info.rss.title)}" href="${escapeHtml(info.rss.url)}" />
    <style>
      body { font-family: system-ui, -apple-system, sans-serif; max-width: 720px; margin: 48px auto; padding: 0 20px; color: #1f2937; line-height: 1.6; }
      h1 { font-size: 24px; margin-bottom: 8px; }
      h2 { font-size: 16px; margin: 24px 0 8px; }
      p { margin: 8px 0; }
      ul { list-style: none; padding: 0; display: flex; flex-wrap: wrap; gap: 8px 16px; }
      a { color: #2563eb; text-decoration: none; }
      code { background: #f3f4f6; padding: 2px 4px; border-radius: 4px; }
      .muted { color: #6b7280; font-size: 14px; }
    </style>
  </head>
  <body>
    <main>
      <h1>${escapeHtml(info.name)}</h1>
      <p>${escapeHtml(info.description)}</p>
      <p class="muted">版本 ${escapeHtml(info.version)} · 更新 ${escapeHtml(info.updated.text)}</p>
      <h2>关键入口</h2>
      <ul>
        ${entrypoints}
      </ul>
      <h2>响应格式</h2>
      <p>支持 ${info.formats.available.map((format) => `<code>${escapeHtml(format)}</code>`).join(' / ')}，默认 <code>${escapeHtml(info.formats.default)}</code>。</p>
      <p class="muted">${escapeHtml(info.formats.usage)}：</p>
      <p><strong>Accept 请求头</strong></p>
      <ul>
        ${info.formats.accept.map((example) => `<li><code>${escapeHtml(example)}</code></li>`).join('\n        ')}
      </ul>
      <p><strong>format 参数</strong></p>
      <ul>
        ${info.formats.format.map((example) => `<li><code>${escapeHtml(example)}</code></li>`).join('\n        ')}
      </ul>
      <h2>链接</h2>
      <ul>
        <li><a href="${escapeHtml(info.links.docs)}">API 文档</a></li>
        <li><a href="${escapeHtml(info.links.docsBackup)}">备用文档</a></li>
        <li><a href="${escapeHtml(info.links.github)}">GitHub</a></li>
        <li><a href="${escapeHtml(info.rss.url)}" type="${escapeHtml(info.rss.type)}">订阅 60s RSS</a></li>
      </ul>
    </main>
  </body>
</html>`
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
