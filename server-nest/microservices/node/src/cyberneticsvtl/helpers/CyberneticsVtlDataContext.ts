import { ServiceLogger } from "../../ts-modules/ServiceLogger";
import { CyberneticsVtlCounterState } from "./CyberneticsVtlCounterState";
import { DriveInfo, LibraryInfo, MediaInfo } from "../../tape-core/interfaces/TapeTypes";
import {
  CyraidArray,
  CyberneticsVtlConfig,
  CyberneticsVtlRawData,
  PhysicalLibrary,
  PhysicalTape,
  PhysicalTapeDrive,
  StorageDisk,
  TapePool,
  VirtualLibrary,
  VirtualTape,
  VirtualTapeDrive,
  VirtualLibrarySlot,
} from "../CyberneticsVtlTypes";
import { CyberneticsVtlDataIndex } from "./CyberneticsVtlDataIndex";
import { CyberneticsVtlValueMapper } from "./CyberneticsVtlValueMapper";

export type ConfigurationItem = Record<string, unknown>;
export type ConfigurationOutput = Record<string, ConfigurationItem>;
export type MetricValues = Record<string, number | string>;
export type MetricItems = Record<string, Record<string, MetricValues>>;
export type PerformanceOutput = Record<string, Record<string, MetricItems>>;
export type HealthTableSection = { label: string; data: unknown[] };

interface PoolQuotaHealth {
  status: string;
  evaluated: boolean;
  used?: number;
  usedPct?: number;
  soft?: number;
  hard?: number;
  softPct?: number;
  hardPct?: number;
}

export class CyberneticsVtlDataContext {
  public readonly values: CyberneticsVtlValueMapper;
  public readonly index: CyberneticsVtlDataIndex;

  constructor(
    public readonly rawData: CyberneticsVtlRawData,
    public readonly config: CyberneticsVtlConfig,
    public readonly logger: ServiceLogger,
    private readonly counterState: CyberneticsVtlCounterState
  ) {
    this.values = new CyberneticsVtlValueMapper(rawData);
    this.index = new CyberneticsVtlDataIndex(rawData, config, this.values);
  }

  public physicalStorageRate(itemId: string, metric: string, value: unknown, sampledAt?: number): number | undefined {
    return this.counterState.rate(itemId, metric, value, sampledAt);
  }

  mapLibraryInfo(): LibraryInfo {
    const slots = this.rawData.libraries.map(library => this.virtualLibrarySlotInventory(library));
    const totalSlots = this.values.sumIfComplete(slots.map(slot => slot.total));
    const usedSlots = this.values.sumIfComplete(slots.map(slot => slot.used));
    const totalDrives = this.index.reportedVirtualDriveCount();
    const totalTapes = this.index.reportedVirtualTapeCount();
    const assignmentsKnown =
      this.index.endpointsAvailable("/devices/virtual/tape/drives", "/devices/virtual/libraries") &&
      this.index.hasCompleteVirtualLibraryDriveMembership() &&
      this.rawData.drives.every(drive => this.values.optionalBoolean(drive.assigned) !== undefined);

    return {
      name: this.index.unitFqdn() || this.config.hostalias,
      serialNumber: this.index.unitEuiLicense() || this.index.unitEuiFull() || "unknown",
      model: "Cybernetics Virtual Tape Library",
      firmwareVersion: typeof this.rawData.firmware === "string" && this.rawData.firmware.trim() ? this.rawData.firmware : "unknown",
      status: this.values.formatStatus(this.rawData.unitStatus.state),
      totalSlots,
      usedSlots,
      totalCartridges: totalTapes,
      totalDrives,
      assignedDrives: assignmentsKnown ? this.rawData.drives.filter(drive => this.values.optionalBoolean(drive.assigned)).length : undefined,
      totalCapacity: this.values.toOptionalNumber(this.rawData.capacityTotals.max),
      lastUpdateTime: new Date().toISOString(),
    };
  }

