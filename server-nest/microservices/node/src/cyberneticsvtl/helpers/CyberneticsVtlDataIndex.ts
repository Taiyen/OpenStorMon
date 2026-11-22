import { CyberneticsVtlValueMapper } from "./CyberneticsVtlValueMapper";
import {
  ApiId,
  CyberneticsVtlConfig,
  CyberneticsVtlRawData,
  CyraidArray,
  OptionalEndpointFailure,
  PhysicalLibrary,
  PhysicalTape,
  PhysicalTapeDrive,
  ReplicationTarget,
  StorageDisk,
  TapePool,
  VirtualLibrary,
  VirtualTape,
  VirtualTapeDrive,
} from "../CyberneticsVtlTypes";

export class CyberneticsVtlDataIndex {
  constructor(
    private readonly rawData: CyberneticsVtlRawData,
    private readonly config: CyberneticsVtlConfig,
    private readonly values = new CyberneticsVtlValueMapper(rawData)
  ) {}

  private readonly physicalLibrariesById = this.indexById(this.rawData.physicalLibraries);
  private readonly physicalDrivesById = this.indexById(this.rawData.physicalDrives);
  private readonly physicalTapesById = this.indexById(this.rawData.physicalTapes);
  private readonly virtualLibrariesById = this.indexById(this.rawData.libraries);
  private readonly virtualDrivesByApiId = this.indexBy(this.rawData.drives, drive => drive.apiId ?? drive.id);
  private readonly virtualTapesById = this.indexById(this.rawData.tapes);
  private readonly raidsById = this.indexById(this.rawData.raids);
  private readonly physicalDrivesByIndex = this.indexBy(this.rawData.physicalDrives, drive =>
    drive?.idx === undefined || drive?.idx === null ? undefined : this.values.toNumber(drive.idx, -1)
  );
  private readonly mountedVirtualDrivesByTapeId = this.groupBy(this.rawData.drives, drive => drive?.mountedTapeId);
  private readonly raidMemberCounts = this.countBy(this.rawData.storageDisks, disk => disk?.raid?.id);

  private indexById<T extends { id?: ApiId }>(items: T[]): Map<string, T> {
    return this.indexBy(items, item => item?.id);
  }

  private indexBy<T>(items: T[], keyFor: (item: T) => unknown): Map<string, T> {
    const index = new Map<string, T>();
    for (const item of items) {
      const key = keyFor(item);
      if (key !== undefined && key !== null && !index.has(String(key))) {
        index.set(String(key), item);
      }
    }
    return index;
  }

  private groupBy<T>(items: T[], keyFor: (item: T) => unknown): Map<string, T[]> {
    const groups = new Map<string, T[]>();
    for (const item of items) {
      const key = keyFor(item);
      if (key === undefined || key === null) continue;
      const normalizedKey = String(key);
      const group = groups.get(normalizedKey) || [];
      group.push(item);
      groups.set(normalizedKey, group);
    }
    return groups;
  }

  private countBy<T>(items: T[], keyFor: (item: T) => unknown): Map<string, number> {
    const counts = new Map<string, number>();
    for (const item of items) {
      const key = keyFor(item);
      if (key === undefined || key === null) continue;
      const normalizedKey = String(key);
      counts.set(normalizedKey, (counts.get(normalizedKey) || 0) + 1);
    }
    return counts;
  }

  public optionalEndpointFailures(): OptionalEndpointFailure[] {
    return Array.isArray(this.rawData.optionalEndpointFailures) ? this.rawData.optionalEndpointFailures : [];
  }

  public endpointsAvailable(...endpoints: string[]): boolean {
    return !this.optionalEndpointFailures().some(failure => endpoints.some(endpoint => failure.endpoint === endpoint));
  }

  public relationshipKnown(index: unknown, target: unknown, ...endpoints: string[]): boolean {
    const value = this.values.toOptionalNumber(index);
    return (value !== undefined && value < 0) || (target !== undefined && this.endpointsAvailable(...endpoints));
  }

