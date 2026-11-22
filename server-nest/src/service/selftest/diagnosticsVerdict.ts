import { ClientDiagnostics } from '@dto/selftest.dto';
import { ServerDiagnostics } from './serverDiagnostics';

/** Above these, a measurement counts as a finding. Deliberately coarse: this is a first guess, not a diagnosis. */
export const VERDICT_THRESHOLDS = {
  SERVER_SLOW_MS: 500,
  EVENT_LOOP_P99_MS: 200,
  DATABASE_SLOW_MS: 500,
  /** backend fast while the browser waits at least this long: the time is spent on the path */
  PATH_SLOW_MS: 1000,
  BACKEND_FAST_MS: 100,
  QUEUEING_MS: 500,
  SLOW_LINK_KBPS: 100,
  CLOCK_SKEW_MS: 60_000,
  /** a TCP round trip this short rules the network out */
  TCP_RTT_FAST_MS: 50,
} as const;

export const HEADLINE = {
  SERVER: 'Server-side problem likely: the backend is slow answering itself.',
  PATH: 'Backend is fast, the time is lost between the browser and the server (network, proxy or client machine).',
  CLEAN: 'Nothing abnormal measured.',
  NO_CLIENT: 'No browser measurements (CLI export), only the server was checked.',
} as const;

const median = (values: number[]) => {
  if (!values.length) return NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

// an instant transfer is not a slow one
/** Forwarding headers reaching the server mean a proxy terminates the browser's connections. */
const proxyHeaders = (client: ClientDiagnostics) => Object.keys(client.echo?.headers ?? {}).filter(h => h !== 'host');

const kbps = (bytes: number, ms: number) => ms > 0 ? Math.round(bytes / 1024 / (ms / 1000)) : Infinity;

function serverFindings(server: ServerDiagnostics): string[] {
  const t = VERDICT_THRESHOLDS;
  const out: string[] = [];
  if (server.loopback.error) out.push(`Loopback request failed: ${server.loopback.error}`);
  else if (server.loopback.firstByteMs > t.SERVER_SLOW_MS) out.push(`Server took ${server.loopback.firstByteMs} ms to answer itself over loopback`);
  if (server.eventLoop.p99Ms > t.EVENT_LOOP_P99_MS) out.push(`Event loop blocked: p99 delay ${server.eventLoop.p99Ms} ms, max ${server.eventLoop.maxMs} ms`);
  if (server.database.error) out.push(`Database query failed: ${server.database.error}`);
  else if (server.database.ms > t.DATABASE_SLOW_MS) out.push(`Database round trip ${server.database.ms} ms`);
  return out;
}

function pathFindings(client: ClientDiagnostics): string[] {
  const t = VERDICT_THRESHOLDS;
  const out: string[] = [];

  if (client.latency && !client.latency.error) {
    const serverMedian = median(client.latency.samples.map(s => s.serverMs));
    if (client.latency.medianMs > t.PATH_SLOW_MS && serverMedian < t.BACKEND_FAST_MS)
      out.push(`Echo requests: browser waits ${client.latency.medianMs} ms, backend needs ${serverMedian} ms`);
  }

  const forwarded = proxyHeaders(client);
  if (forwarded.length) out.push(`Intermediary in the path, headers seen by the server: ${forwarded.join(', ')}`);

  const ws = client.transports;
  if (ws) {
    if (!ws.websocket.connected && ws.polling.connected) out.push('WebSocket upgrade blocked, only long-polling works (proxy drops the Upgrade header)');
    else if (!ws.websocket.connected && !ws.polling.connected) out.push(`Socket.IO unreachable on both transports: ${ws.websocket.error ?? ''} / ${ws.polling.error ?? ''}`);
  }

  if (client.stream?.buffered) out.push('Streamed response arrived in a burst: a proxy buffers responses');
  if (client.download && !client.download.error && kbps(client.download.bytes, client.download.ms) < t.SLOW_LINK_KBPS)
    out.push(`Slow download: ${kbps(client.download.bytes, client.download.ms)} kB/s`);
  if (client.upload?.error) out.push(`Upload failed: ${client.upload.error} (body size limit on a proxy?)`);
  else if (client.upload && kbps(client.upload.bytes, client.upload.ms) < t.SLOW_LINK_KBPS)
    out.push(`Slow upload: ${kbps(client.upload.bytes, client.upload.ms)} kB/s`);

  const timed = client.resources.filter(r => r.serverMs !== undefined && r.requestStart > 0);
  const slowOutside = timed.filter(r => r.duration - r.serverMs > t.PATH_SLOW_MS).length;
  if (slowOutside) out.push(`${slowOutside} of ${timed.length} page requests spent over ${t.PATH_SLOW_MS} ms outside the backend`);
  const queueing = median(timed.map(r => r.requestStart - r.fetchStart));
  if (queueing > t.QUEUEING_MS) out.push(`Browser queued requests for ${Math.round(queueing)} ms (median) before sending, connection limit reached`);

  if (Math.abs(client.clockSkewMs ?? 0) > t.CLOCK_SKEW_MS) out.push(`Clock skew between browser and server: ${Math.round(client.clockSkewMs / 1000)} s`);
  return out;
}

/** Places a path delay on the network, on a proxy, or on the client machine itself, using the kernel's TCP rtt. */
function locateDelay(server: ServerDiagnostics, client: ClientDiagnostics): string[] {
  const t = VERDICT_THRESHOLDS;
  const slowPath = client.latency && !client.latency.error && client.latency.medianMs > t.PATH_SLOW_MS;
  if (!slowPath) return [];
  const { tcp } = server;
  if (tcp.error) return [`Cannot locate the delay, TCP rtt unavailable: ${tcp.error}`];
  if (tcp.rttMs === undefined) return [`Cannot locate the delay, no established TCP connection from ${tcp.peer} at the time of the export`];
  if (tcp.rttMs > t.TCP_RTT_FAST_MS) return [`Network itself is slow: TCP rtt ${tcp.rttMs} ms to ${tcp.peer}`];
  if (proxyHeaders(client).length) return [`TCP rtt to the proxy ${tcp.peer} is ${tcp.rttMs} ms, the delay is in the proxy or behind it`];
  return [`TCP rtt to the client ${tcp.peer} is ${tcp.rttMs} ms while HTTP waits ${client.latency.medianMs} ms: the delay is on the client machine above TCP (endpoint agent, antivirus, VPN client)`];
}

/** A headline plus one line per finding. Rule-based guess for support to confirm, nothing more. */
export function diagnosticsVerdict(server: ServerDiagnostics, client?: ClientDiagnostics): string {
  const serverLines = serverFindings(server);
  const pathLines = client ? [...pathFindings(client), ...locateDelay(server, client)] : [];
  const headline = serverLines.length ? HEADLINE.SERVER
    : !client ? HEADLINE.NO_CLIENT
    : pathLines.length ? HEADLINE.PATH
    : HEADLINE.CLEAN;
  const findings = [...serverLines, ...pathLines].map(l => `- ${l}`);
  return [headline, ...(findings.length ? ['', ...findings] : [])].join('\n') + '\n';
}
