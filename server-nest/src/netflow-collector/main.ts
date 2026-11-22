import { startListeners, takeDatagramStats } from './decoders/listener';
import { NormalizedFlow } from './decoders/types';
import { ObjectLiteral } from 'typeorm';
import { createDataSource, getDataSource } from './dataSource';
import { NETFLOW_DEFAULTS, SettingKey } from '@dto/settings.dto';
import { Settings } from '@xormon/service/configuration/Settings';
import { NetflowAggTalkers, TalkerRole } from '@entity/metrics/netflow/netflowAggTalkers.entity';
import { NetflowAggConversations } from '@entity/metrics/netflow/netflowAggConversations.entity';
import { NetflowAggInterfaces, InterfaceDirection } from '@entity/metrics/netflow/netflowAggInterfaces.entity';
import { NetflowTotals } from '@entity/metrics/netflow/netflowTotals.entity';
import { NetflowBandwidth } from '@entity/metrics/netflow/netflowBandwidth.entity';
import { NetflowProtocolGroup } from '@entity/metrics/netflow/netflowProtocolGroup.entity';
import { NetflowApplication } from '@entity/metrics/netflow/netflowApplication.entity';
import { ApplicationCatalogEntry, APPLICATION_CATALOG, APPLICATION_FALLBACK_IDS, ProtocolGroup } from '@entity/metrics/netflow/netflowApplicationCatalog';
import { NetflowQosGroup } from '@entity/metrics/netflow/netflowQosGroup.entity';
import { QosCatalogEntry, QOS_CATALOG, QOS_FALLBACK_ID } from '@entity/metrics/netflow/netflowQosCatalog';

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------
// Debug only; the tables and graphs are built for a 5-minute step.
const FLUSH_MS        = parseInt(process.env.FLUSH_INTERVAL ?? '300000', 10);
// netflow_agg_conversations/_talkers/_interfaces retention comes from the
// migration (TableGenerator intervals / global retention settings).

// Settings -> Application -> NetFlow (settings table, NETFLOW_ keys),
// re-read on every flush so changes apply without a restart.
interface NetflowConfig {
  // false = collection paused: UDP ports closed, nothing stored
  enabled: boolean;
  port: number; // NetFlow v5/v9 + IPFIX
  sflowPort: number; // 0 = off (only when it collides with `port`)
  // Drop copies of the same flow reported by several exporters (see
  // dedupAcrossExporters()). Per-exporter totals/bandwidth/interfaces always
  // use every row.
  dedup: boolean;
  // A conversation (src/dst/protocol/port) whose bytes summed over the whole
  // flush interval don't reach this is dropped from netflow_agg_conversations.
  // Totals/bandwidth/protocol/application/qos still sum every row.
  minConversationBytes: number;
  // Of the conversations above the minimum, only this many largest (by bytes)
  // are written to netflow_agg_conversations; the rest is dropped there too.
  maxConversations: number;
  // Only this many largest (by bytes) talkers of each role (src, dst) are
  // written to netflow_agg_talkers; the rest is dropped there.
  maxTalkers: number;
}

let config: NetflowConfig = {
  enabled: NETFLOW_DEFAULTS.ENABLED,
  port: NETFLOW_DEFAULTS.PORT,
  sflowPort: NETFLOW_DEFAULTS.SFLOW_PORT,
  dedup: NETFLOW_DEFAULTS.DEDUP,
  minConversationBytes: NETFLOW_DEFAULTS.MIN_CONVERSATION_BYTES,
  maxConversations: NETFLOW_DEFAULTS.MAX_CONVERSATIONS,
  maxTalkers: NETFLOW_DEFAULTS.MAX_TALKERS,
};

const isPort = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 65535;