  public relationshipValue<T>(value: T | undefined, known: boolean): T | null | undefined {
    return value ?? (known ? null : undefined);
  }

  public hasCompleteVirtualDriveMounts(): boolean {
    const libraryCount = this.values.toOptionalNumber(this.rawData.virtualStatus?.counts?.drives?.library);
    const standaloneCount = this.values.toOptionalNumber(this.rawData.virtualStatus?.counts?.drives?.standalone);
    return (
      this.endpointsAvailable("/devices/virtual/tape/drives", "/devices/virtual/libraries") &&
      this.hasCompleteVirtualLibraryDriveMembership() &&
      (libraryCount === undefined || libraryCount === this.rawData.drives.filter(drive => drive.source === "library").length) &&
      (standaloneCount === undefined || standaloneCount === this.rawData.drives.filter(drive => drive.source === "standalone").length) &&
      this.rawData.drives.every(drive => this.values.toOptionalNumber(drive.mountedTapeId) !== undefined)
    );
  }

  public isVirtualDriveInventoryAvailable(): boolean {
    return !this.optionalEndpointFailures().some(failure => failure.endpoint === "/devices/virtual/tape/drives");
  }

  public isVirtualTapeInventoryAvailable(): boolean {
    return !this.optionalEndpointFailures().some(failure => failure.endpoint === "/devices/virtual/tapes");
  }

  public reportedVirtualTapeCount(): number | undefined {
    const total = this.values.nonNegativeNumber(this.rawData.capacityTotals.qty);
    if (total !== undefined && Number.isInteger(total)) return total;
    return this.isVirtualTapeInventoryAvailable() ? this.rawData.tapes.length : undefined;
  }

  public reportedVirtualDriveCount(): number | undefined {
    const libraryDrives = this.values.toOptionalNumber(this.rawData.virtualStatus?.counts?.drives?.library);
    const standaloneDrives = this.values.toOptionalNumber(this.rawData.virtualStatus?.counts?.drives?.standalone);
    if (libraryDrives !== undefined && standaloneDrives !== undefined) {
      return libraryDrives + standaloneDrives;
    }
    return this.isVirtualDriveInventoryAvailable() ? this.rawData.drives.length : undefined;
  }

  public poolItemId(pool: TapePool): string {
    return `${this.config.hostcfg_id}_pool_${this.values.safeId(pool.itemKey || pool.uuid || (pool.id ?? pool.name))}`;
  }

  public poolLabel(pool: TapePool): string {
    const name = typeof pool?.name === "string" ? pool.name.trim() : "";
    return name || "Unnamed pool";
  }

  public replicationItemId(remote: ReplicationTarget): string {
    return `${this.config.hostcfg_id}_replication_${this.values.safeId(remote?.id)}`;
  }

  public replicationLabel(remote: ReplicationTarget): string {
    return remote?.unit?.hostname || remote?.remote?.ip?.address || `Replication ${remote?.id ?? "unknown"}`;
  }

  public unitFqdn(): string | undefined {
    const fqdn = this.rawData.identifiers?.fqdn;
    return typeof fqdn === "string" && fqdn.trim() ? fqdn.trim() : undefined;
  }

  public unitEuiFull(): string | undefined {
    const full = this.rawData.identifiers?.eui?.full;
    return typeof full === "string" && full.trim() ? full.trim() : undefined;
  }

  public unitEuiDecimal(): string | undefined {
    return CyberneticsVtlValueMapper.unitEuiDecimal(this.rawData.identifiers);
  }

  public unitEuiLicense(): string | undefined {
    const license = this.rawData.identifiers?.eui?.license;
    return typeof license === "string" && license.trim() ? license.trim() : undefined;
  }

  public virtualTapeQuotaItemId(eui: string): string {
    return `${this.config.hostcfg_id}_virtual_tape_quota_${this.values.safeId(eui)}`;
  }

