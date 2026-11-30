# Crest — Project Context for Presentation

> Presentation-ready overview of the Crest trend intelligence project, based on the current implementation and project requirements. You can use the section titles as slide titles and shorten the bullets to fit your deck.

## 1. Project at a glance

**Crest** is a keyword-based trend intelligence dashboard for content creators. A user searches for a topic and receives a time-windowed view of public attention across YouTube, Google News, and Instagram, along with the source videos, Reels, articles, and blogs behind the report.

The product combines sampled public platform data into a comparable view. It is designed to help answer:

- Is this topic receiving more or less attention in the recent sample?
- Which platform has usable signal for this keyword?
- What public posts or articles are contributing to the graph?
- Which of two topics has a stronger current signal for content planning?

Crest is a research aid for choosing content angles. Its trend scores describe the collected sample; they do not guarantee future reach or success.

## 2. The problem

Creators often have to check several platforms separately to understand whether a topic is gaining attention. Raw search results are difficult to compare because each service returns a different kind of data, uses different ranking rules, and exposes different timestamps and engagement counts.

Crest brings those sources into one report and makes the limits of the data visible. It also links chart activity back to the public content that was collected, so users can inspect the references instead of relying on an unexplained score.

## 3. Product goals and audience

**Primary audience:** independent content creators and people planning digital content.

**Product goals:**

1. Search one keyword across supported sources in parallel.
2. Show normalized attention over a chosen time window.
3. Explain whether there is enough data to calculate momentum.
4. Display public posts and dated news/blog results alongside the chart.
5. Compare a second keyword in the same time window.
6. Let users inspect the source references contributing to a comparison-chart bucket.
7. Save repeat observations so public video-count changes can be estimated over time.

There are no user accounts or login flow in the current version.

## 4. User flow

1. Enter a keyword and choose **24 hours**, **1 week**, or **1 month**.
2. Crest searches YouTube, Google News, and Instagram-related public results concurrently.
3. The backend parses provider responses, filters records to the selected window, buckets dated activity, and calculates per-platform metrics where coverage is sufficient.
4. The report shows the multi-platform signal graph, narrative post-level dashboard, and platform momentum cards.
5. The user can open **Compare trends**, enter a second keyword, and see both signal shapes and a current-signal comparison.
6. Hovering over a date in the comparison graph reveals the source videos, Reels, articles, and blogs for both keywords in that bucket, grouped by platform and linked to the source.
7. **Observe again** makes a fresh collection. When MongoDB is available, repeat observations can estimate changes in public post counts.

## 5. Supported sources and data collection

### YouTube

- The keyword is sent to Scrapingdog’s YouTube Search endpoint.
- Search pagination is followed for up to three pages; videos and Shorts are included.
- Each unique recognized video ID is enriched through Scrapingdog’s YouTube Video endpoint to obtain publication time and public counts such as views and likes.
- Duplicate video results across pages are now removed before building the trend series.
- If the provider gives a calendar date without a time, Crest assigns UTC noon as an approximate midpoint of that reported day. The response marks that approximation in the raw data.
- YouTube results are a ranked sample. The first pages may not represent all videos about a topic, and results are not guaranteed to be sorted by upload time.

### Google News and blogs

- The keyword is sent to Scrapingdog’s Google News v2 endpoint with the window’s date filter.
- Crest reads dated article results and keeps usable, in-window publication records.
- The report response includes article title, source, URL, date, and rank when available.
- News articles and blogs appear in a **Google News & blogs** list in the Narrative Velocity panel, even when there are no usable videos in the selected window.
- Google News v2 does not provide a documented paging control in the current integration, so its response is treated as a sample rather than a complete count of coverage.

### Instagram

- The keyword is used to search Google Light for indexed Instagram Reel URLs, with a query scoped to `site:instagram.com/reel/`.
- Crest validates, canonicalizes, and deduplicates direct Reel URLs, then asks Scrapingdog to scrape the public pages.
- HTML parsing looks for public caption, date, view, like, and comment data. Login walls, unavailable pages, missing dates, and missing metrics can make a Reel unusable for analytics.
- Discovery covers only a limited indexed sample. It does not provide comprehensive Instagram keyword search and does not access private content.
- This integration uses Scrapingdog; it does not use Meta Content Library or a logged-in Instagram account.