// Missing or invalid values fall back to the defaults.
async function loadConfig(): Promise<NetflowConfig> {
  const settings = await Settings.get({ prefix: 'NETFLOW' });
  SettingKey.NETFLOW.reType(settings);
  const s = settings as Record<string, unknown>;

  const port: number = isPort(s.NETFLOW_PORT) ? s.NETFLOW_PORT : NETFLOW_DEFAULTS.PORT;
  let sflowPort: number = isPort(s.NETFLOW_SFLOW_PORT) ? s.NETFLOW_SFLOW_PORT : NETFLOW_DEFAULTS.SFLOW_PORT;
  if (sflowPort === port) {
    console.error(`[config] sFlow port equals the NetFlow port ${port} — sFlow turned off`);
    sflowPort = 0;
  }
  const minBytes = s.NETFLOW_MIN_CONVERSATION_BYTES;
  const maxConversations = s.NETFLOW_MAX_CONVERSATIONS;
  const maxTalkers = s.NETFLOW_MAX_TALKERS;
  return {
    enabled: typeof s.NETFLOW_ENABLED === 'boolean' ? s.NETFLOW_ENABLED : NETFLOW_DEFAULTS.ENABLED,
    port,
    sflowPort,
    dedup: typeof s.NETFLOW_DEDUP === 'boolean' ? s.NETFLOW_DEDUP : NETFLOW_DEFAULTS.DEDUP,
    minConversationBytes: typeof minBytes === 'number' && minBytes >= 0 ? minBytes : NETFLOW_DEFAULTS.MIN_CONVERSATION_BYTES,
    maxConversations: typeof maxConversations === 'number' && Number.isInteger(maxConversations) && maxConversations > 0
      ? maxConversations : NETFLOW_DEFAULTS.MAX_CONVERSATIONS,
    maxTalkers: typeof maxTalkers === 'number' && Number.isInteger(maxTalkers) && maxTalkers > 0
      ? maxTalkers : NETFLOW_DEFAULTS.MAX_TALKERS,
  };
}

function describeConfig(c: NetflowConfig): string {
  return `collection ${c.enabled ? 'on' : 'off'}, NetFlow/IPFIX port ${c.port}, sFlow ${c.sflowPort ? `port ${c.sflowPort}` : 'off'}, `
    + `dedup ${c.dedup ? 'on' : 'off'}, min conversation ${c.minConversationBytes} B, max conversations ${c.maxConversations}, max talkers ${c.maxTalkers}`;
}

// Per-exporter items for metrics_netflow_totals/_bandwidth: one object_items
// row per exporter per subsystem, registered on first sight (ensureExporterItems).
type ExporterSubsystem = 'totals' | 'bandwidth';
function exporterItemId(exporterIp: string, subsystem: ExporterSubsystem): string {
  return `netflow_exp_${exporterIp.toLowerCase().replace(/[^a-z0-9]/g, '_')}_${subsystem}`;
}

// Fleet-wide (not per-exporter) synthetic item_ids backing the generic
// metrics_netflow_protocol/application/qos tables — fixed constants, not
// derived from observed data (see NetflowTraffic.ts).
const PROTOCOL_GROUP_IDS: Record<ProtocolGroup, string> = {
  tcp: 'netflow_fleet_tcp',
  udp: 'netflow_fleet_udp',
  icmp: 'netflow_fleet_icmp',
  other: 'netflow_fleet_other',
};

function protocolGroup(protocol: number): ProtocolGroup {
  if (protocol === 6) return 'tcp';
  if (protocol === 17) return 'udp';
  if (protocol === 1 || protocol === 58) return 'icmp'; // ICMP, ICMPv6
  return 'other';
}

// Fixed application ids from APPLICATION_CATALOG, keyed "<port>/<tcp|udp>";
// anything else falls back to APPLICATION_FALLBACK_IDS.
const KNOWN_APPLICATIONS: Record<string, ApplicationCatalogEntry> =
  Object.fromEntries(APPLICATION_CATALOG.map(e => [`${e.port}/${e.protocol}`, e]));

function protocolName(protocol: number): 'tcp' | 'udp' | null {
  if (protocol === 6) return 'tcp';
  if (protocol === 17) return 'udp';
  return null;
}

function classifyApplication(protocol: number, port: number): string {
  const pname = protocolName(protocol);
  const known = pname ? KNOWN_APPLICATIONS[`${port}/${pname}`] : undefined;
  return known ? known.id : APPLICATION_FALLBACK_IDS[protocolGroup(protocol)];
}

// classifyQos() maps each flow's DSCP marking to one of the fixed ids from
// QOS_CATALOG (see netflowQosCatalog.ts for why this is a static list, not
// a dynamic top-N ranking), falling back to QOS_FALLBACK_ID otherwise.
const KNOWN_QOS: Record<number, QosCatalogEntry> = Object.fromEntries(QOS_CATALOG.map(e => [e.dscp, e]));