  public raidItemId(raid: CyraidArray): string {
    return `${this.config.hostcfg_id}_raid_${this.values.safeId(raid?.uuid || raid?.id)}`;
  }

  public raidLabel(raid: CyraidArray): string {
    const name = typeof raid?.name === "string" ? raid.name.trim() : "";
    return name || `CYRAID ${raid?.id ?? "unknown"}`;
  }

  // Detail-only fields must not change stable item IDs.
  public storageDiskItemId(disk: StorageDisk): string {
    return `${this.config.hostcfg_id}_storage_disk_${this.values.safeId(disk?.id ?? disk?.uuid ?? disk?.serialNumber)}`;
  }

  public storageDiskLabel(disk: StorageDisk): string {
    const name = typeof disk?.name === "string" ? disk.name.trim() : "";
    const longName = typeof disk?.longName === "string" ? disk.longName.trim() : "";
    return name || longName || `Disk ${disk?.id ?? "unknown"}`;
  }

  public physicalLibraryItemId(library: PhysicalLibrary): string {
    return `${this.config.hostcfg_id}_physical_library_${this.values.safeId(library?.itemKey || library?.serialNumber || library?.id)}`;
  }

  public physicalLibraryLabel(library: PhysicalLibrary): string {
    const name = typeof library?.name === "string" ? library.name.trim() : "";
    return name || `Physical Library ${library?.id ?? "unknown"}`;
  }

  public physicalTapeDriveItemId(drive: PhysicalTapeDrive): string {
    return `${this.config.hostcfg_id}_physical_tape_drive_${this.values.safeId(drive?.itemKey || drive?.serialNumber || drive?.id)}`;
  }

  public physicalTapeDriveLabel(drive: PhysicalTapeDrive): string {
    const name = typeof drive?.name === "string" ? drive.name.trim() : "";
    return name || `Physical Tape Drive ${drive?.id ?? "unknown"}`;
  }

  public physicalTapeItemId(tape: PhysicalTape): string {
    return `${this.config.hostcfg_id}_physical_tape_${this.values.safeId(tape?.id ?? tape?.volumeTag ?? tape?.medium?.serialNumber ?? tape?.name)}`;
  }

  public physicalTapeLabel(tape: PhysicalTape): string {
    const volumeTag = typeof tape?.volumeTag === "string" ? tape.volumeTag.trim() : "";
    const name = typeof tape?.name === "string" ? tape.name.trim() : "";
    return volumeTag || name || tape?.medium?.serialNumber || `Physical Tape ${tape?.id ?? "unknown"}`;
  }

  // Prefer the direct key, then the documented reverse index.
  public physicalLibraryForTapeDrive(drive: PhysicalTapeDrive): PhysicalLibrary | undefined {
    if (drive.standaloneDrive === true) return undefined;
    const libraryId = this.values.toOptionalNumber(drive?.indexes?.physicalLibrary);
    if (libraryId !== undefined) {
      return libraryId >= 0 ? this.physicalLibrariesById.get(String(libraryId)) : undefined;
    }
    if (drive?.id === undefined) return undefined;
    return this.rawData.physicalLibraries.find(library =>
      this.values.asArray(library?.drives?.idxList).some(id => String(id) === String(drive.id))
    );
  }

  public physicalLibraryForTape(tape: PhysicalTape): PhysicalLibrary | undefined {
    const libraryId = this.values.toOptionalNumber(tape?.library?.id);
    if (libraryId !== undefined) {
      return libraryId >= 0 ? this.physicalLibrariesById.get(String(libraryId)) : undefined;
    }
    if (tape?.id === undefined) return undefined;
    return this.rawData.physicalLibraries.find(library =>
      [library?.slots?.normal?.details, library?.slots?.importExport?.details]
        .flatMap(details => this.values.asArray(details))
        .some(slot => String(slot?.ptId) === String(tape.id))
    );
  }

