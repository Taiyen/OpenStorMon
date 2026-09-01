import { ServiceLogger } from '../ts-modules/ServiceLogger';
import { ServiceClient } from '../ts-modules/ServiceClient';
import type { MorpheusSchemaMapping } from './Types';
import type { TaskInfo } from './Types';

const PAGE_SIZE = 100;
const MAX_PAGE_ITERATIONS = 1000;

export class MorpheusApiHandler {
  private accessToken: string | null = null;
  private readonly baseUrl: string;

  constructor(
    private readonly taskInfo: TaskInfo,
    private readonly serviceClient: ServiceClient,
    private readonly logger: ServiceLogger,
    private readonly schemaMapping: MorpheusSchemaMapping
  ) {
    this.baseUrl = `https://${taskInfo.data.host}:${taskInfo.data.apiPort}`;
  }

  async authenticate(): Promise<string> {
    const authUrl =
      `${this.baseUrl}/oauth/token?grant_type=password&scope=read` +
      `&username=${encodeURIComponent(this.taskInfo.data.apiUsername)}` +
      `&password=${encodeURIComponent(this.taskInfo.data.apiPassword)}` +
      `&client_id=morph-api`;
    this.logger.debug('Authenticating with Morpheus OAuth...', 1);
    const result = await this.serviceClient.apiTest(authUrl, 'POST', {});
    if (!result?.message) {
      throw new Error('OAuth authentication failed: empty response');
    }
    let tokenData: { access_token?: string; error?: string; error_description?: string };
    try {
      tokenData = JSON.parse(result.message);
    } catch {
      throw new Error('OAuth authentication failed: invalid JSON response');
    }
    if (!tokenData.access_token) {
      throw new Error(
        `OAuth authentication failed: ${tokenData.error_description || tokenData.error || 'no access_token'}`
      );
    }
    this.accessToken = tokenData.access_token;
    this.logger.debug(`OAuth token obtained (${this.accessToken.length} chars)`, 1);
    return this.accessToken;
  }

  async fetchSingle(operationId: string): Promise<Record<string, unknown> | null> {
    const endpoint = this.schemaMapping[operationId];
    if (!endpoint) {
      throw new Error(`Unknown operationId: ${operationId}`);
    }
    const url = `${this.baseUrl}${endpoint.url}`;
    const raw = await this.apiRequest(url);
    if (raw == null) {
      return null;
    }
    if (endpoint.rootKey && typeof raw === 'object' && raw !== null && endpoint.rootKey in raw) {
      return (raw as Record<string, unknown>)[endpoint.rootKey] as Record<string, unknown>;
    }
    return raw as Record<string, unknown>;
  }

  async fetchPaginated<T>(operationId: string): Promise<T[]> {
    const endpoint = this.schemaMapping[operationId];
    if (!endpoint) {
      throw new Error(`Unknown operationId: ${operationId}`);
    }
    const allItems: T[] = [];
    let offset = 0;
    let pageCount = 0;
    while (true) {
      pageCount += 1;
      if (pageCount > MAX_PAGE_ITERATIONS) {
        throw new Error(`Pagination guard reached for ${operationId}`);
      }
      const url = `${this.baseUrl}${endpoint.url}?max=${PAGE_SIZE}&offset=${offset}`;
      const response = await this.apiRequest(url);
      if (!response || typeof response !== 'object') {
        break;
      }
      const items = endpoint.rootKey
        ? (response as Record<string, unknown>)[endpoint.rootKey]
        : response;
      if (!items || !Array.isArray(items) || items.length === 0) {
        break;
      }
      // /api/servers carries a top-level `stats: {serverId: stats}` sibling that the
      // default rootKey extraction discards. Morpheus embeds only partial stats inside
      // individual server objects -- reservation counters (reservedMemory, reservedStorage,
      // hostReservedMemory) live exclusively in the top-level map. Merge them back so
      // downstream processors see the full picture.
      if (operationId === 'servers') {
        MorpheusApiHandler.attachTopLevelStats(response as Record<string, unknown>, items as Array<{ id?: number }>);
      }
      allItems.push(...(items as T[]));
      const meta = (response as Record<string, unknown>).meta as
        | { offset?: number; size?: number; total?: number }
        | undefined;
      if (!meta || (meta.offset ?? 0) + (meta.size ?? 0) >= (meta.total ?? 0)) {
        break;
      }
      const pageSize = meta.size ?? (items as T[]).length;
      if (pageSize <= 0) {
        break;
      }
      offset += pageSize;
    }
    return allItems;
  }

