import { UtilityFunctions } from '../ts-modules/UtilityFunctions';
import { ServiceLogger } from '../ts-modules/ServiceLogger';
import type { ITruenasApi } from './handlers/ITruenasApi';
import {
  BASE_REPORTING_GRAPHS,
  CPU_REPORTING_GRAPH,
  INTERFACE_REPORTING_GRAPH,
  MEMORY_REPORTING_GRAPH,
  REPORTING_METRIC_MAP,
} from './MetricMapping';
import type { Architecture } from '@dto/architecture.dto';
import type { HealthStatusItem } from '@xormon/common/healthStatus.dto';
import type { TnInterface, TnPoolScan, TnPoolVdev } from './Types';

const HW_TYPE = 'truenascale';

/** Architecture subsystem order (mirrors gen_architecture in Truenas.pm). */
const ARCH_SUBSYSTEMS = ['system', 'device', 'port', 'cpu', 'memory', 'pool', 'volume', 'filesystem', 'drive', 'iscsi', 'share', 'service', 'cache'];

type ConfObject = Record<string, unknown> & { name?: string; drives?: string[]; pools?: string[]; lun_id?: string };
type Status = 'ok' | 'warning' | 'error';
/** Cumulative SCST per-target counters (summed across sessions): commands + KB transferred. */
interface IscsiCounter { read_cmd: number; read_kb: number; write_cmd: number; write_kb: number; }
/** Cumulative ZFS vdev counters: ops/bytes indexed by zio_type, err = [read, write, checksum] errors. */
interface DevIo { ops: number[]; bytes: number[]; err?: number[]; }

const STATUS_MAP: Record<number, Status> = { 0: 'error', 1: 'ok', 2: 'warning' };

/**
 * Collects TrueNAS configuration, builds architecture (topology) and health status.
 * Ported from microservices/truenas/Truenas.pm (REST) to the JSON-RPC WebSocket API.
 *
 * UUID generation is byte-for-byte compatible with the Perl MS
 * (`lc(md5_hex(hostcfg_id + subsystem + id))[0..10]`) so that PERF history is
 * preserved when a device is upgraded from the legacy REST MS to this one.
 */
export class TruenasCollector {
  private readonly uuidCache = new Map<string, Map<string, string>>();
  private readonly conf: Record<string, Record<string, ConfObject>> = {};
  private readonly health: HealthStatusItem[] = [];
  private readonly drive2pool = new Set<string>();

  /** PERF: subsystem -> uuid -> timestamp(sec) -> metric -> value */
  private readonly perf: Record<string, Record<string, Record<number, Record<string, number>>>> = {};
  /** graph name -> identifiers (from reporting.netdata_graphs) */
  private availableMetrics: Record<string, string[] | null> = {};
  /** graph names netdata_get_data rejected (whitelist) — logged once, then skipped. */
  private readonly rejectedGraphs = new Set<string>();

  private readonly PERF_STEP = 60;
  private perfStart = 0;
  private perfEnd = 0;
  private perfCount = 0;

  /** ZFS I/O cumulative counters (per disk) from this fetch, persisted for next-fetch delta. */
  public ioCounters: Record<string, DevIo> = {};
  public ioCountersTime = 0;
  private prevIoCounters?: Record<string, DevIo>;
  private prevIoTime?: number;

  /** Per-core CPU jiffie counters (/proc/stat) — persisted for next-fetch delta → breakdown %. */
  public cpuCounters: Record<string, number[]> = {};
  public cpuCountersTime = 0;
  private prevCpuCounters?: Record<string, number[]>;
  private prevCpuTime?: number;

  /** Per-disk block-layer counters (/sys/block/<dev>/stat) — next-fetch delta → latency/busy/queue. */
  public blockStats: Record<string, number[]> = {};
  public blockStatsTime = 0;
  private prevBlockStats?: Record<string, number[]>;
  private prevBlockTime?: number;

  /** Per-interface counters (/proc/net/dev) — next-fetch delta → bytes/packets/errors rates. */
  public netCounters: Record<string, number[]> = {};
  public netCountersTime = 0;
  private prevNetCounters?: Record<string, number[]>;
  private prevNetTime?: number;

  /** ZFS ARC cumulative counters (/proc/spl/kstat/zfs/arcstats) — persisted for next-fetch delta. */
  public arcCounters?: Record<string, number>;
  public arcCountersTime = 0;
  private prevArcCounters?: Record<string, number>;
  private prevArcTime?: number;

  /** SCST iSCSI cumulative counters (per target uuid) — persisted for next-fetch delta. */
  public iscsiCounters: Record<string, IscsiCounter> = {};
  public iscsiCountersTime = 0;
  private prevIscsiCounters?: Record<string, IscsiCounter>;
  private prevIscsiTime?: number;

  /** zvol dataset name (e.g. "pool-01/ds01/ext01") -> iSCSI extent NAA WWN, for volume→VM topology. */
  private readonly zvolLun = new Map<string, string>();

  /** device datetime ($date ms / 1000) — server clock, exposed for the time check. */
  public serverTimeSec = 0;
  /** device clock minus local clock (seconds); used to judge sample completeness. */
  private clockOffsetSec = 0;
  /** numeric version, e.g. 2510 for "25.10.4". */
  public versionNumber = 0;
  /** system load average [1m, 5m, 15m] from system.info (gauge). */
  private loadavg?: number[];
  /** pool uuid -> ZFS scan (scrub/resilver) status from pool.query, for rebuild metrics. */
  private readonly poolScan: Record<string, TnPoolScan> = {};

  constructor(
    private readonly hostcfgId: string,
    private readonly hostalias: string,
    private readonly logger: ServiceLogger
  ) {}

  /* --------------------------- UUID helper --------------------------- */

  getUuid(subsystem: string, id: string, forceUuid?: string): string {
    let bySub = this.uuidCache.get(subsystem);
    if (!bySub) {
      bySub = new Map();
      this.uuidCache.set(subsystem, bySub);
    }
    let uuid = bySub.get(id);
    if (uuid === undefined) {
      uuid = forceUuid ?? UtilityFunctions.createHashKey(this.hostcfgId + subsystem + id, 10).toLowerCase();
      bySub.set(id, uuid);
    }
    return uuid;
  }

  private addConf(subsystem: string, uuid: string, obj: ConfObject): void {
    if (!this.conf[subsystem]) this.conf[subsystem] = {};
    this.conf[subsystem][uuid] = { ...this.conf[subsystem][uuid], ...obj };
  }

  private addHealth(itemId: string, statusNum: number, detail?: string | null, label = ''): void {
    const status = STATUS_MAP[statusNum];
    if (!status) return;
    this.health.push({ item_id: itemId, label, status, data: (detail ?? '') as unknown as object });
  }

  private changeDeviceHealth(newStatusNum: number, detail: string): void {
    const item = this.health.find(h => h.item_id === this.hostcfgId);
    if (!item) return;
    const next = STATUS_MAP[newStatusNum];
    if (!next) return;
    // Only ever worsen the device rollup (error > warning > ok) so a later healthy
    // pool cannot overwrite an earlier failure recorded by another pool.
    const rank: Record<string, number> = { ok: 0, warning: 1, error: 2 };
    if ((rank[next] ?? 0) <= (rank[item.status] ?? 0)) return;
    item.status = next;
    item.data = detail as unknown as object;
  }

  /* --------------------------- system --------------------------- */

  /** system.info + system.state → device CONF + device health. Returns true if connected. */
  async collectSystem(api: ITruenasApi): Promise<boolean> {
    const info = await api.systemInfo();
    if (!info || !info.hostname) return false;

    const uuid = this.getUuid('device', info.hostname, this.hostcfgId); // device uuid == hostcfg_id
    this.addConf('device', uuid, {
      serial: info.system_serial,
      hostname: info.hostname,
      system_product: info.system_product,
      memory: info.physmem,
      system_manufacturer: info.system_manufacturer,
      model: info.model,
      version: info.version,
      uptime: info.uptime_seconds,
      boottime: this.fmtTime(info.boottime?.$date),
    });
    this.serverTimeSec = (info.datetime?.$date ?? 0) / 1000;
    this.clockOffsetSec = this.serverTimeSec ? this.serverTimeSec - Date.now() / 1000 : 0;
    this.versionNumber = TruenasCollector.parseVersion(info.version) ?? 0;
    this.loadavg = Array.isArray(info.loadavg) ? info.loadavg : undefined;

    const state = await api.systemState();
    this.logger.debug(`System state: ${state ?? 'unknown'}`, 1);
    if (state) this.addHealth(uuid, String(state).toUpperCase() === 'READY' ? 1 : 0, undefined, this.hostalias);

    // placeholder subsystems (mirror collect_memory/collect_cache/collect_systemdata)
    this.addConf('memory', this.getUuid('memory', 'memory'), {});
    this.addConf('cache', this.getUuid('cache', 'cache'), {});
    this.addConf('system', this.getUuid('system', this.hostcfgId), {});
    return true;
  }