  public physicalTapeForTapeDrive(drive: PhysicalTapeDrive): PhysicalTape | undefined {
    const tapeId = this.values.toOptionalNumber(drive?.indexes?.physicalTape);
    if (tapeId === undefined || tapeId < 0) return undefined;
    return this.physicalTapesById.get(String(tapeId));
  }

  public physicalTapeDriveForTape(tape: PhysicalTape): PhysicalTapeDrive | undefined {
    const driveId = this.values.toOptionalNumber(tape?.indexes?.physicalDrive);
    if (driveId !== undefined) {
      return driveId >= 0 ? this.physicalDrivesById.get(String(driveId)) : undefined;
    }
    if (tape?.id === undefined) return undefined;
    return this.rawData.physicalDrives.find(drive => String(drive?.indexes?.physicalTape) === String(tape.id));
  }

  public virtualDriveForPhysicalTapeDrive(physicalDrive: PhysicalTapeDrive): VirtualTapeDrive | undefined {
    const directVirtualDriveId = this.values.toOptionalNumber(physicalDrive?.indexes?.virtualTapeDrive);
    if (directVirtualDriveId !== undefined) {
      return directVirtualDriveId >= 0 ? this.virtualDrivesByApiId.get(String(directVirtualDriveId)) : undefined;
    }
    return this.rawData.drives.find(drive => drive.ptMounted === true && this.physicalDriveForVirtualDrive(drive) === physicalDrive);
  }

  private physicalDriveForVirtualDrive(drive: VirtualTapeDrive): PhysicalTapeDrive | undefined {
    const driveIndex = this.values.toOptionalNumber(drive.ptdIdx);
    if (driveIndex !== undefined) {
      return driveIndex >= 0
        ? this.physicalDrivesById.get(String(driveIndex)) || this.physicalDrivesByIndex.get(String(driveIndex))
        : undefined;
    }
    const tapeId = this.values.toOptionalNumber(drive.mountedPhysicalTapeId);
    if (tapeId === undefined || tapeId < 0) return undefined;
    const tape = this.physicalTapesById.get(String(tapeId));
    return tape
      ? this.physicalTapeDriveForTape(tape)
      : this.rawData.physicalDrives.find(physicalDrive => String(physicalDrive.indexes?.physicalTape) === String(tapeId));
  }

  public virtualLibraryForPhysicalLibrary(library: PhysicalLibrary): VirtualLibrary | undefined {
    const virtualLibraryId = this.values.toOptionalNumber(library?.virtualLibraryIndex);
    if (virtualLibraryId === undefined || virtualLibraryId < 0) return undefined;
    return this.virtualLibrariesById.get(String(virtualLibraryId));
  }

  public virtualTapeForPhysicalTape(tape: PhysicalTape): VirtualTape | undefined {
    const virtualTapeId = this.values.toOptionalNumber(tape?.vtId);
    if (virtualTapeId === undefined || virtualTapeId < 0) return undefined;
    return this.virtualTapesById.get(String(virtualTapeId));
  }

  // Keep RAID members and hot spares as distinct roles.
  public raidRelationForStorageDisk(disk: StorageDisk): { raid: CyraidArray; role: "member" | "hot spare" } | undefined {
    const memberRaidId = this.values.toOptionalNumber(disk?.raid?.id);
    if (memberRaidId !== undefined && memberRaidId >= 0) {
      const raid = this.raidsById.get(String(memberRaidId));
      if (raid) return { raid, role: "member" };
    }

    const spareRaidId = this.values.toOptionalNumber(disk?.spare?.raid?.id);
    if (spareRaidId !== undefined && spareRaidId >= 0) {
      const raid = this.raidsById.get(String(spareRaidId));
      if (raid) return { raid, role: "hot spare" };
    }

    return undefined;
  }

  public raidForStorageDisk(disk: StorageDisk): CyraidArray | undefined {
    return this.raidRelationForStorageDisk(disk)?.raid;
  }