### Google Trends

Google Trends collection is currently disabled. Google News is used as the dated editorial/web coverage source for this version.

## 6. Time windows and chart series

| User selection | Time span | Bucket size |
| --- | --- | --- |
| 24 hours | 24 hours | 1 hour |
| 1 week | 7 days | 1 day |
| 1 month | 30 days | 1 day |

Buckets use a shared UTC timeline so the platform series can be displayed together. Empty buckets are represented as zero. A result needs at least six active **completed** buckets to receive a platform momentum analysis. The current hour/day may still appear in the graph, but it is excluded from momentum and minimum-coverage calculations because it is incomplete.

### What each platform contributes

- **YouTube:** each unique in-window video contributes `log10(1 + views)` to its upload-time bucket.
- **Instagram:** each usable in-window Reel contributes `log10(1 + views + likes + comments)` to its publication-time bucket.
- **Google News:** each dated, in-window article contributes `1` to its publication-time bucket.

Each platform is normalized independently to its own peak within the selected window, with values on a 0–100 scale. This lets the graph compare shapes and movement, not absolute audience size, total views, or total article readership.

### Velocity and momentum

The analytics pipeline applies a trailing three-bucket average to the normalized series. Velocity is the difference between adjacent smoothed values, measured in normalized points per bucket. Acceleration is the change in velocity between adjacent buckets.

- **Positive velocity**: the completed buckets in the sampled series are rising.
- **Negative velocity**: the completed buckets in the sampled series are falling.
- **Near-zero velocity**: the sample is comparatively steady.
- **Peaking**: the signal is near its observed peak and its movement is slowing or turning down.

A negative platform velocity does not mean a video lost views. It describes the time distribution of the sampled, normalized platform activity. YouTube’s measure is sampled upload-time attention, not a live measurement of YouTube search volume or view growth.

## 7. Main dashboard features

### Multi-platform attention graph

A shared time axis shows normalized signal for YouTube, Google News, and Instagram. Platform colors and status chips identify the source. Hovering the main chart shows the estimated bucket time and the platform values.

### Momentum by platform

Platform cards show a qualitative label when sufficient completed-bucket data exists, plus velocity and acceleration. When a collector fails or a sample is too sparse, Crest shows the platform state and an explanation instead of presenting a misleading metric.

### Narrative Velocity panel

The post-level panel provides a view of public YouTube and Instagram content by upload time, with selectable metrics such as views, likes, lifetime average views/likes per hour, and observed views/likes per hour when repeat snapshots exist.

Lifetime averages divide the current public count by the post’s age. They are estimates, not measured live growth rates. Measured post velocity requires at least two observations collected at different times.

The same panel lists dated Google News articles and blog posts, with links, sources, and publication dates. This keeps editorial references visible even when the video section has no posts for the selected window.

### Before/after timing context

A user can select a reference video and inspect the measured public-count pace for other discovered posts uploaded before or after it. This is descriptive timing context only; it does not establish that one post caused another post’s performance.

### Compare trends

The report’s comparison action opens a closable modal for a second keyword using the same time window. It includes:

- A 0–100 momentum score for each keyword, based on recent relative attention and direction.
- A verdict indicating which current signal is stronger, whether they are close, or whether data is insufficient.
- An overlaid relative-attention graph and a per-platform breakdown.
- Hover references for each graph bucket, grouped under each keyword and platform, with clickable source links and public view/like counts where available.

The comparison score is a content-planning signal, not a prediction of performance. Because each platform is normalized to its own peak, the comparison is about relative movement rather than absolute audience size.

## 8. Comparison score — how to explain it

For each platform with enough data, Crest calculates:

1. **Recent attention level:** average of the latest three normalized buckets.
2. **Direction score:** `clamp(50 + velocity × 5, 0, 100)`.
3. **Platform score:** `65% × attention level + 35% × direction score`.

A keyword’s score is the average across its available platform scores. Only platform results marked usable are included. The comparison graph separately averages the normalized series from usable platforms to display overall signal shape.

This score is relative and sample-dependent. A score of 80 is not an 80% chance of going viral, and the score should not be presented as a forecast.