function classifyQos(dscp: number): string {
  return KNOWN_QOS[dscp]?.id ?? QOS_FALLBACK_ID;
}

// ---------------------------------------------------------------------------
// Row shape buffered in memory between flushes
// ---------------------------------------------------------------------------
interface FlowRow {
  src_ip: string;
  dst_ip: string;
  src_port: number | null;
  dst_port: number | null;
  icmp_type?: number;
  icmp_code?: number;
  protocol: number | null;
  dscp: number | null;
  bytes: number;
  packets: number;
  exporter_ip: string;
  input_snmp: number | null;
  output_snmp: number | null;
}

let buffer: FlowRow[] = [];
let timer: NodeJS.Timeout | undefined;

// Upper bound of the buffer (roughly 150-200 MB of memory). Rows of a failed
// flush are kept for the next one, so while the database is down the buffer
// would grow by every interval's flows without it. Over the limit, new flows
// are dropped while receiving and the oldest ones when a failed flush puts
// its rows back.
const MAX_BUFFERED_FLOWS = 500_000;
// flows dropped because of MAX_BUFFERED_FLOWS since the last log line
let droppedFlows = 0;

// A NetFlow v5/v9 / IPFIX / sFlow record (decoders/), IPv4 or IPv6.
function bufferFlow(f: NormalizedFlow, exporterIp: string): void {
  if (buffer.length >= MAX_BUFFERED_FLOWS) {
    droppedFlows++;
    return;
  }
  buffer.push({
    src_ip:      f.src_ip,
    dst_ip:      f.dst_ip,
    src_port:    f.src_port,
    dst_port:    f.dst_port,
    icmp_type:   f.icmp_type,
    icmp_code:   f.icmp_code,
    protocol:    f.protocol,
    // DSCP = top 6 bits of the ToS / traffic class byte
    dscp:        f.tos != null ? (f.tos >> 2) & 0x3f : null,
    bytes:       f.bytes,
    packets:     f.packets,
    exporter_ip: exporterIp,
    input_snmp:  f.input_if,
    output_snmp: f.output_if,
  });
}

// Aggregation — computed from the in-memory buffer.
interface Accumulator { bytes: number; packets: number; flows: number; }

function bump<K, T extends Accumulator>(map: Map<K, T>, key: K, init: Omit<T, keyof Accumulator>, bytes: number, packets: number): void {
  let acc = map.get(key);
  if (!acc) {
    acc = { ...init, bytes: 0, packets: 0, flows: 0 } as T;
    map.set(key, acc);
  }
  acc.bytes   += bytes;
  acc.packets += packets;
  acc.flows   += 1;
}

// Row shapes of the createSchema() tables (no decorator class to infer from).
// bits_per_sec/flows_per_sec are per-flush rates ('avg' columns) next to the
// period totals, so the graphs read them as stored, without recomputing.
interface FleetTotalsRow { time: Date; item_id: string; bytes: number; packets: number; flows: number; flows_per_sec?: number; }
interface FleetBandwidthRow { time: Date; item_id: string; bits_per_sec: number; packets_per_sec: number; }
interface FleetProtocolGroupRow { time: Date; item_id: string; bytes: number; packets: number; flows: number; bits_per_sec?: number; packets_per_sec?: number; }
interface FleetApplicationRow { time: Date; item_id: string; bytes: number; packets: number; flows: number; bits_per_sec?: number; packets_per_sec?: number; }
interface FleetQosGroupRow { time: Date; item_id: string; bytes: number; packets: number; flows: number; bits_per_sec?: number; packets_per_sec?: number; }

interface Aggregates {
  talkers: NetflowAggTalkers[];
  conversations: NetflowAggConversations[];
  // above the minimum size but cut by maxConversations
  conversationsOverLimit: number;
  // cut by maxTalkers (both roles)
  talkersOverLimit: number;
  interfaces: NetflowAggInterfaces[];
  totals: FleetTotalsRow[];
  bandwidth: FleetBandwidthRow[];
  exporters: string[];
  protocolGroups: FleetProtocolGroupRow[];
  applications: FleetApplicationRow[];
  qosGroups: FleetQosGroupRow[];
}

