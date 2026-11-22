import * as http from "http";
import * as https from "https";
import { ServiceLogger } from "../ts-modules/ServiceLogger";
import { ApiId, CyberneticsVtlConfig } from "./CyberneticsVtlTypes";

type HttpMethod = "GET" | "POST";
type HttpRequestError = Error & { statusCode?: number; endpoint?: string; method?: HttpMethod };

const MAX_DEBUG_RESPONSE_LENGTH = 64 * 1024;
const SENSITIVE_LOG_FIELDS = "api[_-]?key|session[_-]?id|passphrase|token|password|authorization|secret";
const SENSITIVE_LOG_KEY = new RegExp(SENSITIVE_LOG_FIELDS, "i");
const SENSITIVE_LOG_VALUE = new RegExp(
  String.raw`((?:${SENSITIVE_LOG_FIELDS})["']?\s*[:=]\s*)(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|(?:Bearer\s+)?[^"',\s}]+)`,
  "gi"
);

export class CyberneticsVtlApiClient {
  private authToken?: string;
  private reauthPromise: Promise<void> | null = null;

  constructor(
    private readonly baseUrl: string,
    private readonly config: CyberneticsVtlConfig,
    private readonly logger: ServiceLogger
  ) {}

  get isAuthenticated(): boolean {
    return Boolean(this.authToken);
  }

  async authenticate(): Promise<void> {
    const configuredToken = this.configuredStaticToken();
    if (configuredToken) {
      this.authToken = configuredToken;
      // Do not use a data endpoint as a token probe. The collector can still
      // report partial data when one core endpoint is unavailable, while a
      // genuinely invalid token will fail on the first required inventory call.
      this.logger.debug("Cybernetics VTL static token configured", 1);
      return;
    }

    if (!this.config.apiUsername || !this.config.apiPassword) {
      throw new Error("Cybernetics VTL requires apiUsername/apiPassword or apiToken");
    }

    const response = await this.request(
      "/auth/login",
      "POST",
      { userHandle: this.config.apiUsername, userPassword: this.config.apiPassword },
      false
    );
    const token = this.isRecord(response) ? response.token : undefined;
    if (!token) throw new Error("Cybernetics VTL login response did not contain token");
    this.authToken = String(token);
    this.logger.debug("Cybernetics VTL authentication successful", 1);
  }

  clearAuthentication(): void {
    this.authToken = undefined;
  }

  async request(endpoint: string, method: HttpMethod = "GET", body?: unknown, withAuth = true, retried = false): Promise<unknown> {
    try {
      return await this.rawRequest(endpoint, method, body, withAuth);
    } catch (error) {
      const sessionExpired =
        withAuth &&
        !retried &&
        (this.isRecord(error) ? error.statusCode : undefined) === 401 &&
        !this.configuredStaticToken() &&
        Boolean(this.config.apiUsername && this.config.apiPassword);
      if (!sessionExpired) throw error;

      this.logger.debug(`HTTP 401 on ${endpoint} - session token no longer valid, re-authenticating`, 1);
      if (!this.reauthPromise) {
        this.authToken = undefined;
        this.reauthPromise = this.authenticate().finally(() => {
          this.reauthPromise = null;
        });
      }
      await this.reauthPromise;
      return this.request(endpoint, method, body, withAuth, true);
    }
  }

