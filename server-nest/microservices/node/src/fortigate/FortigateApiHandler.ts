import { ServiceClient } from './../ts-modules/ServiceClient';
import { ServiceLogger } from './../ts-modules/ServiceLogger';
import { UtilityFunctions } from './../ts-modules/UtilityFunctions';
import { RequestMethod } from '@xormon/request/request.builder';
import { FortigateEndpoints } from './FortigateEndpoints';
import { ENDPOINT_FALLBACK_PATHS, pathsForOperation } from './helpers/EndpointFallback';
import type { AuthHeaders, FortigateEndpointVariants, FortigateSchemaEndpoint, TaskInfo } from './Types';

/** Concurrency cap per device; FortiGate REST is shared with admin GUI sessions. */
const DEFAULT_CONCURRENCY = 4;

/**
 * Centralized HTTP client for FortiOS REST API.
 *
 * Responsibilities:
 *  - apply auth headers (token or session) on every call
 *  - retry once on 401 (token rotated) by re-running the auth helper supplied
 *    by the caller (FetchTask wires this; TestTask does not)
 *  - parse JSON body and unwrap the FortiOS standard envelope
 *      { http_method, status, results | result, ... }
 *  - return a flat array for vdom=* responses (FortiOS replicates the envelope
 *    per VDOM with `vdom` injected on each row)
 *
 * The handler does not own the session lifecycle (login/logout). The caller
 * (FetchTask) creates the session via ConnectionTester, hands the resulting
 * AuthHeaders to this class, and runs `/logout` in its finally block.
 */
/** Last transport outcome for one operation id (for diagnostics only). */
export interface FortigateLastResult {
  httpCode?: number;
  elapsedMs: number;
}

export class FortigateApiHandler {
  private readonly baseUrl: string;
  private headers: AuthHeaders;
  private endpointVariants: FortigateEndpointVariants;
  /** operationId -> last HTTP code + elapsed ms. Overwritten each call; used by
   *  the FSW debug logger. No history, no per-attempt log. */
  private readonly lastResultByOp = new Map<string, FortigateLastResult>();

  constructor(
    private readonly taskInfo: TaskInfo,
    private readonly serviceClient: ServiceClient,
    private readonly logger: ServiceLogger,
    headers: AuthHeaders,
    endpointVariants?: FortigateEndpointVariants,
  ) {
    const port = taskInfo.data.port || 443;
    this.baseUrl = `https://${taskInfo.data.host}:${port}`;
    this.headers = { ...headers };
    this.endpointVariants = { ...(endpointVariants || {}) };
  }

  /** Replace the auth header bag (e.g. after a re-login during a long fetch). */
  setHeaders(headers: AuthHeaders): void {
    this.headers = { ...headers };
  }

  getBaseUrl(): string {
    return this.baseUrl;
  }

  /** Working API paths discovered via /select fallback (persist in saved-data). */
  getEndpointVariants(): FortigateEndpointVariants {
    return { ...this.endpointVariants };
  }

  /** Last transport outcome (HTTP code + elapsed ms) for an operation id, or
   *  undefined if it was never fetched in this cycle. Diagnostics only. */
  getLastResult(operationId: string): FortigateLastResult | undefined {
    return this.lastResultByOp.get(operationId);
  }

  /**
   * Fetch with /select <-> base path fallback for FortiOS version compatibility.
   * Caches the first working path per operation id.
   */
  async fetchWithFallback<T = unknown>(operationId: string): Promise<T | null> {
    if (!ENDPOINT_FALLBACK_PATHS[operationId]) {
      return this.fetchEndpoint<T>(operationId);
    }
    const endpoint = FortigateEndpoints[operationId];
    if (!endpoint) {
      throw new Error(`Unknown endpoint id: ${operationId}`);
    }
    const paths = pathsForOperation(operationId, endpoint.url, this.endpointVariants[operationId]);
    let lastStatus: number | undefined;
    for (const path of paths) {
      const url = `${this.baseUrl}${path}`;
      const result = await this.requestJsonWithStatus<T>(url, endpoint, 0, operationId);
      if (result.ok) {
        if (this.endpointVariants[operationId] !== path) {
          this.endpointVariants[operationId] = path;
          this.logger.debug(`FortiGate endpoint '${operationId}' resolved to ${path}`, 2);
        }
        return result.data;
      }
      lastStatus = result.statusCode;
      // Advance to the next variant on any HTTP error except auth failures (a bad
      // token won't be fixed by another path). Some firmware rejects an unknown
      // query param (e.g. vdom=*) with 400/405 rather than 404, so gating the
      // fallback on 404 alone would strand those devices on the first variant.
      if (result.statusCode === 401) break;
    }
    if (lastStatus) {
      this.logger.error(
        `FortiGate ${endpoint.method} ${operationId} -> all variants failed (last HTTP ${lastStatus})`,
      );
    }
    return null;
  }

