/**
 * Debug levels of the Juniper microservice (`debug` variable, Advanced settings):
 * 1 = every Junos REST RPC request with its URL and result, 2 = + complete raw response bodies.
 * Nothing is anonymized: from debug=2 the log holds device data. The Authorization
 * header (Basic Auth credentials) is always masked; passwords are never logged.
 */
export const DEBUG_REQUESTS = 1;
export const DEBUG_BODIES = 2;

/** Fetch job interval (Microservice.ts juniper fetch job: every 5 minutes). */
export const JUNIPER_FETCH_INTERVAL_SECONDS = 300;
/** A fetch taking longer than this share of the interval is logged as a warning. */
export const JUNIPER_SLOW_FETCH_RATIO = 0.5;

/** `GET <readable URL> [Accept: …, Authorization: ***]` – secret header values are masked. */
export function describeRequest(method: string, url: string, headers: Record<string, string> = {}): string {
  let readable = url;
  try {
    readable = decodeURIComponent(url);
  } catch {
    // keep the encoded URL
  }
  const shown = Object.entries(headers)
    .map(([name, value]) => `${name}: ${/key|token|auth|cookie|password|secret/i.test(name) ? '***' : value}`)
    .join(', ');
  return `${method} ${readable}${shown ? ` [${shown}]` : ''}`;
}

/** Response body as text (the request layer may hand over a string or an already parsed object). */
export function bodyText(message: unknown): string {
  if (message == null) return '';
  return typeof message === 'string' ? message : JSON.stringify(message);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function formatDuration(milliseconds: number): string {
  return milliseconds < 1000 ? `${Math.round(milliseconds)} ms` : `${(milliseconds / 1000).toFixed(1)} s`;
}

/** Milliseconds elapsed since `start` (a `Date.now()` value). */
export function elapsed(start: number): number {
  return Date.now() - start;
}