  async requestPaginatedList<T extends { id?: ApiId; uuid?: string | null }>(
    endpoint: string,
    expectsPagination = true,
    onIncomplete?: (error: Error) => void
  ): Promise<T[]> {
    const firstResponse = await this.request(endpoint);
    const firstPage = this.unwrap<T[]>(firstResponse);
    if (!Array.isArray(firstPage)) throw new Error(`List response for ${endpoint} is not an array`);
    const firstItems = this.deduplicatePaginatedItems(firstPage, endpoint);
    let uniqueItems = firstItems.items;
    let skippedRows = firstItems.skippedRows;

    const advertisedRows = this.paginationRows(firstResponse);
    const availableIds = this.availableIds(firstResponse, uniqueItems);
    const availableRows = availableIds?.size;
    const totalRows = advertisedRows ?? availableRows;
    if (availableRows !== undefined && advertisedRows !== undefined && availableRows !== advertisedRows) {
      this.logger.debug(
        `List metadata differs for ${endpoint}: paginationRows=${advertisedRows}, accessible idList=${availableRows}; verifying the idList boundary`,
        1
      );
    }
    const items = [...firstPage];
    const verifyCompleteIds = (): T[] => {
      if (availableIds && availableIds.size === totalRows && !this.matchesIds(uniqueItems, availableIds)) {
        throw new Error(`Paginated response for ${endpoint} does not match the advertised idList`);
      }
      if (skippedRows > 0) {
        const error = new Error(`Skipped ${skippedRows} invalid row(s) from ${endpoint}; inventory is incomplete`);
        this.logger.debug(error.message, 1);
        onIncomplete?.(error);
      }
      return uniqueItems;
    };
    if (totalRows === undefined) {
      if (expectsPagination && firstPage.length >= 100) {
        throw new Error(`List response for ${endpoint} contains ${firstPage.length} rows but no paginationRows`);
      }
      return verifyCompleteIds();
    }
    if (totalRows <= uniqueItems.length + skippedRows) return verifyCompleteIds();

    const pageSize = Math.max(firstPage.length, 100);
    let nextStart = items.length + 1;
    let pages = 1;
    while (uniqueItems.length + skippedRows < totalRows) {
      if (pages >= 10000) {
        throw new Error(`Pagination guard reached for ${endpoint} at ${uniqueItems.length}/${totalRows} unique rows`);
      }
      const response = await this.request(this.withPagination(endpoint, nextStart, nextStart + pageSize - 1));
      const page = this.unwrap<T[]>(response);
      if (!Array.isArray(page)) {
        throw new Error(`Paginated response for ${endpoint} from row ${nextStart} is not an array`);
      }
      if (page.length === 0) {
        if (availableIds && uniqueItems.length + skippedRows === availableIds.size && this.matchesIds(uniqueItems, availableIds)) {
          this.logger.debug(
            `Pagination for ${endpoint} ended at ${uniqueItems.length}/${totalRows} rows and matches accessible idList; preserving available rows`,
            1
          );
          return verifyCompleteIds();
        }
        throw new Error(`Paginated response for ${endpoint} ended at ${uniqueItems.length}/${totalRows} unique rows`);
      }

      items.push(...page);
      const nextItems = this.deduplicatePaginatedItems(items, endpoint);
      if (nextItems.items.length === uniqueItems.length && nextItems.skippedRows === skippedRows) {
        throw new Error(`Paginated response for ${endpoint} made no unique progress at row ${nextStart}`);
      }
      uniqueItems = nextItems.items;
      skippedRows = nextItems.skippedRows;
      nextStart += page.length;
      pages += 1;
    }
    this.logger.debug(`Fetched ${uniqueItems.length} unique rows from ${endpoint} across ${pages} pages`, 1);
    return verifyCompleteIds();
  }

  async fetchDetailsWithLimit<T extends { id?: ApiId }>(
    items: T[],
    endpointFor: (item: T) => string,
    label: string,
    logLevel: "debug" | "error" = "debug",
    onFailure?: (endpoint: string, error: unknown) => void,
    onDetail?: (detail: T) => void
  ): Promise<T[]> {
    const details: Array<T | null> = new Array(items.length).fill(null);
    let nextIndex = 0;
    let failures = 0;
    let firstFailure: string | undefined;
    const worker = async (): Promise<void> => {
      while (nextIndex < items.length) {
        const index = nextIndex++;
        const item = items[index];
        const endpoint = endpointFor(item);
        try {
          const detail = this.unwrap<T>(await this.request(endpoint));
          if (
            !this.isRecord(detail) ||
            !this.isApiId(item.id) ||
            (detail.id !== undefined && (!this.isApiId(detail.id) || String(detail.id) !== String(item.id)))
          ) {
            throw new Error(`Invalid detail identity for ${endpoint}`);
          }
          const identifiedDetail = detail.id === undefined ? { ...detail, id: item.id } : detail;
          onDetail?.(identifiedDetail);
          details[index] = identifiedDetail;
        } catch (error) {
          failures += 1;
          const detail = this.compactError(error instanceof Error ? error.message : String(error));
          firstFailure ||= `GET ${endpoint}: ${detail}`;
          if (failures === 1) onFailure?.(endpoint, error);
          this.logger.debug(`${label} detail fetch failed for ${item.id ?? "unknown"}: ${detail}`, 1);
        }
      }
    };

    await Promise.all(Array.from({ length: Math.min(8, items.length) }, () => worker()));
    if (failures > 0 && logLevel === "error") {
      this.logger.error(
        `${label} detail fetch failed for ${failures}/${items.length} item(s); affected metrics were omitted. ${firstFailure || "No error detail available."}`
      );
    }
    return details.filter((detail): detail is T => detail !== null);
  }