  public virtualLibrarySlotInventory(library: VirtualLibrary): { total?: number; used?: number } {
    const categories = [library.slots?.normal, library.slots?.importExport];
    const counts = categories.map(category => this.values.nonNegativeNumber(category?.qty));
    const total = counts.every(count => count !== undefined && Number.isInteger(count)) ? this.values.sum(counts) : undefined;
    if (!categories.every((category, index) => this.completeSlots(category?.details, counts[index]))) return { total };
    const used = this.values.sumIfComplete(
      categories.flatMap(category =>
        (category?.details || []).map(slot => {
          const virtualTape = this.values.toOptionalNumber(slot.vtId);
          const physicalTape = this.values.toOptionalNumber(slot.ptId);
          if ((virtualTape !== undefined && virtualTape >= 0) || (physicalTape !== undefined && physicalTape >= 0)) return 1;
          return virtualTape !== undefined && physicalTape !== undefined ? 0 : undefined;
        })
      )
    );
    return { total, used };
  }

  mapDriveInfo(drive: VirtualTapeDrive, tapeById: Map<string, VirtualTape>): DriveInfo {
    const mountedTape = tapeById.get(String(drive.mountedTapeId));
    return {
      id: String(drive.id),
      serialNumber: drive.serialNumber || String(drive.uuid || drive.id),
      model: drive.emulation || "Virtual Tape Drive",
      status: this.values.driveStatus(drive),
      type: drive.emulation || "virtual",
      elementAddress: this.values.toNumber(drive.libraryDriveIndex ?? drive.id),
      logicalLibrary: this.index.findVirtualLibraryForDrive(drive)?.name,
      location: drive.name || `Drive ${drive.id}`,
      operation: this.values.driveOperationLabel(drive),
      volser: mountedTape?.volumeTag || null,
      barcode: mountedTape?.volumeTag,
      state: this.values.driveOperationLabel(drive),
      cartridgeLoaded: this.values.driveHasCartridge(drive),
      firmwareVersion: undefined,
    };
  }

  mapMediaInfo(tape: VirtualTape): MediaInfo {
    const poolName = this.index.poolName(this.index.poolReferenceForTape(tape));
    const virtualLibrary = this.index.virtualLibraryForTape(tape);
    return {
      volser: tape.volumeTag || tape.name || String(tape.id),
      barcode: tape.volumeTag || tape.name || String(tape.id),
      type: "Virtual Tape",
      status: this.values.virtualTapeStatus(tape),
      location: poolName ? `Pool ${poolName}` : "Virtual Tape Library",
      elementAddress: this.values.toOptionalNumber(tape.id),
      capacity: this.values.toOptionalNumber(tape.capacity?.max),
      nativeCapacity: this.values.toOptionalNumber(tape.capacity?.max),
      logicalLibrary: virtualLibrary?.name,
      mediaType: this.values.detectMediaType(tape),
      encrypted: "Unknown",
    };
  }

  // PhysicalLibrary.status.raw has a documented enum.
  public physicalLibraryRawHealth(library: PhysicalLibrary): { status: string; label?: string } {
    switch (this.values.toOptionalNumber(library?.status?.raw)) {
      case 0:
        return { status: "error", label: "Offline" };
      case 1:
        return { status: "warning", label: "Inventory" };
      case 2:
        return { status: "warning", label: "Reservation Conflict" };
      case 3:
        return { status: "warning", label: "Too Many Tapes" };
      case 4:
        return { status: "ok", label: "Online (idle)" };
      case 5:
        return { status: "ok", label: "Online (moving tape)" };
      case 6:
        return { status: "error", label: "Error" };
      default:
        return { status: "unknown" };
    }
  }

  public physicalLibraryHealth(library: PhysicalLibrary): { status: string; detail: string } {
    const responding = this.values.optionalBoolean(library?.status?.flags?.responding);
    const label = this.values.formatOptionalStatus(library?.status);
    const rawHealth = this.physicalLibraryRawHealth(library);
    if (!this.hasReportedPhysicalLibraryHealth(library)) {
      return { status: "unknown", detail: "health not reported by API" };
    }

    let status = "unknown";
    const labelStatus = this.values.physicalStatusFromLabels(label);
    if (responding === false) {
      status = "error";
    } else if (this.values.isKnownHealthStatus(rawHealth.status) || this.values.isKnownHealthStatus(labelStatus)) {
      status = this.values.worstStatus([rawHealth.status, labelStatus].filter(value => this.values.isKnownHealthStatus(value)));
    } else if (responding === true) {
      status = "ok";
    }
    const rawValue = this.values.toOptionalNumber(library?.status?.raw);
    const displayLabel = label && label !== String(rawValue) ? label : rawHealth.label || label;
    return {
      status,
      detail:
        [displayLabel, responding === undefined ? null : `responding ${responding ? "yes" : "no"}`].filter(Boolean).join(" • ") ||
        "health not reported by API",
    };
  }