  async fetchPerParent<T>(operationId: string, parentIds: number[]): Promise<Map<number, T[]>> {
    const endpoint = this.schemaMapping[operationId];
    if (!endpoint?.parentParam) {
      throw new Error(`Invalid per-parent endpoint: ${operationId}`);
    }
    const result = new Map<number, T[]>();
    for (const parentId of parentIds) {
      const urlTemplate = endpoint.url.replace(`{${endpoint.parentParam}}`, String(parentId));
      const allItems: T[] = [];
      let offset = 0;
      let pageCount = 0;
      while (true) {
        pageCount += 1;
        if (pageCount > MAX_PAGE_ITERATIONS) {
          throw new Error(`Pagination guard reached for ${operationId} parent ${String(parentId)}`);
        }
        const url = `${this.baseUrl}${urlTemplate}?max=${PAGE_SIZE}&offset=${offset}`;
        const response = await this.apiRequest(url);
        if (!response || typeof response !== 'object') {
          break;
        }
        const items = endpoint.rootKey
          ? (response as Record<string, unknown>)[endpoint.rootKey]
          : response;
        if (!items || !Array.isArray(items) || items.length === 0) {
          break;
        }
        allItems.push(...(items as T[]));
        const meta = (response as Record<string, unknown>).meta as
          | { offset?: number; size?: number; total?: number }
          | undefined;
        if (!meta || (meta.offset ?? 0) + (meta.size ?? 0) >= (meta.total ?? 0)) {
          break;
        }
        const pageSize = meta.size ?? (items as T[]).length;
        if (pageSize <= 0) {
          break;
        }
        offset += pageSize;
      }
      result.set(parentId, allItems);
    }
    return result;
  }

  async fetchSingleByParent<T>(operationId: string, parentId: number): Promise<T | null> {
    const endpoint = this.schemaMapping[operationId];
    if (!endpoint?.parentParam) {
      throw new Error(`Invalid single per-parent endpoint: ${operationId}`);
    }
    const urlTemplate = endpoint.url.replace(`{${endpoint.parentParam}}`, String(parentId));
    const url = `${this.baseUrl}${urlTemplate}`;
    const raw = await this.apiRequest(url);
    if (raw == null) {
      return null;
    }
    if (endpoint.rootKey && typeof raw === 'object' && raw !== null && endpoint.rootKey in raw) {
      const inner = (raw as Record<string, unknown>)[endpoint.rootKey] as Record<string, unknown>;
      // /api/servers/{id} exposes `stats` as a sibling of `server` (not nested). Merge
      // it into the server object so consumers always read stats from `host.stats`.
      if (operationId === 'serverDetail' && inner && typeof inner === 'object') {
        MorpheusApiHandler.mergeSiblingStats(raw as Record<string, unknown>, inner);
      }
      return inner as T;
    }
    return raw as T;
  }

  /**
   * Merge the `stats[serverId]` top-level map from a list response into each server item.
   *
   * Inline `server.stats` has unique fields (cpuTimes, IOPS, freeMemory, cacheMemory,
   * netTxUsage/netRxUsage, ts, running...) that the sibling map lacks. Sibling uniquely
   * has `reservedMemory`, `hostReservedMemory`, `reservedStorage`. Duplicates
   * (cpuUsage, usedMemory, maxMemory, usedStorage, maxStorage) should keep the inline
   * value so it stays consistent with inline counters/timestamps.
   */
  private static attachTopLevelStats(
    response: Record<string, unknown>,
    servers: Array<{ id?: number }>,
  ): void {
    const statsMap = response.stats;
    if (!statsMap || typeof statsMap !== 'object') {
      return;
    }
    const map = statsMap as Record<string, unknown>;
    for (const server of servers) {
      if (server.id == null) {
        continue;
      }
      const topLevel = map[String(server.id)];
      if (!topLevel || typeof topLevel !== 'object') {
        continue;
      }
      const container = server as { stats?: Record<string, unknown> };
      // Spread sibling first so inline (spread second) wins on any duplicate key.
      container.stats = { ...(topLevel as Record<string, unknown>), ...(container.stats ?? {}) };
    }
  }

  /**
   * Merge the `stats` sibling from a detail response onto the root-key object.
   * Uses the same "inline wins on duplicates" rule as `attachTopLevelStats`.
   */
  private static mergeSiblingStats(
    response: Record<string, unknown>,
    inner: Record<string, unknown>,
  ): void {
    const sibling = response.stats;
    if (!sibling || typeof sibling !== 'object') {
      return;
    }
    const existing = (inner.stats as Record<string, unknown> | undefined) ?? {};
    inner.stats = { ...(sibling as Record<string, unknown>), ...existing };
  }

  private async apiRequest(url: string, retryCount = 0): Promise<unknown> {
    if (!this.accessToken) {
      throw new Error('Not authenticated');
    }
    const result = await this.serviceClient.apiTest(url, 'GET', {
      Authorization: `Bearer ${this.accessToken}`,
    });
    if (!result) {
      throw new Error(`No response from ${url}`);
    }
    if (result.statusCode === 401 && retryCount < 1) {
      this.logger.debug('Token expired, re-authenticating...', 1);
      this.accessToken = null;
      await this.authenticate();
      return this.apiRequest(url, retryCount + 1);
    }
    if (result.statusCode && result.statusCode >= 400) {
      throw new Error(`API error ${result.statusCode} from ${url}: ${result.error || result.message}`);
    }
    try {
      return JSON.parse(result.message);
    } catch {
      return result.message;
    }
  }
}
