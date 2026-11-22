/** Read-only Cybernetics Virtual Tape Library REST collector. */

import { BaseCollector } from "../tape-core/base/BaseCollector";
import { EventInfo, TapeLibraryData, TapeTaskInfo } from "../tape-core/interfaces/TapeTypes";
import { TapeArchitecture } from "../tape-core/models/TapeModels";
import { ServiceClient } from "../ts-modules/ServiceClient";
import { ServiceLogger } from "../ts-modules/ServiceLogger";
import { CyberneticsVtlApiClient } from "./CyberneticsVtlApiClient";
import { CyberneticsVtlCounterState } from "./helpers/CyberneticsVtlCounterState";
import { ConfigurationOutput, CyberneticsVtlDataContext, PerformanceOutput } from "./helpers/CyberneticsVtlDataContext";
import { CyberneticsVtlValueMapper } from "./helpers/CyberneticsVtlValueMapper";
import { CyberneticsVtlInventory } from "./CyberneticsVtlInventory";
import { CyberneticsVtlArchitectureManager } from "./managers/CyberneticsVtlArchitectureManager";
import { CyberneticsVtlConfigurationManager } from "./managers/CyberneticsVtlConfigurationManager";
import { CyberneticsVtlHealthManager } from "./managers/CyberneticsVtlHealthManager";
import { CyberneticsVtlPerformanceManager } from "./managers/CyberneticsVtlPerformanceManager";
import {
  CyberneticsVtlConfig,
  CyberneticsVtlRawData,
  OptionalEndpointFailure,
  UnitIdentifiers,
  UnitStatus,
  VirtualDevicesStatus,
  VirtualLibrary,
  VirtualTape,
  VirtualTapeDrive,
} from "./CyberneticsVtlTypes";

export class CyberneticsVtlCollector extends BaseCollector {
  private rawData: CyberneticsVtlRawData = {
    unitStatus: {},
    identifiers: {},
    firmware: "",
    virtualStatus: {},
    capacityTotals: {},
    virtualTapeQuota: {},
    unitLicense: {},
    lockdownStatus: {},
    dedupe: [],
    libraries: [],
    drives: [],
    tapes: [],
    physicalLibraries: [],
    physicalDrives: [],
    physicalTapes: [],
    pools: [],
    storageDisks: [],
    raids: [],
    replication: [],
    optionalEndpointFailures: [],
  };

  private readonly counterState: CyberneticsVtlCounterState;
  private readonly api: CyberneticsVtlApiClient;
  private readonly inventory: CyberneticsVtlInventory;

  constructor(taskInfo: TapeTaskInfo, serviceClient: ServiceClient, logger: ServiceLogger) {
    super(taskInfo, serviceClient, logger);
    this.counterState = new CyberneticsVtlCounterState(serviceClient, logger);
    this.api = new CyberneticsVtlApiClient(this.apiUrl, this.vtlConfig, logger);
    this.inventory = new CyberneticsVtlInventory(this.api, logger);
  }

  private get vtlConfig(): CyberneticsVtlConfig {
    return this.config as CyberneticsVtlConfig;
  }

  protected buildApiUrl(): string {
    const port = this.toNumber(this.config.apiPort, 443);
    const protocol = String(this.vtlConfig.proto || this.vtlConfig.protocol || (port === 80 || port === 8080 ? "http" : "https"));
    // `/api` is the vendor default; an explicitly empty prefix is allowed.
    const configuredPrefix = this.vtlConfig.apiPrefix;
    const apiPrefix = this.normalizePrefix(configuredPrefix === undefined || configuredPrefix === null ? "/api" : configuredPrefix);
    return `${protocol}://${this.config.host}:${port}${apiPrefix}`;
  }

  async authenticate(): Promise<void> {
    await this.api.authenticate();
  }

