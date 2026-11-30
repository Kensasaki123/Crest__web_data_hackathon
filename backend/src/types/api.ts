export type Window = '24h' | '1w' | '1m';
export type PlatformName = 'youtube' | 'google_news' | 'instagram';
export type PlatformStatus = 'ok' | 'not_enough_data' | 'failed' | 'unavailable';
export type Label = 'Rising' | 'Peaking' | 'Fading';
export interface Point { t: string; value: number }
export interface NarrativePost { id: string; platform: 'youtube' | 'instagram'; url: string; title?: string; publishedAt: string; views: number; likes: number; comments: number; observedVelocity?: { viewsPerHour: number; likesPerHour: number; from: string; to: string }; observations: number }
export interface NarrativeArticle { id: string; platform: 'google_news'; url: string; title: string; source?: string; publishedAt: string; rank?: number }
export interface PlatformMetrics { velocity: Point[]; acceleration: Point[]; latestVelocity: number; latestAcceleration: number; label: Label | null }
export interface PlatformResult { status: PlatformStatus; note?: string; message?: string; normalized: Point[]; metrics?: PlatformMetrics }
export interface SearchResponse { keyword: string; window: Window; bucket: 'hour' | 'day'; fetchedAt: string; cached: boolean; platforms: Record<PlatformName, PlatformResult>; narrativePosts: NarrativePost[]; narrativeArticles: NarrativeArticle[] }
export interface ApiError { error: { message: string } }