## 9. System architecture

```text
React + TypeScript + Vite web frontend    Expo + React Native mobile client
          │  GET /api/search
          ▼
Fastify + TypeScript backend
  ├── YouTube collector ── Scrapingdog YouTube Search + Video API
  ├── News collector ───── Scrapingdog Google News v2
  ├── Instagram collector ─ Google Light Search + Scrapingdog page scrape
  ├── Analytics ─────────── bucket → normalize → smooth → velocity/acceleration
  ├── MongoDB ───────────── search cache + post observations
  └── responses.json ────── latest raw provider response snapshot
```

### Technology

- **Web frontend:** React, TypeScript, Vite, plain CSS, custom SVG charts.
- **Mobile apps:** Expo, React Native, TypeScript, native components, touch-driven charts; one app target for iOS and Android.
- **Backend:** Node.js, TypeScript, Fastify, Axios.
- **Persistence:** MongoDB and Mongoose for TTL search cache and repeat post observations.
- **External provider:** Scrapingdog APIs for YouTube, Google News, Google Light Search, and public page scraping.
- **Development:** npm workspaces; Nodemon and `tsx` restart the backend during development.

## 10. Backend request and data flow

1. `GET /api/search` validates keyword and window.
2. Search cache lookup uses normalized keyword, selected window, and a versioned collector/analytics key.
3. Required platform collectors run in parallel. One platform’s failure does not prevent other platform results from being returned.
4. Each collector returns raw points and its platform-specific display records. Provider responses and parse/enrichment metadata are captured for the logger.
5. Backend buckets and normalizes each platform. Metrics are computed only when enough completed buckets contain activity.
6. Fresh YouTube/Instagram post counts are stored as MongoDB observations when MongoDB is connected. Repeat observations can yield measured per-post rates.
7. The result is cached according to its window. Current TTL settings are one hour for 24h, six hours for one week, and twelve hours for one month.
8. The typed response returns normalized platform series, platform statuses, narrative videos, and news/blog articles.

## 11. Raw response logger and error handling

The latest search replaces `backend/responses.json`; it does not append to an ever-growing file. The snapshot includes the keyword, window, timestamps, platform provider payloads, YouTube detail-enrichment results, Instagram discovery/scrape details, and search/cache metadata. A fully cached search writes a cache-hit record so the file does not appear to show a fresh provider response for an old search.

Writes are serialized and ordered so an older, slower overlapping search cannot overwrite a newer search. API key values are redacted before writing. The file is local diagnostic data and is excluded from Git.

Each platform has its own status (`ok`, `not_enough_data`, `failed`, or `unavailable`). Errors are logged on the backend with upstream response information where available, while the client receives a safe message. Scraping failures for individual Instagram URLs are isolated so other usable URLs can still contribute.

## 12. Cache and repeat observations

MongoDB serves two distinct jobs:

- **Search cache:** reuses provider results for the same normalized keyword and window until expiry, reducing latency and API credits.
- **Post observations:** stores public counts from fresh searches. Later searches can compare two observations for the same post to estimate changes per hour.

If MongoDB is unavailable, search collection is designed to continue live, but persistent caching and repeat-observation rates are not available for that request.

The **Observe again** button forces fresh collection. It can consume provider credits and creates a new snapshot for matched posts.

## 13. API and local development

**Search endpoint:**

```http
GET /api/search?keyword=matcha&window=1w
```

Supported windows: `24h`, `1w`, `1m`. Add `refresh=true` to bypass the cache for a fresh observation.

**Environment variables:** `MONGODB_URI`, `SCRAPINGDOG_API_KEY`, and optionally `PORT` and `FRONTEND_ORIGIN`. Secrets belong in `backend/.env`, not in source control or presentation screenshots.

**Development scripts:**

```bash
# From the project root
npm run dev:backend
npm run dev:frontend
npm run dev:mobile

# Or from /backend
npm run dev
```

Production builds can be checked with `npm run build:backend` and `npm run build:frontend` from the root.

