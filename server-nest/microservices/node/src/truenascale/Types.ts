/**
 * Types for the TrueNAS microservice (new JSON-RPC 2.0 over WebSocket API).
 *
 * Applies to TrueNAS >= 25.04 (WS API introduced) and is the ONLY API available
 * from TrueNAS 26 onward (REST v2.0 removed). The legacy Perl microservice
 * (microservices/truenas/) keeps serving TrueNAS < 26 over REST.
 */

/**
 * hostcfg configuration passed in the task payload (`data`).
 * Field names match the shared ProtoRestDeviceProps schema (apiHost/apiPort/…)
 * so the existing device-configuration form/plumbing applies unchanged.
 */
export type TruenasApiType = 'auto' | 'rest' | 'websocket';

export interface TruenasProps {
  hostcfg_id: string;
  hostalias: string;
  apiHost: string;
  apiPort: number;
  /** 'https' strongly recommended: API keys are revoked by TrueNAS if sent over plain ws:// */
  proto?: 'http' | 'https';
  microservice: string;
  hw_type?: string;
  debug: string;

  /** Collection method: 'websocket' (25.04+/26), 'rest' (old Core), 'auto' (detect). */
  apiType?: TruenasApiType;

  /**
   * Authentication mode. Unset in configs written before it existed — callers must then
   * fall back to the historical precedence (key wins when present), see resolveTruenasCreds.
   */
  authType?: 'api_key' | 'credentials';

  /** api_key mode: user-linked API key `"{id}-{secret}"` (API_KEY_PLAIN / REST Bearer). */
  apiKey?: string;
  /** credentials mode only — API key auth is key-only and never sends a username. */
  apiUsername?: string;
  /** credentials mode: auth.login_ex PASSWORD_PLAIN / REST Basic. */
  apiPassword?: string;
}

export interface TaskInfo {
  jwt: string;
  task: string;
  data: TruenasProps;
}

/* ------------------------------------------------------------------ *
 * TrueNAS API response shapes (partial; verified against 25.10.4 box) *
 * ------------------------------------------------------------------ */

export interface TnDateWrap {
  $date: number; // milliseconds
}

export interface TnSystemInfo {
  version: string; // e.g. "25.10.4"
  hostname: string;
  physmem: number;
  model: string;
  cores: number;
  uptime_seconds: number;
  system_serial: string;
  system_product: string;
  system_manufacturer: string;
  boottime: TnDateWrap;
  datetime: TnDateWrap;
  loadavg?: number[]; // [1m, 5m, 15m]
}

export interface TnPoolVdev {
  name: string;
  type: string; // MIRROR | RAIDZ1.. | DISK | STRIPE
  status: string; // ONLINE | DEGRADED | ...
  guid?: string;
  disk?: string; // e.g. "sdb"
  device?: string; // e.g. "sdb1"
  stats?: {
    size?: number;
    allocated?: number;
    /** cumulative ZFS I/O ops by zio_type: [null, read, write, free, claim, ...] */
    ops?: number[];
    /** cumulative ZFS I/O bytes by zio_type: [null, read, write, free, claim, ...] */
    bytes?: number[];
    /** cumulative ZFS error counters (per-disk, since pool import) */
    read_errors?: number;
    write_errors?: number;
    checksum_errors?: number;
  };
  children?: TnPoolVdev[];
}

export interface TnPoolScan {
  function?: string | null;
  state?: string | null;
  bytes_to_process?: number | null;
  bytes_processed?: number | null;
  total_secs_left?: number | null;
}

export interface TnPool {
  id: number;
  name: string;
  guid: string;
  status: string;
  healthy: boolean;
  status_code: string;
  status_detail: string | null;
  size: number;
  allocated: number;
  free: number;
  scan?: TnPoolScan | null;
  topology: {
    data: TnPoolVdev[];
    log: TnPoolVdev[];
    cache: TnPoolVdev[];
    spare: TnPoolVdev[];
    special: TnPoolVdev[];
    dedup: TnPoolVdev[];
  };
}

export interface TnDisk {
  identifier: string; // "{uuid}...." | "{serial_lunid}..."
  name: string; // "sda"
  subsystem?: string;
  number?: number;
  serial?: string;
  lunid?: string | null;
  size?: number;
  description?: string;
  model?: string;
  type?: string;
  devname?: string;
  enclosure?: unknown;
  zfs_guid?: string | null;
  pool?: string | null;
}

export interface TnInterface {
  id: string;
  name: string;
  state: {
    mtu?: number;
    link_state?: string;
    media_type?: string;
    active_media_subtype?: string;
    link_address?: string;
    aliases?: Array<{ type: string; address: string; netmask?: number }>;
  };
  ipv4_dhcp?: boolean;
}

export interface TnAlert {
  uuid: string;
  level: string;
  dismissed: boolean;
  formatted: string;
  datetime: TnDateWrap;
}

/**
 * reporting get_data response element. Shape differs by backend:
 *  - netdata (SCALE 24.10+): legend = ["time", col…], aggregations = objects keyed by column
 *  - collectd (older): legend = dimension names (no time), data rows = values only,
 *    `step` present → row timestamp = start + rowIndex * step, aggregations = arrays
 */
export interface TnReportingResult {
  name: string;
  identifier: string;
  legend: string[];
  data: Array<Array<number | null>>;
  aggregations: {
    min: Record<string, number> | Array<number | null>;
    mean: Record<string, number> | Array<number | null>;
    max: Record<string, number> | Array<number | null>;
  };
  start: number;
  end: number;
  /** collectd only: seconds between data rows. */
  step?: number;
}

export interface TnReportingGraph {
  name: string;
  title: string;
  vertical_label: string;
  identifiers: string[] | null;
}
