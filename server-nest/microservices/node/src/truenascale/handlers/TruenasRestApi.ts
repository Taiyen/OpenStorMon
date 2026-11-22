import * as http from 'http';
import * as https from 'https';
import { ServiceLogger } from '../../ts-modules/ServiceLogger';
import type { ITruenasApi } from './ITruenasApi';
import type {
  TnAlert,
  TnDisk,
  TnInterface,
  TnPool,
  TnReportingGraph,
  TnReportingResult,
  TnSystemInfo,
} from '../Types';

export interface TruenasRestApiOptions {
  host: string;
  port?: number;
  proto?: 'http' | 'https';
  insecure?: boolean;
  timeoutMs?: number;
  apiKey?: string;
  username?: string;
  password?: string;
  logger?: ServiceLogger;
}

/**
 * REST v2.0 implementation of ITruenasApi for TrueNAS versions that still expose
 * the REST API (TrueNAS Core / SCALE < 25.04). Endpoint paths map 1:1 onto the
 * WebSocket methods, so the returned shapes match TruenasApiHandler's.
 * Auth: user-linked API key (Bearer) if provided, else HTTP Basic (user/password).
 *
 * Note: targets the netdata-era reporting API (>= 22 / Core 13.3+); the legacy
 * collectd `/stats` path used by very old versions is not ported.
 */
export class TruenasRestApi implements ITruenasApi {
  private readonly base: string;
  private readonly opts: Required<Omit<TruenasRestApiOptions, 'logger' | 'apiKey' | 'username' | 'password'>>;
  private readonly authHeader: string;
  private readonly logger?: ServiceLogger;
  /** Keep-alive agent — a fetch issues dozens of requests; reuse the TCP+TLS connection. */
  private readonly agent: http.Agent | https.Agent;
  /** numeric version (e.g. 2510) — selects the reporting query key. */
  private apiVersion = 0;
  /** log the "no virtual file reads over REST" notice once per connection, not per file. */
  private virtualFileReadWarned = false;

  setApiVersion(v: number): void {
    this.apiVersion = v;
  }

  constructor(o: TruenasRestApiOptions) {
    this.opts = {
      host: o.host,
      port: o.port ?? (o.proto === 'http' ? 80 : 443),
      proto: o.proto ?? 'https',
      insecure: o.insecure ?? true,
      timeoutMs: o.timeoutMs ?? 30000,
    };
    this.base = `${this.opts.proto}://${this.opts.host}:${this.opts.port}/api/v2.0`;
    if (o.apiKey) {
      this.authHeader = `Bearer ${o.apiKey}`;
    } else {
      const b64 = Buffer.from(`${o.username ?? ''}:${o.password ?? ''}`).toString('base64');
      this.authHeader = `Basic ${b64}`;
    }
    this.agent =
      this.opts.proto === 'http'
        ? new http.Agent({ keepAlive: true, maxSockets: 4 })
        : new https.Agent({ keepAlive: true, maxSockets: 4, rejectUnauthorized: !this.opts.insecure });
    this.logger = o.logger;
  }

  /** Release kept-alive sockets. Call when the fetch is finished. */
  destroy(): void {
    this.agent.destroy();
  }

