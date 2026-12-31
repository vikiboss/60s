import pkg from '../package.json' with { type: 'json' }

import { sponsorSection } from './sponsors.ts'
import { config, V2_DEPRECATION } from './config.ts'

export function buildApiInfo() {
  return {
    name: '60s API',
    description: '提供新闻资讯、榜单热搜、生活工具等 API 服务。',
    version: pkg.version,
    author: config.author,
    links: {
      docs: config.docs,
      github: config.github,
      skill: config.skill,
      skillsRepo: config.skillsRepo,
      userGroup: config.group,
      groupLink: config.groupLink,
    },
    formats: {
      available: ['JSON', '文本', 'Markdown'],
      default: 'JSON',
      usage: '可以通过以下两种方式指定响应格式',
      accept: {
        json: 'application/json',
        text: 'text/plain',
        markdown: 'text/markdown',
      },
      format: {
        json: '?format=json',
        text: '?format=text',
        markdown: '?format=markdown',
      },
    },
    entrypoints: {
      apifox: config.docs,
      openapiDocs: '/v3/docs',
      openapiJson: '/v3/openapi.json',
      skill: config.skill,
      skillsRepo: config.skillsRepo,
      rss: '/v3/60s/rss',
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
        deprecated: true,
        sunset: V2_DEPRECATION.deadline,
        migration: config.skill,
        notice: V2_DEPRECATION.message,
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
    apifox: '在线文档',
    skill: '内置 Skill',
    skillsRepo: '多 Skill 仓库',
    openapiDocs: '调试面板',
    openapiJson: 'OpenAPI',
    rss: '每日 60s RSS',
  }
  const entrypoints = Object.entries(info.entrypoints)
    .map(([key, path]) => `<li><a href="${escapeHtml(path)}">${escapeHtml(entrypointLabels[key] ?? key)}</a></li>`)
    .join('\n        ')
  const versionLabels: Record<string, string> = {
    v3: 'v3 API（推荐）',
    v2: `v2 API（已停止维护，${V2_DEPRECATION.deadline} 停用）`,
  }
  const versions = Object.entries(info.versions)
    .map(
      ([key, detail]) =>
        `<li><a href="${escapeHtml(detail.baseUrl)}">${escapeHtml(versionLabels[key] ?? key)}</a></li>`,
    )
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
      .quick-start { display: flex; align-items: center; gap: 12px; margin: 10px 0; padding: 10px 8px 10px 14px; background: #f3f4f6; border-radius: 8px; }
      .quick-start code { flex: 1; min-width: 0; padding: 0; background: transparent; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 13px; line-height: 1.5; color: #111827; word-break: break-all; }
      .quick-start button { flex: none; display: inline-flex; align-items: center; justify-content: center; min-width: 76px; height: 32px; padding: 0 10px; border: none; border-radius: 6px; background: #e5e7eb; color: #374151; font-size: 13px; font-weight: 500; cursor: pointer; transition: background 0.15s, color 0.15s; }
      .quick-start button:hover { background: #d1d5db; color: #111827; }
      .quick-start button:active { background: #cbd5e1; }
      .quick-start button:focus-visible { outline: 2px solid #374151; outline-offset: 2px; }
      .quick-start button[data-copied='true'] { background: #374151; color: #fff; }
      .banner { position: relative; display: flex; margin: 22px 0; }
      .banner:empty, .banner [hidden], #sponsor-list:empty { display: none; }
      #sponsor-pinned { margin-top: 0; }
      body:has(#sponsor-pinned > a) { margin-top: 20px; }
      #sponsor-banner { overflow: clip; border-radius: 8px; }
      #sponsor-banner a[inert] { position: absolute; inset: 0; }
      #sponsor-banner a:focus-visible { outline-offset: -3px; }
      @media (prefers-reduced-motion: no-preference) {
        .banner-dots button::after { transition: background-color 150ms ease-out; }
      }
      .banner a { position: relative; flex: 1; min-width: 0; min-height: 32px; overflow: hidden; border-radius: 8px; }
      .sponsor-badge { position: absolute; top: 6%; right: 2.5%; padding: 0 7px; border-radius: 5px; background: #374151; color: #fff; font-size: 11px; line-height: 20px; pointer-events: none; }
      .banner img { display: block; width: 100%; height: auto; max-height: 170px; object-fit: cover; }
      .banner-fallback { position: absolute; inset: 0; padding: 0 56px 0 14px; background: #f3f4f6; font-size: 14px; line-height: 32px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .banner-dots { position: absolute; bottom: 0; left: 50%; transform: translateX(-50%); display: flex; }
      .banner-dots::before { content: ''; position: absolute; inset: 5px 0; border-radius: 999px; background: #ffffffb3; pointer-events: none; }
      .banner-dots button { position: relative; display: grid; place-items: center; border: 0; background: none; padding: 0; width: 16px; height: 24px; cursor: pointer; }
      .banner-dots button::after { content: ''; width: 6px; height: 6px; border-radius: 50%; background: #aebdcf; }
      .banner-dots button[aria-current="true"]::after, .banner-dots button:hover::after { background: #506f9e; }
      .sponsors { margin-top: 28px; border-top: 1px solid #edf0f5; padding-top: 16px; }
      .sponsors h2 { display: inline; margin: 0; font-size: 15px; }
      .sponsors > a { float: right; }
      .sponsors li { margin: 0; }
      .sponsors a { color: #506f9e; }
      .sponsors a:hover, .sponsors a:focus-visible { color: #2563eb; }
    </style>
  </head>
  <body>
    <main>
      <div class="banner" id="sponsor-pinned" aria-label="置顶赞助" role="group"></div>
      <h1>${escapeHtml(info.name)}</h1>
      <p>${escapeHtml(info.description)}</p>
      <p class="muted">当前版本 ${escapeHtml(info.version)}，更新于 ${escapeHtml(info.updated.text)}</p>
      <h2>快速开始</h2>
      <p class="muted">复制下方文案给 AI，帮你快速开始。</p>
      <div class="quick-start">
        <code id="quick-start-prompt">${escapeHtml(quickStartPrompt)}</code>
        <button type="button" id="copy-prompt" aria-label="复制快速开始文案">复制</button>
      </div>
      <script>
        const button = document.querySelector('#copy-prompt')
        const prompt = document.querySelector('#quick-start-prompt')
        button.addEventListener('click', async () => {
          try {
            await navigator.clipboard.writeText(prompt.textContent)
            button.textContent = '已复制'
            button.dataset.copied = 'true'
          } catch {
            button.textContent = '复制失败'
          }
          setTimeout(() => {
            button.textContent = '复制'
            delete button.dataset.copied
          }, 1500)
        })
      </script>
      <h2>快速入口</h2>
      <ul class="link-list">
        ${entrypoints}
      </ul>
      <p class="muted">内置 <code>/skill.md</code> 是单文件完整指南，适合快速接入。独立 <a href="${escapeHtml(info.links.skillsRepo)}">60s-skills</a> 按领域拆分多 Skill，适合按需加载。</p>
      <div class="banner" id="sponsor-banner" aria-label="赞助横幅" role="group"></div>
      <h2>版本</h2>
      <ul>
        ${versions}
      </ul>
      <h2>核心 API 用法</h2>
      <p>每天六十秒看世界新闻，支持多种格式：</p>
      <ul>
        <li>JSON：<a href="/v3/60s${escapeHtml(info.formats.format.json)}"><code>/v3/60s${escapeHtml(info.formats.format.json)}</code></a></li>
        <li>文本：<a href="/v3/60s${escapeHtml(info.formats.format.text)}"><code>/v3/60s${escapeHtml(info.formats.format.text)}</code></a></li>
        <li>图片：<a href="/v3/60s?format=image"><code>/v3/60s?format=image</code></a></li>
        <li>Markdown：<a href="/v3/60s${escapeHtml(info.formats.format.markdown)}"><code>/v3/60s${escapeHtml(info.formats.format.markdown)}</code></a></li>
      </ul>
      <h2>响应格式</h2>
      <p>除特殊说明外，所有 API 均支持 ${info.formats.available.map((format) => `${escapeHtml(format)}`).join('、')} 三种格式，默认响应 ${escapeHtml(info.formats.default)}。</p>
      <p class="muted">${escapeHtml(info.formats.usage)}：</p>
      <ul>
        <li>
          <code>Accept</code> 请求头
          <ul>
            <li>JSON: 留空或 <code>${escapeHtml(info.formats.accept.json)}</code></li>
            <li>文本: <code>${escapeHtml(info.formats.accept.text)}</code></li>
            <li>Markdown: <code>${escapeHtml(info.formats.accept.markdown)}</code></li>
          </ul>
        </li>
        <li>
          <code>format</code> 查询参数
          <ul>
            <li>JSON: 留空或 <code>${escapeHtml(info.formats.format.json)}</code></li>
            <li>文本: <code>${escapeHtml(info.formats.format.text)}</code></li>
            <li>Markdown: <code>${escapeHtml(info.formats.format.markdown)}</code></li>
          </ul>
        </li>
      </ul>
      <h2>社区</h2>
      <ul class="link-list">
        <li><a href="${escapeHtml(info.links.github)}">GitHub</a></li>
        <li><a href="${escapeHtml(info.links.github)}/issues">反馈问题</a></li>
        <li><a href="${escapeHtml(info.links.groupLink)}">加入群聊 (${info.links.userGroup})</a></li>
      </ul>
      ${sponsorSection}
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
