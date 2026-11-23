import { ServiceLogger } from "../ts-modules/ServiceLogger";
import { CyberneticsVtlApiClient } from "./CyberneticsVtlApiClient";
import { CyberneticsVtlValueMapper } from "./helpers/CyberneticsVtlValueMapper";
import {
  ApiId,
  CapacityData,
  CyberneticsVtlRawData,
  CyraidArray,
  LockdownStatus,
  OptionalEndpointFailure,
  PhysicalLibrary,
  PhysicalTape,
  PhysicalTapeDrive,
  ReplicationTarget,
  StorageDisk,
  TapePool,
  UnitLicense,
  VirtualLibrary,
  VirtualTapeDrive,
  VirtualTapeQuota,
} from "./CyberneticsVtlTypes";

/** Optional list/feature endpoints whose HTTP 404 means no configured data. */
const EXPECTED_EMPTY_404_ENDPOINTS = new Set([
  "/devices/virtual/pools",
  "/devices/physical/storage",
  "/devices/physical/raids",
  "/devices/physical/libraries",
  "/devices/physical/tape/drives",
  "/devices/physical/tapes",
  "/settings/replication",
]);

export class CyberneticsVtlInventory {
  constructor(
    private readonly api: CyberneticsVtlApiClient,
    private readonly logger: ServiceLogger
  ) {}

  async enrich(rawData: CyberneticsVtlRawData): Promise<void> {
    rawData.libraries = await this.ensureVirtualLibraryDetails(rawData.libraries, rawData);
    rawData.drives = await this.ensureVirtualDriveDetails(rawData.drives, rawData);

    const optional = async <T>(endpoint: string, expectsPagination = true): Promise<T[]> => {
      try {
        const items = await this.api.requestPaginatedList<T & { id?: ApiId; uuid?: string | null }>(
          endpoint, expectsPagination, error => this.recordOptionalFailure(rawData, endpoint, error)
        );
        if (endpoint === "/devices/physical/storage" || endpoint === "/devices/physical/raids") {
          items.forEach(item => this.stampStorageCounters(item as StorageDisk));
        }
        return items;
      } catch (error) {
        this.recordOptionalFailure(rawData, endpoint, error);
        return [];
      }
    };
    const optionalObject = async <T>(endpoint: string, normalize?: (value: T) => T): Promise<T> => {
      try {
        const result = this.api.unwrap<T>(await this.api.request(endpoint));
        if (!this.isRecord(result)) throw new Error(`Object response for ${endpoint} is not an object`);
        return normalize ? normalize(result) : result;
      } catch (error) {
        this.recordOptionalFailure(rawData, endpoint, error);
        return {} as T;
      }
    };

    const [capacityTotals, pools, disks, raids, libraries, drives, tapes, replication, quota, license, lockdown] = await Promise.all([
      optionalObject<CapacityData>("/devices/virtual/tapes/capacity/totals"),
      optional<TapePool>("/devices/virtual/pools"),
      optional<StorageDisk>("/devices/physical/storage"),
      optional<CyraidArray>("/devices/physical/raids"),
      optional<PhysicalLibrary>("/devices/physical/libraries"),
      optional<PhysicalTapeDrive>("/devices/physical/tape/drives"),
      optional<PhysicalTape>("/devices/physical/tapes"),
      optional<ReplicationTarget>("/settings/replication", false),
      optionalObject<Record<string, VirtualTapeQuota>>("/devices/virtual/tapes/quota", quotas =>
        this.normalizeVirtualTapeQuotas(quotas, rawData)
      ),
      optionalObject<UnitLicense>("/unit/license"),
      optionalObject<LockdownStatus>("/unit/lockdown/status"),
    ]);

    rawData.capacityTotals = capacityTotals;
    // The per-tape dedupe list is not consumed by any VTL metric or view;
    // ratios come from tape rows and capacity totals. Avoid fetching thousands
    // of redundant rows on every poll.
    rawData.dedupe = [];
    rawData.pools = pools;
    rawData.storageDisks = await this.ensureStorageDiskDetails(disks, rawData);
    rawData.raids = await this.ensureRaidDetails(raids, rawData);
    rawData.physicalLibraries = await this.ensurePhysicalLibraryDetails(libraries, rawData);
    rawData.physicalDrives = await this.ensurePhysicalTapeDriveDetails(drives, rawData);
    rawData.physicalTapes = await this.ensurePhysicalTapeDetails(tapes, rawData);
    rawData.replication = replication;
    rawData.virtualTapeQuota = quota;
    rawData.unitLicense = license;
    rawData.lockdownStatus = lockdown;
  }