  async collectData(): Promise<TapeLibraryData> {
    const startedAt = Date.now();
    if (!this.api.isAuthenticated) {
      await this.authenticate();
    }

    await this.counterState.load();

    this.logger.debug("Starting Cybernetics VTL data collection", 1);

    let driveEndpointFailure: OptionalEndpointFailure | undefined;
    let tapeEndpointFailure: OptionalEndpointFailure | undefined;
    const coreFailures: OptionalEndpointFailure[] = [];
    const incompleteInventory = (endpoint: string, error: Error): void => {
      const failure = this.endpointFailure(endpoint, error);
      coreFailures.push(failure);
      this.logger.info(`WARNING: VTL inventory ${endpoint} is incomplete; preserving valid items. ${failure.detail}`);
    };
    const drivesRequest = this.api.requestPaginatedList<VirtualTapeDrive>(
      "/devices/virtual/tape/drives", true, error => incompleteInventory("/devices/virtual/tape/drives", error)
    ).catch(error => {
      driveEndpointFailure = this.endpointFailure("/devices/virtual/tape/drives", error);
      return [];
    });
    const tapesRequest = this.api.requestPaginatedList<VirtualTape>(
      "/devices/virtual/tapes", true, error => incompleteInventory("/devices/virtual/tapes", error)
    ).catch(error => {
      tapeEndpointFailure = this.endpointFailure("/devices/virtual/tapes", error);
      return [];
    });

    const optionalCore = async <T>(endpoint: string, fallback: T, validate?: (value: T) => boolean): Promise<T> => {
      try {
        const value = this.unwrapPayload<T>(await this.api.request(endpoint));
        const validType =
          typeof fallback === "string" ? typeof value === "string" : value !== null && typeof value === "object" && !Array.isArray(value);
        if (!validType || (validate && !validate(value))) throw new Error(`Unexpected response structure for ${endpoint}`);
        return value;
      } catch (error) {
        const failure = this.endpointFailure(endpoint, error);
        coreFailures.push(failure);
        const status = failure.statusCode === undefined ? "request failed" : `HTTP ${failure.statusCode}`;
        this.logger.info(
          `WARNING: Core VTL endpoint ${endpoint} is unavailable; related configuration or health data may be unknown. ${status}: ${failure.detail}`
        );
        return fallback;
      }
    };

    let libraryEndpointError: unknown;
    const librariesRequest = this.api.requestPaginatedList<VirtualLibrary>(
      "/devices/virtual/libraries", true, error => incompleteInventory("/devices/virtual/libraries", error)
    ).catch(error => {
      libraryEndpointError = error;
      return [];
    });
    const [unitStatus, identifiers, firmware, virtualStatus, libraries, drives, tapes] = await Promise.all([
      optionalCore<UnitStatus>("/unit/status", {}),
      optionalCore<UnitIdentifiers>("/unit/identifiers", {}),
      optionalCore<string>("/unit/firmware/version", ""),
      optionalCore<VirtualDevicesStatus>("/devices/virtual/status", {}, value => {
        const counts = value.counts;
        if (counts === undefined) return true;
        if (!counts || typeof counts !== "object" || Array.isArray(counts)) return false;
        if (counts.drives !== undefined && (!counts.drives || typeof counts.drives !== "object" || Array.isArray(counts.drives)))
          return false;
        return [counts.libraries, counts.drives?.library, counts.drives?.standalone].every(
          count => count === undefined || count === null || (typeof count === "number" && Number.isInteger(count) && count >= 0)
        );
      }),
      librariesRequest,
      drivesRequest,
      tapesRequest,
    ]);

    if (libraryEndpointError) {
      const failure = this.endpointFailure("/devices/virtual/libraries", libraryEndpointError);
      if (failure.statusCode !== 404 || virtualStatus.counts?.libraries !== 0) throw libraryEndpointError;
      this.logger.debug("Logical Library endpoint returned no entities and the appliance reports no logical libraries", 1);
    }

    this.rawData = {
      unitStatus,
      identifiers,
      firmware,
      virtualStatus,
      capacityTotals: {},
      virtualTapeQuota: {},
      unitLicense: {},
      lockdownStatus: {},
      dedupe: [],
      libraries,
      drives,
      tapes,
      physicalLibraries: [],
      physicalDrives: [],
      physicalTapes: [],
      pools: [],
      storageDisks: [],
      raids: [],
      replication: [],
      optionalEndpointFailures: coreFailures,
    };

    if (driveEndpointFailure) {
      const standaloneDriveCount = this.toOptionalNumber(this.rawData.virtualStatus?.counts?.drives?.standalone);
      if (driveEndpointFailure.statusCode === 404 && standaloneDriveCount === 0) {
        this.logger.debug("Standalone Virtual Tape Drive endpoint returned no entities and the appliance reports no standalone drives", 1);
      } else {
        this.rawData.optionalEndpointFailures.push(driveEndpointFailure);
        this.logger.info(
          `WARNING: Virtual Tape Drive inventory is unavailable; continuing with library-level data. ${this.optionalEndpointFailureSummary(driveEndpointFailure)}`
        );
      }
    }

    await this.inventory.enrich(this.rawData);

    if (tapeEndpointFailure) {
      const reportedTapeCount = this.toOptionalNumber(this.rawData.capacityTotals.qty);
      if (tapeEndpointFailure.statusCode === 404 && reportedTapeCount === 0) {
        this.logger.debug("Virtual Tape endpoint returned no entities and the appliance reports no virtual tapes", 1);
      } else {
        this.rawData.optionalEndpointFailures.push(tapeEndpointFailure);
        this.logger.info(
          `WARNING: Virtual Tape inventory is unavailable; continuing with library-level data. ${this.optionalEndpointFailureSummary(tapeEndpointFailure)}`
        );
      }
    }

    this.rawData.drives = this.mergeVirtualDriveInventory(this.rawData.libraries, this.rawData.drives);
    try {
      await this.counterState.assignDriveIdentities(this.rawData.drives);
    } catch (error) {
      // Do not publish fallback IDs when the persisted identity is unknown.
      this.rawData.drives = [];
      const failure = this.endpointFailure("/devices/virtual/tape/drives", error);
      this.rawData.optionalEndpointFailures.push(failure);
      this.logger.info(`WARNING: VTL drive identities are unavailable; skipping drive updates. ${failure.detail}`);
    }
    for (const group of [
      { kind: "pool", items: "pools", endpoint: "/devices/virtual/pools" },
      { kind: "physicalLibrary", items: "physicalLibraries", endpoint: "/devices/physical/libraries" },
      { kind: "physicalDrive", items: "physicalDrives", endpoint: "/devices/physical/tape/drives" },
    ] as const) {
      try {
        await this.counterState.assignInventoryIdentities(this.rawData, group.kind);
      } catch (error) {
        this.rawData[group.items] = [];
        const failure = this.endpointFailure(group.endpoint, error);
        this.rawData.optionalEndpointFailures.push(failure);
        this.logger.info(`WARNING: VTL ${group.kind} identities are unavailable; skipping ${group.items} updates. ${failure.detail}`);
      }
    }

    const tapeById = new Map<string, VirtualTape>(this.rawData.tapes.map(tape => [String(tape.id), tape]));
    const dataContext = this.dataContext();

    this.logger.debug(
      `Processed components: ${this.rawData.libraries.length} logical libraries, ${this.rawData.drives.length} virtual drives, ${this.rawData.tapes.length} virtual tapes, ${this.rawData.pools.length} pools, ${this.rawData.storageDisks.length} storage disks, ${this.rawData.raids.length} raids, ${this.rawData.replication.length} replication links, ${this.rawData.physicalLibraries.length} physical libraries, ${this.rawData.physicalDrives.length} physical tape drives, ${this.rawData.physicalTapes.length} physical tapes`,
      1
    );

    const data = {
      library: dataContext.mapLibraryInfo(),
      drives: this.rawData.drives.map(drive => dataContext.mapDriveInfo(drive, tapeById)),
      media: this.rawData.tapes.map(tape => dataContext.mapMediaInfo(tape)),
      events: [] as EventInfo[],
      collectionTimestamp: new Date().toISOString(),
      timestamp: Date.now(),
      raw: this.rawData,
    } as TapeLibraryData & { raw: CyberneticsVtlRawData };

    this.logger.info(
      `Cybernetics VTL collection completed in ${Date.now() - startedAt} ms: ${data.drives.length} drives, ${data.media.length} tapes`
    );
    return data;
  }

