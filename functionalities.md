# Functionalities (v1)

How each feature in `features.md` behaves in detail. Read `features.md` first.

Legend:
- **VERIFY**: not confirmed from documentation. Do not assume. Make one real test call, save the response in `backend/fixtures/`, and write the parser against it.
- **PROPOSED**: a suggested default that has not been approved. Keep it in a config constant so it is easy to change.

---

## 1. Search request

**Endpoint:** `GET /api/search?keyword=<string>&window=<24h|1w|1m>`

Validation (reject with HTTP 400 and a safe message, before any Scrapingdog call):
- `keyword` is required, trimmed, internal whitespace collapsed, 1 to 100 characters, no control characters.
- `window` must be exactly one of `24h`, `1w`, `1m`.

Keyword normalization for the cache key: trim, collapse spaces, lowercase. The original casing is still sent to the platforms and returned in the response.

Flow:
1. Validate.
2. Look up the cache (section 8).
3. For every platform that needs data, call its collector in parallel with `Promise.allSettled`.
4. Per platform: bucket, normalize, compute metrics, assign a status.
5. Collect public video metrics into `narrativePosts`; save observations for each post from fresh live fetches.
6. Save to cache, return the response.

`refresh=true` bypasses the result cache and makes a fresh collection. This also records another observation for matched public videos. Repeated observations are compared to estimate per-post views/hour and likes/hour. A refresh spends the normal platform API/scraper credits.

Every search replaces `backend/responses.json`. A live collection writes raw provider payloads. A cache hit writes a small entry showing the keyword, cached source time, and that no provider calls ran, so raw data from a different search is not left looking current. If searches overlap, only the newest-started search can replace the file.

Response codes:
- 200: always when the request itself was valid, even if some or all platforms failed. Each platform carries its own status.
- 400: invalid input.
- 429: rate limit hit.
- 500: unexpected bug (safe generic message only).

If every platform failed, the frontend shows an "all sources failed" state built from the per-platform statuses.

## 2. Windows and buckets

| Window | Span | Bucket |
|---|---|---|
| 24h | last 24 hours | 1 hour |
| 1w | last 7 days | 1 day |
| 1m | last 30 days | 1 day |

- All buckets are generated for the whole span, in UTC, so every platform has the same x-axis.
- A bucket with no data is filled with `0` for YouTube and Google News article counts.
- News article publication timestamps are bucketed onto the shared UTC axis. If a platform cannot provide the requested granularity, set a `note` on that platform. Never fail silently.

## 3. Platform collectors

Each collector is one function with the same signature:

```ts
collect(keyword: string, window: Window): Promise<RawPoint[]>   // RawPoint = { t: string (ISO UTC), value: number }
```

A collector throws on failure. It never returns an empty array to mean "failed".

### 3.1 YouTube (`youtube.service.ts`)

Confirmed from Scrapingdog docs:
- Endpoint `https://api.scrapingdog.com/youtube/search`, params `api_key`, `search_query`, `country`, and a `next_page_token` for paging.
- It returns titles, likes, views, and upload details. Each request costs 5 credits.

The current Scrapingdog response contains `video_results` and nested `shorts_results[].shorts[]`; both result types are now collected on every page. Fields can include title, link, channel, views, duration, thumbnail, and relative `published_date`. The collector passes `pagination.next_page_token` back as `sp` and processes each returned page up to the configured cap.

For publication-time enrichment, the collector extracts each unique video ID from both result groups and calls Scrapingdog's YouTube Video API once per ID using the existing Scrapingdog key. It appends the raw detail response, `published_time`, normalized timestamp, and date source to that raw search result and saves all responses in `backend/responses.json`. The returned `published_time` may be a human-readable date or relative text, so parsing uses the exact timestamp when present, UTC noon as an explicitly approximate midpoint for date-only values, and an approximate timestamp for relative text. If a detail call fails, the collector logs its raw error and falls back to the search response's date; other IDs continue. Each successful detail lookup costs 5 credits, so enrichment costs 5 credits per unique result ID in addition to the search pages.

**Still needs a live sample:** exact payload details from the configured account, result counts per page, and any additional date/filter behavior. Save a real response in `backend/fixtures/` once credentials are available.

