import { TapeLibraryConfig } from "../tape-core/interfaces/TapeTypes";

export type ApiId = string | number;
export type ApiRecord = Record<string, unknown>;

export interface CyberneticsVtlConfig extends TapeLibraryConfig {
  proto?: string;
  protocol?: string;
  apiPrefix?: string;
  apiToken?: string;
  isToken?: boolean;
}

export interface CapacityData {
  qty?: number | null;
  encoding?: { compression?: { ratio?: number | null }; dedupe?: { ratio?: number | null } };
  max?: number | null;
  used?: number | null;
  free?: number | null;
  preallocated?: number | null;
  raw?: number | null;
  reclaimable?: number | null;
  pctUsed?: number | null;
}

export interface TransferDirection {
  counterSampledAt?: { bytes?: number; qty?: number };
  bytes?: number | null;
  qty?: number | null;
  speed?: { bps?: number | null; mbps?: number | null } | null;
}

export interface TransferStats {
  read?: TransferDirection;
  write?: TransferDirection;
  reads?: TransferDirection;
  writes?: TransferDirection;
  ios?: { inFlight?: number | null };
}

export interface UnitStatus {
  state?: unknown;
  needsRestart?: boolean | null;
  sharedDisk?: { primary?: boolean | null; hotSpare?: boolean | null };
  hotSpare?: boolean | null;
}

export interface UnitIdentifiers {
  fqdn?: string | null;
  eui?: {
    raw?: number | null;
    full?: string | null;
    license?: string | null;
    short?: string | null;
    short_pfx?: string | null;
  };
}

export interface VirtualDevicesStatus {
  compression?: { algorithm?: { default?: { formatted?: unknown } } };
  counts?: {
    libraries?: number | null;
    drives?: { library?: number | null; standalone?: number | null };
  };
  processor?: { enabled?: boolean | null };
  tapes?: { creating?: boolean | null };
}

export interface VirtualLibraryDriveRef {
  id?: ApiId;
  idx?: ApiId;
  emulation?: string | null;
  serialNumber?: string | null;
}

export interface VirtualLibrarySlot {
  id?: ApiId;
  vtId?: ApiId;
  ptId?: ApiId;
}

export interface VirtualLibrary {
  id?: ApiId;
  uuid?: string | null;
  name?: string | null;
  assigned?: boolean | null;
  emulation?: string | null;
  serialNumber?: string | null;
  location?: string | null;
  iscsi_cfg?: ApiRecord;
  mode?: { autoCache?: boolean | null; hostAccess?: boolean | null };
  drives?: {
    qty?: number | null;
    info?: VirtualLibraryDriveRef[];
    idxList?: ApiId[];
    details?: VirtualLibrarySlot[];
    slots?: { src?: ApiId[] };
    stats?: {
      all?: { read?: TransferDirection; write?: TransferDirection };
      split?: Array<{ idx?: ApiId; read?: TransferDirection; write?: TransferDirection }>;
    };
  };
  slots?: {
    normal?: { qty?: number | null; details?: VirtualLibrarySlot[] };
    importExport?: { qty?: number | null; details?: VirtualLibrarySlot[] };
  };
  tapes?: {
    qty?: number | null;
    details?: Array<ApiId | { id?: ApiId; vtId?: ApiId }>;
    physical?: { qty?: number | null; details?: ApiId[] };
  };
}

export interface VirtualTapeDrive {
  itemKey?: string;
  id?: ApiId;
  apiId?: ApiId;
  uuid?: string | null;
  name?: string | null;
  assigned?: boolean | null;
  autoload?: boolean | null;
  ptMounted?: boolean | null;
  ptdIdx?: ApiId | null;
  mountedTapeId?: ApiId | null;
  mountedPhysicalTapeId?: ApiId | null;
  emulation?: string | null;
  serialNumber?: string | null;
  location?: string | null;
  stats?: { read?: TransferDirection; write?: TransferDirection };
  /** Collector provenance used to separate library and standalone aggregates. */
  source?: "library" | "standalone";
  libraryId?: ApiId;
  libraryUuid?: string | null;
  libraryDriveIndex?: ApiId;
}

export interface PoolReference {
  id?: ApiId;
  uuid?: string | null;
  name?: string | null;
}

