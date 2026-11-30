# Architecture (v1)

Read `features.md` (what) and `functionalities.md` (how it behaves) first. This file says how the pieces connect.

---

## 1. Overview

```
Browser (React)
   | GET /api/search?keyword=&window=
   v
Fastify
   route -> controller -> search.service (orchestrator)
                              |-- cache lookup (MongoDB, TTL; refresh bypasses it)
                              |-- Promise.allSettled([
                              |      youtube.service,
                              |      googleNews.service,
                              |      instagram.service
                              |   ])
                              |-- per platform: bucket -> normalize -> metrics -> label -> status
                              |-- public post observations (MongoDB history)
                              |-- cache write
                              v
                         JSON response
```

## 2. Folder structure

```
repo/
  .gitignore
  backend/
    .env              (not committed)
    .env.example
    responses.json    latest search log; raw provider snapshot or explicit cache-hit metadata
    package.json
    tsconfig.json
    fixtures/          saved real Scrapingdog responses used by tests
    src/
      server.ts        starts the app
      app.ts           builds the Fastify instance, registers plugins, routes, error handler
      config/
        env.ts         loads and validates env variables
        constants.ts   all tunable constants
      routes/
        search.routes.ts
      controllers/
        search.controller.ts
      services/
        search.service.ts        orchestrator
        youtube.service.ts
        googleNews.service.ts
        instagram.service.ts     Google Light Reel URL discovery, HTML parsing, per-post Scrapingdog fetch
      analytics/
        buckets.ts
        normalize.ts
        metrics.ts
        label.ts
        status.ts
      cache/
        searchCache.model.ts
        searchCache.service.ts   get / set / single-flight
        postObservation.model.ts public post metric snapshots for measured velocity
      errors/
        AppError.ts
        errorHandler.ts
      utils/
        redact.ts                removes api_key and Mongo credentials from anything logged
        logError.ts              logs the full redacted error
      types/
        api.ts                   shared request/response types
  frontend/
    package.json
    tsconfig.json
    src/
      main.tsx
      App.tsx
      api/searchClient.ts
      components/
        SearchForm.tsx
        WindowSelector.tsx
        TrendGraph.tsx
        TrendComparisonModal.tsx    second-keyword search, relative trend comparison
        Legend.tsx
        MetricsPanel.tsx
        PlatformNotes.tsx
        ResultHeader.tsx
      styles/
```

## 3. Layer responsibilities

- **Route:** declares the path and the query schema. Nothing else.
- **Controller:** reads the validated query, calls the orchestrator, sends the response. No business logic.
- **Orchestrator (`search.service`):** cache check, parallel collectors, runs the analytics pipeline per platform, assembles the response, writes the cache.
- **Collectors (`*.service`):** call Scrapingdog and return `RawPoint[]`. They throw on failure. They know nothing about caching, normalization, or labels.
- **Analytics:** pure functions, no I/O, easy to unit test with fixtures.
- **Persistence:** cache stores response snapshots; `PostObservation` stores per-keyword public metric history and powers measured velocity.
- **Errors:** one global handler plus per-collector catching in the orchestrator.

## 4. Data contract (`backend/src/types/api.ts`)

```ts
export type Window = '24h' | '1w' | '1m';
export type PlatformName = 'youtube' | 'google_news' | 'instagram';
export type PlatformStatus = 'ok' | 'not_enough_data' | 'failed' | 'unavailable';
export type Label = 'Rising' | 'Peaking' | 'Fading';

export interface Point { t: string; value: number }   // t = ISO UTC bucket start

export interface PlatformMetrics {
  velocity: Point[];
  acceleration: Point[];
  latestVelocity: number;
  latestAcceleration: number;
  label: Label | null;
}

export interface PlatformResult {
  status: PlatformStatus;
  note?: string;              // safe, user-facing
  message?: string;           // safe error message when status is 'failed'
  normalized: Point[];        // 0-100
  metrics?: PlatformMetrics;  // omitted unless status is 'ok'
}

export interface SearchResponse {
  keyword: string;
  window: Window;
  bucket: 'hour' | 'day';
  fetchedAt: string;
  cached: boolean;
  platforms: Record<PlatformName, PlatformResult>;
  narrativePosts: NarrativePost[]; // public video counts plus measured deltas when history exists
  narrativeArticles: NarrativeArticle[]; // dated Google News and blog links for the narrative panel
}

export interface NarrativePost {
  id: string; platform: 'youtube' | 'instagram'; url: string;
  title?: string; publishedAt: string; views: number; likes: number; comments: number;
  observedVelocity?: { viewsPerHour: number; likesPerHour: number; from: string; to: string };
  observations: number;
}

export interface NarrativeArticle {
  id: string; platform: 'google_news'; url: string; title: string;
  source?: string; publishedAt: string; rank?: number;
}

export interface ApiError { error: { message: string } }
```

