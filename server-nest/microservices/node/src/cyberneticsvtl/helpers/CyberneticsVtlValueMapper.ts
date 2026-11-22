import {
  ApiRecord,
  CapacityData,
  CyberneticsVtlRawData,
  CyraidArray,
  OptionalEndpointFailure,
  ReplicationTarget,
  StorageDisk,
  UnitIdentifiers,
  VirtualLibrary,
  VirtualTape,
  VirtualTapeDrive,
} from "../CyberneticsVtlTypes";

export class CyberneticsVtlValueMapper {
  constructor(private readonly rawData: CyberneticsVtlRawData) {}

  public isObjectRecord(value: unknown): value is ApiRecord {
    return Boolean(value && typeof value === "object" && !Array.isArray(value));
  }

  public asArray<T>(value: T | T[] | null | undefined): T[] {
    if (!value) {
      return [];
    }
    return Array.isArray(value) ? value : [value];
  }

  public formatStatus(status: unknown): string {
    if (!status) {
      return "unknown";
    }
    if (typeof status === "string") {
      return status;
    }
    if (!this.isObjectRecord(status)) {
      return "unknown";
    }
    for (const candidate of [status.formatted, status.status, status.raw]) {
      if (typeof candidate === "string" || typeof candidate === "number") {
        return String(candidate);
      }
    }
    return "unknown";
  }

  public formatOptionalStatus(status: unknown): string | undefined {
    if (status === undefined || status === null || status === "") return undefined;
    const formatted = this.formatStatus(status);
    return formatted === "unknown" ? undefined : formatted;
  }

  public normalizeStatus(status: string): string {
    const normalized = String(status || "")
      .trim()
      .toLowerCase();
    if (["online", "ok", "ready", "active", "running", "optimal", "healthy", "normal"].includes(normalized)) {
      return "ok";
    }
    if (["warning", "degraded", "stalled"].includes(normalized)) {
      return "warning";
    }
    if (["offline", "failed", "error", "critical", "disconnected", "down"].includes(normalized)) {
      return "error";
    }
    return "unknown";
  }

  // Map the documented unit state enum; transitional states are warnings.
  public applianceHealthStatus(fallbackStatus: unknown): string {
    const state = this.rawData.unitStatus?.state;
    const label = this.formatOptionalStatus(state) ?? (typeof fallbackStatus === "string" ? fallbackStatus : undefined);
    const normalizedLabel = String(label || "")
      .trim()
      .toLowerCase();
    const directStatus = this.normalizeStatus(normalizedLabel);
    if (this.isKnownHealthStatus(directStatus)) {
      return directStatus;
    }
    if (normalizedLabel === "offline codeload error") {
      return "error";
    }
    if (
      [
        "boot",
        "startup",
        "online exit",
        "offline restart",
        "offline shutdown",
        "offline reboot",
        "offline menu",
        "offline codeload",
        "offline codeload unpack",
        "offline codeload installing",
        "offline codeload done",
        "offline config upload",
      ].includes(normalizedLabel)
    ) {
      return "warning";
    }

    switch (this.toOptionalNumber(this.isObjectRecord(state) ? state.raw : undefined)) {
      case -1:
        return "unknown";
      case 2:
        return "ok";
      case 12:
        return "error";
      case 0:
      case 1:
      case 3:
      case 4:
      case 5:
      case 6:
      case 7:
      case 8:
      case 9:
      case 10:
      case 11:
      case 13:
        return "warning";
      default:
        return "unknown";
    }
  }

  public physicalStatusFromLabels(...labels: Array<string | undefined>): string {
    const statuses = labels
      .map(label => {
        const normalized = this.normalizeStatus(label || "");
        if (this.isKnownHealthStatus(normalized)) return normalized;

        const text = String(label || "")
          .trim()
          .toLowerCase();
        if (!text) return "unknown";
        if (/\b(?:offline|not ready|error|fail(?:ed|ure)?|down|problem|unavailable|disconnected)\b/.test(text)) return "error";
        if (/\b(?:warning|degraded|stalled)\b/.test(text)) return "warning";
        if (/\b(?:online|ready|ok|normal|active|idle|mounted|available)\b/.test(text) || /\bin slot\b/.test(text)) return "ok";
        return "unknown";
      })
      .filter(status => this.isKnownHealthStatus(status));
    return statuses.length > 0 ? this.worstStatus(statuses) : "unknown";
  }

  public reportedString(value: unknown): string | undefined {
    if (typeof value !== "string") return undefined;
    const text = value.trim();
    return text || undefined;
  }

  /** Keep an explicit API null distinct from an omitted property. */
  public optionalPropertyNumber(record: unknown, property: string): number | null | undefined {
    if (!this.isObjectRecord(record) || !Object.prototype.hasOwnProperty.call(record, property)) return undefined;
    return this.toOptionalNumber(record[property]) ?? null;
  }