  private request<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
    const url = new URL(this.base + path);
    const payload = body !== undefined ? JSON.stringify(body) : undefined;
    const lib = url.protocol === 'http:' ? http : https;
    const options: https.RequestOptions = {
      method,
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      headers: {
        Authorization: this.authHeader,
        'Content-Type': 'application/json',
        ...(payload ? { 'Content-Length': Buffer.byteLength(payload) } : {}),
      },
      rejectUnauthorized: !this.opts.insecure,
      timeout: this.opts.timeoutMs,
      agent: this.agent,
    };
    return new Promise<T>((resolve, reject) => {
      const req = lib.request(options, res => {
        const chunks: Buffer[] = [];
        res.on('data', c => chunks.push(c as Buffer));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          const code = res.statusCode ?? 0;
          if (code >= 200 && code < 300) {
            if (!text) return resolve(undefined as unknown as T);
            try {
              resolve(JSON.parse(text) as T);
            } catch {
              resolve(text as unknown as T);
            }
          } else {
            this.logger?.debug(`REST ${method} ${path} -> HTTP ${code}: ${text.slice(0, 200)}`, 1);
            reject(Object.assign(new Error(`REST ${method} ${path} failed: HTTP ${code}`), { status: code }));
          }
        });
      });
      req.on('error', err =>
        reject(Object.assign(new Error(`REST ${method} ${path} failed: ${(err as Error).message}`), { cause: err }))
      );
      req.on('timeout', () => req.destroy(new Error(`REST ${method} ${path} timed out after ${this.opts.timeoutMs}ms`)));
      if (payload) req.write(payload);
      req.end();
    });
  }

  /** Verify credentials/connectivity (used by ConnectionTester for REST). */
  async ping(): Promise<boolean> {
    const info = await this.request<TnSystemInfo>('GET', '/system/info');
    return !!info && !!info.hostname;
  }

  systemInfo(): Promise<TnSystemInfo> {
    return this.request<TnSystemInfo>('GET', '/system/info');
  }

  systemState(): Promise<string> {
    return this.request<string>('GET', '/system/state');
  }

  poolQuery(): Promise<TnPool[]> {
    return this.request<TnPool[]>('GET', '/pool');
  }

  diskQuery(): Promise<TnDisk[]> {
    return this.request<TnDisk[]>('GET', '/disk');
  }

  interfaceQuery(): Promise<TnInterface[]> {
    return this.request<TnInterface[]>('GET', '/interface');
  }

  alertList(): Promise<TnAlert[]> {
    return this.request<TnAlert[]>('GET', '/alert/list');
  }

  iscsiTargetQuery(): Promise<any[]> {
    return this.request<any[]>('GET', '/iscsi/target');
  }

  iscsiExtentQuery(): Promise<any[]> {
    return this.request<any[]>('GET', '/iscsi/extent');
  }

  iscsiTargetextentQuery(): Promise<any[]> {
    return this.request<any[]>('GET', '/iscsi/targetextent');
  }

  iscsiPortalQuery(): Promise<any[]> {
    return this.request<any[]>('GET', '/iscsi/portal');
  }

  iscsiGlobalSessions(): Promise<any[]> {
    // Read-only, but exposed as a POST action on REST v2.0 (GET returns 405).
    return this.request<any[]>('POST', '/iscsi/global/sessions', {});
  }

  diskTemperatures(): Promise<Record<string, number | null>> {
    // REST expects an empty object (all disks); a positional array is rejected.
    return this.request<Record<string, number | null>>('POST', '/disk/temperatures', {});
  }

  datasetQuery(): Promise<any[]> {
    return this.request<any[]>('GET', '/pool/dataset');
  }

  certificateQuery(): Promise<any[]> {
    return this.request<any[]>('GET', '/certificate');
  }

  smbShares(): Promise<any[]> {
    return this.request<any[]>('GET', '/sharing/smb');
  }

  nfsShares(): Promise<any[]> {
    return this.request<any[]>('GET', '/sharing/nfs');
  }

  serviceQuery(): Promise<any[]> {
    return this.request<any[]>('GET', '/service');
  }

  /**
   * Virtual files are never read over REST — this always returns null.
   *
   * `filesystem.get` is a job with a download pipe and middlewared's REST layer (`restful.py`)
   * never closes the reading end of that pipe, so every single call leaks a file descriptor on
   * the appliance until middlewared dies with "Too many open files". A fetch issues dozens of
   * these (per-core CPU, meminfo, net/dev, arcstats, per-drive sysfs stats, SCST counters), so
   * REST would take the box down within hours.
   *
   * The WebSocket transport is not affected: it goes through `core.download` and
   * `/_download/<job_id>`, which closes the job's pipes both after the download and on its
   * cleanup timer. Connect over WebSocket to get ARC, per-core CPU, drive latency and iSCSI
   * performance data.
   *
   * Returning null is safe — every caller either falls back to the reporting API or skips the
   * affected metric.
   */
  async readFile(path: string): Promise<string | null> {
    if (!this.virtualFileReadWarned) {
      this.virtualFileReadWarned = true;
      this.logger?.info(
        'Reading /proc and /sys is disabled over REST: filesystem.get leaks file descriptors in '
        + 'middlewared. Connect over WebSocket for ARC, per-core CPU, drive latency and iSCSI '
        + 'performance metrics.'
      );
    }
    this.logger?.debug(`readFile ${path} skipped (REST transport)`, 2);
    return null;
  }

  /**
   * REST /filesystem/listdir can't pass the `select` option, so it fails on sysfs with
   * "ZFS attributes are not supported". Returns [] there — iSCSI perf then derives the SCST
   * session dir from iscsi.global.sessions instead of listing it.
   */
  async listDir(path: string): Promise<string[]> {
    try {
      const r = await this.request<Array<{ name?: string }>>('POST', '/filesystem/listdir', { path });
      return Array.isArray(r) ? r.map(e => e.name ?? '').filter(Boolean) : [];
    } catch (err) {
      this.logger?.debug(`listDir ${path} failed: ${(err as Error).message}`, 2);
      return [];
    }
  }

  reportingGraphs(): Promise<TnReportingGraph[]> {
    return this.request<TnReportingGraph[]>('GET', '/reporting/graphs');
  }

  reportingGetData(
    graphs: Array<{ name: string; identifier?: string }>,
    query: { start: number; end: number; aggregate?: boolean }
  ): Promise<TnReportingResult[]> {
    // The query attribute was named `reporting_query` before TrueNAS 25.04.
    const key = this.apiVersion >= 2504 ? 'query' : 'reporting_query';
    return this.request<TnReportingResult[]>('POST', '/reporting/get_data', {
      graphs,
      [key]: { aggregate: true, ...query },
    });
  }
}
