import { RequestMethod } from '@xormon/request/request.builder';
import { ServiceClient } from '../ts-modules/ServiceClient';
import { ServiceLogger } from '../ts-modules/ServiceLogger';
import { UtilityFunctions } from '../ts-modules/UtilityFunctions';
import { F5Endpoints } from './F5Endpoints';
import { F5_API_CONCURRENCY } from './F5Constants';
import { limitConcurrency } from './helpers/ConcurrencyLimiter';
import { DEBUG_BODIES, DEBUG_REQUESTS, bodyText, describeRequest, elapsed, formatBytes, formatDuration } from './helpers/DebugLog';
import { f5BaseUrl, type AuthHeaders, type TaskInfo } from './Types';

/**
 * Centralized HTTP client for F5 iControl REST.
 *
 * Responsibilities:
 *  - attach the `X-F5-Auth-Token` header on every call
 *  - parse the JSON body (iControl REST responses are plain JSON, no
 *    envelope-unwrap step needed unlike FortiGate's `results`/`result` bag)
 *
 * The handler does not own the token lifecycle (login/logout). The caller
 * (FetchTask/TestTask) obtains the token via ConnectionTester, hands the
 * resulting AuthHeaders to this class, and invalidates it via
 * `ConnectionTester.logoutToken` when done.
 *
 * At most F5_API_CONCURRENCY requests run in parallel (restjavad answers 503
 * when flooded).
 *
 * Logging: debug=1 one line per request (URL, result, HTTP code, size, time),
 * debug=2 + the raw response body. `stats` feeds the collector run summary.
 */
export class F5ApiHandler {
  private readonly baseUrl: string;
  private headers: AuthHeaders;
  /** Requests made by this handler (collector run summary). */
  readonly stats = { requests: 0, bytes: 0, failed: [] as string[] };
  private readonly limit = limitConcurrency(F5_API_CONCURRENCY);

  constructor(
    private readonly taskInfo: TaskInfo,
    private readonly serviceClient: ServiceClient,
    private readonly logger: ServiceLogger,
    headers: AuthHeaders,
  ) {
    this.baseUrl = f5BaseUrl(taskInfo.data);
    this.headers = { ...headers };
  }

  /**
   * Fetch a single endpoint by registry id. Returns the parsed JSON body, or
   * null on transport/HTTP error so callers can tolerate a single endpoint
   * failing without aborting the whole fetch.
   */
  async fetchEndpoint<T = unknown>(operationId: string): Promise<T | null> {
    const endpoint = F5Endpoints[operationId];
    if (!endpoint) {
      throw new Error(`Unknown endpoint id: ${operationId}`);
    }
    return this.requestJson<T>(endpoint.url, endpoint.method, operationId);
  }

  /**
   * Fetch `primaryId`; when the device answers 404 (the F5 simulator does not serve it),
   * fetch `fallbackId` instead. The 404 is not counted as a failed request. `legacy` says
   * the body came from the fallback. Duplicate entry URLs are kept (see parseJson).
   */
  async fetchEndpointWithFallback<T = unknown>(primaryId: string, fallbackId: string): Promise<{ payload: T | null; legacy: boolean }> {
    const primary = F5Endpoints[primaryId];
    const fallback = F5Endpoints[fallbackId];
    if (!primary || !fallback) {
      throw new Error(`Unknown endpoint id: ${primary ? fallbackId : primaryId}`);
    }
    const first = await this.send(primary.url, primary.method, primaryId, true, { notFoundOk: true, keepDuplicateKeys: true });
    if (first.statusCode !== 404) return { payload: first.payload as T | null, legacy: false };
    const second = await this.send(fallback.url, fallback.method, fallbackId, true, { keepDuplicateKeys: true });
    return { payload: second.payload as T | null, legacy: true };
  }

  /**
   * Fetch an arbitrary path not in the static F5Endpoints registry - used
   * for per-item sub-resources whose URL is only known at runtime (e.g.
   * `/mgmt/tm/ltm/pool/~Common~<name>/members/stats`, built per pool).
   */
  async fetchPath<T = unknown>(path: string, method: RequestMethod = RequestMethod.GET): Promise<T | null> {
    return this.requestJson<T>(path, method, path);
  }

