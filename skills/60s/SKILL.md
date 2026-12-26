---
name: 60s
description: 60s API 使用指南。通过 /v3 接口获取每日资讯、热搜榜单、生活服务、实用工具和趣味内容；当用户需要新闻、热搜、天气、油价、金价、汇率、翻译、二维码、IP、WHOIS 等数据时使用。
---

# 60s API

## 概述

60s API 提供新闻资讯、热搜榜单、生活服务、实用工具和趣味内容等 GET 接口。接口位于 `/v3` 下，默认返回 JSON，并支持通过 `format` 参数或 `Accept` 请求头选择 `json`、`text`、`markdown`，部分接口支持图片等特殊格式。

> [!WARNING]
> 官方公共实例 `https://60s.viki.moe` 有**极其严格的速率限制和滥用检测**，仅适合开发调试。生产环境或高频调用请自行部署 60s API：https://github.com/vikiboss/60s

- 公共实例：`https://60s.viki.moe`
- 自托管实例：`http://localhost:4399`（以实际部署地址为准）
- OpenAPI：`{baseUrl}/v3/openapi.json`
- 调试文档：`{baseUrl}/v3/docs`
- 认证：无需鉴权，所有接口均为只读 GET

## 功能列表

完整路径、查询参数、响应字段和错误码以 OpenAPI 为准；以下仅列出功能范围。

### 新闻资讯

- 每天 60 秒读懂世界（JSON / 文本 / Markdown / PNG）：`/v3/60s`
- 每天 60s 读懂世界 RSS：`/v3/60s/rss`
- AI 资讯快报：`/v3/ai-news`
- IT 资讯：`/v3/it-news`
- 历史上的今天：`/v3/history`
- Hacker News 热门、最新、最佳：`/v3/hacker-news/top`、`/v3/hacker-news/new`、`/v3/hacker-news/best`

### 热搜榜单

- 微博热搜：`/v3/weibo`
- 知乎热榜：`/v3/zhihu`
- 百度实时热搜、电视剧榜：`/v3/baidu/hot`、`/v3/baidu/tv`
- 抖音热搜：`/v3/douyin`
- B 站热搜：`/v3/bili`
- 今日头条热搜：`/v3/toutiao`
- 贴吧热议：`/v3/tieba`
- 夸克热点：`/v3/quark`
- 懂车帝热搜：`/v3/dongchedi`
- 豆瓣一周口碑榜（电影 / 国内剧集 / 全球剧集 / 国内综艺 / 全球综艺）：`/v3/douban/movie`、`/v3/douban/tv`、`/v3/douban/tv-global`、`/v3/douban/show`、`/v3/douban/show-global`
- IT 之家日榜、周榜、月榜：`/v3/it-rank/day`、`/v3/it-rank/week`、`/v3/it-rank/month`

### 生活服务

- 天气与预报：`/v3/weather`
- 今日油价：`/v3/fuel-price`
- 今日金价：`/v3/gold-price`
- 汇率查询：`/v3/exchange-rate`
- 必应每日壁纸：`/v3/bing`
- 奥运会奖牌榜：`/v3/olympics`

### 实用工具

- 百度百科词条：`/v3/baike`
- 文本翻译：`/v3/fanyi`
- 歌词搜索：`/v3/lyric`
- 二维码生成：`/v3/qrcode`
- IP 查询：`/v3/ip`
- WHOIS 查询：`/v3/whois`
- Open Graph 信息解析：`/v3/og`
- Epic Games 免费游戏：`/v3/epic`

### 趣味内容

- 答案之书：`/v3/answer`
- JavaScript 面试题：`/v3/awesome-js`
- 唱鸭随机作品：`/v3/changya`
- 段子：`/v3/duanzi`
- 发病文学：`/v3/fabing`
- 一言：`/v3/hitokoto`
- 疯狂星期四文案：`/v3/kfc`
- 今日运势：`/v3/luck`

### 静态数据

- 翻译支持语言列表：`/v3/static/fanyi-langs`
- 奥运会赛事列表：`/v3/static/olympics-events`

## Skill 版本

- `/skill.md`（本文件）：服务内置的单文件 Skill，覆盖全部 `/v3` 接口，适合快速接入。
- [60s-skills](https://github.com/vikiboss/60s-skills)：独立的多 Skill 仓库，按新闻、热搜、天气、工具等场景拆分，适合按需加载和控制上下文。

## 从 v2 迁移

`/v2` 已停止维护，将于 2027-07-01 停止服务，请迁移到 `/v3`。`/v2` 的响应会附带 `Deprecation`、`Sunset`、`Link` 提示头。

- 先读取 `{baseUrl}/v3/openapi.json`，按 OpenAPI 获取最新路径、参数和响应字段，不要沿用 v2 的路径和字段名。
- v3 直接返回业务数据，不再使用 v2 的 `{ code, message, data }` 包装；错误格式为 `{ "error": { "code", "message", "details" } }`。
- 字段统一使用 camelCase，时间字段成对返回 `<event>`（上海时间）与 `<event>At`（毫秒时间戳）。
- 通过 `format=json|text|markdown` 或 `Accept` 请求头协商格式；缓存接口可用 `forceUpdate=1` 强制刷新。

## 使用步骤

1. 读取 `{baseUrl}/v3/openapi.json`，根据 `paths` 确认接口及参数、响应结构。
2. 调用对应接口；需要非 JSON 格式时使用 `format=json|text|markdown` 或对应的 `Accept` 请求头。
3. 按响应状态码和 `{ "error": { "code", "message", "details" } }` 处理错误。

## 示例

```bash
# 默认 JSON
curl "https://60s.viki.moe/v3/60s"

# 纯文本
curl "https://60s.viki.moe/v3/60s?format=text"

# PNG 图片
curl "https://60s.viki.moe/v3/60s?format=image" -o 60s.png
```

## 注意事项

- 仅使用 `/v3` 接口；`/v2` 已停止维护，将于 2027-07-01 停止服务。
- 不要凭本文件猜参数名或响应字段，调用前先读取 OpenAPI。
- 支持缓存的接口可通过 `forceUpdate=1` 强制刷新，具体以 OpenAPI 为准。
- 官方公共实例有极其严格的速率限制和滥用检测，仅适合开发调试；生产环境请自行部署（https://github.com/vikiboss/60s）。