  public raidMemberCount(raid: CyraidArray): number | undefined {
    if (Array.isArray(raid?.subdisks)) return raid.subdisks.length;
    if (raid?.id === undefined || raid?.id === null) return undefined;
    if (!this.endpointsAvailable("/devices/physical/storage")) return undefined;
    return this.raidMemberCounts.get(String(raid.id)) || 0;
  }

  public poolName(
    reference: string | { id?: ApiId; uuid?: string | null; name?: string | null } | null | undefined
  ): string | undefined {
    const referenceObject = typeof reference === "object" && reference !== null ? reference : undefined;
    const references = [reference, referenceObject?.uuid, referenceObject?.id, referenceObject?.name]
      .filter(value => value !== undefined && value !== null && value !== "")
      .map(value => String(value));
    if (references.length === 0) {
      return undefined;
    }

    const pool = this.rawData.pools.find(candidate =>
      references.some(value =>
        [candidate.uuid, candidate.id, candidate.name].some(
          candidateValue => candidateValue !== undefined && candidateValue !== null && String(candidateValue) === value
        )
      )
    );
    const name = typeof pool?.name === "string" ? pool.name.trim() : "";
    return name || undefined;
  }

  // Pool topology needs a stable identity; APIs may expose UUID, ID, or name.
  public poolForTape(tape: VirtualTape): TapePool | undefined {
    // A tag describes tape provenance, not the current pool assignment.
    const reference = tape.pool;
    const referenceObject = typeof reference === "object" && reference !== null ? reference : undefined;
    const referenceValues = [reference, referenceObject?.uuid, referenceObject?.id, referenceObject?.name]
      .filter(value => value !== undefined && value !== null && String(value).trim() !== "")
      .map(value => String(value));
    if (referenceValues.length === 0) return undefined;
    return this.rawData.pools.find(pool =>
      referenceValues.some(value =>
        [pool?.uuid, pool?.id, pool?.name].some(poolValue => poolValue !== undefined && poolValue !== null && String(poolValue) === value)
      )
    );
  }

  public poolReferenceForTape(
    tape: VirtualTape
  ): string | { id?: ApiId; uuid?: string | null; name?: string | null } | null | undefined {
    return tape.pool;
  }

  public mountedCartridgeLabel(drive: VirtualTapeDrive): string {
    const virtualTape = this.virtualTapesById.get(String(drive.mountedTapeId));
    if (virtualTape) {
      return virtualTape.volumeTag || virtualTape.name || "";
    }

    if (drive.ptMounted) {
      const physicalDrive = this.physicalDriveForVirtualDrive(drive);
      const physicalTapeId = drive.mountedPhysicalTapeId ?? physicalDrive?.indexes?.physicalTape ?? physicalDrive?.mountedTapeId;
      const physicalTape = this.physicalTapesById.get(String(physicalTapeId));
      return (
        physicalTape?.volumeTag ||
        physicalTape?.name ||
        physicalTape?.barcode ||
        physicalTape?.medium?.serialNumber ||
        (physicalDrive ? `Physical tape (drive ${physicalDrive.id})` : "Physical tape")
      );
    }

    return "";
  }

  public hasCompleteVirtualLibraryDriveMembership(): boolean {
    return (
      this.endpointsAvailable("/devices/virtual/libraries") && this.rawData.libraries.every(library => this.values.hasLibraryDriveInfo(library))
    );
  }

  // Virtual drive membership is keyed by serial number.
  public findVirtualLibraryForDrive(drive: VirtualTapeDrive): VirtualLibrary | undefined {
    if (drive.source === "library") {
      const direct = this.rawData.libraries.find(library =>
        drive.libraryUuid ? String(library.uuid) === String(drive.libraryUuid) : String(library.id) === String(drive.libraryId)
      );
      if (direct) return direct;
    }

    const driveSerialNumber = this.normalizedDriveSerial(drive?.serialNumber);
    if (!driveSerialNumber) {
      return undefined;
    }
    return this.rawData.libraries.find(library =>
      this.values.asArray(library.drives?.info).some(info => this.normalizedDriveSerial(info?.serialNumber) === driveSerialNumber)
    );
  }

