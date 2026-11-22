import { execFile } from 'child_process';
import * as https from 'https';
import { monitorEventLoopDelay } from 'perf_hooks';
import { promisify } from 'util';
import { getDataSource } from '@xormon/config/dataSource';

const EVENT_LOOP_SAMPLE_MS = 1000;
const LOOPBACK_TIMEOUT_MS = 10_000;
/** Static, unauthenticated and served by this same process: a floor for what any request costs here. */
const LOOPBACK_PATH = '/';

export interface ServerDiagnostics {
  collectedAt: string;
  workerIndex: number;
  /** event loop delay over the sample window, in ms */
  eventLoop: {
    sampleMs: number;
    meanMs: number;
    p99Ms: number;
    maxMs: number;
  };
  /** one trivial query through the application's pool: connection acquisition plus a round trip */
  database: {
    ms: number;
    error?: string;
  };
  /**
   * Kernel-measured TCP round trip to the box that terminates the exporting browser's connections.
   * Independent of HTTP and TLS, so a tiny value next to a long HTTP wait puts the delay above TCP on that box.
   */
  tcp: {
    peer?: string;
    connections: number;
    rttMs?: number;
    minRttMs?: number;
    error?: string;
  };
  /** the server requesting itself over loopback, so no network and no client is involved */
  loopback: {
    url: string;
    status?: number;
    firstByteMs?: number;
    totalMs?: number;
    error?: string;
  };
}

const NS_PER_MS = 1e6;

const round = (n: number) => Math.round(n * 100) / 100;
const errorMessage = (err: unknown) => err instanceof Error ? err.message : String(err);

function sampleEventLoop(): Promise<ServerDiagnostics['eventLoop']> {
  const histogram = monitorEventLoopDelay({ resolution: 20 });
  histogram.enable();
  return new Promise(resolve => setTimeout(() => {
    histogram.disable();
    resolve({
      sampleMs: EVENT_LOOP_SAMPLE_MS,
      meanMs: round(histogram.mean / NS_PER_MS),
      p99Ms: round(histogram.percentile(99) / NS_PER_MS),
      maxMs: round(histogram.max / NS_PER_MS),
    });
  }, EVENT_LOOP_SAMPLE_MS));
}

function requestLoopback(url: string): Promise<ServerDiagnostics['loopback']> {
  const started = Date.now();
  return new Promise(resolve => {
    const req = https.get(url, { rejectUnauthorized: false, timeout: LOOPBACK_TIMEOUT_MS }, res => {
      const firstByteMs = Date.now() - started;
      res.resume();
      res.on('end', () => resolve({ url, status: res.statusCode, firstByteMs, totalMs: Date.now() - started }));
    });
    req.on('timeout', () => req.destroy(new Error(`no response within ${LOOPBACK_TIMEOUT_MS} ms`)));
    req.on('error', err => resolve({ url, totalMs: Date.now() - started, error: err.message }));
  });
}

async function pingDatabase(): Promise<ServerDiagnostics['database']> {
  const started = Date.now();
  try {
    await getDataSource().query('SELECT 1');
    return { ms: Date.now() - started };
  } catch (err) {
    return { ms: Date.now() - started, error: errorMessage(err) };
  }
}

/** ss prints IPv4 peers of a dual-stack socket as [::ffff:a.b.c.d]; Node reports them as ::ffff:a.b.c.d. */
const normalizeAddress = (addr: string) => addr.replace(/^\[|\]$/g, '').replace(/^::ffff:/, '');

/**
 * Picks rtt of established sockets on `localPort` whose peer is `peer` out of `ss -tin` output.
 * Each socket is two lines: addresses, then an indented line with `rtt:<avg>/<var>` and `minrtt:<ms>`.
 */
export function parseSsRtt(output: string, localPort: number, peer: string): Pick<ServerDiagnostics['tcp'], 'connections' | 'rttMs' | 'minRttMs'> {
  const wanted = normalizeAddress(peer);
  const lines = output.split('\n');
  const rtts: number[] = [];
  const minRtts: number[] = [];
  for (let i = 0; i < lines.length - 1; i++) {
    const addresses = /(\S+):(\d+)\s+(\S+):(\d+)\s*$/.exec(lines[i]);
    if (!addresses || Number(addresses[2]) !== localPort || normalizeAddress(addresses[3]) !== wanted) continue;
    const rtt = /\brtt:([\d.]+)\//.exec(lines[i + 1]);
    const minRtt = /\bminrtt:([\d.]+)/.exec(lines[i + 1]);
    if (rtt) rtts.push(Number(rtt[1]));
    if (minRtt) minRtts.push(Number(minRtt[1]));
  }
  return {
    connections: rtts.length,
    rttMs: rtts.length ? round(Math.min(...rtts)) : undefined,
    minRttMs: minRtts.length ? round(Math.min(...minRtts)) : undefined,
  };
}

async function measureTcpRtt(peer: string | undefined, localPort: number): Promise<ServerDiagnostics['tcp']> {
  if (!peer) return { connections: 0, error: 'no peer address, CLI export' };
  try {
    const { stdout } = await promisify(execFile)('ss', ['-tin']);
    return { peer, ...parseSsRtt(stdout, localPort, peer) };
  } catch (err) {
    return { peer, connections: 0, error: err?.code === 'ENOENT' ? 'ss command not available on this host' : errorMessage(err) };
  }
}

/**
 * Health of this process from the inside, for the Support Log export.
 * Slow numbers here mean the server; fast numbers next to a slow browser mean the path to it.
 * @param peer TCP peer address of the export request, undefined for the CLI dump
 */
export async function collectServerDiagnostics(port: number, peer?: string): Promise<ServerDiagnostics> {
  const [eventLoop, database, tcp, loopback] = await Promise.all([
    sampleEventLoop(),
    pingDatabase(),
    measureTcpRtt(peer, port),
    requestLoopback(`https://127.0.0.1:${port}${LOOPBACK_PATH}`),
  ]);
  return {
    collectedAt: new Date().toISOString(),
    workerIndex: Number(process.env.XORMON_WORKER_INDEX ?? 0),
    eventLoop,
    database,
    tcp,
    loopback,
  };
}
