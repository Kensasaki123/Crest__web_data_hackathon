const SECRET_KEYS = /^(api[_-]?key|authorization|(?:access[_-]?)?token|key)$/i;

export function redact(value: unknown, key = ''): unknown {
  if (SECRET_KEYS.test(key)) return '[REDACTED]';
  if (typeof value === 'string') return value
    .replace(/([?&]api_key=)[^&\s]+/gi, '$1[REDACTED]')
    .replace(/([?&]key=)[^&\s]+/gi, '$1[REDACTED]')
    .replace(/([?&]access_token=)[^&\s]+/gi, '$1[REDACTED]')
    .replace(/(access_token\s*[=:]\s*)[^&\s,]+/gi, '$1[REDACTED]')
    .replace(/(mongodb(?:\+srv)?:\/\/)([^:@/]+):([^@/]+)@/gi, '$1[REDACTED]:[REDACTED]@');
  if (Array.isArray(value)) return value.map((item) => redact(item));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, redact(v, k)]));
  return value;
}

export function logError(logger: { error: (data: unknown, message?: string) => void }, error: unknown, context: Record<string, unknown> = {}) {
  const upstream = error && typeof error === 'object' ? error as {
    response?: { status?: number; data?: unknown };
    config?: { url?: string; params?: unknown };
    isAxiosError?: boolean;
  } : undefined;
  const details = error instanceof Error ? {
    name: error.name,
    message: error.message,
    stack: error.stack,
    ...(upstream?.isAxiosError ? { upstream: { status: upstream.response?.status, body: upstream.response?.data, url: upstream.config?.url, params: upstream.config?.params } } : {}),
  } : { error };
  logger.error(redact({ ...context, ...details }), 'Request or upstream operation failed');
}