export interface VirtualTape {
  id?: ApiId;
  uuid?: string | null;
  name?: string | null;
  volumeTag?: string | null;
  capacity?: CapacityData;
  flags?: {
    readable?: boolean | null;
    attention?: Record<string, boolean | null>;
    activity?: Record<string, boolean | null>;
    format?: { blank?: boolean | null; fullSize?: boolean | null };
    tapeEncoding?: { encrypted?: boolean | null; compression?: { enabled?: boolean | null } };
  };
  encoding?: { compression?: { ratio?: number | null } };
  dedupe?: { ratio?: number | null };
  indexes?: { virtualLibrary?: ApiId | null; virtualTapeDrive?: ApiId | null };
  tag?: { pool?: string | PoolReference | null };
  pool?: string | PoolReference | null;
  status?: unknown;
}

export interface VirtualTapeDedupeInfo {
  id?: ApiId;
  uuid?: string | null;
  ratio?: number | null;
  dedupe?: { ratio?: number | null };
}

export interface TapePool {
  itemKey?: string;
  id?: ApiId;
  uuid?: string | null;
  name?: string | null;
  location?: string | null;
  usage?: { disk?: { max?: number | null; used?: number | null; pre?: number | null } };
  quota?: {
    soft?: number | null;
    hard?: number | null;
    pct?: { soft?: number | null; hard?: number | null };
  };
  members?: { qty?: { current?: number | null; database?: number | null } };
}

export interface StorageDisk {
  id?: ApiId;
  uuid?: string | null;
  name?: string | null;
  longName?: string | null;
  serialNumber?: string | null;
  model?: string | null;
  type?: unknown;
  location?: string | null;
  firmwareVersion?: string | null;
  capacity?: CapacityData;
  stats?: TransferStats;
  status?: { ready?: unknown; cyraid?: unknown };
  flags?: {
    responding?: boolean | null;
    hotPluggable?: boolean | null;
    rotational?: boolean | null;
    cyraid?: { actionRunning?: boolean | null; arrayDegraded?: boolean | null };
  };
  cyraidArray?: { status?: unknown };
  raid?: { id?: ApiId | null };
  spare?: { raid?: { id?: ApiId | null } };
  smart_info?: { temperature?: { current?: number | null } };
  enclosure?: { id?: ApiId | null; slot?: ApiId | null };
  filesystem?: { type?: unknown };
  max?: number | null;
  used?: number | null;
  pre?: number | null;
}

export interface CyraidArray extends StorageDisk {
  subdisks?: unknown[];
  actionRunning?: boolean | null;
  arrayDegraded?: boolean | null;
  cyraidArray?: {
    status?: unknown;
    properties?: { blockSize?: number | null; level?: unknown };
    action?: { type?: unknown; progress?: { percent?: number | null } };
    states?: { online?: number | null; complete?: number | null };
  };
}

export interface PhysicalLibrary {
  itemKey?: string;
  id?: ApiId;
  name?: string | null;
  serialNumber?: string | null;
  model?: string | null;
  firmwareVersion?: string | null;
  location?: string | null;
  numTapes?: number | null;
  virtualLibraryIndex?: ApiId | null;
  drives?: { qty?: number | null; idxList?: ApiId[] };
  slots?: {
    normal?: { qty?: number | null; details?: VirtualLibrarySlot[] };
    importExport?: { qty?: number | null; details?: VirtualLibrarySlot[] };
  };
  status?: {
    raw?: number | null;
    formatted?: unknown;
    mode?: unknown;
    flags?: {
      responding?: boolean | null;
      autoCache?: boolean | null;
      autoloader?: boolean | null;
      mapEnabled?: boolean | null;
      offloadsEnabled?: boolean | null;
    };
  };
}

export interface PhysicalTapeDrive {
  itemKey?: string;
  id?: ApiId;
  idx?: ApiId;
  name?: string | null;
  serialNumber?: string | null;
  model?: string | null;
  firmwareVersion?: string | null;
  location?: string | null;
  standaloneDrive?: boolean | null;
  mountedTapeId?: ApiId | null;
  indexes?: {
    physicalLibrary?: ApiId | null;
    physicalTape?: ApiId | null;
    virtualLibrary?: ApiId | null;
    virtualTapeDrive?: ApiId | null;
  };
  status?: {
    responding?: boolean | null;
    ready?: unknown;
    hardwareError?: boolean | null;
    mediumError?: boolean | null;
    needsCleaning?: boolean | null;
    writeProtected?: boolean | null;
    action?: unknown;
    activeJobId?: ApiId | null;
  };
  rates?: {
    transfer?: number | null;
    average?: { rwr?: number | null; ecc?: number | null };
    current?: { error?: number | null };
  };
}

