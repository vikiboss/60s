# AGENTS.md

Guidance for agents working in this repository.

## Project Overview

60s API provides news, trending topics and utility APIs. It runs on Hono v5 with Node.js / Docker / Cloudflare Workers. `/v3` is the active API; `/v2` is a frozen compatibility layer deprecated with sunset on 2027-07-01. Use pnpm.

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
- `src/v3/routes/<endpoint>.ts`: HTTP contract, OpenAPI, query validation and response negotiation. Keep thin.
- `src/v3/services/<endpoint>.ts`: upstream fetching, parsing, business logic, caching and response schemas.
- `src/v3/lib/`: generic shared helpers (`cache`, `fetch`, `time`, `respond`, `negotiate`, `openapi`, etc.).
- `src/v3/register-routes.ts`: flat list of route registrars. Add new routes here.
- `src/v2/`: legacy implementation. Do not expand or refactor it unless a v2 fix requires it.

One endpoint = one route file + one matching service file. Endpoint paths use short, concrete, kebab-case names (for example `/epic`, `/lyric`).

## v3 Conventions

- Return domain payloads directly via `respondJson()`; errors use `{ error: { code, message, details? } }` via `HTTPException`. Metadata stays in response headers.
- Support `format=json|text|markdown` and `Accept` negotiation. Use the optional `text` renderer; markdown uses `jsonToMarkdown()`.
- Define routes with `createRoute()` and Zod schemas, plus `successResponse()` / `errorResponse()` from `src/v3/lib/openapi.ts`.
- Cache expensive upstream calls with `withCache()` and expose `forceUpdate` via `CacheQuerySchema`.
- Use `dayjs` + `TZ_SHANGHAI` from `src/v3/lib/time.ts`, and fetch helpers from `src/v3/lib/fetch.ts` with explicit timeouts.
- Use Hono defaults and framework features directly.

## Naming Conventions

Query parameters:

- `query` for search/lookup, `location` for places (`city` / `province` only for disambiguation), `text` for raw input, `date` for calendar days.
- `id` for identifiers; use semantic names for domain values such as `domain`, `url`, `ip`, `base`, `event`.
- Shared names: `limit`, `forceUpdate`, `all`, `clean`, `format`. Ranking/category variants use sub-paths instead of `type`.
- Required parameters must be explicitly required in Zod; do not preset defaults for values like `location` or `base`.

JSON fields:

- Use camelCase. Normalize legacy field names when touching an endpoint; do not keep compatibility aliases.
- `id` is always a string. Use `title` for content items, `name` for entities/places/categories.
- Use `description` for summaries and `content` for full plain text.
- Use `url` for links, `cover` for cover images, and semantic names like `avatar`, `logo`, `icon`; reserve `image` for dedicated image assets.
- Timestamps use a pair: `<event>` as Shanghai time `YYYY-MM-DD HH:mm:ss` (`''` when unknown) and `<event>At` as a 13-digit Unix millisecond value (`0` when unknown), e.g. `created` / `createdAt`.
- `date` is `YYYY-MM-DD`; `time` is `HH:mm` or `HH:mm:ss`; `duration` is in seconds unless the unit is part of the name.
- Counts use `<noun>Count`; keep numeric metrics numeric and formatted display strings as `<field>Text`. Booleans use `isXxx` / `hasXxx`.
- Arrays use plural names and default to `[]`; missing strings default to `''`; use `null` only for semantically nullable values.