// Service port heuristic: the lower port is usually the service side, in both
// directions of a conversation. 0 = no port info (e.g. ICMP).
function servicePortOf(r: FlowRow): number {
  const ports = [r.src_port, r.dst_port].filter((p): p is number => p != null);
  return ports.length > 0 ? Math.min(...ports) : 0;
}

// Same key as the netflow_agg_conversations grouping.
function conversationKey(r: FlowRow): string {
  return `${r.src_ip}|${r.dst_ip}|${r.protocol ?? 0}|${servicePortOf(r)}`;
}

// One flow as seen by any exporter: the 5-tuple, ICMP type/code in place of
// the ports.
function flowKey(r: FlowRow): string {
  return `${r.src_ip}|${r.dst_ip}|${r.protocol ?? 0}|${r.src_port ?? r.icmp_type ?? ''}|${r.dst_port ?? r.icmp_code ?? ''}`;
}

// Traffic crossing several exporters is reported by each of them. For a flow
// reported by more than one exporter in this flush, keep only the rows of the
// exporter that saw the most bytes of it (lower exporter IP on a tie).
// Heuristic: copies landing in different flush intervals, NAT between the
// exporters or different sampling rates are not recognised.
function dedupAcrossExporters(rows: FlowRow[]): { rows: FlowRow[]; duplicates: number } {
  const keys = rows.map(flowKey);
  const bytesByFlow = new Map<string, Map<string, number>>();
  rows.forEach((r, i) => {
    let byExporter = bytesByFlow.get(keys[i]);
    if (!byExporter) {
      byExporter = new Map();
      bytesByFlow.set(keys[i], byExporter);
    }
    byExporter.set(r.exporter_ip, (byExporter.get(r.exporter_ip) ?? 0) + r.bytes);
  });

  const winners = new Map<string, string>();
  for (const [key, byExporter] of bytesByFlow) {
    if (byExporter.size < 2) continue;
    let winner = '';
    let max = -1;
    for (const [exporter, bytes] of byExporter) {
      if (bytes > max || (bytes === max && exporter.localeCompare(winner) < 0)) {
        winner = exporter;
        max = bytes;
      }
    }
    winners.set(key, winner);
  }
  if (!winners.size) return { rows, duplicates: 0 };

  const kept = rows.filter((r, i) => (winners.get(keys[i]) ?? r.exporter_ip) === r.exporter_ip);
  return { rows: kept, duplicates: rows.length - kept.length };
}

