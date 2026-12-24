# AGENTS.md

Guidance for agents working in this repository.

## Project Overview

60s API provides news, trending topics and utility APIs. It runs on Hono v5 with Node.js / Docker / Cloudflare Workers. `/v3` is the active API; `/v2` is a frozen compatibility layer. Use pnpm.

## Commands

```bash
pnpm run dev            # dev server with watch, port 4398
pnpm run start          # run without watch, port 4398
npx tsc --noEmit        # type-check
npx prettier --write src/v3
pnpm run docker:build
pnpm run cf:deploy
```

The default port in `src/config.ts` is `4399`; scripts override it with `PORT=4398`.

## Architecture

- Entry points: `node.ts`, `cf-worker.ts`.
- `src/app.ts`: top-level Hono app, homepage, `/health`, `/favicon.ico`, `/skill.md`, `/v3`, `/v2`.
- `src/v3/routes/<endpoint>.ts`: HTTP contract, OpenAPI definition, query validation, response negotiation and optional `text` formatter. Keep thin.
- `src/v3/services/<endpoint>.ts`: upstream fetching, parsing, business logic, caching and response Zod schemas.
- `src/v3/lib/`: generic shared helpers (`cache`, `fetch`, `time`, `respond`, `negotiate`, `openapi`, etc.).
- `src/v3/register-routes.ts`: flat list of route registrars. Add new routes here.
- `src/v2/`: legacy implementation. Do not expand or refactor it unless a v2 fix requires it.

One endpoint = one route file + one matching service file. Do not create grouped modules or namespaces. Endpoint paths are short, concrete, kebab-case names (for example `/epic`, `/qq-profile`).

## v3 Conventions

- Success envelope: `{ data, meta: { id, ts } }` via `withMeta()` / `respondJson()`. `meta.ts` is a 13-digit Unix timestamp in milliseconds.
- Error envelope: `{ error: { code, message, details? }, meta }` via `buildErrorBody()`. Throw `HTTPException` from services/routes instead of hand-building error responses.
- Allow `format` query parameter to override `Accept`. Support `json` (default), `text` and `markdown`; use `respondJson()` with an optional `text` renderer. Markdown uses the generic `jsonToMarkdown()` renderer, not custom per-endpoint markdown.
- Register routes with `createRoute()` + Zod schemas. Use `successResponse()` / `errorResponse()` from `src/v3/lib/openapi.ts`; OpenAPI paths are generated from registered routes.
- Cache expensive upstream calls with `withCache()`. Support `forceUpdate` through `CacheQuerySchema`.
- Use `dayjs` + `TZ_SHANGHAI` from `src/v3/lib/time.ts` for all time operations. Do not use native `Date` for formatting/business time.
- Use fetch helpers in `src/v3/lib/fetch.ts` with the shared `USER_AGENT` and explicit timeouts.
- Use Hono defaults and framework features directly; do not add global workaround flags without a concrete reason.

## Field Naming Standards

All JSON fields use camelCase. Apply these standards to all new or refactored v3 endpoints; when touching an endpoint with legacy field names, normalize them rather than keeping both names. Do not introduce compatibility aliases.

| Type | Standard | Rules |
| --- | --- | --- |
| Timestamp pair | `<event>` + `<event>At` | Applies to every timestamp-like field in domain data. Both fields MUST appear together in the same object and represent the same instant. `<event>` is the human-readable display field: ISO 8601 with `+08:00`, fixed 25 characters (`YYYY-MM-DDTHH:mm:ss+08:00`), e.g. `2026-12-24T13:00:00+08:00`; use `''` when unknown. `<event>At` is the machine timestamp: a 13-digit Unix millisecond number, e.g. `1798088400000`; use `0` when unknown. Examples: `created` / `createdAt`, `updated` / `updatedAt`, `apiUpdated` / `apiUpdatedAt`, `published` / `publishedAt`, `expires` / `expiresAt`, `freeStart` / `freeStartAt`, `freeEnd` / `freeEndAt`, `nextUpdated` / `nextUpdatedAt`, `sunrise` / `sunriseAt`, `sunset` / `sunsetAt`. Never use snake_case (`created_at`), never expose only one side of the pair, and do not introduce other timestamp aliases such as `xxxTime` or `xxxTimestamp`. When touching an endpoint with an unpaired timestamp, add the missing counterpart. |
| Date | `date` | Calendar date as `YYYY-MM-DD`. Use `date` for the day an item belongs to. |
| Time of day | `time` | `HH:mm` or `HH:mm:ss` for a local wall-clock time. Use semantic names such as `sunrise` / `sunset` when the meaning is stronger than `time`. |
| Duration | `duration` | Numeric seconds unless an explicit unit is part of the domain (for example lyric line `ms`). Do not mix seconds and milliseconds under the same field name. |
| Link | `url` | Absolute URL of the resource. Never use `link`, `href` or `xxx_url`. Empty string when unavailable. |
| Cover image | `cover` | Absolute URL of the cover/preview image. Do not use `image`, `coverUrl` or `cover_url` for a cover. Size/variant suffixes are explicit: `cover4k`, `coverProxy`. |
| Other images | `avatar`, `logo`, `icon` | Use the semantic name without a `Url` suffix. `image` is reserved for a distinct image asset described by the endpoint (for example the 60s image-version URL). |
| Identifier | `id` | The entity's own identifier. Use a string for external/opaque IDs; use a number only when the source is numeric and arithmetic is meaningful. Do not expose `_id` or `xxxId` for the entity's own ID. |
| Titles and names | `title`, `name` | `title` for content items (news, hot topics, articles, songs); `name` for entities, products, categories, locations and people. |
| Descriptions | `description`, `content` | `description` for summaries/intros; `content` for full body text. Plain text without HTML. Avoid mixing `abstract`, `detail` or `desc` for the same concept. |
| Counts and metrics | `<noun>Count`, raw values | Counts end with `Count` (e.g. `commentCount`, `followerCount`). Keep numeric metrics numeric; formatted display strings use `<field>Text` (e.g. `scoreText`). |
| Booleans | `isXxx`, `hasXxx` | Use boolean names, not 0/1 or string flags. |
| Collections | Plural nouns | Use `items`, `news`, `rates`, etc. Arrays are always present and default to `[]`, not `null`. |
| Missing values | Stable types | Required fields stay present. Use `''` for missing strings/URLs and `[]` for lists; use `null` only for semantically nullable values. Do not alternate a field between string and null. |

`meta.ts` is protocol metadata and is also a 13-digit Unix timestamp in milliseconds; the timestamp pair rule applies to domain data fields.