**Series definition:** for each unique result published inside the window, add `log10(1 + views)` to the bucket of its publish time. Duplicate video IDs across pages are counted once. This combines frequency (more videos means more weight) and popularity (more views means more weight) while stopping one huge video from dominating. Search results are a ranked sample, so this is sampled upload-time attention, not a live YouTube search-volume or view-growth rate.

**PROPOSED paging:** fetch up to `MAX_YOUTUBE_PAGES` pages (default 3), stopping early when no `next_page_token` is returned. This caps the cost at 15 credits per uncached YouTube search.

Known limitation: results are not guaranteed to be time-ordered and may under-sample a busy keyword over a month. Show this in the UI as a short note when the page cap is hit.

Scrapingdog relative dates remain an approximate fallback when the detail API fails or doesn't provide a date. A publication date may differ from the original upload time if a video was private before it was made public.

### 3.2 Google News (`googleNews.service.ts`)

Use Scrapingdog's Google News API v2 because its documented response exposes absolute publication timestamps:
- Endpoint `https://api.scrapingdog.com/google_news/v2`; params are `api_key`, `query`, `country`, and `language`. Each request costs 5 credits.
- The response has a `news_results` array. Items expose `title`, `link`, `source`, `rank`, and an ISO-like `date` (the docs example is `2025-03-27T12:11:00.000 Z`). `thumbnail` and `authors` may also be present.
- The v2 `query` accepts search operators such as `site:` and `when:`. Use `when:1d`, `when:7d`, or `when:30d` for the selected window, then independently filter exact returned dates to that window. The one-month filter uses `30d` because `when:1m` can be silently ignored by Google News.
- The v2 docs do not list a result-count or page parameter. Treat the returned list as a sample; do not infer total news volume from it.

**Series definition:** each dated article contributes `1` to its publication-time bucket. The resulting article-count series goes through the same 0–100 per-platform normalization, velocity, acceleration, and label pipeline as YouTube. No views or engagement counts are claimed for news articles.

If the provider returns an empty array, the platform note says no matching articles were returned. If the provider returns articles but none survive local date validation, the note distinguishes out-of-window timestamps from missing/unusable dates. The raw provider response remains available in `backend/responses.json` for diagnosis.

The dashboard response also carries dated article links, titles, sources, and provider ranks as `narrativeArticles`. The Narrative Velocity panel lists Google News articles and blogs beneath the video section, so article coverage remains visible even when the selected window has no usable video posts. This is a display list; the time-series continues to represent dated article counts.

The legacy endpoint `https://api.scrapingdog.com/google_news` supports `results` (1–100), `page`, and `tbs` date filters, but its documented `lastUpdated` values are relative strings. It is not used in v1 because v2 provides exact dates for bucketing.

**Still needs a live sample:** confirm the actual v2 response shape and timestamp format for the configured account, plus the practical number and ordering of returned results.

### 3.3 Instagram (`instagram.service.ts`)

The same search term is sent unchanged to YouTube and Google News. Instagram discovery sends a Google Light Search query in the form `site:instagram.com/reel/ "<keyword>"` to `https://api.scrapingdog.com/google`. It reads the documented `organic_data` results (and tolerates `organic_results`), keeps only direct `instagram.com/reel/<shortcode>` URLs, canonicalizes and deduplicates them, then fetches each URL with Scrapingdog's generic `/scrape` endpoint using JavaScript rendering.

Search through at most two Google result pages (`page=0` then `page=1`) and scrape at most 12 unique Reel URLs. Parse returned HTML for publication time, views, likes, comments, and caption. Read timestamps from `<time>`, publication metadata, embedded `taken_at_timestamp`/`taken_at`, or the date included in Instagram's `og:description`. Detect login/challenge pages from visible page text rather than script URLs to avoid false positives from strings such as `accounts/login` inside JavaScript. Google titles/snippets are display fallbacks only; do not treat them as proof that post metrics were successfully scraped. Each usable in-window Reel contributes `log10(1 + views + likes + comments)` at its publication-time bucket.

Google Search provides an indexed, ranked sample, not comprehensive Instagram keyword search. Reels that are private, not indexed, or not returned within the first two pages will not be discovered. Google Light Search costs 5 credits per request; dynamic Scrapingdog URL scraping costs 5 credits per Reel URL with normal proxies. A maximum uncached Instagram collection therefore costs up to 10 discovery credits plus 60 Reel scrape credits.

