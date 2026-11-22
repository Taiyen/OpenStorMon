import type {
  TnAlert,
  TnDisk,
  TnInterface,
  TnPool,
  TnReportingGraph,
  TnReportingResult,
  TnSystemInfo,
} from '../Types';

/**
 * Protocol-agnostic TrueNAS API surface used by TruenasCollector.
 * Implemented by TruenasApiHandler (WebSocket JSON-RPC) and TruenasRestApi (REST v2.0),
 * which return identical shapes (REST v2.0 was generated from the same methods).
 */
export interface ITruenasApi {
  /** Inform the transport of the device version (selects the reporting query key). */
  setApiVersion?(version: number): void;
  systemInfo(): Promise<TnSystemInfo>;
  systemState(): Promise<string>;
  poolQuery(): Promise<TnPool[]>;
  diskQuery(): Promise<TnDisk[]>;
  interfaceQuery(): Promise<TnInterface[]>;
  alertList(): Promise<TnAlert[]>;
  iscsiTargetQuery(): Promise<any[]>;
  iscsiExtentQuery(): Promise<any[]>;
  iscsiTargetextentQuery(): Promise<any[]>;
  iscsiPortalQuery(): Promise<any[]>;
  reportingGraphs(): Promise<TnReportingGraph[]>;
  reportingGetData(
    graphs: Array<{ name: string; identifier?: string }>,
    query: { start: number; end: number; aggregate?: boolean }
  ): Promise<TnReportingResult[]>;
  /** Active iSCSI sessions (initiator/target IQNs) — used to locate SCST per-session counters. */
  iscsiGlobalSessions(): Promise<any[]>;
  /** Per-disk SMART temperature (°C), keyed by disk name; value null when unavailable (e.g. VMs). */
  diskTemperatures(): Promise<Record<string, number | null>>;
  /** ZFS datasets with usage/compression/snapshot properties (compression ratio, usedbysnapshots). */
  datasetQuery(): Promise<any[]>;
  /** Installed certificates (name + validity window) — for expiry monitoring. */
  certificateQuery(): Promise<any[]>;
  /** SMB shares (name, path, enabled). */
  smbShares(): Promise<any[]>;
  /** NFS shares (path(s), enabled). */
  nfsShares(): Promise<any[]>;
  /** System services (service name, running state, autostart). */
  serviceQuery(): Promise<any[]>;
  /**
   * Read a (small) virtual-file's content — /proc & /sys stats the reporting API doesn't expose
   * (ZFS arcstats, SCST iSCSI counters). Returns null when unreadable. REST reads it directly;
   * WebSocket streams it via a core.download job.
   */
  readFile(path: string): Promise<string | null>;
  /**
   * List directory entry names. Works for sysfs on WebSocket (needs the `select` option to skip
   * ZFS attribute lookups); returns [] where the transport can't enumerate the path (REST + sysfs).
   */
  listDir(path: string): Promise<string[]>;
}