// `rows` = everything received, `dedupedRows` = the same minus copies of a
// flow from other exporters (equal to `rows` when dedup is off).
function computeAggregates(rows: FlowRow[], dedupedRows: FlowRow[], bucket: Date): Aggregates {
  const talkers       = new Map<string, NetflowAggTalkers>();
  const conversations  = new Map<string, NetflowAggConversations>();
  const interfaces      = new Map<string, NetflowAggInterfaces>();
  const totals         = new Map<string, FleetTotalsRow>(); // per exporter
  const protoGroups    = new Map<ProtocolGroup, FleetProtocolGroupRow>();
  const applications    = new Map<string, FleetApplicationRow>();
  const qosGroups       = new Map<string, FleetQosGroupRow>();

  // Per exporter, every row — what each exporter itself saw: Throughput/
  // Flow Count/Bandwidth (stacked by exporter) and interfaces.
  for (const r of rows) {
    bump(totals, r.exporter_ip,
      { time: bucket, item_id: exporterItemId(r.exporter_ip, 'totals') }, r.bytes, r.packets);

    // Ingress/egress are independent counters — bumping both when present
    // is intentional, not double-counting.
    if (r.input_snmp != null) {
      bump(interfaces, `${r.exporter_ip}|${r.input_snmp}|in`,
        { time: bucket, exporter_ip: r.exporter_ip, if_index: r.input_snmp, direction: 'in' as InterfaceDirection }, r.bytes, r.packets);
    }
    if (r.output_snmp != null) {
      bump(interfaces, `${r.exporter_ip}|${r.output_snmp}|out`,
        { time: bucket, exporter_ip: r.exporter_ip, if_index: r.output_snmp, direction: 'out' as InterfaceDirection }, r.bytes, r.packets);
    }
  }

  // Fleet-wide, deduplicated across exporters.
  for (const r of dedupedRows) {
    const protocol = r.protocol ?? 0; // 0 = unknown/not decoded

    bump(protoGroups, protocolGroup(protocol),
      { time: bucket, item_id: PROTOCOL_GROUP_IDS[protocolGroup(protocol)] }, r.bytes, r.packets);

    bump(talkers, `${r.src_ip}|src`,
      { time: bucket, host_ip: r.src_ip, role: 'src' as TalkerRole }, r.bytes, r.packets);
    bump(talkers, `${r.dst_ip}|dst`,
      { time: bucket, host_ip: r.dst_ip, role: 'dst' as TalkerRole }, r.bytes, r.packets);

    const servicePort = servicePortOf(r);
    bump(conversations, conversationKey(r),
      { time: bucket, src_ip: r.src_ip, dst_ip: r.dst_ip, protocol, service_port: servicePort }, r.bytes, r.packets);

    const appId = classifyApplication(protocol, servicePort);
    bump(applications, appId, { time: bucket, item_id: appId }, r.bytes, r.packets);

    // Bumped once per record (like applications/conversations above), so
    // SUM(flows) grouped by bucket is an accurate total with no double count.
    const dscp = r.dscp ?? 0; // 0 = unmarked/best effort
    const qosId = classifyQos(dscp);
    bump(qosGroups, qosId, { time: bucket, item_id: qosId }, r.bytes, r.packets);
  }

  // Per-second rate for the Bandwidth tab (separate 'avg' table, see
  // netflowBandwidth.entity.ts); bytes/packets stay period totals.
  const flushSeconds = FLUSH_MS / 1000;
  const withRates = <T extends Accumulator>(rows: T[]) => rows.map(r => ({ ...r, bits_per_sec: (r.bytes * 8) / flushSeconds, packets_per_sec: r.packets / flushSeconds }));
  const bandwidth: FleetBandwidthRow[] = [...totals.entries()].map(([exporterIp, t]) => ({
    time: bucket,
    item_id: exporterItemId(exporterIp, 'bandwidth'),
    bits_per_sec: (t.bytes * 8) / flushSeconds,
    packets_per_sec: t.packets / flushSeconds,
  }));

  // Filtered after the loop: a single flow can't know its conversation's
  // total for the interval until every row has been summed.
  const aboveMin = [...conversations.values()].filter(c => c.bytes >= config.minConversationBytes);
  const conversationRows = aboveMin.sort((a, b) => b.bytes - a.bytes).slice(0, config.maxConversations);

  // The largest talkers of each role; a role with few talkers doesn't give
  // its unused share to the other one.
  const largestTalkers = (role: TalkerRole) => [...talkers.values()]
    .filter(t => t.role === role).sort((a, b) => b.bytes - a.bytes).slice(0, config.maxTalkers);
  const talkerRows = [...largestTalkers('src'), ...largestTalkers('dst')];

  return {
    talkers: talkerRows,
    talkersOverLimit: talkers.size - talkerRows.length,
    conversations: conversationRows,
    conversationsOverLimit: aboveMin.length - conversationRows.length,
    interfaces: [...interfaces.values()],
    totals: [...totals.values()].map(t => ({ ...t, flows_per_sec: t.flows / flushSeconds })),
    bandwidth,
    exporters: [...totals.keys()],
    protocolGroups: withRates([...protoGroups.values()]),
    applications: withRates([...applications.values()]),
    qosGroups: withRates([...qosGroups.values()]),
  };
}

// Bulk insert, chunked (same pattern as AppService.saveMetrics).
const CHUNK_SIZE = 1000;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function chunkedInsert<T extends ObjectLiteral>(entity: any, rows: T[]): Promise<void> {
  if (rows.length === 0) return;
  const repository = getDataSource().getRepository<T>(entity);
  for (let i = 0; i < rows.length; i += CHUNK_SIZE) {
    const chunk = rows.slice(i, i + CHUNK_SIZE);
    await repository.createQueryBuilder().insert().values(chunk).orIgnore().execute();
  }
}