  /**
   * Fetch a single endpoint by registry id. Returns the unwrapped FortiOS
   * `results` array or `result` object. Returns null on transport / HTTP
   * error so callers can use a per-endpoint try/catch without forcing the
   * full fetch task into an error state.
   */
  async fetchEndpoint<T = unknown>(
    operationId: string,
    overrideUrl?: string,
  ): Promise<T | null> {
    const endpoint = FortigateEndpoints[operationId];
    if (!endpoint) {
      throw new Error(`Unknown endpoint id: ${operationId}`);
    }
    const url = overrideUrl ?? `${this.baseUrl}${endpoint.url}`;
    return this.requestJson<T>(url, endpoint, 0, operationId);
  }

  /**
   * Run multiple endpoints concurrently with a cap. Returns a map id->result;
   * failures are recorded as `null` and logged but never reject.
   */
  async fetchMany(
    operationIds: string[],
    concurrency = DEFAULT_CONCURRENCY,
  ): Promise<Record<string, unknown | null>> {
    const out: Record<string, unknown | null> = {};
    let cursor = 0;
    const workers: Promise<void>[] = [];
    const launch = async () => {
      while (cursor < operationIds.length) {
        const idx = cursor++;
        const id = operationIds[idx];
        try {
          out[id] = ENDPOINT_FALLBACK_PATHS[id]
            ? await this.fetchWithFallback(id)
            : await this.fetchEndpoint(id);
        } catch (err) {
          this.logger.error(
            `FortiGate fetch '${id}' failed: ${err instanceof Error ? err.message : String(err)}`,
          );
          out[id] = null;
        }
      }
    };
    for (let i = 0; i < concurrency; i++) workers.push(launch());
    await Promise.all(workers);
    return out;
  }

  // ------------- Internals -------------

  private async requestJson<T>(
    url: string,
    endpoint: FortigateSchemaEndpoint,
    retry = 0,
    operationId?: string,
  ): Promise<T | null> {
    const result = await this.requestJsonWithStatus<T>(url, endpoint, retry, operationId);
    return result.ok ? result.data : null;
  }

  /** Record the last transport outcome for diagnostics (overwrites per op). */
  private recordLastResult(operationId: string | undefined, httpCode: number | undefined, elapsedMs: number): void {
    if (operationId) this.lastResultByOp.set(operationId, { httpCode, elapsedMs });
  }

  private async requestJsonWithStatus<T>(
    url: string,
    endpoint: FortigateSchemaEndpoint,
    retry = 0,
    operationId?: string,
  ): Promise<{ ok: boolean; data: T | null; statusCode?: number }> {
    const headers = this.composeRequestHeaders(endpoint.method);
    this.logger.debug(`FortiGate ${endpoint.method} ${url}`, 3);
    const startedAt = Date.now();
    const result = await this.serviceClient.apiTest(url, endpoint.method, headers);
    const elapsedMs = Date.now() - startedAt;
    if (!result) {
      this.recordLastResult(operationId, undefined, elapsedMs);
      throw new Error(`No response from ${url}`);
    }
    this.recordLastResult(operationId, result.statusCode, elapsedMs);
    if (result.statusCode === 401 && retry < 1) {
      this.logger.debug(`FortiGate 401 on ${url}, no auto-relogin available; treating as auth error.`, 1);
      return { ok: false, data: null, statusCode: 401 };
    }
    if (!UtilityFunctions.isSuccessStatusCode(result.statusCode)) {
      const msg = `FortiGate ${endpoint.method} ${url} -> ${result.statusCode}: ${result.error || result.message || 'no message'}`;
      // A 404 means the endpoint/capability is not present on this firmware
      // (e.g. system/fortimanager/status on a box in central-mgmt "normal" mode,
      // or a /select vs base path mismatch). That is expected and self-heals via
      // the fallback chain, so keep it out of error.log to preserve signal.
      if (result.statusCode === 404) {
        this.logger.debug(msg, 2);
      } else {
        this.logger.error(msg);
      }
      return { ok: false, data: null, statusCode: result.statusCode };
    }
    const payload = this.parseJson(result.message);
    if (payload === null || payload === undefined) {
      return { ok: false, data: null, statusCode: result.statusCode };
    }
    return { ok: true, data: this.unwrapEnvelope<T>(payload), statusCode: result.statusCode };
  }