The mobile client is under `mobile/`. Install its Expo dependencies with `cd mobile && npm install`, configure `EXPO_PUBLIC_API_URL` in `mobile/.env`, and then start it from the project root with `npm run dev:mobile`. The backend address must be reachable from the selected simulator or physical device. Expo dependencies could not be installed in the current coding environment because npm registry DNS lookup failed (`EAI_AGAIN`); the app files and TypeScript source are present, and installation remains the next environment-dependent setup step.

## 14. Data quality, limits, and responsible interpretation

- Provider results are samples, not complete platform coverage or a census of all content.
- YouTube results are ranked and page-limited; duplicate IDs are removed, but omitted results can still affect the trend shape.
- Google News returns a limited dated result set. It should not be interpreted as every article or every blog post about a keyword.
- Instagram discovery depends on public, indexed Reel URLs and scraper access. Private, unindexed, restricted, or blocked posts may not appear.
- A date with no time is approximate. Video publication time can differ from original upload time if visibility changed.
- Sparse samples produce `not_enough_data`; the app should not turn a few points into a confident trend claim.
- Platform normalization removes scale differences. The graph does not compare total views, total searches, impressions, or unique audience sizes.
- Public view/like/comment counts are not impressions or reach. Instagram public data is not account analytics.
- A correlation in upload times or attention does not show that one topic or post caused another’s performance.
- Repeated fresh searches may incur Scrapingdog credits. YouTube enrichment cost depends on the number of unique video IDs returned; Instagram scraping cost depends on discovered Reel URLs.

## 15. Current status

### Implemented

- Keyword search with 24h, 1-week, and 1-month windows.
- Parallel YouTube, Google News, and Instagram collection.
- YouTube Search and per-video enrichment, including Shorts and duplicate-result filtering.
- Google News article extraction and dashboard links for articles/blogs.
- Instagram URL discovery and public Reel-page parsing.
- UTC buckets, 0–100 normalization, smoothed velocity/acceleration, and low-data platform states.
- MongoDB TTL cache and repeat post observations.
- Raw provider-response snapshot logger with replacement, ordering, and redaction.
- Narrative Velocity dashboard, post timing context, and trend-comparison modal.
- Comparison-chart hover source references for both keywords.
- Expo / React Native iOS and Android client scaffold with the shared API, signal inspection, narrative feed, refresh, and comparison flow.
- Nodemon backend development command.

### Disabled or limited

- Google Trends is disabled.
- No accounts, saved searches, or private platform analytics.
- Instagram results rely on Google-indexed public Reel pages.
- Trend comparisons are bounded by provider sampling, current windows, and coverage thresholds.

## 16. Remaining work and roadmap

1. **Validate with repeated real searches:** compare displayed references, bucket dates, and momentum against the raw provider snapshot for a range of keywords and windows.
2. **Improve sample coverage:** investigate provider pagination/filters and reduce blind spots without inflating API costs.
3. **Improve trend confidence:** show coverage/sample-size cues and distinguish sparse signals from robust trends.
4. **Improve observation history:** let creators review how post metrics change between fresh observations over longer periods.
5. **Refine content planning:** add practical editorial cues such as related angles, source recency, and platform-specific follow-up prompts, clearly marked as suggestions.
6. **Prepare deployment:** choose hosting, configure production MongoDB and environment variables, set CORS/rate limits, and verify cost controls.
7. **Product decisions:** decide whether to add more sources, saved reports, exports, or user accounts after v1 validation.

## 17. Suggested presentation flow

1. Title: Crest — cross-platform trend intelligence for creators
2. The creator’s trend-research problem
3. Product goal and target user
4. Search-to-report user journey
5. Platforms and data gathered from each
6. How raw records become comparable time buckets
7. What normalization, velocity, and momentum mean
8. Web dashboard tour: graph, platform cards, narrative feed
9. Compare trends and hoverable source references
10. Mobile app: same reports and touch-based source inspection
11. Architecture and provider data flow
12. Caching, observations, and raw response logging
13. Data quality, limitations, and responsible interpretation
14. Current implementation status
15. Roadmap and next validation steps
16. Closing: faster research with inspectable sources

## 18. Short pitch

**Crest helps creators compare emerging topics across YouTube, Google News, and public Instagram Reels. It turns sampled public posts and dated articles into a time-based signal, shows when the data is too sparse to trust, and links comparison-chart activity back to its source references.**
