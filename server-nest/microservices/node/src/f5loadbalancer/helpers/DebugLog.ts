/**
 * Debug levels of the F5 microservice (`debug` variable, Advanced settings):
 * 1 = every iControl REST request with its URL and result, 2 = + complete raw response bodies.
 * Nothing is anonymized: from debug=2 the log holds BIG-IP data, and the shared
 * NetworkTestingService also logs request headers (X-F5-Auth-Token included; the token is
 * deleted at the end of every run). Passwords are never logged.
 */
export const DEBUG_REQUESTS = 1;
export const DEBUG_BODIES = 2;

/**
 * `GET <readable URL> [Accept: …, X-F5-Auth-Token: ***]` – secret header values are masked,
 * and so is the token in `/mgmt/shared/authz/tokens/<token>` (token DELETE).
 */
export function describeRequest(method: string, url: string, headers: Record<string, string> = {}): string {
  let readable = url;
  try {
    readable = decodeURIComponent(url);
  } catch {
    // keep the encoded URL
  }
  readable = readable.replace(/(\/authz\/tokens\/)[^/?]+/, '$1***');
  const shown = Object.entries(headers)
    .map(([name, value]) => `${name}: ${/key|token|auth|cookie|password|secret/i.test(name) ? '***' : value}`)
    .join(', ');
  return `${method} ${readable}${shown ? ` [${shown}]` : ''}`;
}

/** Response body as text (ServiceClient may hand over a string or an already parsed object). */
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