  private composeRequestHeaders(method: RequestMethod): Record<string, string> {
    const out: Record<string, string> = { Accept: 'application/json' };
    if (this.headers.Authorization) out.Authorization = this.headers.Authorization;
    if (this.headers.Cookie) out.Cookie = this.headers.Cookie;
    // CSRF is mandatory for non-GET in session mode; harmless on token mode.
    if (method !== RequestMethod.GET && this.headers['X-CSRFTOKEN']) {
      out['X-CSRFTOKEN'] = this.headers['X-CSRFTOKEN'];
    }
    return out;
  }

  private parseJson(message: unknown): unknown {
    if (message == null) return null;
    if (typeof message === 'object') return message;
    try {
      return JSON.parse(String(message));
    } catch {
      return null;
    }
  }

  /**
   * FortiOS responses come in three flavours:
   *  1. Single envelope:
   *       { http_method, results: [...] | {...},
   *         serial, version, build, vdom, status, ... }
   *     -> return `results` (or `result`); for object-shaped results we MERGE
   *        the top-level metadata (`serial`, `version`, `build`, `vdom`) into
   *        the unwrapped object so callers can read e.g. `systemStatus.serial`.
   *  2. vdom=* envelopes (array of envelopes):
   *       [{ vdom: 'root', results: [...] | {...} }, { vdom: 'a', ... }]
   *     -> flatten into a single array. For object-shaped results we keep the
   *        whole map (with `vdom` injected) so the per-endpoint normalizer can
   *        decide between map-key iteration and row-level handling.
   *  3. Plain object without `results`/`result` (e.g. cmdb edge cases):
   *     -> return as-is.
   *
   * Top-level metadata kept across unwrap: `serial`, `version`, `build`,
   * `vdom`, `status`, `revision`, `name`, `path`, `action`. Caller strips
   * what it does not need.
   */
  private unwrapEnvelope<T>(payload: unknown): T | null {
    const KEEP_META = ['serial', 'version', 'build', 'vdom', 'status', 'revision', 'action', 'path', 'name'];
    if (Array.isArray(payload)) {
      const flat: unknown[] = [];
      for (const env of payload) {
        if (!env || typeof env !== 'object') continue;
        const e = env as Record<string, unknown>;
        const vdom = typeof e.vdom === 'string' ? e.vdom : undefined;
        const inner = e.results ?? e.result ?? e;
        if (Array.isArray(inner)) {
          for (const row of inner) {
            if (vdom && row && typeof row === 'object' && (row as Record<string, unknown>).vdom === undefined) {
              (row as Record<string, unknown>).vdom = vdom;
            }
            flat.push(row);
          }
        } else if (inner && typeof inner === 'object') {
          if (vdom && (inner as Record<string, unknown>).vdom === undefined) {
            (inner as Record<string, unknown>).vdom = vdom;
          }
          flat.push(inner);
        }
      }
      return flat as unknown as T;
    }
    if (payload && typeof payload === 'object') {
      const env = payload as Record<string, unknown>;
      const inner = env.results !== undefined ? env.results : env.result !== undefined ? env.result : null;
      if (inner === null) {
        return payload as T;
      }
      if (Array.isArray(inner)) {
        return inner as T;
      }
      if (inner && typeof inner === 'object') {
        const merged = { ...(inner as Record<string, unknown>) };
        for (const k of KEEP_META) {
          if (env[k] !== undefined && merged[k] === undefined) merged[k] = env[k];
        }
        return merged as T;
      }
      return inner as T;
    }
    return null;
  }
}