**Setup:** only `SCRAPINGDOG_API_KEY` is required. Keep per-URL scraper failures isolated; continue through remaining URLs and include discovery pages, candidate URLs, scraped HTML, partial failures, and parse results in `backend/responses.json`. If Google returns no organic results or no Instagram Reel links, return an explanatory Instagram note instead of failing the whole search.

### 3.4 Narrative dashboard and observations

- The response includes public video records for YouTube and Instagram: platform, media ID, URL, title/caption when available, upload timestamp, views, likes, comments, and observation count.
- Each fresh collection persists a `PostObservation` in MongoDB keyed by normalized keyword, platform, and media ID. The latest two observations produce measured count deltas per hour. Negative deltas are retained because public counts can be corrected or removed.
- `refresh=true` bypasses the TTL result cache to collect a new snapshot. Ordinary cached searches do not create duplicate observations.
- The dashboard can chart raw views/likes, lifetime average views/likes per hour (current count divided by post age), and measured views/likes per hour between separate snapshots. Lifetime averages are estimates and must not be described as live growth velocity.
- Before/after comparison uses the selected post's upload time and compares the lifetime pace of other discovered videos uploaded on either side. It is descriptive timing context, not evidence that the selected post caused a change.
- Public third-party post counts are not Meta impressions or reach. Do not label views as impressions.

### 3.5 Compare trends

- A report-level **Compare trends** action opens a closable glass modal with a second keyword search. The second keyword uses the active report's time window.
- Compare the latest three-bucket relative attention average and recent direction per available platform. The overall 0–100 momentum score combines relative attention (65%) and direction score (35%); it is a content-planning signal, not an absolute popularity or success prediction.
- The modal overlays aggregate normalized series for both keywords and shows a per-platform score/direction breakdown. Missing or low-data platforms are omitted and labeled as unavailable in the breakdown.
- Normalization is relative to each platform's own peak for each keyword. The line shape and score compare movement, not raw audience sizes or search volumes.

## 4. Normalization (`analytics/normalize.ts`)

For one platform's bucketed series:
- `peak = max(values)`
- `normalized[i] = values[i] / peak * 100`
- If `peak === 0`, return all zeros and mark the platform `not_enough_data`.

Normalization is its own step. Metrics are computed from the normalized series only.

## 5. Velocity and acceleration (`analytics/metrics.ts`)

**PROPOSED** (all constants in one config file):

1. `smoothed` = trailing 3-bucket moving average of the normalized series (use fewer buckets at the very start). The currently forming hour/day remains visible in the graph but is excluded from momentum and minimum-coverage calculations.
2. `velocity[i] = smoothed[i] - smoothed[i-1]` (points per bucket).
3. `acceleration[i] = velocity[i] - velocity[i-1]`.

Output per platform: the `velocity` and `acceleration` arrays (for the details panel) plus the latest value of each.

Velocity is signed: it is the change in normalized, smoothed sampled attention between completed buckets. A negative value means the latest completed buckets have less sampled attention than the preceding ones; it does not mean views were removed or that a video's view count fell. The current implementation also removes duplicate YouTube results across pages before bucketing, since counting one video multiple times can distort the slope.

## 6. Labels (`analytics/label.ts`)

**PROPOSED** constants: `T = 5` (points per bucket), `PEAK_BAND = 10` (points).

Using the latest smoothed value `s`, latest velocity `v`, latest acceleration `a`, and `max = max(smoothed)`:

1. **Peaking** if `max - s <= PEAK_BAND` and (`abs(v) <= T` or `a < 0`)
2. else **Rising** if `v > T`
3. else **Fading** if `v < -T`
4. else no label. **OPEN DECISION:** the UI could show "Steady" here. The agreed labels are only Rising, Peaking and Fading.

Tune `T` and `PEAK_BAND` once real data is flowing. Unit-test all four branches.

## 7. Platform status

| Status | Rule |
|---|---|
| `ok` | Collector succeeded and at least `MIN_POINTS` (default 6) non-zero buckets exist |
| `not_enough_data` | Collector succeeded but fewer non-zero buckets than `MIN_POINTS`, or peak is 0 |
| `failed` | Collector threw. Carries a safe message only |
| `unavailable` | Platform is deliberately disabled and is not queried |