  public physicalTapeDriveHealth(drive: PhysicalTapeDrive): { status: string; detail: string } {
    const state = drive?.status || {};
    const ready = this.values.formatOptionalStatus(state.ready);
    const label = this.values.formatOptionalStatus(state);
    if (!this.hasReportedPhysicalTapeDriveHealth(drive)) {
      return { status: "unknown", detail: "health not reported by API" };
    }

    let status = "unknown";
    const labelStatus = this.values.physicalStatusFromLabels(ready, label);
    if (state.responding === false || state.hardwareError === true || state.mediumError === true) {
      status = "error";
    } else if (state.needsCleaning === true) {
      status = "warning";
    } else if (labelStatus !== "unknown") {
      status = labelStatus;
    } else if (state.responding === true) {
      status = "ok";
    }
    const detail = [
      ready || label,
      state.action || undefined,
      state.needsCleaning === true ? "needs cleaning" : undefined,
      state.writeProtected === true ? "write protected" : undefined,
    ]
      .filter(Boolean)
      .join(" • ");
    return { status, detail: detail || "status not reported" };
  }

  public physicalTapeHealth(tape: PhysicalTape): { status: string; detail: string } {
    const error = tape?.error || {};
    const virtualTapeId = this.values.toOptionalNumber(tape?.vtId);
    const state = this.values.formatOptionalStatus(tape?.status?.general);
    const label = this.values.formatOptionalStatus(tape?.status);
    if (!this.hasReportedPhysicalTapeHealth(tape)) {
      return { status: "unknown", detail: "health not reported by API" };
    }

    let status = "unknown";
    const labelStatus = this.values.physicalStatusFromLabels(state, label);
    if (error.medium === true || error.other === true) {
      status = "error";
    } else if (virtualTapeId !== undefined && virtualTapeId >= 0 && tape?.inSync === false) {
      status = labelStatus === "error" ? "error" : "warning";
    } else if (labelStatus !== "unknown") {
      status = labelStatus;
    } else if (
      error.medium === false ||
      error.other === false ||
      (virtualTapeId !== undefined && virtualTapeId >= 0 && tape?.inSync === true)
    ) {
      status = "ok";
    }
    const detail = [
      state || label,
      tape?.inSync === false && virtualTapeId !== undefined && virtualTapeId >= 0 ? "not in sync with virtual tape" : undefined,
      error.medium === true ? "medium error" : undefined,
      error.other === true ? "other error" : undefined,
    ]
      .filter(Boolean)
      .join(" • ");
    return { status, detail: detail || "status not reported" };
  }

  public physicalLibraryMetrics(library: PhysicalLibrary): Record<string, number> {
    const metrics: Record<string, number> = {};
    const tapes = this.values.nonNegativeNumber(library?.numTapes);
    const drives = this.values.nonNegativeNumber(library?.drives?.qty);
    const normalSlots = this.values.nonNegativeNumber(library?.slots?.normal?.qty);
    const importExportSlots = this.values.nonNegativeNumber(library?.slots?.importExport?.qty);
    if (tapes !== undefined) metrics.tapes_total = tapes;
    if (drives !== undefined) metrics.drives_total = drives;
    if (normalSlots !== undefined) metrics.slots_normal = normalSlots;
    if (importExportSlots !== undefined) metrics.slots_import_export = importExportSlots;
    if (normalSlots !== undefined && importExportSlots !== undefined) metrics.slots_total = normalSlots + importExportSlots;

    const normalDetails = library?.slots?.normal?.details;
    const importExportDetails = library?.slots?.importExport?.details;
    if (this.completePhysicalSlots(normalDetails, normalSlots) && this.completePhysicalSlots(importExportDetails, importExportSlots)) {
      const slots = [...(normalDetails || []), ...(importExportDetails || [])];
      const used = slots.filter(slot => {
        const tapeId = this.values.toOptionalNumber(slot?.ptId);
        return tapeId !== undefined && tapeId >= 0;
      }).length;
      metrics.slots_used = used;
      if (slots.length > 0) metrics.slots_used_percent = this.values.capacityUsedPercent(used, slots.length);
    }
    return metrics;
  }