  private normalizeVirtualTapeQuotas(quotas: Record<string, unknown>, rawData: CyberneticsVtlRawData): Record<string, VirtualTapeQuota> {
    if (Object.prototype.hasOwnProperty.call(quotas, "eui")) {
      const quota = quotas;
      const eui = typeof quota.eui === "string" || Number.isSafeInteger(quota.eui)
        ? String(quota.eui)
        : CyberneticsVtlValueMapper.unitEuiDecimal(rawData.identifiers);
      if (eui === undefined || quota.eui == null || (typeof quota.eui === "number" && Number(eui) !== quota.eui)) {
        throw new Error("Unexpected object structure for /devices/virtual/tapes/quota");
      }
      quotas = { [eui]: quota };
    }
    if (!Object.entries(quotas).every(
      ([eui, quota]) => this.isRecord(quota) && CyberneticsVtlValueMapper.matchesQuotaEui(eui, quota.eui)
    )) {
      throw new Error("Unexpected object structure for /devices/virtual/tapes/quota");
    }
    return quotas as Record<string, VirtualTapeQuota>;
  }

  private async ensureVirtualDriveDetails(drives: VirtualTapeDrive[], rawData: CyberneticsVtlRawData): Promise<VirtualTapeDrive[]> {
    const missing = drives.filter(
      drive =>
        drive.id !== undefined &&
        (!this.hasDrivePerformanceStats(drive) ||
          (this.nonNegativeNumber(drive.mountedTapeId) === undefined && Number(drive.mountedTapeId) !== -1) ||
          this.optionalBoolean(drive.ptMounted) === undefined)
    );
    if (missing.length === 0) return drives;
    this.logger.debug(`Drive list lacks stats for ${missing.length}/${drives.length} drives - fetching per-drive details`, 1);
    const details = await this.api.fetchDetailsWithLimit(
      missing,
      drive => `/devices/virtual/tape/drives/${drive.id}`,
      "Drive",
      "error",
      (_endpoint, error) => this.recordOptionalFailure(rawData, "/devices/virtual/tape/drives/{id}", error)
    );
    return this.mergeDetails(drives, details);
  }

  private async ensureVirtualLibraryDetails(libraries: VirtualLibrary[], rawData: CyberneticsVtlRawData): Promise<VirtualLibrary[]> {
    const missing = libraries.filter(library => {
      const aggregate = library.drives?.stats?.all;
      const hasPerformance =
        aggregate?.read != null &&
        aggregate?.write != null &&
        this.speedBytes(aggregate.read) !== undefined &&
        this.speedBytes(aggregate.write) !== undefined;
      return (
        library.drives?.info == null ||
        library.drives?.details == null ||
        library.drives?.stats?.split == null ||
        library.tapes?.details == null ||
        !hasPerformance
      );
    });
    if (missing.length === 0) return libraries;
    this.logger.debug(
      `Library list lacks detail fields for ${missing.length}/${libraries.length} libraries - fetching per-library details`,
      1
    );
    const details = await this.api.fetchDetailsWithLimit(
      missing,
      library => `/devices/virtual/libraries/${library.id}`,
      "Library",
      "error",
      (_endpoint, error) => this.recordOptionalFailure(rawData, "/devices/virtual/libraries/{id}", error)
    );
    return this.mergeDetails(libraries, details);
  }

  private async ensureStorageDiskDetails(disks: StorageDisk[], rawData: CyberneticsVtlRawData): Promise<StorageDisk[]> {
    const missing = disks.filter(
      disk =>
        disk.id !== undefined &&
        (!this.hasPhysicalStorageStats(disk) || !this.hasCapacity(disk.capacity) || !this.hasCanonicalDiskStatus(disk))
    );
    if (missing.length === 0) return disks;
    this.logger.debug(
      `Physical storage list lacks detail fields for ${missing.length}/${disks.length} disks - fetching per-disk details`,
      1
    );
    const details = await this.api.fetchDetailsWithLimit(
      missing,
      disk => `/devices/physical/storage/${disk.id}`,
      "Physical storage",
      "debug",
      (_endpoint, error) => this.recordOptionalFailure(rawData, "/devices/physical/storage/{id}", error),
      detail => this.stampStorageCounters(detail)
    );
    return this.mergeDetails(disks, details);
  }

  private async ensureRaidDetails(raids: CyraidArray[], rawData: CyberneticsVtlRawData): Promise<CyraidArray[]> {
    const missing = raids.filter(
      raid =>
        raid.id !== undefined &&
        (!this.hasPhysicalStorageStats(raid) || !this.hasCapacity(raid.capacity) || !this.hasCanonicalDiskStatus(raid))
    );
    if (missing.length === 0) return raids;
    this.logger.debug(`CYRAID list lacks detail fields for ${missing.length}/${raids.length} arrays - fetching per-array details`, 1);
    const details = await this.api.fetchDetailsWithLimit(
      missing,
      raid => `/devices/physical/raids/${raid.id}`,
      "CYRAID",
      "debug",
      (_endpoint, error) => this.recordOptionalFailure(rawData, "/devices/physical/raids/{id}", error),
      detail => this.stampStorageCounters(detail)
    );
    return this.mergeDetails(raids, details);
  }

