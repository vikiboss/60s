# ⏰ 60s API

> [!CAUTION]
> `/v3` 是新版本，`/v2` 已停止维护，将于 `2027-07-01` 移除，请尽快迁移至 `/v3`。

> [!IMPORTANT]
> 官方公共实例 `https://60s.viki.moe` 有**极其严格的速率限制和滥用检测**，仅适合开发调试，请勿用于生产环境或高频请求；生产环境请自行 [部署到 Worker](#cloudflare-workers) 或在本地 [使用 Docker 部署](#docker)。

[![GitHub](https://img.shields.io/github/v/release/vikiboss/60s?label=GitHub)](https://github.com/vikiboss/60s) [![Docker](https://img.shields.io/docker/v/vikiboss/60s?style=flat&label=Docker)](https://hub.docker.com/r/vikiboss/60s) ![Node.js](https://img.shields.io/badge/Node.js-6DA55F?logo=node.js&logoColor=white) [![群](https://img.shields.io/badge/%E4%BC%81%E9%B9%85%E7%BE%A4-595941841-ff69b4)](https://qm.qq.com/q/RpJXzgfAMG)

一系列高质量、开源、可靠的开放 API，帮你快速获取每日资讯、热搜榜单、生活服务和实用工具数据。项目基于 [Hono v5](https://hono.dev/) 构建，支持 Node.js、Docker 和 Cloudflare Workers 部署。

## 🤖 用 AI 快速开始

把下面这段话发给 AI Agent，让它帮你接入、迁移或者升级 60s API：

```txt
请阅读 https://60s.viki.moe/skill.md, 帮我接入 60s API。
```

除内置的 `/skill.md` 外，也可以使用独立的 [60s-skills](https://github.com/vikiboss/60s-skills) 仓库：

- **内置 `/skill.md`**：随服务提供的单文件完整指南，覆盖全部 `/v3` 接口，适合快速接入和作为 v2 迁移参考。
- **独立 `60s-skills` 仓库**：按新闻、热搜、天气、工具等场景拆分多个 Skill，适合按需加载、减少上下文占用。

## ✨ 功能概览

- **每日资讯**：每天 60 秒读懂世界（JSON / 文本 / Markdown / PNG、RSS）、AI 资讯、IT 资讯、历史上的今天。
- **热搜榜单**：微博、知乎、百度、抖音、B 站、今日头条、贴吧、夸克、懂车帝、豆瓣、Hacker News、IT 之家等。
- **生活服务**：天气与预报、油价、金价、汇率、必应每日壁纸、奥运奖牌榜。
- **实用工具**：百度百科、歌词搜索、翻译、二维码、IP、WHOIS、Open Graph、疯狂星期四。
- **趣味内容**：一言、段子、今日运势、答案之书、发病文学、Epic 免费游戏、JavaScript 面试题等。

## 🚀 快速开始

### 在线体验

```bash
# JSON（默认）
curl "https://60s.viki.moe/v3/60s"

# 纯文本
curl "https://60s.viki.moe/v3/60s?format=text"

# Markdown
curl -H "Accept: text/markdown" "https://60s.viki.moe/v3/60s"

# 图片
curl "https://60s.viki.moe/v3/60s?format=image" --output 60s.png
```

所有 `/v3` 接口均支持通过 `format` 参数或 `Accept` 请求头选择 `json`、`text`、`markdown`（部分接口支持图片等特殊格式）。

### 本地运行

```bash
pnpm install
pnpm run start
# 默认运行在 http://localhost:4398
```

开发时使用 `pnpm run dev` 开启热更新。

### Docker

```bash
docker run -d \
  --restart always \
  --name 60s \
  -p 4399:4399 \
  vikiboss/60s:latest
```

### Cloudflare Workers

仓库已预置 Workers 配置，可以 Fork 后在 Cloudflare 中通过 GitHub 直接部署。

当然，也可以在 clone 到本地后通过命令行部署：

```bash
pnpm install
pnpm run cf:deploy
```

## 📚 文档与入口

- 调试面板：https://60s.viki.moe/v3/docs
- OpenAPI JSON：https://60s.viki.moe/v3/openapi.json
- AI Skill：https://60s.viki.moe/skill.md
- 60s Skills 仓库：https://github.com/vikiboss/60s-skills
- 在线文档：https://60s-api.apifox.cn
- 60s RSS：https://60s.viki.moe/v3/60s/rss

## ❤️ 赞助与支持

欢迎赞助 60s 的日常运营与维护，推广你的云服务、个人主页、产品、开源项目等。推广内容须真实、合法合规，审核通过后将在官方主站及 Workers、Docker 等自部署实例的首页展示。**30 天价格 / 90 天优惠价**分别为顶部独占 ¥299 / ¥799、中部轮播 ¥99 / ¥269（限 3 家）、底部文字 ¥29 / ¥79。详见 [赞助规则](docs/sponsors.md)，有意向请加入 [QQ 群 595941841](https://qm.qq.com/q/RpJXzgfAMG) 沟通。

## 🤝 社区与支持

- GitHub Issues：https://github.com/vikiboss/60s/issues
- QQ 群：595941841
- 致谢：[RSSHub](https://github.com/DIYgod/RSSHub)、[RanksLiveApi](https://github.com/Rankslive/RanksLiveApi)

## 🪪 License

[MIT](license) License © 2022-PRESENT Viki