  private completePhysicalSlots(slots: VirtualLibrarySlot[] | undefined, count: number | undefined): boolean {
    return this.completeSlots(slots, count) && (slots || []).every(slot => this.values.toOptionalNumber(slot?.ptId) !== undefined);
  }

  private completeSlots(slots: VirtualLibrarySlot[] | undefined, count: number | undefined): boolean {
    if (count === undefined || count < 0 || !Number.isInteger(count)) return false;
    if (count === 0 && slots === undefined) return true;
    if (!Array.isArray(slots) || slots.length !== count || slots.some(slot => !this.values.isObjectRecord(slot))) return false;
    const ids = slots.filter(slot => slot.id !== undefined && slot.id !== null).map(slot => String(slot.id));
    return ids.length === 0 || (ids.length === count && new Set(ids).size === count);
  }

  public physicalTapeDriveMetrics(drive: PhysicalTapeDrive): Record<string, number> {
    const metrics: Record<string, number> = {};
    const transfer = this.values.physicalTapeDriveTransferBytes(drive?.rates?.transfer);
    const averageRwr = this.values.toOptionalNumber(drive?.rates?.average?.rwr);
    const averageEcc = this.values.toOptionalNumber(drive?.rates?.average?.ecc);
    const currentError = this.values.toOptionalNumber(drive?.rates?.current?.error);
    if (transfer !== undefined) metrics.data_rate = transfer;
    if (averageRwr !== undefined) metrics.average_rwr = averageRwr;
    if (averageEcc !== undefined) metrics.average_ecc = averageEcc;
    if (currentError !== undefined) metrics.current_error = currentError;
    return metrics;
  }

  public physicalTapeMetrics(tape: PhysicalTape): Record<string, number> {
    const metrics: Record<string, number> = {};
    const total = this.values.toOptionalNumber(tape?.capacity?.max);
    const used = this.values.toOptionalNumber(tape?.capacity?.used);
    const free = this.values.toOptionalNumber(tape?.capacity?.free);
    const loads = this.values.nonNegativeNumber(tape?.loadCount);
    if (total !== undefined) metrics.capacity_total = total;
    if (used !== undefined) metrics.capacity_used = used;
    if (free !== undefined) metrics.capacity_free = free;
    // Preserve small non-zero physical tape usage.
    if (used !== undefined && total !== undefined && total > 0) {
      metrics.capacity_used_percent = this.values.capacityUsedPercent(used, total, 3);
    }
    if (loads !== undefined) metrics.load_count = loads;
    return metrics;
  }

  // Quotas belong to an EUI; appliance capacity is not a quota usage fallback.
  public virtualTapeQuotaStatuses(): Array<{ eui: string; name: string; status: string; used?: number; soft?: number; hard?: number }> {
    return Object.entries(this.rawData.virtualTapeQuota || {}).flatMap(([eui, entry]) => {
      if (!this.values.isObjectRecord(entry) || !CyberneticsVtlValueMapper.matchesQuotaEui(eui, entry.eui)) return [];
      const limits = this.values.isObjectRecord(entry.quota) ? entry.quota : {};
      const softRaw = this.values.toOptionalNumber(limits.soft);
      const hardRaw = this.values.toOptionalNumber(limits.hard);
      const soft = this.values.nonNegativeNumber(softRaw);
      const hard = this.values.nonNegativeNumber(hardRaw);
      const used = this.values.nonNegativeNumber(entry.utilized);
      const limitsKnown = (soft !== undefined || softRaw === -1) && (hard !== undefined || hardRaw === -1);
      const status =
        used === undefined
          ? "unknown"
          : hard !== undefined && used >= hard
            ? "error"
            : soft !== undefined && used >= soft
              ? "warning"
              : limitsKnown
                ? "ok"
                : "unknown";
      return [{ eui, name: this.values.reportedString(entry.alias) || eui, status, used, soft, hard }];
    });
  }