  generateArchitecture(data: TapeLibraryData): TapeArchitecture {
    return new CyberneticsVtlArchitectureManager(this.rawData, this.vtlConfig, this.logger, this.counterState).generate(data);
  }

  generateConfiguration(data: TapeLibraryData): ConfigurationOutput {
    return new CyberneticsVtlConfigurationManager(this.rawData, this.vtlConfig, this.logger, this.counterState).generate(data);
  }

  generatePerformance(data: TapeLibraryData): PerformanceOutput {
    return new CyberneticsVtlPerformanceManager(this.rawData, this.vtlConfig, this.logger, this.counterState).generate(data);
  }

  generateHealthStatus(data: TapeLibraryData): Record<string, unknown> {
    return new CyberneticsVtlHealthManager(this.rawData, this.vtlConfig, this.logger, this.counterState).generate(data);
  }

  async saveProcessedReportTimestamps(): Promise<void> {
    await this.counterState.save();
  }

  async cleanup(): Promise<void> {
    this.api.clearAuthentication();
  }

  private dataContext(): CyberneticsVtlDataContext {
    return new CyberneticsVtlDataContext(this.rawData, this.vtlConfig, this.logger, this.counterState);
  }

  private unwrapPayload<T>(payload: unknown): T {
    if (payload && typeof payload === "object" && !Array.isArray(payload) && Object.prototype.hasOwnProperty.call(payload, "data")) {
      return (payload as { data: T }).data;
    }
    return payload as T;
  }

