/**
 * Debug levels of the Palo Alto microservice (`debug` variable, Advanced settings):
 * 1 = every PAN-OS request with its URL and result, 2 = + complete raw response bodies.
 * Nothing is anonymized: from debug=2 the log holds firewall data, and the shared
 * NetworkTestingService also logs request headers (X-PAN-KEY included).
 */
export const DEBUG_REQUESTS = 1;
export const DEBUG_BODIES = 2;

/** `GET <readable URL> [Accept: …, X-PAN-KEY: ***]` – the URL never carries the API key, the header value is masked. */
export function describeRequest(method: string, url: string, headers: Record<string, string> = {}): string {
  let readable = url;
  try {
    readable = decodeURIComponent(url);
  } catch {
    // keep the encoded URL
  }
  const shown = Object.entries(headers)
    .map(([name, value]) => `${name}: ${/key|token|auth|cookie|password|secret/i.test(name) ? "***" : value}`)
    .join(", ");
  return `${method} ${readable}${shown ? ` [${shown}]` : ""}`;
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