  // Physical storage stats are byte counters.
  public physicalStorageMetrics(item: StorageDisk | CyraidArray, itemId: string): Record<string, number> {
    const metrics: Record<string, number> = {};
    const capacity = item?.capacity;
    const total = this.values.toOptionalNumber(capacity?.max);
    const used = this.values.toOptionalNumber(capacity?.used);
    const free = this.values.toOptionalNumber(capacity?.free);
    const raw = this.values.toOptionalNumber(capacity?.raw);
    const reclaimable = this.values.toOptionalNumber(capacity?.reclaimable);
    const reportedPercent = this.values.toOptionalNumber(capacity?.pctUsed);

    if (total !== undefined) metrics.capacity_total = total;
    if (used !== undefined) metrics.capacity_used = used;
    if (free !== undefined) metrics.capacity_free = free;
    if (raw !== undefined) metrics.raw_capacity_total = raw;
    if (reclaimable !== undefined) metrics.capacity_reclaimable = reclaimable;
    if (reportedPercent !== undefined) {
      metrics.capacity_used_percent = reportedPercent;
    } else if (used !== undefined && total !== undefined && total > 0) {
      metrics.capacity_used_percent = this.values.capacityUsedPercent(used, total);
    }

    const read = this.physicalStorageRate(itemId, "read_bytes", item?.stats?.reads?.bytes, item?.stats?.reads?.counterSampledAt?.bytes);
    const write = this.physicalStorageRate(itemId, "write_bytes", item?.stats?.writes?.bytes, item?.stats?.writes?.counterSampledAt?.bytes);
    const readIo = this.physicalStorageRate(itemId, "read_io", item?.stats?.reads?.qty, item?.stats?.reads?.counterSampledAt?.qty);
    const writeIo = this.physicalStorageRate(itemId, "write_io", item?.stats?.writes?.qty, item?.stats?.writes?.counterSampledAt?.qty);
    if (read !== undefined) metrics.read = read;
    if (write !== undefined) metrics.write = write;
    if (read !== undefined && write !== undefined) metrics.data_rate = read + write;
    if (readIo !== undefined) metrics.read_io = readIo;
    if (writeIo !== undefined) metrics.write_io = writeIo;

    const pendingIo = this.values.nonNegativeNumber(item?.stats?.ios?.inFlight);
    if (pendingIo !== undefined) metrics.io_pending = pendingIo;
    return metrics;
  }

  public hasReportedPhysicalLibraryHealth(library: PhysicalLibrary): boolean {
    return (
      this.values.toOptionalNumber(library?.status?.raw) !== undefined ||
      this.values.optionalBoolean(library?.status?.flags?.responding) !== undefined ||
      this.values.formatOptionalStatus(library?.status) !== undefined
    );
  }

  public hasReportedPhysicalTapeDriveHealth(drive: PhysicalTapeDrive): boolean {
    const state = drive?.status;
    return (
      this.values.optionalBoolean(state?.responding) !== undefined ||
      this.values.optionalBoolean(state?.hardwareError) !== undefined ||
      this.values.optionalBoolean(state?.mediumError) !== undefined ||
      this.values.optionalBoolean(state?.needsCleaning) !== undefined ||
      this.values.formatOptionalStatus(state?.ready) !== undefined ||
      this.values.formatOptionalStatus(state) !== undefined
    );
  }

  public hasReportedPhysicalTapeHealth(tape: PhysicalTape): boolean {
    return (
      this.values.optionalBoolean(tape?.error?.medium) !== undefined ||
      this.values.optionalBoolean(tape?.error?.other) !== undefined ||
      this.values.optionalBoolean(tape?.inSync) !== undefined ||
      this.values.formatOptionalStatus(tape?.status?.general) !== undefined ||
      this.values.formatOptionalStatus(tape?.status) !== undefined
    );
  }