For `not_enough_data` the series is returned as a flat line with the note "not enough data". Metrics and label are omitted. The platform is never hidden.

## 8. Caching

- Collection: `searchcache`. One document per `keyword (normalized) + window`.
- The document holds `fetchedAt`, `expiresAt`, and the per-platform results.
- A TTL index on `expiresAt` with `expireAfterSeconds: 0` removes expired entries.
- **PROPOSED TTL by window:** 24h gets 1 hour, 1w gets 6 hours, 1m gets 12 hours. Constants in config.
- On a request with a valid cache entry: return it with `cached: true` and `fetchedAt`. No Scrapingdog calls.
- Platforms with status `failed` inside a cached entry are re-fetched on the next request and the entry is updated. Platforms with `ok` or `not_enough_data` are not re-fetched.
- **Single-flight:** if an identical `keyword + window` request is already in progress, a second request waits for the same result instead of making duplicate calls. This protects credits.

## 9. Error handling

Two layers, both log the full error before anything is returned.

1. **Collector layer.** A failing platform call is caught by the orchestrator. The full error is logged to the backend terminal, including the upstream HTTP status and response body when present. The platform becomes `failed` with a safe message such as "Could not fetch YouTube data."
2. **Global layer.** Fastify's `setErrorHandler` logs the full error, then returns a safe JSON message with the right status code.

**Redaction (mandatory).** Before logging, remove the `api_key` value everywhere it can appear: the request URL, query params, the HTTP client's config object, and headers. Also mask credentials inside `MONGODB_URI`. The raw error body is logged. The secret inside it is not.

The frontend never receives stack traces, upstream bodies, or anything from the error object.

## 10. Frontend behavior

- Search form: one text input, window selector (three options), submit button. Disabled while a request is in flight.
- While loading: a single loading state for the whole result area.
- Result: header with keyword, window, `cached` badge and `fetchedAt`.
- Graph: translucent area per platform, additive blend, legend with each platform's color and status chip.
- Details panel: per platform, latest velocity, latest acceleration, the label, and the per-bucket velocity and acceleration numbers.
- Platform notes (granularity fallback, page cap reached, not enough data) show under the legend.
- Errors: 400 shows the validation message inline. 429 shows "Too many searches, try again shortly." Network failure or 500 shows a generic retry message. All platforms failed shows the "all sources failed" state.

## 11. Rate limiting

**PROPOSED:** `@fastify/rate-limit` at 20 requests per minute per IP. There is no login, so without this anyone who can reach the server can spend your Scrapingdog credits.

## 12. Credit cost per uncached search

| Part | Credits |
|---|---|
| Google News v2 | 5 |
| YouTube | 5 per page, up to 15 |
| Instagram discovery | Up to 2 Google Light Search pages × 5 credits = 10 |
| Instagram URL scraping | Up to 12 unique Reel URLs × 5 credits for dynamic rendering = 60 |
| Base total | up to 90, plus 5 credits for each unique YouTube video detail lookup |

## 13. Edge cases

| Case | Behavior |
|---|---|
| Keyword with punctuation or non-English text | URL-encode when calling Scrapingdog; allow it |
| Same keyword, different window | Separate cache entry, fresh calls |
| Both platforms return nothing | Both `not_enough_data`; UI shows flat lines with notes |
| Invalid Scrapingdog key | Both platforms `failed`; log shows upstream status (key redacted); UI shows "all sources failed" |
| Scrapingdog timeout | Collector times out after `PLATFORM_TIMEOUT_MS` (**PROPOSED** 15000), platform `failed` |
| Google returns no organic results or no indexed Reel URLs | Instagram becomes `not_enough_data` with a user-facing note; no page-scrape calls are made |
| Google organic result uses a non-Reel Instagram URL | Drop it during URL validation |
| A discovered URL fails to scrape or parse | Record the raw result/error, continue with remaining URLs, and return partial Instagram data with a note; fail Instagram only if no usable post remains |
| Scrapingdog returns login wall, blocked page, or HTML without post metrics | Treat that URL as unusable; never infer missing counts |
| Instagram Scrapingdog credits | Cap discovery at two Google result pages and scraping at 12 Reel URLs; Google Light and dynamic scraping each cost 5 credits per request |
| Mongo unavailable | Skip the cache, serve the live result, log the error; do not fail the search |
| Retries | None in v1 |