// Exporter registration: graphs need an object_items row per exporter per
// subsystem. Label = IP (editable; ON CONFLICT DO NOTHING keeps edits). An IP
// is remembered only after both inserts succeed, so failures retry next flush.
const registeredExporters = new Set<string>();

async function ensureExporterItems(exporterIps: string[]): Promise<void> {
  for (const ip of exporterIps) {
    if (registeredExporters.has(ip)) continue;
    for (const subsystem of ['totals', 'bandwidth'] as const) {
      await getDataSource().query(
        `INSERT INTO object_items (item_id, label, object_id, hw_type, subsystem)
         VALUES ($1, $2, $1, 'netflow', $3)
         ON CONFLICT (item_id) DO NOTHING`,
        [exporterItemId(ip, subsystem), ip, subsystem]
      );
    }
    registeredExporters.add(ip);
  }
}

// A normal monitored device's object_items row gets its updated_at
// refreshed on every poll, which is what keeps CleanupTask's hourly
// cleanUpMoreFrequentItems() (tasks-server/cleanup.task.ts) from treating
// it as stale after GLOB_REMOVE_FROM_MENU days (default 30) and soft-
// deleting it. Our netflow items (per-exporter totals/bandwidth, plus the
// fixed protocol/application/qos catalogs seeded once by the migration)
// have no such polling loop, so without this they eventually get swept up
// by that same cleanup like an inactive device would. One cheap blanket
// UPDATE per flush keeps every netflow item's updated_at current — and
// also clears deleted_at, self-healing if one was already caught.
async function touchNetflowObjectItems(): Promise<void> {
  await getDataSource().query(
    `UPDATE object_items SET updated_at = now(), deleted_at = NULL WHERE hw_type = 'netflow'`
  );
}

// ---------------------------------------------------------------------------
// Flush — process the buffer and store to DB
// ---------------------------------------------------------------------------
async function flush(): Promise<void> {
  // before the empty-buffer return: a wrong port means no data ever arrives
  await refreshConfig();
  if (!config.enabled) {
    buffer = [];
    return;
  }
  if (buffer.length === 0) return;

  const rows = buffer;
  buffer = [];
  const datagrams = takeDatagramStats();

  // Bucket = start of the current flush interval, applied to the whole
  // batch. Simpler than per-record windowing; a handful of flows near a
  // boundary may land in the adjacent bucket — acceptable first pass.
  const bucket = new Date(Math.floor(Date.now() / FLUSH_MS) * FLUSH_MS);
  const { rows: dedupedRows, duplicates } = config.dedup ? dedupAcrossExporters(rows) : { rows, duplicates: 0 };
  const { talkers, talkersOverLimit, conversations, conversationsOverLimit, interfaces, totals, bandwidth, exporters, protocolGroups, applications, qosGroups } = computeAggregates(rows, dedupedRows, bucket);

  try {
    await ensureExporterItems(exporters);
    await touchNetflowObjectItems();
    await chunkedInsert(NetflowAggTalkers, talkers);
    await chunkedInsert(NetflowAggConversations, conversations);
    await chunkedInsert(NetflowAggInterfaces, interfaces);
    await chunkedInsert(NetflowTotals, totals);
    await chunkedInsert(NetflowBandwidth, bandwidth);
    await chunkedInsert(NetflowProtocolGroup, protocolGroups);
    await chunkedInsert(NetflowApplication, applications);
    await chunkedInsert(NetflowQosGroup, qosGroups);

    console.log(
      `[${new Date().toISOString()}] flushed ${rows.length} flows — `
      + `talkers:${talkers.length} conversations:${conversations.length} interfaces:${interfaces.length} `
      + `exporters:${exporters.length} protocolGroups:${protocolGroups.length} applications:${applications.length} `
      + `qosGroups:${qosGroups.length} `
      + `datagrams netflow5:${datagrams.netflow5} netflow9:${datagrams.netflow9} ipfix:${datagrams.ipfix} sflow:${datagrams.sflow}`
      + (datagrams.unknown ? ` unknown:${datagrams.unknown}` : '')
      + (datagrams.errors ? ` errors:${datagrams.errors}` : '')
      + (duplicates ? ` duplicates:${duplicates}` : '')
      + (conversationsOverLimit ? ` conversationsOverLimit:${conversationsOverLimit}` : '')
      + (talkersOverLimit ? ` talkersOverLimit:${talkersOverLimit}` : '')
      + (droppedFlows ? ` droppedFlows:${droppedFlows}` : '')
    );
    droppedFlows = 0;
  } catch (err) {
    // keep rows for retry on next cycle, the newest ones up to the limit
    buffer = rows.concat(buffer);
    if (buffer.length > MAX_BUFFERED_FLOWS) {
      droppedFlows += buffer.length - MAX_BUFFERED_FLOWS;
      buffer = buffer.slice(-MAX_BUFFERED_FLOWS);
    }
    console.error(`flush error — ${buffer.length} flows kept for retry`
      + (droppedFlows ? `, ${droppedFlows} dropped over the buffer limit` : '') + ':', (err as Error).message);
  }
}