  private async ensurePhysicalLibraryDetails(libraries: PhysicalLibrary[], rawData: CyberneticsVtlRawData): Promise<PhysicalLibrary[]> {
    const missing = libraries.filter(
      library =>
        library.id !== undefined &&
        (this.nonNegativeNumber(library.drives?.qty) === undefined ||
          (!this.hasReportedFields(library.status, ["raw", "formatted", "mode"]) &&
            this.optionalBoolean(library.status?.flags?.responding) === undefined))
    );
    if (missing.length === 0) return libraries;
    this.logger.debug(
      `Physical Library list lacks core fields for ${missing.length}/${libraries.length} libraries - fetching per-library details`,
      1
    );
    const details = await this.api.fetchDetailsWithLimit(
      missing,
      library => `/devices/physical/libraries/${library.id}`,
      "Physical Library",
      "debug",
      (_endpoint, error) => this.recordOptionalFailure(rawData, "/devices/physical/libraries/{id}", error)
    );
    return this.mergeDetails(libraries, details);
  }

  private async ensurePhysicalTapeDriveDetails(drives: PhysicalTapeDrive[], rawData: CyberneticsVtlRawData): Promise<PhysicalTapeDrive[]> {
    const missing = drives.filter(
      drive =>
        drive.id !== undefined &&
        (this.nonNegativeNumber(drive.rates?.transfer) === undefined ||
          !this.hasReportedFields(drive.status, ["responding", "ready", "hardwareError", "mediumError", "needsCleaning"]))
    );
    if (missing.length === 0) return drives;
    this.logger.debug(
      `Physical Tape Drive list lacks detail fields for ${missing.length}/${drives.length} drives - fetching per-drive details`,
      1
    );
    const details = await this.api.fetchDetailsWithLimit(
      missing,
      drive => `/devices/physical/tape/drives/${drive.id}`,
      "Physical Tape Drive",
      "debug",
      (_endpoint, error) => this.recordOptionalFailure(rawData, "/devices/physical/tape/drives/{id}", error)
    );
    return this.mergeDetails(drives, details);
  }

  private async ensurePhysicalTapeDetails(tapes: PhysicalTape[], rawData: CyberneticsVtlRawData): Promise<PhysicalTape[]> {
    const missing = tapes.filter(
      tape =>
        tape.id !== undefined && (!this.hasCapacity(tape.capacity) || !this.hasReportedFields(tape.status, ["general", "formatted", "raw"]))
    );
    if (missing.length === 0) return tapes;
    this.logger.debug(`Physical Tape list lacks detail fields for ${missing.length}/${tapes.length} tapes - fetching per-tape details`, 1);
    const details = await this.api.fetchDetailsWithLimit(
      missing,
      tape => `/devices/physical/tapes/${tape.id}`,
      "Physical Tape",
      "debug",
      (_endpoint, error) => this.recordOptionalFailure(rawData, "/devices/physical/tapes/{id}", error)
    );
    return this.mergeDetails(tapes, details);
  }

  private recordOptionalFailure(rawData: CyberneticsVtlRawData, endpoint: string, error: unknown): void {
    const errorRecord = this.isRecord(error) ? error : undefined;
    const statusCandidate = Number(errorRecord?.statusCode ?? errorRecord?.status);
    const statusCode = Number.isInteger(statusCandidate) && statusCandidate > 0 ? statusCandidate : undefined;
    const detail = this.api.compactError(errorRecord?.message || error);
    if (statusCode === 404 && this.isExpectedEmptyEndpoint(rawData, endpoint)) {
      this.logger.debug(`Optional endpoint ${endpoint} returned no configured data; treating it as empty inventory`, 1);
      return;
    }

    const failure: OptionalEndpointFailure = { endpoint, statusCode, detail };
    rawData.optionalEndpointFailures = [...rawData.optionalEndpointFailures.filter(existing => existing.endpoint !== endpoint), failure];
    if (statusCode === 401 || statusCode === 403) {
      this.logger.info(
        `WARNING: Optional endpoint ${endpoint} returned HTTP ${statusCode}; the monitor account may lack permission and related VTL data may be unavailable or stale. ${detail}`
      );
    } else if (statusCode !== undefined && statusCode >= 500) {
      this.logger.info(`WARNING: Optional endpoint ${endpoint} returned HTTP ${statusCode}; related VTL data may be stale. ${detail}`);
    } else {
      this.logger.info(`WARNING: Optional endpoint ${endpoint} failed; related VTL data may be stale. ${detail}`);
    }
  }