  private endpointFailure(endpoint: string, error: unknown): OptionalEndpointFailure {
    const errorRecord = error && typeof error === "object" && !Array.isArray(error) ? (error as Record<string, unknown>) : undefined;
    const statusCandidate = Number(errorRecord?.statusCode ?? errorRecord?.status);
    const statusCode = Number.isInteger(statusCandidate) && statusCandidate > 0 ? statusCandidate : undefined;
    return {
      endpoint,
      statusCode,
      detail:
        typeof this.api.compactError === "function"
          ? this.api.compactError(errorRecord?.message || error)
          : String(errorRecord?.message || error),
    };
  }

  private optionalEndpointFailureSummary(failure: OptionalEndpointFailure): string {
    return CyberneticsVtlValueMapper.optionalEndpointFailureSummary(failure);
  }

  /** Build library drives from their parallel detail arrays, then add standalone drives. */
  private mergeVirtualDriveInventory(libraries: VirtualLibrary[], endpointDrives: VirtualTapeDrive[]): VirtualTapeDrive[] {
    const merged: VirtualTapeDrive[] = [];
    const indexBySerial = new Map<string, number>();

    const add = (drive: VirtualTapeDrive): void => {
      const serialKey = this.normalizedDriveSerial(drive.serialNumber);
      const existingIndex = serialKey ? indexBySerial.get(serialKey) : undefined;
      if (existingIndex === undefined) {
        if (serialKey) indexBySerial.set(serialKey, merged.length);
        merged.push(drive);
        return;
      }

      const existing = merged[existingIndex];
      if (existing.source === "library" && drive.source === "library") {
        this.logger.info(
          `WARNING: Duplicate Virtual Tape Drive serial ${drive.serialNumber} appears in multiple library records; keeping the first occurrence`
        );
        return;
      }
      const libraryDrive = existing.source === "library" ? existing : drive.source === "library" ? drive : undefined;
      merged[existingIndex] = {
        ...existing,
        ...drive,
        id: libraryDrive ? libraryDrive.id : (drive.id ?? existing.id),
        uuid: libraryDrive ? libraryDrive.uuid : (drive.uuid ?? existing.uuid),
        name: drive.name ?? existing.name,
        serialNumber: drive.serialNumber ?? existing.serialNumber,
        source: libraryDrive ? "library" : "standalone",
        libraryId: libraryDrive?.libraryId,
        libraryUuid: libraryDrive?.libraryUuid,
        libraryDriveIndex: libraryDrive?.libraryDriveIndex,
        stats: libraryDrive?.stats ?? drive.stats ?? existing.stats,
      };
      this.logger.debug(`Merged duplicate Virtual Tape Drive serial ${drive.serialNumber}`, 1);
    };

    for (const library of libraries) {
      const info = Array.isArray(library.drives?.info) ? library.drives.info : [];
      const details = Array.isArray(library.drives?.details) ? library.drives.details : [];
      const detailsHaveIds = details.some(detail => detail?.id !== undefined && detail?.id !== null);
      const splitStats = Array.isArray(library.drives?.stats?.split) ? library.drives.stats.split : [];
      const splitHasIndexes = splitStats.some(stats => stats?.idx !== undefined && stats?.idx !== null);
      const libraryKey = String(library.uuid ?? library.id ?? "unknown");

      info.forEach((driveInfo, index) => {
        const driveIndex = driveInfo?.idx ?? driveInfo?.id ?? index;
        const detail =
          details.find(candidate => String(candidate?.id) === String(driveIndex)) ?? (!detailsHaveIds ? details[index] : undefined);
        const split =
          splitStats.find(candidate => String(candidate?.idx) === String(driveIndex)) ?? (!splitHasIndexes ? splitStats[index] : undefined);
        const serialNumber = String(driveInfo?.serialNumber ?? "").trim() || undefined;
        const syntheticId = serialNumber ? `serial:${serialNumber}` : `${libraryKey}:drive:${driveIndex}`;
        const physicalTapeNumber = this.toOptionalNumber(detail?.ptId);

        add({
          id: syntheticId,
          name: `${library.name || `Library ${library.id}`} Drive ${index + 1}`,
          assigned: library.assigned,
          ptMounted: physicalTapeNumber === undefined ? undefined : physicalTapeNumber >= 0,
          mountedPhysicalTapeId: detail?.ptId,
          mountedTapeId: detail?.vtId,
          emulation: driveInfo?.emulation,
          serialNumber,
          location: library.name,
          stats: split ? { read: split.read, write: split.write } : undefined,
          source: "library",
          libraryId: library.id,
          libraryUuid: library.uuid,
          libraryDriveIndex: driveIndex,
        });
      });
    }

    endpointDrives.forEach(drive => add({ ...drive, apiId: drive.id, source: "standalone" }));
    return merged;
  }

  private normalizedDriveSerial(value: unknown): string {
    return String(value ?? "")
      .trim()
      .toUpperCase();
  }

  private toNumber(value: unknown, fallback = 0): number {
    if (value === undefined || value === null || (typeof value === "string" && value.trim() === "")) {
      return fallback;
    }
    const numberValue = Number(value);
    return Number.isFinite(numberValue) ? numberValue : fallback;
  }

  private toOptionalNumber(value: unknown): number | undefined {
    return CyberneticsVtlValueMapper.toOptionalNumber(value);
  }

  private normalizePrefix(value: string): string {
    if (!value) {
      return "";
    }
    return `/${String(value).replace(/^\/+|\/+$/g, "")}`;
  }
}