  /**
   * Debug probe (F5Probes, debug=2): GET logged like any request, but kept out of `stats`
   * and never logged as an error - a resource the device does not have is expected.
   */
  async probe(path: string): Promise<{ ok: boolean; statusCode?: number; payload?: unknown }> {
    const { payload, statusCode } = await this.send(path, RequestMethod.GET, path, false);
    return { ok: payload != null, statusCode, payload: payload ?? undefined };
  }

  private async requestJson<T>(path: string, method: RequestMethod, label: string): Promise<T | null> {
    return (await this.send(path, method, label, true)).payload as T | null;
  }

  /**
   * One request: debug=1 line + debug=2 body; `track` counts it in `stats` and logs failures as errors.
   * `notFoundOk`: a 404 is only logged at debug level (caller falls back to another request).
   */
  private async send(
    path: string,
    method: RequestMethod,
    label: string,
    track: boolean,
    opts: { notFoundOk?: boolean; keepDuplicateKeys?: boolean } = {},
  ): Promise<{ payload: unknown; statusCode?: number }> {
    const url = `${this.baseUrl}${path}`;
    const headers = this.composeRequestHeaders();
    const request = describeRequest(method, url, headers);
    let started = Date.now();
    if (track) this.stats.requests++;
    const result = await this.limit(() => {
      started = Date.now(); // time on the wire, not in the queue
      return this.serviceClient.apiTest(url, method, headers);
    });
    if (!result) {
      if (track) this.stats.failed.push(label);
      this.logger.debug(`F5 REST request ${request} -> no response, ${formatDuration(elapsed(started))}`, DEBUG_REQUESTS);
      if (!track) return { payload: null };
      throw new Error(`No response from ${url}`);
    }
    const body = bodyText(result.message);
    if (track) this.stats.bytes += Buffer.byteLength(body);
    const logResponse = (outcome: string): void => {
      this.logger.debug(
        `F5 REST request ${request} -> ${outcome}, HTTP ${result.statusCode ?? '-'}`
        + `${result.error ? `, transport error: ${result.error}` : ''}, `
        + `${formatBytes(Buffer.byteLength(body))}, ${formatDuration(elapsed(started))}`,
        DEBUG_REQUESTS,
      );
      this.logger.debug(`F5 REST ${label} response: ${body}`, DEBUG_BODIES);
    };
    if (opts.notFoundOk && result.statusCode === 404) {
      logResponse('not found, using fallback');
      return { payload: null, statusCode: result.statusCode };
    }
    if (!UtilityFunctions.isSuccessStatusCode(result.statusCode ?? 0)) {
      logResponse('failed');
      if (track) {
        this.stats.failed.push(label);
        this.logger.error(
          `F5 ${method} ${url} -> ${result.statusCode}: ${result.error || result.message || 'no message'}`,
        );
      }
      return { payload: null, statusCode: result.statusCode };
    }
    const payload = this.parseJson(result.message, opts.keepDuplicateKeys);
    if (payload == null) {
      if (track) this.stats.failed.push(label);
      logResponse('malformed JSON');
      return { payload: null, statusCode: result.statusCode };
    }
    logResponse('success');
    return { payload, statusCode: result.statusCode };
  }

  private composeRequestHeaders(): Record<string, string> {
    const out: Record<string, string> = { Accept: 'application/json' };
    if (this.headers['X-F5-Auth-Token']) out['X-F5-Auth-Token'] = this.headers['X-F5-Auth-Token'];
    return out;
  }

  /**
   * `keepDuplicateKeys`: /sys/performance/* lists some entry URLs twice (e.g. `.../throughput/In/stats`
   * for both Throughput(bits) and Throughput(packets)) and JSON.parse would keep only the last one.
   * Repeated URL keys get a `#2`, `#3`, ... suffix instead. Only keys starting with `http` are
   * renamed - an entry URL never repeats inside one object otherwise.
   */
  private parseJson(message: unknown, keepDuplicateKeys = false): unknown {
    if (message == null) return null;
    if (typeof message === 'object') return message;
    try {
      let text = String(message);
      if (keepDuplicateKeys) {
        const seen = new Map<string, number>();
        text = text.replace(/"(https?:\/\/(?:[^"\\]|\\.)*)"(\s*:)/g, (match, key: string, colon: string) => {
          const count = (seen.get(key) ?? 0) + 1;
          seen.set(key, count);
          return count === 1 ? match : `"${key}#${count}"${colon}`;
        });
      }
      return JSON.parse(text);
    } catch {
      return null;
    }
  }
}