// ---------------------------------------------------------------------------
// Collector — UDP listeners and decoders live in decoders/
// ---------------------------------------------------------------------------
// Open listeners and the ports they are bound to; undefined = none open.
let listeners: { ports: string; close: () => Promise<void> } | undefined;

const portsOf = (c: NetflowConfig) => `${c.port}/${c.sflowPort}`;

async function openListeners(c: NetflowConfig): Promise<void> {
  const close = await startListeners(c.port, c.sflowPort, datagram => {
    for (const f of datagram.flows) bufferFlow(f, datagram.exporterIp);
  });
  listeners = { ports: portsOf(c), close };
}

async function closeListeners(): Promise<void> {
  const open = listeners;
  listeners = undefined;
  await open?.close();
}

// Ports from the settings that could not be bound; not retried until the
// settings change, so working listeners aren't reopened on every flush.
let rejectedPorts: string | undefined;

// Picks up settings changed in the UI. Listeners are closed while collection
// is off and reopened when it is turned on or a port changed. A failed read
// keeps the last good configuration.
async function refreshConfig(): Promise<void> {
  let next: NetflowConfig;
  try {
    next = await loadConfig();
  } catch (err) {
    console.error('[config] could not read settings — keeping the current ones:', (err as Error).message);
    return;
  }

  if (!next.enabled) {
    rejectedPorts = undefined;
    if (listeners) {
      await closeListeners();
      buffer = []; // flows received since the last flush are dropped
      takeDatagramStats();
    }
  } else if (listeners?.ports !== portsOf(next) && portsOf(next) !== rejectedPorts) {
    const previous = listeners ? config : undefined;
    await closeListeners();
    try {
      await openListeners(next);
      rejectedPorts = undefined;
    } catch (err) {
      // e.g. the port is taken: go back to the ports that worked
      rejectedPorts = portsOf(next);
      console.error(`[config] ${(err as Error).message}`
        + (previous ? ` — keeping NetFlow/IPFIX port ${previous.port}, sFlow ${previous.sflowPort || 'off'}` : ' — not collecting'));
      if (previous) await openListeners(previous);
    }
  }

  // while the wanted ports are rejected, keep the ones actually in use
  const effective = listeners && listeners.ports !== portsOf(next) ? { ...next, port: config.port, sflowPort: config.sflowPort } : next;
  if (describeConfig(effective) !== describeConfig(config)) {
    console.log(`[config] changed: ${describeConfig(effective)}`);
  }
  config = effective;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function shutdown(signal: string): Promise<void> {
  console.log(`\n${signal} — flushing remaining flows…`);
  clearInterval(timer);
  await flush();
  await getDataSource().destroy();
  process.exit(0);
}

process.on('SIGINT',  () => { shutdown('SIGINT').catch(() => process.exit(1)); });
process.on('SIGTERM', () => { shutdown('SIGTERM').catch(() => process.exit(1)); });

async function main(): Promise<void> {
  await createDataSource();
  config = await loadConfig();
  console.log(`[config] ${describeConfig(config)}`);

  if (config.enabled) await openListeners(config);
  timer = setInterval(() => { flush().catch(err => console.error('flush error:', err)); }, FLUSH_MS);
}

main().catch((err) => {
  console.error('netflow-collector failed to start:', err);
  process.exit(1);
});
