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
      skill: config.skill,
      userGroup: config.group,
      groupLink: config.groupLink,
    },
    formats: {
      available: ['json', 'text', 'markdown'],
      default: 'json',
      usage: '通过以下两种方式指定响应格式',
      accept: {
        json: 'Accept: application/json',
        text: 'Accept: text/plain',
        markdown: 'Accept: text/markdown',
      },
      format: {
        json: '/v3/60s?format=json',
        text: '/v3/60s?format=text',
        markdown: '/v3/60s?format=markdown',
      },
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

export function renderApiInfoHtml(info: ReturnType<typeof buildApiInfo>, origin: string) {
  const entrypointLabels: Record<string, string> = {
    v3: 'v3 接口',
    v2: 'v2 接口',
    openapi: 'OpenAPI 文档',
  }
  const entrypoints = Object.entries(info.entrypoints)
    .map(([key, path]) => `<li><a href="${escapeHtml(path)}">${escapeHtml(entrypointLabels[key] ?? key)}</a></li>`)
    .join('\n        ')
  const skillUrl = new URL(info.links.skill, origin).href
  const quickStartPrompt = `请阅读 ${skillUrl}，帮我接入 ${info.name}。`

  return `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(info.name)}</title>
    <link rel="alternate" type="${escapeHtml(info.rss.type)}" title="${escapeHtml(info.rss.title)}" href="${escapeHtml(info.rss.url)}" />
    <style>
      body { font-family: system-ui, -apple-system, sans-serif; max-width: 560px; margin: 48px auto; padding: 0 20px; color: #1f2937; font-size: 16px; line-height: 1.6; }
      h1 { font-size: 28px; font-weight: 600; line-height: 1.2; margin: 0 0 10px; }
      h2 { font-size: 18px; font-weight: 600; line-height: 1.4; margin: 28px 0 8px; color: #111827; }
      p { margin: 8px 0; }
      ul { padding-left: 1.25em; margin: 8px 0; }
      .link-list { list-style: none; padding-left: 0; display: flex; flex-wrap: wrap; gap: 8px 16px; }
      .link-list li { margin: 0; }
      li { margin: 4px 0; }
      a { color: #2563eb; text-decoration: none; text-underline-offset: 3px; }
      a:hover, a:focus-visible { text-decoration: underline; }
      code { background: #f3f4f6; padding: 2px 4px; border-radius: 4px; }
      .muted { color: #6b7280; font-size: 14px; }
      .quick-start { position: relative; }
      .quick-start code { display: block; padding: 10px 68px 10px 12px; border-radius: 8px; font-size: 13px; line-height: 1.5; word-break: break-all; }
      .quick-start button { position: absolute; top: 50%; right: 8px; transform: translateY(-50%); border: none; background: #e5e7eb; color: #374151; border-radius: 8px; padding: 8px 12px; font-size: 13px; cursor: pointer; opacity: 0; transition: opacity 0.15s; }
      .quick-start:hover button, .quick-start button:focus-visible { opacity: 1; }
      .quick-start button:hover { background: #d1d5db; }
    </style>
  </head>
  <body>
    <main>
      <h1>${escapeHtml(info.name)}</h1>
      <p>${escapeHtml(info.description)}</p>
      <p class="muted">当前版本 ${escapeHtml(info.version)}，更新于 ${escapeHtml(info.updated.text)}</p>
      <h2>快速开始</h2>
      <p class="muted">复制下方文案给 AI，帮你快速开始。</p>
      <div class="quick-start">
        <code id="quick-start-prompt">${escapeHtml(quickStartPrompt)}</code>
        <button type="button" id="copy-prompt">复制</button>
      </div>
      <script>
        const button = document.querySelector('#copy-prompt')
        const prompt = document.querySelector('#quick-start-prompt')
        button.addEventListener('click', async () => {
          await navigator.clipboard.writeText(prompt.textContent)
          button.textContent = '已复制'
          setTimeout(() => (button.textContent = '复制'), 1500)
        })
      </script>
      <h2>关键入口</h2>
      <ul class="link-list">
        ${entrypoints}
      </ul>
      <h2>响应格式</h2>
      <p>支持 ${info.formats.available.map((format) => `<code>${escapeHtml(format)}</code>`).join(' / ')}，默认 <code>${escapeHtml(info.formats.default)}</code>。</p>
      <p class="muted">${escapeHtml(info.formats.usage)}：</p>
      <ul>
        <li>
          <code>Accept</code> 请求头（推荐）
          <ul>
            <li>JSON: 不填或者设置为 <code>${escapeHtml(info.formats.accept.json)}</code></li>
            <li>文本: <code>${escapeHtml(info.formats.accept.text)}</code></li>
            <li>Markdown: <code>${escapeHtml(info.formats.accept.markdown)}</code></li>
          </ul>
        </li>
        <li>
          <code>format</code> 查询参数
          <ul>
            <li>JSON: 不填或者设置为 <code>${escapeHtml(info.formats.format.json)}</code></li>
            <li>文本: <code>${escapeHtml(info.formats.format.text)}</code></li>
            <li>Markdown: <code>${escapeHtml(info.formats.format.markdown)}</code></li>
          </ul>
        </li>
      </ul>
      <h2>文档</h2>
      <ul class="link-list">
        <li><a href="${escapeHtml(info.links.docs)}">API 文档</a></li>
        <li><a href="${escapeHtml(info.links.skill)}">AI Skill</a></li>
      </ul>
      <h2>社区</h2>
      <ul class="link-list">
        <li><a href="${escapeHtml(info.links.github)}">GitHub</a></li>
        <li><a href="${escapeHtml(info.links.groupLink)}">加入群聊</a></li>
        <li><a href="${escapeHtml(info.rss.url)}" type="${escapeHtml(info.rss.type)}">订阅 RSS</a></li>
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