  unwrap<T>(payload: unknown): T {
    if (this.isRecord(payload) && Object.prototype.hasOwnProperty.call(payload, "data")) {
      return payload.data as T;
    }
    return payload as T;
  }

  compactError(value: unknown): string {
    const text = String(value ?? "Unknown error");
    let redacted: string;
    try {
      redacted = this.redactLogData(JSON.parse(text));
    } catch {
      redacted = this.redactLogText(text);
    }
    return redacted.replace(/\s+/g, " ").trim().slice(0, 600);
  }

  private redactLogData(data: unknown): string {
    return JSON.stringify(data, (key, value) =>
      SENSITIVE_LOG_KEY.test(key) ? "[redacted]" : typeof value === "string" ? this.redactLogText(value) : value);
  }

  private redactLogText(text: string): string {
    let redacted = text.replace(SENSITIVE_LOG_VALUE, '$1"[redacted]"');
    const credentials = [this.authToken, this.config.apiToken, this.config.apiPassword]
      .filter((value): value is string => typeof value === "string" && value.length > 0)
      .flatMap(value => [value, JSON.stringify(value).slice(1, -1)])
      .sort((left, right) => right.length - left.length);
    for (const credential of new Set(credentials)) redacted = redacted.split(credential).join("[redacted]");
    return redacted;
  }

  private rawRequest(endpoint: string, method: HttpMethod, body: unknown, withAuth: boolean): Promise<unknown> {
    const startedAt = Date.now();
    const url = `${this.baseUrl}${endpoint.startsWith("/") ? endpoint : `/${endpoint}`}`;
    this.logger.debug(`Making ${method} request to ${url}`, 1);
    const transport = url.startsWith("https:") ? https : http;
    const payload = body === undefined ? undefined : JSON.stringify(body);
    const headers: Record<string, string> = { Accept: "application/json", "Content-Type": "application/json" };
    if (withAuth && this.authToken) headers.Authorization = this.authToken;
    if (payload) headers["Content-Length"] = Buffer.byteLength(payload).toString();

    const options: https.RequestOptions = {
      method,
      headers,
      rejectUnauthorized: false,
      timeout: this.toNumber(this.config.timeout, 30000),
    };
    return new Promise((resolve, reject) => {
      const req = transport.request(url, options, res => {
        let responseData = "";
        let ended = false;
        res.on("error", reject);
        res.on("aborted", () => reject(new Error(`Response aborted for ${endpoint}`)));
        res.on("close", () => {
          if (!ended) reject(new Error(`Response closed before completion for ${endpoint}`));
        });
        res.on("data", chunk => (responseData += chunk));
        res.on("end", () => {
          ended = true;
          if (!res.statusCode || res.statusCode < 200 || res.statusCode >= 300) {
            const error = new Error(
              `HTTP ${res.statusCode || 0} from ${method} ${endpoint}: ${this.compactError(responseData || res.statusMessage || "Unknown error")}`
            ) as HttpRequestError;
            error.statusCode = res.statusCode;
            error.endpoint = endpoint;
            error.method = method;
            reject(error);
            return;
          }
          try {
            const parsed = responseData ? JSON.parse(responseData) : {};
            const summary = Array.isArray(parsed)
              ? `array(${parsed.length})`
              : parsed && typeof parsed === "object"
                ? `keys: ${Object.keys(parsed).join(", ") || "none"}`
                : typeof parsed;
            this.logger.debug(`Successfully fetched ${endpoint} (${responseData.length} bytes; ${summary}) in ${Date.now() - startedAt} ms`, 1);
            if (Number(this.config.debug) >= 2) {
              const debugData = /^\/?auth(?:\/|$)/i.test(endpoint)
                ? "[redacted]"
                : responseData.length > MAX_DEBUG_RESPONSE_LENGTH
                  ? `[omitted: response exceeds ${MAX_DEBUG_RESPONSE_LENGTH} characters]`
                  : this.redactLogData(parsed);
              this.logger.debug(`${endpoint} response: ${debugData}`, 2);
            }
            resolve(parsed);
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            reject(new Error(`Failed to parse JSON from ${endpoint}: ${message}`));
          }
        });
      });
      req.on("error", reject);
      req.on("timeout", () => {
        req.destroy();
        reject(new Error(`Request timeout for ${endpoint}`));
      });
      if (payload) req.write(payload);
      req.end();
    }).catch(error => {
      this.logger.debug(`${method} ${endpoint} failed after ${Date.now() - startedAt} ms`, 1);
      throw error;
    });
  }