export interface PhysicalTape {
  id?: ApiId;
  barcode?: string | null;
  name?: string | null;
  volumeTag?: string | null;
  location?: string | null;
  vtId?: ApiId | null;
  inSync?: boolean | null;
  loadCount?: number | null;
  writeProtected?: boolean | null;
  accessible?: { status?: boolean | null };
  waitForWrite?: boolean | null;
  compressionAlgorithm?: unknown;
  encryptionKeyBits?: number | null;
  homeElement?: { etype?: number | null; idx?: ApiId | null };
  returnElement?: { etype?: number | null; idx?: ApiId | null };
  lastOffload?: { vtName?: string | null; vtUserBytes?: number | null; ptUserBytes?: number | null };
  capacity?: CapacityData;
  error?: { medium?: boolean | null; other?: boolean | null };
  indexes?: { physicalDrive?: ApiId | null };
  library?: { id?: ApiId | null; name?: string | null; location?: string | null };
  medium?: { serialNumber?: string | null; cleaningTape?: boolean | null; manufacturer?: string | null };
  status?: { general?: unknown; formatted?: unknown; raw?: unknown };
}

export interface ReplicationTarget {
  id?: ApiId;
  state?: string | null;
  unit?: { hostname?: string | null };
  remote?: { ip?: { address?: string | null } };
  jobs?: { qty?: { ok?: number | null; fail?: number | null; all?: number | null } };
}

export interface VirtualTapeQuota {
  eui?: ApiId;
  alias?: string | null;
  utilized?: number | null;
  quota?: { soft?: number | null; hard?: number | null };
}

export interface UnitLicense {
  api?: {
    features?: {
      cloud?: { offload?: { enabled?: boolean | null } };
      pools?: { virtual?: { tapes?: { enabled?: boolean | null } } };
      statistics?: { enabled?: boolean | null; eligible?: boolean | null };
      visibility?: { enabled?: boolean | null };
    };
  };
  hstc?: {
    backup?: { size?: { current?: number | null; max?: number | null; limitExceeded?: boolean | null } };
    compression?: { enabled?: boolean | null };
    dedupe?: unknown;
    devices?: {
      virtual?: {
        drives?: number | null;
        libraries?: number | null;
        tapes?: { qty?: number | null; capacity?: number | null };
      };
    };
    replication?: { enabled?: boolean | null; maxPeers?: number | null };
    storage?: { cyraid?: boolean | null; iscsi?: boolean | null; pools?: boolean | null };
  };
}

export interface LockdownStatus {
  enabled?: boolean | null;
  mode?: unknown;
  cfg?: {
    mode?: unknown;
    flags?: { gui_force_read_only?: boolean | null };
    n_approvers?: number | null;
  };
  session?: { trusted_admin?: boolean | null };
}

export interface OptionalEndpointFailure {
  endpoint: string;
  statusCode?: number;
  detail: string;
}

export interface CyberneticsVtlRawData {
  unitStatus: UnitStatus;
  identifiers: UnitIdentifiers;
  firmware: string;
  virtualStatus: VirtualDevicesStatus;
  capacityTotals: CapacityData;
  virtualTapeQuota: Record<string, VirtualTapeQuota>;
  unitLicense: UnitLicense;
  lockdownStatus: LockdownStatus;
  dedupe: VirtualTapeDedupeInfo[];
  libraries: VirtualLibrary[];
  drives: VirtualTapeDrive[];
  tapes: VirtualTape[];
  physicalLibraries: PhysicalLibrary[];
  physicalDrives: PhysicalTapeDrive[];
  physicalTapes: PhysicalTape[];
  pools: TapePool[];
  storageDisks: StorageDisk[];
  raids: CyraidArray[];
  replication: ReplicationTarget[];
  optionalEndpointFailures: OptionalEndpointFailure[];
}