  public diskStatusLabel(disk: StorageDisk): string | undefined {
    return this.reportedString(disk?.status?.ready);
  }

  public raidStatusLabel(raid: CyraidArray): string | undefined {
    return this.reportedString(raid?.cyraidArray?.status) || this.diskStatusLabel(raid);
  }

  public hasCanonicalDiskStatus(disk: StorageDisk): boolean {
    return (
      this.diskStatusLabel(disk) !== undefined ||
      this.asArray(disk?.status?.cyraid).some(value => this.reportedString(value) !== undefined) ||
      this.optionalBoolean(disk?.flags?.responding) !== undefined ||
      this.optionalBoolean(disk?.flags?.cyraid?.arrayDegraded) !== undefined ||
      this.reportedString(disk?.cyraidArray?.status) !== undefined
    );
  }

  public storageDiskHealth(disk: StorageDisk): { status: string; detail: string } {
    const ready = this.diskStatusLabel(disk);
    const cyraidLabels = this.asArray(disk?.status?.cyraid)
      .map(value => this.reportedString(value))
      .filter((value): value is string => value !== undefined);
    const responding = this.optionalBoolean(disk?.flags?.responding);
    const arrayDegraded = this.optionalBoolean(disk?.flags?.cyraid?.arrayDegraded);
    const actionRunning = this.optionalBoolean(disk?.flags?.cyraid?.actionRunning);
    const labelStatus = this.physicalStatusFromLabels(ready, ...cyraidLabels);

    let status = "unknown";
    if (responding === false || labelStatus === "error") {
      status = "error";
    } else if (arrayDegraded === true || actionRunning === true) {
      status = "warning";
    } else if (labelStatus !== "unknown") {
      status = labelStatus;
    } else if (responding === true) {
      status = "ok";
    }

    const detail = [
      ready,
      ...cyraidLabels,
      responding === undefined ? undefined : `responding ${responding ? "yes" : "no"}`,
      arrayDegraded === true ? "array degraded" : undefined,
      actionRunning === true ? "array action running" : undefined,
    ]
      .filter(Boolean)
      .join(" • ");
    return { status, detail: detail || "status not reported by API" };
  }

  public isKnownHealthStatus(status: string): boolean {
    return status === "ok" || status === "warning" || status === "error";
  }

  public worstStatus(statuses: string[]): string {
    if (statuses.includes("error") || statuses.includes("critical")) {
      return "error";
    }
    if (statuses.includes("warning")) {
      return "warning";
    }
    if (statuses.includes("unknown")) {
      return "unknown";
    }
    return "ok";
  }

  public driveStatus(_drive: VirtualTapeDrive): string {
    return "Unknown";
  }

  public driveHealthDetail(drive: VirtualTapeDrive): string {
    const base = `${drive.emulation || "Virtual Tape Drive"} - ${this.driveOperationLabel(drive)}`;
    const assignment =
      drive.assigned === true ? "assigned to host" : drive.assigned === false ? "not assigned to host" : "host assignment unknown";
    return `${base} • health not reported by API (${assignment})`;
  }

  public virtualTapeStatus(tape: VirtualTape): string {
    const attention = tape?.flags?.attention;
    if (attention && Object.values(attention).some(value => value === true)) return "Warning";
    if (tape?.flags?.readable === true) return "Online";
    if (tape?.flags?.readable === false) return "Not readable";
    return "Unknown";
  }

  public driveHasCartridge(drive: VirtualTapeDrive): boolean | undefined {
    const tapeId = this.toOptionalNumber(drive.mountedTapeId);
    const physicalMounted = this.optionalBoolean(drive.ptMounted);
    if ((tapeId !== undefined && tapeId >= 0) || physicalMounted === true) return true;
    return tapeId !== undefined && physicalMounted === false ? false : undefined;
  }

  // API speed is bits/s; XorMon tape metrics use bytes/s.
  public speedBytes(stats: { speed?: { bps?: number | null } | null } | undefined): number | undefined {
    const speed = stats?.speed;
    const bps = this.nonNegativeNumber(speed?.bps);
    return bps === undefined ? undefined : bps / 8;
  }

  public optionalCompressionRatio(tape: VirtualTape): number | undefined {
    return this.toOptionalNumber(tape?.encoding?.compression?.ratio);
  }

  public driveOperationLabel(drive: VirtualTapeDrive): string {
    const readBps = this.speedBytes(drive.stats?.read);
    const writeBps = this.speedBytes(drive.stats?.write);
    if (writeBps !== undefined && writeBps > 0) {
      return "writing";
    }
    if (readBps === undefined || writeBps === undefined) return "unknown";
    if (readBps > 0) {
      return "reading";
    }
    const loaded = this.driveHasCartridge(drive);
    return loaded === undefined ? "unknown" : loaded ? "loaded" : "empty";
  }