  private configuredStaticToken(): string | undefined {
    if (this.config.isToken === false) return undefined;
    const normalized = String(this.config.apiToken ?? "").trim();
    return normalized || undefined;
  }

  private deduplicatePaginatedItems<T extends { id?: ApiId; uuid?: string | null }>(items: T[], endpoint: string): { items: T[]; skippedRows: number } {
    const seen = new Set<string>();
    let skippedRows = 0;
    let duplicates = 0;
    const unique = items.filter(item => {
      const id = this.isRecord(item) ? item.id ?? item.uuid : undefined;
      if (!this.isApiId(id)) {
        skippedRows += 1;
        return false;
      }
      const key = String(id);
      if (seen.has(key)) {
        duplicates += 1;
        return false;
      }
      seen.add(key);
      return true;
    });
    if (duplicates > 0) this.logger.debug(`Discarded ${duplicates} duplicate rows while paginating ${endpoint}`, 1);
    return { items: unique, skippedRows };
  }

  private paginationRows(payload: unknown): number | undefined {
    const rawRows = this.isRecord(payload) ? payload.paginationRows : undefined;
    if (rawRows === undefined || rawRows === null || rawRows === "") return undefined;
    if (typeof rawRows !== "number" && typeof rawRows !== "string") throw new Error("Invalid paginationRows metadata");
    if (typeof rawRows === "string" && rawRows.trim() === "") throw new Error("Invalid paginationRows metadata");
    const rows = Number(rawRows);
    if (!Number.isSafeInteger(rows) || rows < 0) throw new Error("Invalid paginationRows metadata");
    return rows;
  }

  /**
   * Cybernetics can report a global paginationRows count while idList contains
   * only objects visible to the authenticated account. Treat idList as a
   * possible accessible boundary only when every row already returned belongs
   * to it. The caller still probes the documented paginationRows boundary and
   * accepts idList only after the next page is confirmed empty.
   */
  private availableIds<T extends { id?: ApiId; uuid?: string | null }>(payload: unknown, page: T[]): Set<string> | undefined {
    if (!this.isRecord(payload) || !Array.isArray(payload.idList)) return undefined;
    if (payload.idList.some(id => !this.isApiId(id))) return undefined;
    const ids = new Set(payload.idList.map(id => String(id)));
    return this.matchesIds(page, ids) ? ids : undefined;
  }

  private matchesIds<T extends { id?: ApiId; uuid?: string | null }>(page: T[], ids: Set<string>): boolean {
    return page.every(item => {
      const id = item.id ?? item.uuid;
      return id !== undefined && id !== null && ids.has(String(id));
    });
  }

  private withPagination(endpoint: string, start: number, end: number): string {
    return `${endpoint}${endpoint.includes("?") ? "&" : "?"}start=${start}&end=${end}`;
  }

  private isRecord(value: unknown): value is Record<string, unknown> {
    return Boolean(value && typeof value === "object" && !Array.isArray(value));
  }

  private isApiId(value: unknown): value is ApiId {
    return typeof value === "number" ? Number.isSafeInteger(value) : typeof value === "string" && value.trim() !== "";
  }

  private toNumber(value: unknown, fallback: number): number {
    if (typeof value !== "number" && typeof value !== "string") return fallback;
    const numberValue = Number(value);
    return Number.isFinite(numberValue) && numberValue > 0 ? numberValue : fallback;
  }
}
