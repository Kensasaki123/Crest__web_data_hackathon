# Tech Stack (v1)

Legend: **DECIDED** = you chose it. **PROPOSED** = suggested, not yet approved. Do not pin version numbers from this file; install the current stable release of each package.

---

## Language

- **DECIDED:** TypeScript on both frontend and backend. Strict mode on.
- API request/response types are defined once in `backend/src/types/api.ts`. The frontend imports them with `import type` so the two sides cannot drift.

## Frontend

| Part | Choice | Status |
|---|---|---|
| UI library | React | DECIDED |
| Build tool | Vite | PROPOSED |
| Chart | Recharts (area chart, one area per platform) | PROPOSED. If blending proves hard to control, fall back to hand-built SVG with D3 scales. |
| State | React hooks only (`useState`, `useReducer`). No global store in v1. | PROPOSED |
| Styling | Plain CSS with CSS variables (glass blur, gradients, blend modes) | PROPOSED |
| HTTP | Built-in `fetch` | PROPOSED |

Graph blending: give each area a semi-transparent fill and `mix-blend-mode: screen` on a dark gradient backdrop, inside a container with `isolation: isolate`. Do not rely on z-index to blend colors; stacking alone does not mix them.

## Mobile client

- **Implemented:** Expo + React Native + TypeScript in `mobile/`, targeting iOS and Android from one codebase.
- The mobile client uses native React Native components and custom touch charts; it calls the same Fastify API and imports the shared backend response types.
- `EXPO_PUBLIC_API_URL` configures the backend address. Use the machine LAN address for a physical device, or the platform-specific emulator address. Use HTTPS for deployed backends.

## Backend

| Part | Choice | Status |
|---|---|---|
| Runtime | Node.js | DECIDED |
| Framework | Fastify | DECIDED |
| Validation | Fastify built-in JSON schema on the query string | PROPOSED |
| Logging | Fastify's built-in logger (pino) plus explicit full-error logging | PROPOSED |
| HTTP client for Scrapingdog | axios (easy access to upstream status and body for logging) | PROPOSED |
| CORS | `@fastify/cors`, public origin by default; optional comma-separated origin allowlist through `FRONTEND_ORIGIN` | IMPLEMENTED |
| Rate limit | `@fastify/rate-limit` | PROPOSED |
| Dev runner | `tsx` | PROPOSED |
| Tests | Vitest for the analytics functions | PROPOSED |
| Env loading | `dotenv`, validated at startup so a missing variable stops the server with a clear message | PROPOSED |

## Database

- **DECIDED:** MongoDB, used only for the search cache with a TTL index.
- **PROPOSED:** Mongoose for the model and the TTL index.

## External services

- **Scrapingdog**, one API key. v1 uses:
  - Google News API v2 (5 credits per call)
  - YouTube Search API (5 credits per call)
- **Scrapingdog YouTube Video API**, one `v=<video ID>` lookup per unique video/Short to append `published_time` and video metadata using the existing Scrapingdog key (5 credits per lookup).
- X: not used in v1. Scrapingdog's X Post Scraper only takes a tweet ID.

## Environment variables (`backend/.env`, never committed)

```
MONGODB_URI=
SCRAPINGDOG_API_KEY=
PORT=
FRONTEND_ORIGIN=*
```

`MONGODB_URI` and `SCRAPINGDOG_API_KEY` are required. The YouTube Video API uses the existing Scrapingdog key. `PORT` has a local default. `FRONTEND_ORIGIN` defaults to `*` for the public cross-platform client and can be set to a comma-separated origin allowlist. Commit a `backend/.env.example` with the names and empty values.

## Repo conventions

- Git initialized at the repo root.
- `.gitignore` includes `.env`, `node_modules`, `dist`.
- Two top-level folders: `frontend/` and `backend/`, each with its own `package.json` and `tsconfig.json`.
- Tunable constants (window buckets, TTLs, thresholds, page cap, timeouts) live in one file: `backend/src/config/constants.ts`.