  public driveOperationCode(drive: VirtualTapeDrive): number {
    const operation = this.driveOperationLabel(drive);
    const map: Record<string, number> = {
      unknown: 0,
      empty: 1,
      loaded: 2,
      reading: 3,
      writing: 4,
    };
    return map[operation] ?? 0;
  }

  public optionalEndpointLabel(endpoint: string): string {
    return CyberneticsVtlValueMapper.optionalEndpointLabel(endpoint);
  }

  private static optionalEndpointLabel(endpoint: string): string {
    const labels: Record<string, string> = {
      "/devices/virtual/tape/drives": "Virtual Tape Drives",
      "/devices/virtual/tape/drives/{id}": "Virtual Tape Drive Details",
      "/devices/virtual/libraries/{id}": "Virtual Library Details",
      "/devices/virtual/tapes": "Virtual Tapes",
      "/devices/virtual/pools": "Virtual Tape Pools",
      "/devices/physical/storage": "Physical Disk Storage",
      "/devices/physical/storage/{id}": "Physical Disk Details",
      "/devices/physical/raids": "CYRAID Arrays",
      "/devices/physical/raids/{id}": "CYRAID Details",
      "/devices/physical/libraries": "Physical Tape Libraries",
      "/devices/physical/libraries/{id}": "Physical Tape Library Details",
      "/devices/physical/tape/drives": "Physical Tape Drives",
      "/devices/physical/tape/drives/{id}": "Physical Tape Drive Details",
      "/devices/physical/tapes": "Physical Tapes",
      "/devices/physical/tapes/{id}": "Physical Tape Details",
      "/settings/replication": "Replication",
      "/devices/virtual/tapes/quota": "Virtual Tape Capacity Quota",
      "/unit/status": "Unit Status",
      "/unit/identifiers": "Unit Identifiers",
      "/unit/firmware/version": "Firmware Version",
      "/devices/virtual/status": "Virtual Device Status",
      "/unit/license": "Licensing",
      "/unit/lockdown/status": "Lockdown",
    };
    return labels[endpoint] || endpoint;
  }

  optionalEndpointFailureSummary(failure: OptionalEndpointFailure): string {
    return CyberneticsVtlValueMapper.optionalEndpointFailureSummary(failure);
  }

  static optionalEndpointFailureSummary(failure: OptionalEndpointFailure): string {
    const status = failure.statusCode === undefined ? "request failed" : `HTTP ${failure.statusCode}`;
    return `${CyberneticsVtlValueMapper.optionalEndpointLabel(failure.endpoint)} (${status}: ${failure.detail})`;
  }

  public healthLocation(fallback: string, ...candidates: unknown[]): string {
    for (const candidate of candidates) {
      if (typeof candidate === "string" && candidate.trim()) {
        return candidate.trim();
      }
      if (typeof candidate === "number" && Number.isFinite(candidate)) {
        return String(candidate);
      }
    }
    return fallback;
  }

  public replicationStateLabel(remote: ReplicationTarget): string {
    return typeof remote?.state === "string" && remote.state.trim() ? remote.state : "Unknown";
  }

  public replicationHealthStatus(remote: ReplicationTarget): string {
    switch (this.replicationStateLabel(remote).toLowerCase()) {
      case "idle":
      case "replicating":
        return "ok";
      case "offline":
        return "error";
      default:
        return "unknown";
    }
  }

  public physicalTapeDriveTransferBytes(transferKbs: unknown): number | undefined {
    const value = this.nonNegativeNumber(transferKbs);
    return value === undefined ? undefined : value * 1000;
  }

  public optionalBoolean(value: unknown): boolean | undefined {
    return typeof value === "boolean" ? value : undefined;
  }

  public smartTemperature(disk: StorageDisk): number | undefined {
    return this.toOptionalNumber(disk?.smart_info?.temperature?.current);
  }

  public capacityPercentLabel(capacity: CapacityData | undefined): string | undefined {
    const reported = this.toOptionalNumber(capacity?.pctUsed);
    if (reported !== undefined) return `${reported}% used`;

    const used = this.toOptionalNumber(capacity?.used);
    const total = this.toOptionalNumber(capacity?.max);
    if (used === undefined || total === undefined || total <= 0) return undefined;
    return `${this.capacityUsedPercent(used, total)}% used`;
  }