  /* --------------------------- disks --------------------------- */

  async collectDisks(api: ITruenasApi): Promise<void> {
    const disks = await api.diskQuery();
    this.logger.debug(`Drives fetched: ${disks.length}`, 1);
    for (const d of disks) {
      const out: ConfObject = {
        name: d.name,
        subsystem: d.subsystem,
        number: d.number,
        serial: d.serial,
        size: d.size,
        model: d.model,
        description: d.description,
        devname: d.devname,
        enclosure: d.enclosure,
        identifier: d.identifier,
      };
      // Firmware revision isn't in disk.query — read it from sysfs (Linux/SCALE) for the Version column.
      if (d.devname) {
        const rev = (await api.readFile(`/sys/block/${d.devname}/device/rev`))?.trim();
        if (rev) out.version = rev;
      }
      let id = d.identifier ?? '';
      let idType = '';
      const m = id.match(/^\{(.*?)\}/);
      if (m) {
        idType = m[1].toLowerCase();
        id = id.replace(/^\{.*?\}/, '');
      }
      if (!id) id = d.name;

      let forceUuid: string | undefined;
      if (id && (idType === 'uuid' || idType === 'serial_lunid')) {
        forceUuid = id.replace(/-/g, '');
        if (idType === 'serial_lunid') out.lun_id = UtilityFunctions.formatWWN(forceUuid);
      }
      out.id = id;
      const uuid = this.getUuid('drive', d.name, forceUuid);
      this.addConf('drive', uuid, out);
    }
  }

  /* --------------------------- pools --------------------------- */

  async collectPools(api: ITruenasApi): Promise<void> {
    const pools = await api.poolQuery();
    this.logger.debug(`Pools fetched: ${pools.length}`, 1);
    for (const p of pools) {
      const out: ConfObject = {
        id: p.id,
        name: p.name,
        status: p.status,
        status_detail: p.status_detail,
      };
      const uuid = this.getUuid('pool', p.name, p.guid); // pool uuid == ZFS guid

      let raidType = (p.topology?.data?.[0]?.type ?? '').toLowerCase();
      if (raidType === 'disk') raidType = 'stripe';
      out.raid_type = raidType;

      let size = 0;
      let used = 0;
      let poolErr = 0; // cumulative ZFS read/write/checksum errors across the pool's disks
      for (const vd of ['data', 'log', 'cache', 'spare'] as const) {
        const devs = p.topology?.[vd] ?? [];
        for (const dev of devs) {
          if (vd === 'data') {
            size += dev.stats?.size ?? 0;
            used += dev.stats?.allocated ?? 0;
          }
          if (raidType === 'stripe') {
            const e = this.devErrors(dev); poolErr += e[0] + e[1] + e[2];
            this.addDriveToPool(p.name, vd, dev.disk ?? dev.device, this.onlineNum(dev), dev.status, e);
          } else if (raidType === 'mirror') {
            if (vd === 'data') {
              for (const c of dev.children ?? []) {
                const e = this.devErrors(c); poolErr += e[0] + e[1] + e[2];
                this.addDriveToPool(p.name, vd, c.disk ?? c.device, this.onlineNum(c), c.status, e);
              }
            } else {
              this.addDriveToPool(p.name, raidType, dev.disk ?? dev.device);
            }
          } else {
            if (vd === 'data') {
              const parityNum = parseInt(raidType.replace(/\D+/g, ''), 10) || 0;
              const childCount = (dev.children ?? []).length || 1;
              size -= ((dev.stats?.size ?? 0) / childCount) * parityNum;
              for (const c of dev.children ?? []) {
                const e = this.devErrors(c); poolErr += e[0] + e[1] + e[2];
                this.addDriveToPool(p.name, vd, c.disk ?? c.device, this.onlineNum(c), c.status, e);
              }
            } else {
              this.addDriveToPool(p.name, vd, dev.disk ?? dev.device);
            }
          }
        }
      }

      // A pool can stay ONLINE while individual disks accumulate ZFS errors (silent
      // degradation); surface that as a warning instead of leaving the pool green.
      let statusNum = p.status === 'ONLINE' ? 1 : 0;
      let statusDetail = p.status_detail ?? '';
      if (statusNum === 1 && poolErr > 0) {
        statusNum = 2; // warning
        statusDetail = statusDetail ? `${statusDetail}; ${poolErr} ZFS errors` : `${poolErr} ZFS errors`;
      }
      this.addHealth(uuid, statusNum, statusDetail || undefined, p.name);
      if (statusNum !== 1) {
        this.logger.info(`Pool ${p.name} ${statusNum === 2 ? 'has ZFS errors' : 'not OK'}, degrading device health`);
        this.changeDeviceHealth(statusNum, `POOL: ${p.name} - ${statusDetail}`);
      }

      out.capacity_used = used;
      out.capacity_free = size - used;
      out.capacity_total = size;
      if (p.scan) this.poolScan[uuid] = p.scan;
      this.addConf('pool', uuid, out);
    }
  }

  private onlineNum(dev: TnPoolVdev): number {
    return dev.status === 'ONLINE' ? 1 : 0;
  }

  /** Cumulative ZFS [read, write, checksum] error counts for a vdev leaf disk. */
  private devErrors(dev: TnPoolVdev): [number, number, number] {
    const s = dev.stats;
    return [s?.read_errors ?? 0, s?.write_errors ?? 0, s?.checksum_errors ?? 0];
  }

  private addDriveToPool(
    pool: string,
    vd: string,
    dev: string | undefined,
    status?: number,
    statusDetail?: string,
    errors?: number[]
  ): void {
    if (!dev) return;
    const name = dev.replace(/p\d/, '');
    if (this.drive2pool.has(name)) return;
    this.drive2pool.add(name);

    const uuidPool = this.getUuid('pool', pool);
    const uuidDrive = this.getUuid('drive', name);
    // addDriveToPool runs during collectPools, before the pool's addConf() call,
    // and drive entries may not exist yet either — autovivify like the Perl MS.
    (this.conf.pool ??= {});
    (this.conf.drive ??= {});
    ((this.conf.pool[uuidPool] ??= {}).drives ??= []).push(uuidDrive);
    ((this.conf.drive[uuidDrive] ??= {}).pools ??= []).push(uuidPool);
    if (!this.conf.drive[uuidDrive].name) this.conf.drive[uuidDrive].name = name;
    if (status !== undefined) {
      const errSum = errors ? errors[0] + errors[1] + errors[2] : 0;
      // ONLINE disk with non-zero ZFS error counters → warning (silent degradation).
      const healthNum = status === 1 && errSum > 0 ? 2 : status;
      let detail = statusDetail ?? '';
      if (errSum > 0) {
        const errStr = `read:${errors![0]} write:${errors![1]} cksum:${errors![2]}`;
        detail = detail ? `${detail} (errors ${errStr})` : `errors ${errStr}`;
      }
      this.addHealth(uuidDrive, healthNum, detail || undefined, name);
    }
  }

  /* --------------------------- interfaces --------------------------- */

  /** Normalize a WWN/NAA to bare lowercase hex (strip 0x / naa. prefixes) for topology matching. */
  private normalizeWwn(v?: string): string {
    if (!v) return '';
    return String(v).replace(/^0x/i, '').replace(/^naa\.?/i, '').toLowerCase();
  }

  /** Normalize TrueNAS link state enum (e.g. "LINK_STATE_UP") to a clean value ("Up"). */
  private formatLinkState(state?: string): string | undefined {
    if (!state) return undefined;
    const bare = state.replace(/^LINK_STATE_/, '');
    return bare.charAt(0).toUpperCase() + bare.slice(1).toLowerCase();
  }

  async collectInterfaces(api: ITruenasApi): Promise<void> {
    const ifaces = await api.interfaceQuery();
    this.logger.debug(`Interfaces fetched: ${ifaces.length}`, 1);
    for (const iface of ifaces as TnInterface[]) {
      const st = iface.state ?? ({} as TnInterface['state']);
      const out: ConfObject = {
        name: iface.name,
        ipv4_dhcp: iface.ipv4_dhcp,
        mtu: st.mtu,
        operational_status: this.formatLinkState(st.link_state),
        speed: st.active_media_subtype,
        media_type: st.media_type,
        mac_address: st.link_address,
      };
      let force: string | undefined;
      if (st.link_address) force = st.link_address.replace(/:/g, '');

      const ips = (st.aliases ?? [])
        .filter(a => a.type === 'INET')
        .map(a => a.address)
        .sort();
      if (ips.length) {
        out.ip_address = ips.join(',');
        // device CONF is keyed by hostcfg_id (device uuid === hostcfg_id)
        this.addConf('device', this.hostcfgId, { ip_address: ips.join(',') });
      }
      const uuid = this.getUuid('port', iface.name, force);
      this.addConf('port', uuid, out);
    }
  }

  /* --------------------------- iSCSI --------------------------- */