  public drivesForVirtualLibrary(library: VirtualLibrary): VirtualTapeDrive[] {
    const serialNumbers = new Set(
      this.values.asArray(library.drives?.info)
        .map(info => this.normalizedDriveSerial(info?.serialNumber))
        .filter(Boolean)
    );
    return this.rawData.drives.filter(drive => {
      if (drive.source === "library") {
        return drive.libraryUuid ? String(drive.libraryUuid) === String(library.uuid) : String(drive.libraryId) === String(library.id);
      }
      return serialNumbers.has(this.normalizedDriveSerial(drive?.serialNumber));
    });
  }

  private normalizedDriveSerial(value: unknown): string {
    return String(value ?? "")
      .trim()
      .toUpperCase();
  }

  // Library details are authoritative; tape indexes support older payloads.
  public tapesForVirtualLibrary(library: VirtualLibrary): VirtualTape[] | undefined {
    if (!this.isVirtualTapeInventoryAvailable()) {
      return undefined;
    }
    if (Array.isArray(library?.tapes?.details)) {
      const ids = library.tapes.details.map(value => (value !== null && typeof value === "object" ? (value.id ?? value.vtId) : value));
      if (ids.some(id => id === undefined || id === null || String(id).trim() === "")) return undefined;
      const tapeIds = new Set(ids.map(String));
      const tapes = this.rawData.tapes.filter(tape => tapeIds.has(String(tape?.id)));
      const reported = this.values.toOptionalNumber(library.tapes.qty);
      return tapes.length === tapeIds.size && (reported === undefined || reported === tapes.length) ? tapes : undefined;
    }

    const hasIndexes = this.rawData.tapes.every(tape => this.values.toOptionalNumber(tape?.indexes?.virtualLibrary) !== undefined);
    if (!hasIndexes || library?.id === undefined || library?.id === null) {
      return undefined;
    }

    const tapes = this.rawData.tapes.filter(tape => String(tape?.indexes?.virtualLibrary) === String(library.id));
    const reported = this.values.toOptionalNumber(library.tapes?.qty);
    if (reported === undefined && this.rawData.tapes.length === 0) return undefined;
    return reported === undefined || reported === tapes.length ? tapes : undefined;
  }

  public virtualLibraryForTape(tape: VirtualTape): VirtualLibrary | undefined {
    const directMembership = this.rawData.libraries.find(library => {
      if (!Array.isArray(library?.tapes?.details)) return false;
      return library.tapes.details.some(
        value => String(value !== null && typeof value === "object" ? (value.id ?? value.vtId) : value) === String(tape.id)
      );
    });
    if (directMembership) return directMembership;

    const libraryId = this.values.toOptionalNumber(tape?.indexes?.virtualLibrary);
    if (libraryId === undefined || libraryId < 0) return undefined;
    const library = this.virtualLibrariesById.get(String(libraryId));
    return library && !Array.isArray(library.tapes?.details) ? library : undefined;
  }

  public mountedDrivesForTape(tape: VirtualTape): VirtualTapeDrive[] {
    return this.mountedVirtualDrivesByTapeId.get(String(tape?.id)) || [];
  }

  public libraryItemId(library: VirtualLibrary): string {
    return `${this.config.hostcfg_id}_logicallibrary_${this.values.safeId(library.uuid || library.id)}`;
  }

  public driveItemId(drive: VirtualTapeDrive): string {
    return `${this.config.hostcfg_id}_drive_${this.values.safeId(drive.itemKey || drive.uuid || drive.id)}`;
  }

  public tapeItemId(tape: VirtualTape): string {
    return `${this.config.hostcfg_id}_data_cartridge_${this.values.safeId(tape.uuid || tape.id)}`;
  }
}