  // Compare byte thresholds directly; percentage thresholds require pool size.
  public poolQuotaStatus(pool: TapePool): PoolQuotaHealth {
    const used = this.values.toOptionalNumber(pool.usage?.disk?.used);
    const max = this.values.toOptionalNumber(pool.usage?.disk?.max);
    const usedPct = this.values.capacityUsedPercentIfKnown(used, max);
    const soft = this.values.nonNegativeNumber(pool.quota?.soft);
    const hard = this.values.nonNegativeNumber(pool.quota?.hard);
    const softPct = this.values.validQuotaPercent(pool.quota?.pct?.soft) ?? this.values.capacityUsedPercentIfKnown(soft, max);
    const hardPct = this.values.validQuotaPercent(pool.quota?.pct?.hard) ?? this.values.capacityUsedPercentIfKnown(hard, max);
    const hasThreshold = hard !== undefined || hardPct !== undefined || soft !== undefined || softPct !== undefined;
    const missingPercentage = usedPct === undefined &&
      ((hard === undefined && hardPct !== undefined) || (soft === undefined && softPct !== undefined));

    if (used !== undefined && ((hard !== undefined && used >= hard) || (hardPct !== undefined && usedPct !== undefined && usedPct >= hardPct))) {
      return { status: "error", evaluated: true, used, usedPct, soft, hard, softPct, hardPct };
    }
    if (used !== undefined && ((soft !== undefined && used >= soft) || (softPct !== undefined && usedPct !== undefined && usedPct >= softPct))) {
      return { status: "warning", evaluated: true, used, usedPct, soft, hard, softPct, hardPct };
    }
    const evaluated = used !== undefined && hasThreshold && !missingPercentage;
    return { status: evaluated ? "ok" : "unknown", evaluated, used, usedPct, soft, hard, softPct, hardPct };
  }

  public poolQuotaDetail(quota: PoolQuotaHealth): string {
    if (!quota.evaluated) {
      if (quota.used === undefined) return "capacity usage not reported by API";
      return quota.softPct !== undefined || quota.hardPct !== undefined
        ? "capacity percentage unavailable from API"
        : "quota threshold not reported by API";
    }
    const used = quota.usedPct === undefined ? this.values.formatCapacity(quota.used!) : `${quota.usedPct}% used`;
    const thresholdDetail = (label: string, bytes?: number, percent?: number): string | undefined => {
      if (percent !== undefined && quota.usedPct !== undefined) return `${label} ${percent}%`;
      if (bytes !== undefined) return `${label} ${this.values.formatCapacity(bytes)}`;
      if (percent !== undefined) return `${label} ${percent}% (not evaluated: capacity percentage unavailable)`;
      return undefined;
    };
    const thresholds = [
      thresholdDetail("soft", quota.soft, quota.softPct),
      thresholdDetail("hard", quota.hard, quota.hardPct),
    ].filter((value): value is string => value !== undefined);
    return [used, ...thresholds].join(" • ");
  }

  // Vendor status is authoritative; active array work raises a warning.
  public raidHealth(raid: CyraidArray): { status: string; detail: string } {
    const cyr = raid.cyraidArray || {};
    const diskHealth = this.values.storageDiskHealth(raid);
    const arrayStatusLabel = this.values.reportedString(cyr.status);
    const arrayStatus = this.values.physicalStatusFromLabels(arrayStatusLabel);
    const statesLabel = this.values.raidStateLabel(raid);
    const percent = this.values.raidActionProgressPercent(raid);
    const actionRunning = percent !== undefined && percent > 0 && percent < 100;
    const knownStatuses = [diskHealth.status, arrayStatus, actionRunning ? "warning" : "unknown"].filter(status =>
      this.values.isKnownHealthStatus(status)
    );
    const status = knownStatuses.length > 0 ? this.values.worstStatus(knownStatuses) : "unknown";
    const detail = [
      this.values.raidStatusLabel(raid),
      statesLabel,
      actionRunning ? `action ${percent}%` : null,
      this.values.capacityPercentLabel(raid.capacity),
    ]
      .filter(Boolean)
      .join(" • ");

    return { status, detail };
  }
}