  async collectIscsi(api: ITruenasApi): Promise<void> {
    const [targets, extents, targetextents, portals] = await Promise.all([
      api.iscsiTargetQuery(),
      api.iscsiExtentQuery(),
      api.iscsiTargetextentQuery(),
      api.iscsiPortalQuery(),
    ]);
    this.logger.debug(
      `iSCSI: ${targets.length} targets, ${extents.length} extents, ${targetextents.length} mappings, ${portals.length} portals`,
      1
    );
    if (!targets.length) {
      // backward-compat generic entry
      this.addConf('iscsi', this.getUuid('iscsi', 'iscsi'), {});
      return;
    }
    const extentById = new Map<number, any>(extents.map(e => [e.id, e]));
    // Map zvol-backed extents to their NAA WWN so the matching volume item can carry it
    // (enables the zvol → VM/datastore topology, same key VMware sees). File extents have no LUN.
    for (const e of extents) {
      const disk: string = e.disk ?? '';
      const naa = this.normalizeWwn(e.naa ?? e.serial);
      if (naa && disk.startsWith('zvol/')) this.zvolLun.set(disk.replace(/^zvol\//, ''), naa);
    }
    const portalById = new Map<number, string>(
      portals.map(p => [
        p.id,
        (p.listen ?? []).map((l: any) => `${l.address ?? '0.0.0.0'}:${l.port ?? 3260}`).join(', '),
      ])
    );
    const teByTarget = new Map<number, Array<{ extentId: number; lunid: number }>>();
    for (const te of targetextents) {
      const arr = teByTarget.get(te.target) ?? [];
      arr.push({ extentId: te.extent, lunid: te.lunid });
      teByTarget.set(te.target, arr);
    }
    for (const t of targets) {
      const uuid = this.getUuid('iscsi', t.name ?? `target_${t.id}`);
      let portalStr = '';
      for (const g of t.groups ?? []) {
        if (g.portal != null && portalById.has(g.portal)) {
          portalStr = portalById.get(g.portal)!;
          break;
        }
      }
      const extentNames: string[] = [];
      for (const te of teByTarget.get(t.id) ?? []) {
        const ext = extentById.get(te.extentId);
        if (ext) extentNames.push(ext.name ?? '');
      }
      this.addConf('iscsi', uuid, {
        name: t.name,
        alias: t.alias ?? '',
        extents: extentNames.join(', '),
        portal: portalStr,
      });
    }
  }

  /* --------------------------- alerts --------------------------- */

  async collectAlerts(api: ITruenasApi): Promise<Array<Record<string, unknown>>> {
    const alerts = await api.alertList();
    this.logger.debug(`Alerts fetched: ${alerts.length}`, 1);
    const out = alerts.map(a => ({
      uuid: a.uuid,
      level: a.level,
      dismissed: a.dismissed,
      formatted: a.formatted,
      datetime: a.datetime?.$date,
    }));
    if (out.length) this.addConf('device', this.hostcfgId, { events: JSON.stringify(out) });
    return out;
  }

  /* --------------------------- certificates --------------------------- */

  /** Soonest certificate expiry → device config (next-expiry date + days remaining), for alerting. */
  async collectCerts(api: ITruenasApi): Promise<void> {
    let certs: Array<{ name?: string; until?: string }>;
    try {
      certs = await api.certificateQuery();
    } catch (err) {
      this.logger.debug(`certificate.query failed: ${(err as Error).message}`, 1);
      return;
    }
    if (!certs?.length) return;
    let soonest = Infinity;
    for (const c of certs) {
      const ts = c.until ? Date.parse(c.until) : NaN;
      if (!Number.isNaN(ts) && ts < soonest) soonest = ts;
    }
    if (!Number.isFinite(soonest)) return;
    this.addConf('device', this.hostcfgId, {
      cert_next_expiry: this.fmtTime(soonest),
      cert_expiring_soon: Math.floor((soonest - Date.now()) / 86400000),
    });
  }

  /** SMB + NFS shares → per-share config items (name, type, path, enabled). */
  async collectShares(api: ITruenasApi): Promise<void> {
    let smb: any[] = [];
    let nfs: any[] = [];
    try { smb = await api.smbShares(); } catch (err) { this.logger.debug(`sharing.smb.query failed: ${(err as Error).message}`, 1); }
    try { nfs = await api.nfsShares(); } catch (err) { this.logger.debug(`sharing.nfs.query failed: ${(err as Error).message}`, 1); }
    for (const s of smb ?? []) {
      const name = s.name || s.path || `smb-${s.id}`;
      this.addConf('share', this.getUuid('share', `smb:${name}`), {
        name, id: s.id, type: 'SMB', path: s.path, enabled: s.enabled === false ? 'No' : 'Yes',
      });
    }
    for (const s of nfs ?? []) {
      const path = Array.isArray(s.paths) ? s.paths.join(', ') : (s.path || '');
      const name = path || `nfs-${s.id}`;
      this.addConf('share', this.getUuid('share', `nfs:${name}`), {
        name, id: s.id, type: 'NFS', path, enabled: s.enabled === false ? 'No' : 'Yes',
      });
    }
  }

  /** System services → per-service config item (name, running state, autostart). */
  async collectServices(api: ITruenasApi): Promise<void> {
    let services: any[] = [];
    try { services = await api.serviceQuery(); } catch (err) { this.logger.debug(`service.query failed: ${(err as Error).message}`, 1); return; }
    for (const svc of services ?? []) {
      const name = svc.service ?? svc.name;
      if (!name) continue;
      this.addConf('service', this.getUuid('service', name), {
        name, id: svc.id ?? name,
        status: svc.state === 'RUNNING' ? 'Running' : 'Stopped',
        enabled: svc.enable ? 'Yes' : 'No',
      });
    }
  }

  /* --------------------------- outputs --------------------------- */

  buildArchitecture(): Partial<Architecture>[] {
    const arch: Partial<Architecture>[] = [
      {
        hw_type: HW_TYPE,
        subsystem: 'device',
        hostcfg_id: this.hostcfgId,
        item_id: this.hostcfgId,
        label: this.hostalias,
        parents: [],
      },
    ];
    for (const sub of ARCH_SUBSYSTEMS) {
      if (sub === 'device') continue;
      for (const [uuid, item] of Object.entries(this.conf[sub] ?? {})) {
        const archItem: Partial<Architecture> = {
          hw_type: HW_TYPE,
          subsystem: sub,
          hostcfg_id: this.hostcfgId,
          item_id: uuid,
          parents: [this.hostcfgId],
          label: (item.name as string) ?? sub,
        };
        if (item.lun_id) archItem.wwn = item.lun_id;
        if (sub === 'drive' || sub === 'volume' || sub === 'filesystem') {
          for (const poolUuid of item.pools ?? []) {
            if (poolUuid) archItem.parents!.push(poolUuid);
          }
        }
        arch.push(archItem);
      }
    }
    return arch;
  }

  getHealthStatus(): HealthStatusItem[] {
    return this.health;
  }

  /** Flatten CONF into { uuid -> attributes } with arrays joined (mirror clean_conf). */
  buildConfiguration(): Record<string, Record<string, unknown>> {
    const configuration: Record<string, Record<string, unknown>> = {};
    for (const sub of Object.keys(this.conf)) {
      for (const [uuid, item] of Object.entries(this.conf[sub])) {
        const clean: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(item)) {
          if (Array.isArray(v)) {
            if (v.length) clean[k] = v.map(x => (x != null ? x : '')).join(', ');
          } else {
            clean[k] = v;
          }
        }
        configuration[uuid] = clean;
      }
    }
    return configuration;
  }

  /* --------------------------- performance --------------------------- */

  /** Compute the [start,end] window and bucket count (mirror collect() in Truenas.pm). */
  setPerfWindow(lastPerfTsSec?: number): void {
    const now = Math.floor(Date.now() / 1000);
    this.perfEnd = now;
    if (!lastPerfTsSec || now - lastPerfTsSec > 3600) {
      this.perfStart = this.perfEnd - this.PERF_STEP * 8;
    } else {
      this.perfStart = lastPerfTsSec;
    }
    let count = Math.floor((this.perfEnd - this.perfStart) / this.PERF_STEP);
    if (count < 1) count = 1;
    if (count > 60) count = 60;
    this.perfCount = count;
  }

  /** Previous fetch's ZFS I/O counters (from service_data) for delta-rate computation. */
  setPreviousIo(counters?: Record<string, DevIo>, timeSec?: number): void {
    this.prevIoCounters = counters;
    this.prevIoTime = timeSec;
  }

  /** Previous fetch's per-core CPU jiffie counters (/proc/stat) for delta-percentage computation. */
  setPreviousCpu(counters?: Record<string, number[]>, timeSec?: number): void {
    this.prevCpuCounters = counters;
    this.prevCpuTime = timeSec;
  }

  /** Previous fetch's per-disk block-layer counters (/sys/block) for latency/busy/queue deltas. */
  setPreviousBlock(counters?: Record<string, number[]>, timeSec?: number): void {
    this.prevBlockStats = counters;
    this.prevBlockTime = timeSec;
  }

  /** Previous fetch's per-interface counters (/proc/net/dev) for bytes/packets/errors deltas. */
  setPreviousNet(counters?: Record<string, number[]>, timeSec?: number): void {
    this.prevNetCounters = counters;
    this.prevNetTime = timeSec;
  }

  /** Previous fetch's ARC counters (arcstats) for delta-rate computation. */
  setPreviousArc(counters?: Record<string, number>, timeSec?: number): void {
    this.prevArcCounters = counters;
    this.prevArcTime = timeSec;
  }

  /** Previous fetch's SCST iSCSI counters for delta-rate computation. */
  setPreviousIscsi(counters?: Record<string, IscsiCounter>, timeSec?: number): void {
    this.prevIscsiCounters = counters;
    this.prevIscsiTime = timeSec;
  }

  async collectPerf(api: ITruenasApi): Promise<void> {
    api.setApiVersion?.(this.versionNumber);
    await this.fetchAvailableMetrics(api);

    // SCALE (Linux) only. netdata reporting supplies `arcsize`; on older collectd-era SCALE those
    // graphs are absent and the calls fail gracefully — the /proc & /sys reads below cover everything
    // regardless of the reporting backend.
    this.logger.debug(`Collecting perf: ${this.perfCount} buckets of ${this.PERF_STEP}s`, 1);
    for (let i = 0; i < this.perfCount; i++) {
      const s = this.perfStart + i * this.PERF_STEP;
      const e = this.perfStart + (i + 1) * this.PERF_STEP;
      for (const g of BASE_REPORTING_GRAPHS) {
        await this.fetchReportingData(api, g, s, e);
      }
    }

    // ZFS pool I/O + errors: snapshot cumulative counters and derive per-disk rates from the delta
    // vs the previous fetch.
    this.ioCountersTime = Math.floor(Date.now() / 1000);
    this.ioCounters = await this.snapshotPoolIo(api);
    if (this.prevIoCounters && this.prevIoTime && this.ioCountersTime > this.prevIoTime) {
      this.applyPoolIoRates(this.prevIoCounters, this.ioCounters, this.prevIoTime, this.ioCountersTime);
    }

    // Per-disk latency / busy / queue (all disks) + throughput/IOPS for disks the ZFS topology
    // counters don't cover (e.g. the boot disk) — from the Linux block layer (/sys/block/<dev>/stat).
    await this.collectDiskStat(api);

    // Full CPU breakdown, ARC hit/miss/ratio + L2ARC, and per-target iSCSI I/O are NOT in the
    // netdata reporting API. They come from kernel stat files read via the filesystem API, with
    // rates/percentages derived from the previous-fetch delta — same pattern as ZFS pool I/O.
    await this.collectCpuStat(api);
    await this.collectMemInfo(api);
    await this.collectNetDev(api);
    await this.collectArcStats(api);
    await this.collectIscsiPerf(api);

    // API-based metrics: system load average, per-drive SMART temperature, and ZFS compression
    // ratio / snapshot usage per pool.
    this.emitSystemLoad();
    await this.collectDiskTemp(api);
    await this.collectDatasetStats(api);

    this.aggregateDrive();
    this.aggregatePerfPool();
    this.aggregatePort();
    this.aggregateIscsi();
    this.aggregateMemory();
    this.aggregateSystem();
    this.aggregateDevice();
  }

  private async fetchAvailableMetrics(api: ITruenasApi): Promise<void> {
    try {
      const graphs = await api.reportingGraphs();
      for (const g of graphs) this.availableMetrics[g.name] = g.identifiers;
      this.logger.debug(`Available reporting graphs: ${graphs.length}`, 1);
    } catch (err) {
      this.logger.error(`reporting.netdata_graphs failed: ${(err as Error).message}`);
    }
  }

  private async fetchReportingData(
    api: ITruenasApi,
    graph: string,
    start: number,
    end: number
  ): Promise<void> {
    const advertised = this.availableMetrics[graph];
    const ids: Array<string | undefined> =
      Array.isArray(advertised) && advertised.length ? advertised : [undefined];
    const map = REPORTING_METRIC_MAP[graph];
    const targetSub = map?.subsystem ?? graph;

    for (const id of ids) {
      let result;
      try {
        result = await api.reportingGetData([{ name: graph, ...(id ? { identifier: id } : {}) }], {
          start,
          end,
          aggregate: true,
        });
      } catch (err) {
        const code = (err as { code?: number }).code;
        const status = (err as { status?: number }).status;
        // graph name not in get_data whitelist: WS returns -32602, REST returns HTTP 422.
        if (code === -32602 || status === 422) {
          if (!this.rejectedGraphs.has(graph)) {
            this.rejectedGraphs.add(graph);
            this.logger.debug(`Graph '${graph}' not accepted by reporting API (whitelist) — skipping`, 1);
          }
          return;
        }
        this.logger.debug(`reporting ${graph}/${id ?? '-'} error: ${(err as Error).message}`, 1);
        continue;
      }

      const res = result?.[0];
      if (!res || !res.aggregations?.mean || Array.isArray(res.aggregations.mean)) continue;
      const endTime = res.end ?? end;
      const mean = res.aggregations.mean;

      if (graph !== 'cpu') {
        const deviceUuid = this.resolveReportingUuid(id, targetSub);
        for (const col of Object.keys(mean)) {
          const metric = map?.metrics[col] ?? col;
          this.setPerf(targetSub, deviceUuid, endTime, metric, mean[col]);
        }
      } else {
        for (const col of Object.keys(mean)) {
          const m = col.match(/^cpu(\d+)$/);
          if (!m) continue; // skip the aggregate "cpu" column
          const cpuId = m[1];
          const uuid = this.getUuid('cpu', cpuId);
          this.addConf('cpu', uuid, { name: cpuId });
          // netdata's reporting 'cpu' graph exposes only per-core total utilization %
          // (no user/system/nice/interrupt breakdown). Map it to cpu_system (busy) and
          // derive cpu_idle = 100 - busy. User/nice/interrupt aren't available from this API.
          const busy = mean[col];
          if (!Number.isFinite(busy)) continue; // no data for this core in the window
          this.setPerf('cpu', uuid, endTime, 'cpu_system', busy);
          this.setPerf('cpu', uuid, endTime, 'cpu_idle', Math.max(0, 100 - busy));
        }
      }
    }
  }

  /** Derive the device UUID for a reporting identifier (mirror the Perl id-parsing). */
  private resolveReportingUuid(id: string | undefined, targetSub: string): string {
    if (id) {
      let m = id.match(/\{uuid\}(\S+)/) ?? id.match(/\{serial_lunid\}(\S+)/);
      if (m) return m[1].replace(/-/g, '');
      m = id.match(/\{devicename\}(\S+)/);
      if (m) id = m[1];
      else {
        const pipe = id.match(/^(\S+)\s*\|/);
        if (pipe) id = pipe[1];
      }
    }
    return this.getUuid(targetSub, id ?? targetSub);
  }

  private setPerf(sub: string, uuid: string, time: number, metric: string, value: number): void {
    // Drop NaN/Infinity/null (e.g. reporting gaps) — don't persist bogus PERF points.
    if (!Number.isFinite(value)) return;
    (((this.perf[sub] ??= {})[uuid] ??= {})[time] ??= {})[metric] = value;
  }

  /** Snapshot cumulative ZFS I/O counters per physical disk from pool topology. */
  private async snapshotPoolIo(api: ITruenasApi): Promise<Record<string, DevIo>> {
    const snap: Record<string, DevIo> = {};
    try {
      const pools = await api.poolQuery();
      for (const p of pools) {
        for (const vd of ['data', 'log', 'cache', 'special', 'dedup'] as const) {
          for (const dev of p.topology?.[vd] ?? []) this.collectDevStats(dev, snap);
        }
      }
    } catch (err) {
      this.logger.debug(`snapshotPoolIo failed: ${(err as Error).message}`, 1);
    }
    return snap;
  }

  private collectDevStats(dev: TnPoolVdev, snap: Record<string, DevIo>): void {
    if (dev.children && dev.children.length) {
      for (const c of dev.children) this.collectDevStats(c, snap);
      return;
    }
    const name = (dev.disk ?? dev.device ?? '').replace(/p\d/, '');
    if (name && dev.stats?.ops && dev.stats?.bytes) {
      const st = dev.stats as { ops: number[]; bytes: number[]; read_errors?: number; write_errors?: number; checksum_errors?: number };
      snap[name] = {
        ops: st.ops,
        bytes: st.bytes,
        err: [st.read_errors ?? 0, st.write_errors ?? 0, st.checksum_errors ?? 0],
      };
    }
  }

  /**
   * Derive per-disk read/write rates from two ZFS counter snapshots and write them to
   * drive PERF. Pool/device I/O then falls out of the existing aggregation. ZFS ops/bytes
   * are indexed by zio_type ([1]=read, [2]=write); latency is not exposed here.
   */
  private applyPoolIoRates(
    s1: Record<string, DevIo>,
    s2: Record<string, DevIo>,
    t1: number,
    t2: number
  ): void {
    const dt = Math.max(1, t2 - t1); // seconds
    const perfTime = t2;
    const rate = (a?: number, b?: number) => Math.max(0, (b ?? 0) - (a ?? 0)) / dt;
    for (const name of Object.keys(s2)) {
      const a = s1[name];
      if (!a) continue; // no prior snapshot for this disk
      const b = s2[name];
      const uuid = this.getUuid('drive', name);
      this.setPerf('drive', uuid, perfTime, 'read', rate(a.bytes[1], b.bytes[1]));
      this.setPerf('drive', uuid, perfTime, 'write', rate(a.bytes[2], b.bytes[2]));
      this.setPerf('drive', uuid, perfTime, 'read_io', rate(a.ops[1], b.ops[1]));
      this.setPerf('drive', uuid, perfTime, 'write_io', rate(a.ops[2], b.ops[2]));
      // ZFS integrity: read/write/checksum error rates (cumulative counters → per-second delta).
      if (a.err && b.err) {
        const rErr = rate(a.err[0], b.err[0]);
        const wErr = rate(a.err[1], b.err[1]);
        const ckErr = rate(a.err[2], b.err[2]);
        this.setPerf('drive', uuid, perfTime, 'read_error', rErr);
        this.setPerf('drive', uuid, perfTime, 'write_error', wErr);
        this.setPerf('drive', uuid, perfTime, 'error_rate', rErr + wErr + ckErr);
      }
    }
  }

  /**
   * Full per-core CPU breakdown from /proc/stat (SCALE/Linux only). The netdata reporting `cpu`
   * graph exposes per-core busy % only; /proc/stat has the user/nice/system/interrupt/idle split.
   * Jiffie counters are cumulative → percentages come from the previous-fetch delta. Falls back to
   * the reporting cpu graph (busy% + core discovery) when the file can't be read.
   */
  private async collectCpuStat(api: ITruenasApi): Promise<void> {
    const content = await api.readFile('/proc/stat');
    if (!content) {
      this.logger.debug('/proc/stat unavailable — falling back to reporting cpu graph (busy% only)', 1);
      await this.fetchReportingData(api, CPU_REPORTING_GRAPH, this.perfStart, this.perfEnd);
      return;
    }
    // Per-core lines: "cpuN user nice system idle iowait irq softirq steal guest guest_nice"
    const cur: Record<string, number[]> = {};
    for (const line of content.split('\n')) {
      const m = line.match(/^cpu(\d+)\s+(.+)/);
      if (m) cur[m[1]] = m[2].trim().split(/\s+/).map(Number);
    }
    if (!Object.keys(cur).length) return;
    this.cpuCounters = cur;
    this.cpuCountersTime = Math.floor(Date.now() / 1000);
    for (const cpuId of Object.keys(cur)) this.addConf('cpu', this.getUuid('cpu', cpuId), { name: cpuId });

    const prev = this.prevCpuCounters;
    const dt = this.prevCpuTime ? this.cpuCountersTime - this.prevCpuTime : 0;
    if (!prev || dt <= 0) {
      this.logger.debug('/proc/stat: first snapshot, CPU breakdown available next fetch', 2);
      return;
    }
    const t = this.perfEnd;
    for (const [cpuId, c] of Object.entries(cur)) {
      const p = prev[cpuId];
      if (!p) continue;
      // idx: 0 user, 1 nice, 2 system, 3 idle, 4 iowait, 5 irq, 6 softirq, 7 steal (guest is in user)
      const d = c.map((v, i) => Math.max(0, v - (p[i] ?? 0)));
      const total = d.slice(0, 8).reduce((a, b) => a + b, 0);
      if (total <= 0) continue;
      const uuid = this.getUuid('cpu', cpuId);
      const pct = (x: number) => (x / total) * 100;
      this.setPerf('cpu', uuid, t, 'cpu_user', pct(d[0]));
      this.setPerf('cpu', uuid, t, 'cpu_nice', pct(d[1]));
      this.setPerf('cpu', uuid, t, 'cpu_system', pct(d[2] + (d[7] ?? 0))); // + steal
      this.setPerf('cpu', uuid, t, 'cpu_interrupt', pct((d[5] ?? 0) + (d[6] ?? 0))); // irq + softirq
      this.setPerf('cpu', uuid, t, 'cpu_idle', pct(d[3] + (d[4] ?? 0))); // idle + iowait
    }
  }

  /**
   * Memory detail + swap from /proc/meminfo (SCALE/Linux only). The netdata reporting `memory`
   * graph gives available bytes only; /proc/meminfo also has Active/Inactive/Cached and swap.
   * All gauges (no delta). Values are in kB → bytes. Falls back to the reporting `memory` graph
   * (free only) when the file can't be read. Emitted on the `memory` subsystem (folded into `system`
   * by aggregateSystem; memory_total/used/used_percent are then derived in aggregateMemory).
   */
  private async collectMemInfo(api: ITruenasApi): Promise<void> {
    const content = await api.readFile('/proc/meminfo');
    if (!content) {
      this.logger.debug('/proc/meminfo unavailable — falling back to reporting memory graph', 1);
      for (let i = 0; i < this.perfCount; i++) {
        await this.fetchReportingData(api, MEMORY_REPORTING_GRAPH, this.perfStart + i * this.PERF_STEP, this.perfStart + (i + 1) * this.PERF_STEP);
      }
      return;
    }
    const kb: Record<string, number> = {};
    for (const line of content.split('\n')) {
      const m = line.match(/^(\w+):\s+(\d+)\s*kB/);
      if (m) kb[m[1]] = Number(m[2]) * 1024;
    }
    const uuid = this.getUuid('memory', 'memory');
    const t = this.perfEnd;
    // "available" matches the reporting graph's free semantics (reclaimable incl. ARC).
    const free = kb.MemAvailable ?? kb.MemFree;
    if (free !== undefined) this.setPerf('memory', uuid, t, 'memory_free', free);
    if (kb.Active !== undefined) this.setPerf('memory', uuid, t, 'memory_active', kb.Active);
    if (kb.Inactive !== undefined) this.setPerf('memory', uuid, t, 'memory_inactive', kb.Inactive);
    if (kb.SwapTotal !== undefined) {
      this.setPerf('memory', uuid, t, 'swap_free', kb.SwapFree ?? 0);
      this.setPerf('memory', uuid, t, 'swap_used', Math.max(0, kb.SwapTotal - (kb.SwapFree ?? 0)));
    }
  }

  /**
   * Per-interface bytes / packets / errors from /proc/net/dev (SCALE/Linux only). The netdata
   * reporting `interface` graph gives rx/tx bytes only — no packet or error counters. Fields after
   * "<iface>:": 0 rx_bytes, 1 rx_packets, 2 rx_errs, ... 8 tx_bytes, 9 tx_packets, 10 tx_errs.
   * Cumulative → rates from the previous-fetch delta. Falls back to the reporting `interface`
   * graph (bytes only) when the file can't be read. Keyed by the port config UUID (interface name).
   */
  private async collectNetDev(api: ITruenasApi): Promise<void> {
    const content = await api.readFile('/proc/net/dev');
    if (!content) {
      this.logger.debug('/proc/net/dev unavailable — falling back to reporting interface graph (bytes only)', 1);
      await this.fetchReportingData(api, INTERFACE_REPORTING_GRAPH, this.perfStart, this.perfEnd);
      return;
    }
    const cur: Record<string, number[]> = {};
    for (const line of content.split('\n')) {
      const m = line.match(/^\s*([^:\s]+):\s*(.+)/);
      if (m) cur[m[1]] = m[2].trim().split(/\s+/).map(Number);
    }
    if (!Object.keys(cur).length) return;
    this.netCounters = cur;
    this.netCountersTime = this.perfEnd;

    const prev = this.prevNetCounters;
    const dt = this.prevNetTime ? this.netCountersTime - this.prevNetTime : 0;
    if (!prev || dt <= 0) {
      this.logger.debug('/proc/net/dev: first snapshot, NIC rates available next fetch', 2);
      return;
    }
    const t = this.perfEnd;
    // Only interfaces we have config for (skip lo, docker, etc.); keyed by the same port UUID.
    for (const [uuid, obj] of Object.entries(this.conf.port ?? {})) {
      const name = obj.name as string;
      const c = cur[name];
      const p = prev[name];
      if (!c || !p) continue;
      const rate = (i: number) => Math.max(0, (c[i] ?? 0) - (p[i] ?? 0)) / dt;
      this.setPerf('port', uuid, t, 'read', rate(0));
      this.setPerf('port', uuid, t, 'write', rate(8));
      this.setPerf('port', uuid, t, 'read_packet', rate(1));
      this.setPerf('port', uuid, t, 'write_packet', rate(9));
      this.setPerf('port', uuid, t, 'read_error', rate(2));
      this.setPerf('port', uuid, t, 'write_error', rate(10));
      this.setPerf('port', uuid, t, 'read_drop', rate(3));
      this.setPerf('port', uuid, t, 'write_drop', rate(11));
    }
  }

  /** System load average (1m/5m) from system.info — a gauge on the `system` subsystem at window end. */
  private emitSystemLoad(): void {
    if (!this.loadavg) return;
    const uuid = this.getUuid('system', this.hostcfgId);
    if (this.loadavg[0] !== undefined) this.setPerf('system', uuid, this.perfEnd, 'cpu_load_1m', this.loadavg[0]);
    if (this.loadavg[1] !== undefined) this.setPerf('system', uuid, this.perfEnd, 'cpu_load_5m', this.loadavg[1]);
  }

  /** Per-drive SMART temperature (°C) from disk.temperatures — null on VMs / unsupported disks. */
  private async collectDiskTemp(api: ITruenasApi): Promise<void> {
    let temps: Record<string, number | null>;
    try {
      temps = await api.diskTemperatures();
    } catch (err) {
      this.logger.debug(`disk.temperatures failed: ${(err as Error).message}`, 1);
      return;
    }
    if (!temps) return;
    for (const [uuid, obj] of Object.entries(this.conf.drive ?? {})) {
      const name = (obj.devname as string) || (obj.name as string);
      const temp = temps[name];
      if (typeof temp === 'number') this.setPerf('drive', uuid, this.perfEnd, 'temperature', temp);
    }
  }

  /**
   * ZFS compression ratio / saving and snapshot usage per pool, from pool.dataset.query. The pool's
   * root dataset (name == pool name) carries the pool-wide figures. compressratio is "1.01x" → 1.01;
   * saving = physical_used · (ratio − 1); snapshot usage = usedbysnapshots.
   */
  private async collectDatasetStats(api: ITruenasApi): Promise<void> {
    let datasets: Array<Record<string, any>>;
    try {
      datasets = await api.datasetQuery();
    } catch (err) {
      this.logger.debug(`pool.dataset.query failed: ${(err as Error).message}`, 1);
      return;
    }
    if (!datasets?.length) return;
    // pool name -> pool uuid (conf.pool is keyed by ZFS guid)
    const poolByName = new Map<string, string>();
    for (const [uuid, obj] of Object.entries(this.conf.pool ?? {})) poolByName.set(obj.name as string, uuid);

    const t = this.perfEnd;
    const num = (p: any): number => (p != null ? Number(p.parsed ?? p.rawvalue) : NaN);

    for (const ds of datasets) {
      const ratio = parseFloat((ds.compressratio && ds.compressratio.value) || '');
      const used = num(ds.used);
      const avail = num(ds.available);
      const snap = num(ds.usedbysnapshots);

      // The root dataset (name == pool name) IS the pool: fold its pool-wide compression /
      // snapshot figures onto the pool and create no dataset item for it.
      const poolUuid = poolByName.get(ds.name);
      if (poolUuid) {
        if (Number.isFinite(ratio)) {
          this.setPerf('pool', poolUuid, t, 'compression_ratio', ratio);
          if (Number.isFinite(used)) this.setPerf('pool', poolUuid, t, 'compression_saving', Math.max(0, used * (ratio - 1)));
        }
        if (Number.isFinite(snap)) this.setPerf('pool', poolUuid, t, 'snapshot_capacity_used', snap);
        continue;
      }

      // Split by ZFS type: zvols are block volumes (iSCSI LUNs), filesystem datasets are
      // filesystems (SMB/NFS shares) — two distinct subsystems, parent = the pool.
      const isZvol = ds.type === 'VOLUME';
      const sub = isZvol ? 'volume' : 'filesystem';
      const parentPool = poolByName.get(ds.pool);
      const uuid = this.getUuid(sub, ds.name);
      const vconf: ConfObject = {
        name: ds.name,
        id: ds.id ?? ds.name,
        type: isZvol ? 'Volume' : 'Filesystem',
        pool: ds.pool,
      };
      if (parentPool) vconf.pools = [parentPool];
      // zvols backing an iSCSI extent carry the extent's NAA WWN → volume↔VM topology mapping.
      if (isZvol) {
        const lun = this.zvolLun.get(ds.name);
        if (lun) vconf.lun_id = lun;
      }
      this.addConf(sub, uuid, vconf);

      if (Number.isFinite(used)) this.setPerf(sub, uuid, t, 'capacity_used', used);
      if (Number.isFinite(avail)) {
        this.setPerf(sub, uuid, t, 'capacity_free', avail);
        if (Number.isFinite(used)) {
          const total = used + avail;
          this.setPerf(sub, uuid, t, 'capacity_total', total);
          this.setPerf(sub, uuid, t, 'capacity_used_percent', total ? (used / total) * 100 : 0);
        }
      }
      if (Number.isFinite(ratio)) {
        this.setPerf(sub, uuid, t, 'compression_ratio', ratio);
        if (Number.isFinite(used)) this.setPerf(sub, uuid, t, 'compression_saving', Math.max(0, used * (ratio - 1)));
      }
      if (Number.isFinite(snap)) this.setPerf(sub, uuid, t, 'snapshot_capacity_used', snap);
    }
  }

  /**
   * ARC hit/miss/ratio, prefetch and L2ARC from /proc/spl/kstat/zfs/arcstats (SCALE/Linux only).
   * The reporting API exposes only `arcsize`; everything else lives in this kstat file. Counters
   * are cumulative → rates are the delta vs the previous fetch (gauges like l2_size are absolute).
   * Values land on the `cache` subsystem, which aggregateSystem() folds into `system` PERF.
   */
  private async collectArcStats(api: ITruenasApi): Promise<void> {
    const content = await api.readFile('/proc/spl/kstat/zfs/arcstats');
    if (!content) {
      this.logger.debug('arcstats unavailable via filesystem API — ARC hit/miss metrics skipped', 1);
      return;
    }
    const s = this.parseKstat(content);
    if (s.size === undefined && s.hits === undefined) return;

    this.arcCounters = s;
    this.arcCountersTime = Math.floor(Date.now() / 1000);
    const uuid = this.getUuid('cache', 'cache');
    const t = this.perfEnd;

    // l2_size is a gauge; cache_size comes from the arcsize reporting graph but fall back to kstat.
    this.setPerf('cache', uuid, t, 'cache_l2_size', s.l2_size ?? 0);
    if (this.perf.cache?.[uuid]?.[t]?.cache_size === undefined && s.size !== undefined) {
      this.setPerf('cache', uuid, t, 'cache_size', s.size);
    }

    const prev = this.prevArcCounters;
    const dt = this.prevArcTime ? this.arcCountersTime - this.prevArcTime : 0;
    if (!prev || dt <= 0) {
      this.logger.debug('arcstats: first snapshot, rates available next fetch', 2);
      return;
    }
    const rate = (k: string) => Math.max(0, (s[k] ?? 0) - (prev[k] ?? 0)) / dt;
    const dHits = rate('hits');
    const dMisses = rate('misses');
    this.setPerf('cache', uuid, t, 'cache_hit', rate('demand_data_hits'));
    this.setPerf('cache', uuid, t, 'cache_miss', rate('demand_data_misses'));
    this.setPerf('cache', uuid, t, 'cache_prefetch_hit', rate('prefetch_data_hits'));
    this.setPerf('cache', uuid, t, 'cache_prefetch_miss', rate('prefetch_data_misses'));
    this.setPerf('cache', uuid, t, 'cache_hit_ratio', dHits + dMisses > 0 ? (dHits / (dHits + dMisses)) * 100 : 0);
    this.setPerf('cache', uuid, t, 'cache_l2_read', rate('l2_read_bytes'));
    this.setPerf('cache', uuid, t, 'cache_l2_write', rate('l2_write_bytes'));
  }

  /** Parse the ZFS kstat table format: `name<ws>type<ws>value` per line → { name: value }. */
  private parseKstat(content: string): Record<string, number> {
    const out: Record<string, number> = {};
    for (const line of content.split('\n')) {
      const m = line.match(/^(\w+)\s+\d+\s+(\d+)\s*$/);
      if (m) out[m[1]] = Number(m[2]);
    }
    return out;
  }

  /**
   * Per-target iSCSI I/O from SCST session counters under
   * `/sys/kernel/scst_tgt/targets/iscsi/<iqn>/sessions/<session>/`. The reporting API has no
   * iSCSI metrics; SCST sysfs is the only source (SCALE only — Core uses CTL). Requires an active
   * session with real traffic. Cumulative counters → rates from the previous-fetch delta.
   */
  private async collectIscsiPerf(api: ITruenasApi): Promise<void> {
    let sessions: Array<{ initiator?: string; target?: string }>;
    try {
      sessions = await api.iscsiGlobalSessions();
    } catch (err) {
      this.logger.debug(`iscsi.global.sessions failed: ${(err as Error).message}`, 1);
      return;
    }
    if (!sessions?.length) {
      this.logger.debug('No active iSCSI sessions — no per-target I/O to collect', 1);
      return;
    }

    // Portal listen IPs + the API host are candidate SCST session-dir suffixes ("<initiator>#<ip>")
    // when the transport can't list the sessions directory (REST + sysfs).
    const candidateIps = await this.iscsiLocalIps(api);
    const counters: Record<string, IscsiCounter> = {};

    for (const sess of sessions) {
      const targetIqn = sess.target; // e.g. iqn.2005-10.org.freenas.ctl:ext01
      const initiator = sess.initiator;
      if (!targetIqn || !initiator) continue;
      const targetName = targetIqn.includes(':') ? targetIqn.split(':').pop()! : targetIqn;
      const targetUuid = this.getUuid('iscsi', targetName);
      const base = `/sys/kernel/scst_tgt/targets/iscsi/${targetIqn}/sessions`;

      // Find the session directory: list it (WebSocket) or derive "<initiator>#<ip>" (REST).
      let sessDirs = (await api.listDir(base)).filter(n => n.startsWith(`${initiator}#`) || n === initiator);
      if (!sessDirs.length) sessDirs = candidateIps.map(ip => `${initiator}#${ip}`);

      for (const dir of sessDirs) {
        const c = await this.readScstSession(api, `${base}/${dir}`);
        if (!c) continue;
        const agg = (counters[targetUuid] ??= { read_cmd: 0, read_kb: 0, write_cmd: 0, write_kb: 0 });
        agg.read_cmd += c.read_cmd;
        agg.read_kb += c.read_kb;
        agg.write_cmd += c.write_cmd;
        agg.write_kb += c.write_kb;
        break; // one live session dir per initiator/target
      }
    }

    if (!Object.keys(counters).length) {
      this.logger.debug('SCST session counters not readable (sysfs blocked or no live session)', 1);
      return;
    }
    this.iscsiCounters = counters;
    this.iscsiCountersTime = Math.floor(Date.now() / 1000);

    const prev = this.prevIscsiCounters;
    const dt = this.prevIscsiTime ? this.iscsiCountersTime - this.prevIscsiTime : 0;
    if (!prev || dt <= 0) {
      this.logger.debug('SCST iSCSI: first snapshot, rates available next fetch', 2);
      return;
    }
    const t = this.perfEnd;
    for (const [uuid, cur] of Object.entries(counters)) {
      const p = prev[uuid];
      if (!p) continue;
      const rate = (a: number, b: number) => Math.max(0, a - b) / dt;
      this.setPerf('iscsi', uuid, t, 'read', rate(cur.read_kb, p.read_kb) * 1024);
      this.setPerf('iscsi', uuid, t, 'write', rate(cur.write_kb, p.write_kb) * 1024);
      this.setPerf('iscsi', uuid, t, 'read_io', rate(cur.read_cmd, p.read_cmd));
      this.setPerf('iscsi', uuid, t, 'write_io', rate(cur.write_cmd, p.write_cmd));
    }
  }

  /**
   * Candidate local IPs for SCST session-dir names ("<initiator>#<ip>") when the transport can't
   * list the sessions directory (REST + sysfs): iSCSI portal listen addresses plus the device's
   * own NIC IP(s). Only used as a fallback — WebSocket lists the exact name directly.
   */
  private async iscsiLocalIps(api: ITruenasApi): Promise<string[]> {
    const ips = new Set<string>();
    try {
      for (const p of await api.iscsiPortalQuery()) {
        for (const l of p.listen ?? []) {
          const ip = l.ip ?? l.address;
          if (ip && ip !== '0.0.0.0' && ip !== '::') ips.add(ip);
        }
      }
    } catch {
      /* portals optional */
    }
    const deviceIps = (this.conf.device?.[this.hostcfgId]?.ip_address as string) ?? '';
    for (const ip of deviceIps.split(',')) if (ip.trim()) ips.add(ip.trim());
    return [...ips];
  }

  /** Read the four SCST session counter files; returns null if none are readable. */
  private async readScstSession(api: ITruenasApi, dir: string): Promise<IscsiCounter | null> {
    const [rc, rk, wc, wk] = await Promise.all([
      api.readFile(`${dir}/read_cmd_count`),
      api.readFile(`${dir}/read_io_count_kb`),
      api.readFile(`${dir}/write_cmd_count`),
      api.readFile(`${dir}/write_io_count_kb`),
    ]);
    if (rc == null && rk == null && wc == null && wk == null) return null;
    const num = (s: string | null) => {
      const n = Number((s ?? '').trim());
      return Number.isFinite(n) ? n : 0;
    };
    return { read_cmd: num(rc), read_kb: num(rk), write_cmd: num(wc), write_kb: num(wk) };
  }

  /** Derive iSCSI totals (data_rate / io_rate / block_size) from read/write, mirroring the Perl MS. */
  private aggregateIscsi(): void {
    for (const uuid of Object.keys(this.perf.iscsi ?? {})) {
      for (const time of Object.keys(this.perf.iscsi[uuid])) {
        const d = this.perf.iscsi[uuid][+time];
        d.data_rate = (d.read ?? 0) + (d.write ?? 0);
        d.io_rate = (d.read_io ?? 0) + (d.write_io ?? 0);
        d.block_size = this.calcBlockSize(d.io_rate, d.data_rate);
        d.block_size_r = this.calcBlockSize(d.read_io, d.read);
        d.block_size_w = this.calcBlockSize(d.write_io, d.write);
      }
    }
  }

  /**
   * Per-disk latency / busy / queue for every disk, plus throughput/IOPS for disks the ZFS topology
   * counters don't cover (boot disk etc.), from the Linux block layer (/sys/block/<dev>/stat),
   * SCALE only. Fields (cumulative): 0 read_ios, 2 read_sectors, 3 read_ticks(ms), 4 write_ios,
   * 6 write_sectors, 7 write_ticks(ms), 9 io_ticks(ms), 10 time_in_queue(ms).
   *   latency(ms) = Δticks/Δios · busy(%) = Δio_ticks/(dt·1000)·100 · queue = Δtime_in_queue/(dt·1000)
   *   throughput(B/s) = Δsectors·512/dt · IOPS = Δios/dt
   * Written at the ZFS-I/O timestamp so resp_t and io_rate share a drive time entry for pool weighting.
   */
  private async collectDiskStat(api: ITruenasApi): Promise<void> {
    // devname -> drive uuid, from the collected disk config (covers all disks, incl. the boot disk).
    const disks: Array<{ devname: string; name: string; uuid: string }> = [];
    for (const [uuid, obj] of Object.entries(this.conf.drive ?? {})) {
      const devname = (obj.devname as string) || (obj.name as string);
      if (devname) disks.push({ devname, name: (obj.name as string) ?? devname, uuid });
    }

    const cur: Record<string, number[]> = {};
    for (const d of disks) {
      const content = await api.readFile(`/sys/block/${d.devname}/stat`);
      if (!content) continue;
      const f = content.trim().split(/\s+/).map(Number);
      if (f.length >= 11) cur[d.devname] = f;
    }
    if (!Object.keys(cur).length) {
      this.logger.debug('/sys/block stats unavailable — drive latency/busy/queue skipped', 1);
      return;
    }
    this.blockStats = cur;
    this.blockStatsTime = this.ioCountersTime;

    const prev = this.prevBlockStats;
    const dt = this.prevBlockTime ? this.blockStatsTime - this.prevBlockTime : 0;
    if (!prev || dt <= 0) {
      this.logger.debug('/sys/block: first snapshot, latency available next fetch', 2);
      return;
    }
    const t = this.blockStatsTime;
    for (const d of disks) {
      const c = cur[d.devname];
      const p = prev[d.devname];
      if (!c || !p) continue;
      const delta = (i: number) => Math.max(0, (c[i] ?? 0) - (p[i] ?? 0));
      const readIo = delta(0);
      const writeIo = delta(4);
      this.setPerf('drive', d.uuid, t, 'resp_t_r', readIo > 0 ? delta(3) / readIo : 0);
      this.setPerf('drive', d.uuid, t, 'resp_t_w', writeIo > 0 ? delta(7) / writeIo : 0);
      this.setPerf('drive', d.uuid, t, 'disk_busy', Math.min(100, (delta(9) / (dt * 1000)) * 100));
      this.setPerf('drive', d.uuid, t, 'disk_queue', delta(10) / (dt * 1000));
      // Throughput/IOPS only where the ZFS topology counters didn't already provide it
      // (data-pool disks keep the ZFS-derived rates; the boot disk gets block-layer rates).
      if (!this.ioCounters[d.name]) {
        this.setPerf('drive', d.uuid, t, 'read', (delta(2) * 512) / dt);
        this.setPerf('drive', d.uuid, t, 'write', (delta(6) * 512) / dt);
        this.setPerf('drive', d.uuid, t, 'read_io', readIo / dt);
        this.setPerf('drive', d.uuid, t, 'write_io', writeIo / dt);
      }
    }
  }

  private aggregateDrive(): void {
    for (const uuid of Object.keys(this.perf.drive ?? {})) {
      for (const time of Object.keys(this.perf.drive[uuid])) {
        const d = this.perf.drive[uuid][+time];
        d.data_rate = (d.read ?? 0) + (d.write ?? 0);
        d.io_rate = (d.read_io ?? 0) + (d.write_io ?? 0);
        d.resp_t = (d.resp_t_r ?? 0) + (d.resp_t_w ?? 0);
      }
    }
  }

  private aggregatePerfPool(): void {
    const ioMetric: Record<string, string> = { resp_t: 'io_rate', resp_t_w: 'write_io', resp_t_r: 'read_io' };
    for (const poolUuid of Object.keys(this.conf.pool ?? {})) {
      const pool = this.conf.pool[poolUuid];
      const respData: Record<number, Record<string, Array<{ value: number; count: number }>>> = {};
      for (const driveUuid of pool.drives ?? []) {
        for (const time of Object.keys(this.perf.drive?.[driveUuid] ?? {})) {
          const t = +time;
          const dd = this.perf.drive[driveUuid][t];
          for (const metric of Object.keys(dd)) {
            if (!metric.startsWith('resp_')) {
              const name = metric + '_b';
              const cur = this.perf.pool?.[poolUuid]?.[t]?.[name] ?? 0;
              this.setPerf('pool', poolUuid, t, name, cur + (dd[metric] ?? 0));
            } else {
              ((respData[t] ??= {})[metric] ??= []).push({ value: dd[metric], count: dd[ioMetric[metric]] ?? 0 });
            }
          }
          const pt = this.perf.pool?.[poolUuid]?.[t];
          if (pt) {
            pt.block_size_b = this.calcBlockSize(pt.io_rate_b, pt.data_rate_b);
            pt.block_size_r_b = this.calcBlockSize(pt.read_io_b, pt.read_b);
            pt.block_size_w_b = this.calcBlockSize(pt.write_io_b, pt.write_b);
          }
        }
      }
      for (const time of Object.keys(respData)) {
        for (const metric of Object.keys(respData[+time])) {
          this.setPerf('pool', poolUuid, +time, metric + '_b', this.weightedAvg(respData[+time][metric]));
        }
      }
      // Capacity is point-in-time config data, not a reporting metric — emit it to PERF
      // independently of drive I/O so capacity graphs work on netdata backends that expose
      // no per-disk metrics (where the drive-perf loop above produces nothing).
      this.emitPoolCapacity(poolUuid, pool);
    }
  }

  /** Write pool capacity to PERF at existing pool timepoints, or at the window end if none. */
  private emitPoolCapacity(poolUuid: string, pool: ConfObject): void {
    const total = (pool.capacity_total as number) ?? 0;
    const free = (pool.capacity_free as number) ?? 0;
    const used = (pool.capacity_used as number) ?? 0;
    const existing = Object.keys(this.perf.pool?.[poolUuid] ?? {}).map(Number);
    const times = existing.length ? existing : [this.perfEnd];
    // Scrub / resilver progress → rebuild metrics (only while a scan is actively running).
    const scan = this.poolScan[poolUuid];
    const scanning = scan && (scan.state === 'SCANNING' || (scan.function && scan.state !== 'FINISHED'));
    const pending = scanning ? Math.max(0, (scan!.bytes_to_process ?? 0) - (scan!.bytes_processed ?? 0)) : 0;
    const secsLeft = scan?.total_secs_left ?? 0;
    const rebuildRate = scanning && secsLeft > 0 ? pending / secsLeft : 0;

    for (const t of times) {
      this.setPerf('pool', poolUuid, t, 'capacity_total', total);
      this.setPerf('pool', poolUuid, t, 'capacity_free', free);
      this.setPerf('pool', poolUuid, t, 'capacity_used', used);
      this.setPerf('pool', poolUuid, t, 'capacity_used_percent', total ? (used / total) * 100 : 0);
      if (scanning) {
        this.setPerf('pool', poolUuid, t, 'rebuild_pending', pending);
        this.setPerf('pool', poolUuid, t, 'rebuild_rate', rebuildRate);
      }
    }
  }

  private aggregatePort(): void {
    for (const uuid of Object.keys(this.perf.port ?? {})) {
      for (const time of Object.keys(this.perf.port[uuid])) {
        const p = this.perf.port[uuid][+time];
        p.data_rate = (p.read ?? 0) + (p.write ?? 0);
        p.packet_rate = (p.read_packet ?? 0) + (p.write_packet ?? 0);
        p.error_rate = (p.read_error ?? 0) + (p.write_error ?? 0);
      }
    }
  }

  private aggregateMemory(): void {
    const total = (this.conf.device?.[this.hostcfgId]?.memory as number) ?? 0;
    for (const uuid of Object.keys(this.perf.memory ?? {})) {
      for (const time of Object.keys(this.perf.memory[uuid])) {
        const m = this.perf.memory[uuid][+time];
        m.memory_total = total;
        m.memory_used = total - (m.memory_free ?? 0);
        m.memory_used_percent = total ? (m.memory_used / total) * 100 : 0;
      }
    }
  }

  private aggregateSystem(): void {
    const systemUuid = this.getUuid('system', this.hostcfgId);
    for (const src of ['memory', 'cache'] as const) {
      for (const uuid of Object.keys(this.perf[src] ?? {})) {
        for (const time of Object.keys(this.perf[src][uuid])) {
          const t = +time;
          for (const metric of Object.keys(this.perf[src][uuid][t])) {
            this.setPerf('system', systemUuid, t, metric, this.perf[src][uuid][t][metric] ?? 0);
          }
        }
      }
    }
  }

  private aggregateDevice(): void {
    // Latency is a rate, not a volume - summing it over the pools gives a meaningless number.
    // Weight each pool's latency by its matching IO rate, the same way aggregatePerfPool
    // weights drive latency inside a pool.
    const ioMetric: Record<string, string> = {
      resp_t_b: 'io_rate_b',
      resp_t_w_b: 'write_io_b',
      resp_t_r_b: 'read_io_b',
    };
    const respData: Record<number, Record<string, Array<{ value: number; count: number }>>> = {};

    for (const poolUuid of Object.keys(this.perf.pool ?? {})) {
      for (const time of Object.keys(this.perf.pool[poolUuid])) {
        const t = +time;
        for (const metric of Object.keys(this.perf.pool[poolUuid][t])) {
          const name = metric.replace(/_b$/, '');
          if (ioMetric[metric]) {
            ((respData[t] ??= {})[metric] ??= []).push({
              value: this.perf.pool[poolUuid][t][metric] ?? 0,
              count: this.perf.pool[poolUuid][t][ioMetric[metric]] ?? 0,
            });
          } else if (name !== 'capacity_used_percent' && !name.startsWith('block_size')) {
            const cur = this.perf.device?.[this.hostcfgId]?.[t]?.[name] ?? 0;
            this.setPerf('device', this.hostcfgId, t, name, cur + (this.perf.pool[poolUuid][t][metric] ?? 0));
          }
        }
        const dv = this.perf.device?.[this.hostcfgId]?.[t];
        if (dv && dv.capacity_total) dv.capacity_used_percent = (dv.capacity_used / dv.capacity_total) * 100;
      }
    }

    // the weighted average needs every pool of that timestamp collected first, hence a second pass
    for (const time of Object.keys(respData)) {
      for (const metric of Object.keys(respData[+time])) {
        this.setPerf(
          'device',
          this.hostcfgId,
          +time,
          metric.replace(/_b$/, ''),
          this.weightedAvg(respData[+time][metric])
        );
      }
    }
  }

  private calcBlockSize(ioRate?: number, dataRate?: number): number {
    if (ioRate === undefined || dataRate === undefined) return 0;
    return ioRate === 0 ? 0 : dataRate / ioRate;
  }

  private weightedAvg(items: Array<{ value: number; count: number }>): number {
    let sum = 0;
    let weight = 0;
    for (const it of items) {
      sum += it.value * it.count;
      weight += it.count;
    }
    return weight ? sum / weight : 0;
  }

  /** PERF for saveJSON2. memory/cache are dropped after being merged into system (clean_perf). */
  buildPerf(): Record<string, Record<string, Record<number, Record<string, number>>>> {
    delete this.perf.memory;
    delete this.perf.cache;
    return this.perf;
  }

  /* --------------------------- helpers --------------------------- */

  private fmtTime(ms?: number): string {
    if (!ms) return '';
    const d = new Date(ms);
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
  }

  /** "TrueNAS-25.10.4" | "25.10.4" -> 2510 (mirror get_version_number). */
  static parseVersion(str?: string): number | undefined {
    if (!str) return undefined;
    const m = str.match(/(?:TrueNAS(?:-SCALE)?)?-?(\d+)\.(\d+)/);
    return m ? parseInt(`${m[1]}${m[2]}`, 10) : undefined;
  }
}
