# Features (v1)

Project: Narrative Velocity Tracker (working title, final name not chosen yet)

Purpose: for one keyword, show how attention to it is moving across platforms, and whether it is rising, peaking, or fading. Target user for v1: content creators.

This file says WHAT the product offers. HOW each feature behaves in detail goes in `functionalities.md`.

---

## 1. Keyword search

- The user enters exactly one keyword and submits. Instagram URL discovery searches Google for indexed Instagram Reel pages; YouTube and Google News receive the keyword unchanged.
- The keyword is searched on all supported platforms at the same time (in parallel).
- Empty or whitespace-only input is rejected with a clear message before any API call is made.

## 2. Time window selector

- The user picks one window: **24 hours**, **1 week**, or **1 month**.
- Bucket size per window:
  - 24 hours: hourly buckets
  - 1 week: daily buckets
  - 1 month: daily buckets
- Google News articles are counted in their publication-time buckets. If a platform cannot provide data at the requested bucket size, the app resamples onto the shared timeline and shows a short note. It never fails silently.

## 3. Platforms in v1

| Platform | v1 status |
|---|---|
| YouTube | Included |
| Google News | Included |
| Instagram | Included; uses Scrapingdog Google Light Search for Reel URL discovery and Scrapingdog HTML scraping for public post data |

Out of scope for v1: X, TikTok, YouTube transcripts.

## 4. Per-platform status

Every platform returns one of these states, and the UI shows it:

- **ok**: data returned and enough points to analyze
- **not enough data**: too few points to analyze. The graph shows a flat line with a "not enough data" note. The platform is never hidden silently.
- **failed**: the platform call errored. The other platforms still display normally.
- **unavailable**: the platform is deliberately disabled and not queried

## 5. Normalization

- Each platform's series is scaled to 0-100 against its own peak inside the chosen window, so platforms with very different raw sizes can be compared on one graph.
- Normalization is a separate step between raw data and the metrics below.

## 6. Velocity and acceleration

For each platform, calculated on the normalized series:

- **Velocity**: how fast the value is changing per time bucket
- **Acceleration**: how fast the velocity itself is changing
- Shown two ways:
  - numbers per time bucket in a small details panel
  - one label per platform as the headline: **Rising**, **Peaking**, or **Fading**

## 7. Graph

- A normal 2D graph with time on the x-axis and normalized value (0-100) on the y-axis.
- One translucent colored area per platform, each platform with its own color.
- Where platform areas overlap, the colors blend into new colors. Use additive blending (for example `mix-blend-mode: screen`). Stacking order alone does not blend colors.
- A legend identifies each platform's color and shows its status.

## 8. Caching

- Results are cached in MongoDB with a TTL, keyed on **keyword + window**.
- A repeat search with the same keyword and window inside the TTL returns the cached result and makes no Scrapingdog calls.
- A different window for the same keyword is a different cache entry and triggers fresh calls.
- The UI tells the user when a result is cached and when it was fetched.
- The post-level dashboard has an explicit **Observe again** action that bypasses the result cache to gather another public metric snapshot. This is needed to measure per-post velocity and makes fresh provider calls.

## 9. Compare trends

- From a completed report, the user can open a closable glass-style comparison modal and search for a second keyword.
- The second report uses the same time window as the first. The modal compares relative signal shape, recent momentum, and platform coverage, then indicates which topic has the stronger current signal or whether they are close.
- The comparison helps content planning but is not a guarantee of audience response or future success. Per-platform normalization means it compares relative movement rather than absolute audience sizes.

## 10. Error handling

- Every error is logged in the backend terminal with its full body before any response is sent.
- The `api_key` is redacted from anything that gets logged.
- Scrapingdog API keys are redacted. Failed Instagram Reel URLs are isolated so usable posts can still contribute to the result.
- The frontend only ever receives a safe, short message. No stack traces and no raw upstream errors.
- One platform failing never blocks the others.

## 11. UI direction

- Glassy, colorful, rainbow-style, Google-like.
- Reference images will be supplied later for the AI agent to follow. This direction may change.

## 12. Project setup requirements

- Separate `frontend/` and `backend/` folders, TypeScript on both sides.
- Fastify backend with routes, then controllers, then one function per platform.
- `.env` containing `MONGODB_URI` and `SCRAPINGDOG_API_KEY`. Instagram URL discovery, Instagram page scraping, and YouTube enrichment use the Scrapingdog key.
- Git initialized.
- No login or accounts.

## 13. Cross-platform mobile client

- An Expo / React Native app provides the same keyword search, time windows, platform summaries, signal references, narrative post dashboard, fresh observation, and trend comparison on iOS and Android.
- The mobile app calls the existing `/api/search` endpoint and uses the same request/response contract; it does not add a second collection backend.
- Touching a chart bucket displays its dated source references. Native links open the source in the device browser or installed app.
- The backend URL is configurable per device through `EXPO_PUBLIC_API_URL` because simulator, emulator, and physical-device network addresses differ.

---

## Deferred (not in v1)

- All Instagram Reels about a keyword; Google discovery only returns indexed public Reel URLs from a limited search sample
- Multiple keywords per search
- TikTok, transcripts
- Accounts, saved searches, history