  private isExpectedEmptyEndpoint(rawData: CyberneticsVtlRawData, endpoint: string): boolean {
    if (endpoint === "/devices/virtual/tapes/capacity/totals" || endpoint === "/devices/virtual/tapes/dedupe") {
      return this.confirmedVirtualTapeCount(rawData) === 0;
    }

    return EXPECTED_EMPTY_404_ENDPOINTS.has(endpoint);
  }

  private confirmedVirtualTapeCount(rawData: CyberneticsVtlRawData): number | undefined {
    if (rawData.libraries.length === 0) return undefined;

    const counts = rawData.libraries.map(library => this.nonNegativeNumber(library.tapes?.qty));
    if (counts.some(count => count === undefined)) return undefined;
    return (counts as number[]).reduce((total, count) => total + count, 0);
  }

  private nonNegativeNumber(value: unknown): number | undefined {
    if (value === null || value === undefined || value === "") return undefined;
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
  }

  private mergeDetails<T extends { id?: ApiId }>(items: T[], details: T[]): T[] {
    const detailById = new Map(details.map(detail => [String(detail.id), detail]));
    return items.map(item => this.mergeRecords(item, detailById.get(String(item.id)) || {}) as T);
  }

  // Merge fields from the same poll; arrays and explicit nulls replace the list value.
  private mergeRecords(list: object, detail: object): object {
    const merged = { ...list } as Record<string, unknown>;
    for (const [key, value] of Object.entries(detail)) {
      if (value === undefined) continue;
      merged[key] = this.isRecord(merged[key]) && this.isRecord(value) ? this.mergeRecords(merged[key] as object, value) : value;
    }
    return merged;
  }

  private hasReportedFields(value: unknown, fields: string[]): boolean {
    return this.isRecord(value) && fields.some(field => value[field] !== undefined && value[field] !== null && value[field] !== "");
  }

  private hasCapacity(capacity: StorageDisk["capacity"]): boolean {
    return this.nonNegativeNumber(capacity?.max) !== undefined && this.nonNegativeNumber(capacity?.used) !== undefined;
  }

  private hasDrivePerformanceStats(drive: VirtualTapeDrive): boolean {
    return (
      drive.stats?.read != null &&
      drive.stats?.write != null &&
      this.speedBytes(drive.stats.read) !== undefined &&
      this.speedBytes(drive.stats.write) !== undefined
    );
  }

  private hasPhysicalStorageStats(item: StorageDisk | CyraidArray): boolean {
    return [item.stats?.reads?.bytes, item.stats?.reads?.qty, item.stats?.writes?.bytes, item.stats?.writes?.qty].every(
      value => this.nonNegativeNumber(value) !== undefined
    );
  }

  private stampStorageCounters(item: StorageDisk): void {
    const timestamp = Date.now() / 1000;
    for (const direction of [item.stats?.reads, item.stats?.writes]) {
      if (!direction) continue;
      direction.counterSampledAt = {};
      if (direction.bytes !== undefined) direction.counterSampledAt.bytes = timestamp;
      if (direction.qty !== undefined) direction.counterSampledAt.qty = timestamp;
    }
  }

  private hasCanonicalDiskStatus(disk: StorageDisk): boolean {
    return (
      this.reportedString(disk.status?.ready) !== undefined ||
      this.asArray(disk.status?.cyraid).some(value => this.reportedString(value) !== undefined) ||
      this.optionalBoolean(disk.flags?.responding) !== undefined ||
      this.optionalBoolean(disk.flags?.cyraid?.arrayDegraded) !== undefined ||
      this.reportedString(disk.cyraidArray?.status) !== undefined
    );
  }

  private speedBytes(stats: { speed?: { bps?: number | null } | null } | undefined): number | undefined {
    const speed = stats?.speed;
    if (speed == null || speed.bps === undefined || speed.bps === null) return undefined;
    const parsed = Number(speed.bps);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed / 8 : undefined;
  }

  private optionalBoolean(value: unknown): boolean | undefined {
    return typeof value === "boolean" ? value : undefined;
  }

  private reportedString(value: unknown): string | undefined {
    if (typeof value !== "string") return undefined;
    const normalized = value.trim();
    return normalized || undefined;
  }

  private asArray<T>(value: unknown): T[] {
    return Array.isArray(value) ? (value as T[]) : [];
  }

  private isRecord(value: unknown): value is Record<string, unknown> {
    return Boolean(value && typeof value === "object" && !Array.isArray(value));
  }
}