  public formatCapacity(bytes: number): string {
    const units = ["B", "KiB", "MiB", "GiB", "TiB", "PiB"];
    let value = bytes;
    let index = 0;
    while (Math.abs(value) >= 1024 && index < units.length - 1) {
      value /= 1024;
      index += 1;
    }
    const decimals = Math.abs(value) >= 100 || index === 0 ? 0 : 2;
    return `${value.toFixed(decimals)} ${units[index]}`;
  }

  public raidActionProgressPercent(raid: CyraidArray): number | undefined {
    const value = this.nonNegativeNumber(raid?.cyraidArray?.action?.progress?.percent);
    return value !== undefined && value <= 100 ? value : undefined;
  }

  public raidActionLabel(raid: CyraidArray): string | undefined {
    const label = this.formatOptionalStatus(raid?.cyraidArray?.action?.type);
    return label && !/^none$/i.test(label) ? label : undefined;
  }

  public raidStateLabel(raid: CyraidArray): string | undefined {
    const states = raid?.cyraidArray?.states;
    if (!states || typeof states !== "object") return undefined;
    const online = this.toOptionalNumber(states.online);
    const complete = this.toOptionalNumber(states.complete);
    if (online === undefined && complete === undefined) return undefined;
    return `online ${online ?? "unknown"}, complete ${complete ?? "unknown"}`;
  }

  public nonNegativeNumber(value: unknown): number | undefined {
    const number = this.toOptionalNumber(value);
    return number === undefined || number < 0 ? undefined : number;
  }

  public validQuotaPercent(value: unknown): number | undefined {
    const percent = this.nonNegativeNumber(value);
    return percent === undefined || percent > 100 ? undefined : percent;
  }

  public hasLibraryDriveInfo(library: VirtualLibrary): boolean {
    const info = library?.drives?.info;
    const count = this.nonNegativeNumber(library?.drives?.qty);
    return (
      Array.isArray(info) &&
      (count === undefined || count === info.length) &&
      info.every(
        drive =>
          drive != null &&
          typeof drive === "object" &&
          (drive.idx != null || drive.id != null || this.reportedString(drive.serialNumber) !== undefined)
      )
    );
  }

  public safeId(value: unknown): string {
    return String(value ?? "unknown").replace(/[^A-Za-z0-9_.:-]/g, "_");
  }

  public toNumber(value: unknown, fallback = 0): number {
    return this.toOptionalNumber(value) ?? fallback;
  }

  toOptionalNumber(value: unknown): number | undefined {
    return CyberneticsVtlValueMapper.toOptionalNumber(value);
  }

  static toOptionalNumber(value: unknown): number | undefined {
    if ((typeof value !== "number" && typeof value !== "string") || (typeof value === "string" && value.trim() === "")) {
      return undefined;
    }
    const numberValue = Number(value);
    return Number.isFinite(numberValue) ? numberValue : undefined;
  }

  static matchesQuotaEui(eui: string, value: unknown): boolean {
    if (!/^\d+$/.test(eui)) return false;
    if (value == null) return true;
    if (typeof value === "string") return value === eui;
    if (typeof value !== "number" || !Number.isInteger(value) || value < 0) return false;
    // JSON int64 values can be rounded; the object key remains exact.
    return !Number.isSafeInteger(value) || String(value) === eui;
  }

  static unitEuiDecimal(identifiers: UnitIdentifiers): string | undefined {
    const raw = identifiers?.eui?.raw;
    if (Number.isSafeInteger(raw) && raw >= 0) return String(raw);
    const full = identifiers?.eui?.full;
    const match = typeof full === "string" ? full.trim().match(/^eui\.([a-f0-9]{16})$/i) : undefined;
    return match ? BigInt(`0x${match[1]}`).toString() : undefined;
  }

  public capacityUsedPercent(used: number, total: number, precision = 2): number {
    if (total <= 0) return 0;
    const factor = 10 ** precision;
    return Math.round((used / total) * 100 * factor) / factor;
  }

  public capacityUsedPercentIfKnown(used: number | undefined, total: number | undefined): number | undefined {
    if (used === undefined || total === undefined || used < 0 || total < 0) {
      return undefined;
    }
    if (total === 0) {
      return used === 0 ? 0 : undefined;
    }
    return this.capacityUsedPercent(used, total);
  }

  public sum(values: number[]): number {
    return values.reduce((acc, value) => acc + this.toNumber(value), 0);
  }

  public sumIfComplete(values: Array<number | undefined>): number | undefined {
    if (values.some(value => value === undefined)) {
      return undefined;
    }
    return values.reduce((acc, value) => acc + (value ?? 0), 0);
  }

  public detectMediaType(tape: VirtualTape): string {
    const volumeTag = String(tape.volumeTag || "");
    const suffix = volumeTag.match(/L\d+$/);
    return suffix ? suffix[0] : "Virtual Tape";
  }
}
