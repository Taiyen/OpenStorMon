import { ServiceClient } from "../../ts-modules/ServiceClient";
import { ServiceLogger } from "../../ts-modules/ServiceLogger";
import { CyberneticsVtlRawData, VirtualTapeDrive } from "../CyberneticsVtlTypes";
import { CyberneticsVtlValueMapper } from "./CyberneticsVtlValueMapper";

interface CounterSnapshot {
  timestamp: number;
  values: Record<string, Record<string, number>>;
  sampleTimestamps?: Record<string, Record<string, number>>;
}

interface SavedData {
  physicalStorageCounters?: CounterSnapshot;
  virtualDriveIdentities?: Record<string, string>;
  inventoryIdentities?: Record<string, string>;
  [key: string]: unknown;
}

export class CyberneticsVtlCounterState {
  private previous: CounterSnapshot | null = null;
  private current: CounterSnapshot = { timestamp: 0, values: {} };
  private savedData: SavedData = {};
  private stateAvailable = false;

  constructor(
    private readonly serviceClient: ServiceClient,
    private readonly logger: ServiceLogger
  ) {}

  async load(): Promise<void> {
    this.current = { timestamp: Math.floor(Date.now() / 1000), values: {} };
    this.previous = null;
    this.savedData = {};
    this.stateAvailable = false;

    try {
      const saved = (await this.serviceClient.getData()) as SavedData;
      if (saved === undefined || (this.isRecord(saved) && Number(saved.statusCode) === 404)) {
        this.stateAvailable = true;
        return;
      }
      if (this.isFailedResponse(saved)) {
        this.logger.debug(`Physical storage counter baseline unavailable: ${this.responseDetail(saved)}`, 1);
        return;
      }
      if (!this.isRecord(saved)) return;
      this.savedData = saved;
      this.stateAvailable = true;
      if (this.isSnapshot(saved.physicalStorageCounters)) {
        this.previous = saved.physicalStorageCounters;
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.debug(`Physical storage counter baseline unavailable: ${message}`, 1);
    }
  }

  async assignDriveIdentities(drives: VirtualTapeDrive[]): Promise<void> {
    if (drives.length === 0) return;
    if (!this.stateAvailable) throw new Error("VTL identity state unavailable; refusing to change drive identities");
    const stored = this.savedData.virtualDriveIdentities;
    if (stored !== undefined && (!this.isRecord(stored) || Object.values(stored).some(key => typeof key !== "string" || !key.trim()))) {
      throw new Error("Invalid VTL identity state; refusing to change drive identities");
    }
    const identities: Record<string, string> = Object.create(null);
    if (this.isRecord(stored)) {
      for (const [alias, key] of Object.entries(stored)) {
        if (typeof key === "string" && key.trim()) identities[alias] = key;
      }
    }
    let changed = false;
    for (const drive of drives) {
      const serial = String(drive.serialNumber ?? "")
        .trim()
        .toUpperCase();
      const aliases = [serial ? `serial:${serial}` : undefined, drive.uuid ? `uuid:${drive.uuid}` : undefined].filter(
        (alias): alias is string => Boolean(alias)
      );
      const known = aliases.map(alias => identities[alias]).filter(Boolean);
      if (new Set(known).size > 1) throw new Error("Conflicting VTL drive identities");
      const key = known[0] || String(drive.uuid || (drive.id ?? ""));
      if (!key) throw new Error("Virtual drive has no stable identity");
      drive.itemKey = key;
      for (const alias of aliases) {
        if (identities[alias] !== key) {
          identities[alias] = key;
          changed = true;
        }
      }
    }
    if (!changed) return;
    // Persist identity before publishing metrics under that key.
    const saved = { ...this.savedData, virtualDriveIdentities: identities };
    const response = await this.serviceClient.saveData(saved);
    if (!this.isSuccessfulResponse(response)) throw new Error(`VTL identity save failed: ${this.responseDetail(response)}`);
    this.savedData = saved;
  }

  async assignInventoryIdentities(rawData: CyberneticsVtlRawData, kind?: "pool" | "physicalLibrary" | "physicalDrive"): Promise<void> {
    const groups = [
      { kind: "pool", items: rawData.pools, key: (item: CyberneticsVtlRawData["pools"][number]) => item.uuid || (item.id ?? item.name) },
      {
        kind: "physicalLibrary",
        items: rawData.physicalLibraries,
        key: (item: CyberneticsVtlRawData["physicalLibraries"][number]) => this.inventorySerial(item.serialNumber) || item.id,
      },
      {
        kind: "physicalDrive",
        items: rawData.physicalDrives,
        key: (item: CyberneticsVtlRawData["physicalDrives"][number]) => this.inventorySerial(item.serialNumber) || item.id,
      },
    ].filter(group => kind === undefined || group.kind === kind);
    if (groups.every(group => group.items.length === 0)) return;
    if (!this.stateAvailable) throw new Error("VTL identity state unavailable; refusing to change inventory identities");
    const stored = this.savedData.inventoryIdentities;
    if (stored !== undefined && (!this.isRecord(stored) || Object.entries(stored).some(([alias, key]) =>
      (kind === undefined || alias.startsWith(`${kind}:`)) && (typeof key !== "string" || !key.trim())))) {
      throw new Error("Invalid VTL inventory identity state");
    }
    const identities: Record<string, string> = Object.assign(Object.create(null), stored || {});
    const values = new CyberneticsVtlValueMapper(rawData);
    let changed = false;
    for (const group of groups) {
      const stablePrefixes = [`${group.kind}:uuid:`, `${group.kind}:serial:`];
      const aliasesByKey = new Map<string, Set<string>>();
      const reservedKeys = new Set<string>();
      for (const [alias, key] of Object.entries(identities)) {
        if (!alias.startsWith(`${group.kind}:`)) continue;
        reservedKeys.add(values.safeId(key));
        if (!stablePrefixes.some(prefix => alias.startsWith(prefix))) continue;
        if (alias.startsWith(`${group.kind}:serial:`) && !this.inventorySerial(alias.slice(`${group.kind}:serial:`.length))) continue;
        const aliases = aliasesByKey.get(key) || new Set<string>();
        aliases.add(alias);
        aliasesByKey.set(key, aliases);
      }
      const usedKeys = new Set<string>();
      for (const item of group.items) {
        const idAlias = item.id != null ? `${group.kind}:id:${item.id}` : undefined;
        const serial = "serialNumber" in item ? this.inventorySerial(item.serialNumber) : undefined;
        const aliases = [
          idAlias,
          "uuid" in item && item.uuid ? `${group.kind}:uuid:${item.uuid}` : undefined,
          serial ? `${group.kind}:serial:${serial}` : undefined,
        ].filter((alias): alias is string => Boolean(alias));
        const stableAliases = aliases.filter(alias => alias !== idAlias);
        const known = stableAliases.map(alias => identities[alias]).filter(key => key && (group.kind === "pool" || this.inventorySerial(key)));
        if (new Set(known).size > 1) throw new Error(`Conflicting VTL ${group.kind} identities`);
        const storedIdKey = idAlias ? identities[idAlias] : undefined;
        const idKey = group.kind === "pool" || this.inventorySerial(storedIdKey) ? storedIdKey : undefined;
        const idOwners = idKey ? aliasesByKey.get(idKey) : undefined;
        // API IDs may be reused; keep their key only when the stable identity still matches.
        const reusedId = stableAliases.length > 0 && idOwners && !stableAliases.some(alias => idOwners.has(alias));
        const preservedKey = known[0] || (!reusedId && idKey);
        let key = preservedKey || String(group.key(item) ?? "");
        if (!preservedKey && reservedKeys.has(values.safeId(key))) {
          key = stableAliases[0] || idAlias || key;
          if (reservedKeys.has(values.safeId(key))) throw new Error(`Conflicting VTL ${group.kind} identities`);
        }
        if (!key || aliases.length === 0) throw new Error(`VTL ${group.kind} has no stable identity`);
        const normalizedKey = values.safeId(key);
        if (usedKeys.has(normalizedKey)) throw new Error(`Duplicate VTL ${group.kind} identity`);
        usedKeys.add(normalizedKey);
        reservedKeys.add(normalizedKey);
        item.itemKey = key;
        for (const alias of aliases) {
          if (identities[alias] !== key) {
            identities[alias] = key;
            changed = true;
          }
        }
        const keyAliases = aliasesByKey.get(key) || new Set<string>();
        stableAliases.forEach(alias => keyAliases.add(alias));
        aliasesByKey.set(key, keyAliases);
      }
    }
    if (!changed) return;
    const saved = { ...this.savedData, inventoryIdentities: identities };
    const response = await this.serviceClient.saveData(saved);
    if (!this.isSuccessfulResponse(response)) throw new Error(`VTL identity save failed: ${this.responseDetail(response)}`);
    this.savedData = saved;
  }

  private inventorySerial(value: unknown): string | undefined {
    const serial = String(value ?? "").trim();
    return serial && !/^(?:unknown|n\/a|none|null)$/i.test(serial) ? serial : undefined;
  }

  rate(itemId: string, metric: string, value: unknown, sampledAt?: number): number | undefined {
    if (!this.stateAvailable) return undefined;
    const sampleTimestamp = sampledAt ?? Date.now() / 1000;
    const currentValue = this.toOptionalNumber(value);
    if (
      currentValue === undefined ||
      currentValue < 0 ||
      !Number.isFinite(sampleTimestamp) ||
      sampleTimestamp <= 0 ||
      sampleTimestamp > Date.now() / 1000
    )
      return undefined;

    if (!this.current.values[itemId]) this.current.values[itemId] = {};
    this.current.values[itemId][metric] = currentValue;
    this.current.sampleTimestamps ||= {};
    this.current.sampleTimestamps[itemId] ||= {};
    this.current.sampleTimestamps[itemId][metric] = sampleTimestamp;
    this.current.timestamp = Math.max(this.current.timestamp, sampleTimestamp);

    const previousValue = this.previous?.values?.[itemId]?.[metric];
    // A legacy poll-start timestamp is not a counter read time; reseed that baseline.
    const previousTimestamp =
      this.previous?.sampleTimestamps?.[itemId]?.[metric] ?? (sampledAt === undefined ? this.previous?.timestamp : undefined);
    const elapsedSeconds = previousTimestamp === undefined ? 0 : sampleTimestamp - previousTimestamp;
    if (
      !Number.isFinite(previousValue) ||
      previousValue < 0 ||
      !Number.isFinite(elapsedSeconds) ||
      elapsedSeconds <= 0 ||
      elapsedSeconds > 15 * 60 ||
      currentValue < previousValue
    ) {
      return undefined;
    }
    return (currentValue - previousValue) / elapsedSeconds;
  }

  async save(): Promise<void> {
    if (!this.stateAvailable) return;
    if (Object.keys(this.current.values).length === 0 && Object.keys(this.previous?.values || {}).length === 0) return;
    // An empty poll invalidates the old baseline too.
    const response = await this.serviceClient.saveData({
      ...this.savedData,
      physicalStorageCounters: this.current,
    });
    if (!this.isSuccessfulResponse(response)) {
      throw new Error(`Physical storage counter baseline save failed: ${this.responseDetail(response)}`);
    }
  }

  private isSnapshot(value: unknown): value is CounterSnapshot {
    if (!this.isRecord(value) || !Number.isFinite(Number(value.timestamp))) return false;
    return this.isRecord(value.values);
  }

  private isSuccessfulResponse(response: unknown): boolean {
    if (!this.isRecord(response)) return false;
    const statusCode = this.toOptionalNumber(response.statusCode);
    return statusCode !== undefined && statusCode >= 200 && statusCode < 300;
  }

  private isFailedResponse(response: unknown): boolean {
    if (!this.isRecord(response)) return false;
    const statusCode = this.toOptionalNumber(response.statusCode);
    return statusCode !== undefined && !this.isSuccessfulResponse(response);
  }

  private responseDetail(response: unknown): string {
    if (!this.isRecord(response)) return "no response status";
    const statusCode = this.toOptionalNumber(response.statusCode);
    const message = response.message || response.error;
    if (statusCode !== undefined && message) return `HTTP ${statusCode}: ${message}`;
    if (statusCode !== undefined) return `HTTP ${statusCode}`;
    return message ? String(message) : "no response status";
  }

  private isRecord(value: unknown): value is Record<string, unknown> {
    return Boolean(value && typeof value === "object" && !Array.isArray(value));
  }

  private toOptionalNumber(value: unknown): number | undefined {
    if ((typeof value !== "number" && typeof value !== "string") || (typeof value === "string" && value.trim() === "")) return undefined;
    const numberValue = Number(value);
    return Number.isFinite(numberValue) ? numberValue : undefined;
  }
}