Raw (un-normalized) series are not returned to the frontend in v1. The graph needs only the normalized series.

## 5. Request lifecycle with errors

1. Fastify validates the query. A bad query goes to the global error handler, which returns 400.
2. The orchestrator checks the cache.
3. Collectors run in parallel. A rejection is caught per platform: `logError` writes the full redacted error to the terminal, and the platform becomes `failed` with a safe message.
4. Analytics run on each successful platform. An exception inside analytics is a bug: it bubbles to the global handler.
5. The global handler logs the full redacted error first, then sends `{ error: { message } }` with the right status code.

Order rule: the log line is always written before the response is sent.

## 6. Mobile client

`mobile/` is an Expo / React Native TypeScript client for iOS and Android. It calls the same `GET /api/search` API as the web app, imports the shared response types, and renders platform-normalized series with touch-selectable buckets and linked source references. It also includes platform momentum cards, post-level metrics, Google News/blog links, repeat observation, and keyword comparison. `EXPO_PUBLIC_API_URL` selects the reachable backend host for the simulator or device; no provider credentials are shipped in the app.

## 7. Logging and redaction

`logError(err)` produces one structured log entry containing: timestamp, request id, route, message, stack, and for HTTP client errors the upstream status, upstream response body, and the request URL and params. Before it is written, `redact()` walks the object and:

- replaces the value of any key named `api_key` (any depth) with `[REDACTED]`
- removes `api_key=...` from any string with a regex
- masks the user:password part of any MongoDB connection string

The backend replaces `backend/responses.json` for each search. Live calls save the keyword, window, and raw responses from each provider, including Google Light organic results and each Scrapingdog Reel URL request. A fully cached search writes an explicit cache-hit entry instead of leaving raw data from a different keyword in place; no provider payload is available for a cache hit. Writes are ordered by search start time so a slower, older request cannot overwrite a newer search. API keys are redacted, and the file is ignored by Git because it can contain large provider payloads and search terms. Instagram URL discovery requires the Scrapingdog API key; no Meta credentials are required.

## 8. Caching and concurrency

- Cache key: normalized keyword + window + collector and analytics version, so changes to YouTube deduplication or complete-bucket momentum trigger fresh collection.
- Single-flight: an in-memory map from cache key to an in-progress promise. A second identical request awaits it.
- If MongoDB is down, the orchestrator skips the cache, serves the live result, and logs the error.

## 8. Frontend structure

- `App` holds the search state (`idle | loading | success | error`) and the last `SearchResponse`.
- `searchClient` calls the API and returns a typed `SearchResponse` or throws a typed error.
- `TrendGraph` receives the three `normalized` series and draws one translucent area per platform with a blend mode inside an isolated container. `NarrativeDashboard` plots public post counts/rates, lists dated Google News and blog links, provides upload-time before/after comparison, and can force a fresh observation with `refresh=true`.
- Platform colors are defined once in a constants file and used by the graph, legend, and status chips.

## 9. Security notes

- The API key lives only in `backend/.env` and only the backend reads it. It never reaches the browser.
- CORS permits the public browser client by default (`FRONTEND_ORIGIN=*`); deployments can restrict it to one or more comma-separated origins. CORS is a browser policy, not API authentication.
- Rate limiting is on, because there is no login and each uncached search spends credits.
