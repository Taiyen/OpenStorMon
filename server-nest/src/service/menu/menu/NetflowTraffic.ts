import { HttpStatus } from '@nestjs/common';
import { Request } from 'express';
import { XormonException } from '@xormon/exception/xormon.exception';
import { In } from 'typeorm';
import { BOX_TYPE } from '@const/pageResponse.constants';
import { ClassKey } from '@const/class.constants';
import { HwTypeKey } from '@const/hwTypeKey.constants';
import { Box, GraphTableProperty, GraphTablePropertyItem, Help, HtmlTextBox, Page, Tab } from '@dto/pageResponse.dto';
import { NetflowDimension, TimeseriesCustom } from '@dto/timeseriesRequest.dto';
import { getDataSource } from '@xormon/config/dataSource';
import { License } from '@xormon/config/License';
import { ObjectItem } from '@entity/objectItem.entity';
import { ItemIp } from '@entity/itemIp.entity';
import { ItemInterface } from '@entity/itemInterface.entity';
import { AgentMapping } from '@entity/agentMapping.entity';
import { APPLICATION_CATALOG, APPLICATION_FALLBACK_IDS } from '@entity/metrics/netflow/netflowApplicationCatalog';
import { QOS_CATALOG, QOS_FALLBACK_ID } from '@entity/metrics/netflow/netflowQosCatalog';
import { LanSimplePage } from './Lan';
import { TabFactory, MPDefault, MetricWithDefault, TabOptions } from './TabFactory';
import { Topology } from './Topology';
import { URL } from './URL';
import { createLazyContentURL } from './MenuDefinitions';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import { ITEM_STATUS } from '@const/aclResponse.constants';
import { NetflowItem, NetflowTimeseries } from '@xormon/service/metrics/netflow/NetflowTimeseries';
import { PerformanceBuilder } from '@xormon/service/metrics/PerformanceBuilder';
import { NETFLOW_DIMENSION_LABELS } from '@xormon/service/metrics/netflow/netflowLabels';

// Fleet-wide NetFlow reports ("Traffic" menu item, global LAN level — a
// summary across all exporters, not per-device), modeled on ManageEngine
// NetFlow Analyzer's Flow Count / Traffic / Interface / Application /
// Source / Destination / QoS / Conversation views.

// Tabs split into subtabs by metric: rates (Bandwidth = bits/s, Packets/s,
// flows/s — 'avg' columns, stored by the collector / aggregates) and
// per-bucket totals (Throughput = bytes, Packets — 'sum' columns, only the
// last year).
function stacked(metric: string): MetricWithDefault {
  return { metric, default: MPDefault.AREA_STACKED };
}

function subTabsTab(title: string, subsystem: string, help: Help, subTabs: [string, Box[]][]): Tab {
  const tabId = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, '_');
  return {
    title,
    content: [],
    subTabs: subTabs.map(([subTitle, content]) => ({ title: subTitle, tabId: `${tabId(title)}_${tabId(subTitle)}`, subsystem, content, help })),
    help,
  };
}

// Bandwidth (bits/s), Throughput (bytes), Packets, Packets/s — `rateBoxes` /
// `totalBoxes` build the graph(s) of a rate / total metric
function trafficTab(title: string, subsystem: string, help: Help, rateBoxes: (metric: string) => Box[], totalBoxes: (metric: string) => Box[]): Tab {
  return subTabsTab(title, subsystem, help, [
    ['Bandwidth', rateBoxes('bits_per_sec')],
    ['Throughput', totalBoxes('bytes')],
    ['Packets', totalBoxes('packets')],
    ['Packets/s', rateBoxes('packets_per_sec')],
  ]);
}

// Source/Destination/Conversation: series are observed IPs/conversations,
// not object_items, so these graphs use the timeseries API's custom netflow
// source (TimeseriesRequestDTO.custom.netflow -> NetflowTimeseries.ts).
// Their item list is resolved here, when the page is generated: the keys of
// the graph ranges (day/week/month/year), at most the 1000 largest of each
// range (NetflowTimeseries.items()), become the box uuids (the request's
// `top` picks the shown ones, like in the generic graphs), and every
// key column besides the first (the series name, `nameLabel` header) a
// GraphTableProperty column. Metric definitions come from the
// 'conversations' subsystem (Lan.ts).
const CUSTOM_RANGES = [86400, 7 * 86400, 30 * 86400, 365 * 86400];
// Conversation keeps only a week of data
const CONVERSATION_RANGES = [86400, 7 * 86400];

async function customItems(netflow: TimeseriesCustom['netflow'], ranges: number[]): Promise<NetflowItem[]> {
  const end = Math.floor(Date.now() / 1000);
  const items = new Map<string, NetflowItem>();
  for (const range of ranges) {
    for (const item of await new PerformanceBuilder().getNetflowItems(netflow, end - range, end)) {
      if (!items.has(item.uuid)) items.set(item.uuid, item);
    }
  }
  return [...items.values()];
}

// IP key columns that get a monitored-item column next to them
const ITEM_COLUMNS: Partial<Record<NetflowDimension, string>> = {
  src_ip: 'Source Item',
  dst_ip: 'Destination Item',
};

// Monitored item (object_items label + page link) of each IP found in
// item_ips. An item without a page (URL) is usually an interface item — then
// its owner from item_interfaces (interface_item_id -> item_id) is shown as
// "Server (interface name)". An agent mapped to a real host (agent_mappings,
// ObjectItem.agent_host) is shown as that host. Items with their own page
// win; an IP shared by several items shows the first one by label, an IP
// without any stays empty.
async function ipItems(ips: string[]): Promise<Map<string, GraphTablePropertyItem>> {
  const result = new Map<string, GraphTablePropertyItem>();
  if (!ips.length) return result;

  const rows = await getDataSource().getRepository(ItemIp).createQueryBuilder('ip')
    .innerJoinAndSelect('ip._item', 'item')
    .where('ip.ip = ANY(CAST(:ips AS inet[]))', { ips })
    .orderBy('item.label', 'ASC')
    .getMany();
  if (!rows.length) return result;

  const urlOf = (item: ObjectItem) => URL.generate(item.hw_type, item.subsystem, item.item_id);
  const ipOf = (row: ItemIp) => row.ip.replace(/\/(32|128)$/, '');

  // owners of interface items
  const interfaces = await getDataSource().getRepository(ItemInterface).find({
    where: { interface_item_id: In([...new Set(rows.map(row => row.item_id))]) },
    relations: { _item: true },
  });

  // real hosts of agent items (agent_mappings.agent_id -> item_id)
  const candidateIds = [...new Set([...rows.map(row => row.item_id), ...interfaces.filter(intf => intf._item).map(intf => intf.item_id)])];
  const mappings = await getDataSource().getRepository(AgentMapping).find({
    where: { agent_id: In(candidateIds) },
    relations: { _item: true },
  });
  const hostOf = new Map<string, ObjectItem>();
  for (const mapping of mappings) {
    if (mapping._item && urlOf(mapping._item) && !hostOf.has(mapping.agent_id)) {
      hostOf.set(mapping.agent_id, mapping._item);
    }
  }
  // item to show: its mapped host, if any
  const shown = (item: ObjectItem) => hostOf.get(item.item_id) ?? item;

  for (const row of rows) {
    const item = shown(row._item);
    const url = urlOf(item);
    if (url && !result.has(ipOf(row))) {
      result.set(ipOf(row), { value: item.label, url });
    }
  }

  const ownerOf = new Map<string, { owner: ObjectItem; name: string; }>();
  for (const intf of interfaces) {
    const owner = intf._item ? shown(intf._item) : undefined;
    if (owner && urlOf(owner) && !ownerOf.has(intf.interface_item_id)) {
      ownerOf.set(intf.interface_item_id, { owner, name: intf.interface_name });
    }
  }

  for (const row of rows) {
    const intf = ownerOf.get(row.item_id);
    if (intf && !result.has(ipOf(row))) {
      result.set(ipOf(row), { value: `${intf.owner.label} (${intf.name || row._item.label})`, url: urlOf(intf.owner) });
    }
  }
  return result;
}

// One GraphTableProperty per key column besides the first (the series name),
// plus a monitored-item column after each src/dst IP column
async function customProperties(dimensions: NetflowDimension[], items: NetflowItem[]): Promise<GraphTableProperty[]> {
  const ipDimensions = dimensions.map((d, i) => [d, i] as const).filter(([d]) => ITEM_COLUMNS[d]);
  const itemsByIp = await ipItems([...new Set(ipDimensions.flatMap(([, i]) => items.map(item => item.values[i])))]);

  const properties: GraphTableProperty[] = [];
  dimensions.forEach((dimension, i) => {
    if (i > 0) {
      properties.push({
        label: NETFLOW_DIMENSION_LABELS[dimension],
        search: true,
        values: Object.fromEntries(items.map(item => [item.uuid, { value: item.values[i] }])),
      });
    }
    if (ITEM_COLUMNS[dimension]) {
      properties.push({
        label: ITEM_COLUMNS[dimension],
        search: true,
        // empty value for an IP without a monitored item — every uuid has one
        values: Object.fromEntries(items.map(item => [item.uuid, itemsByIp.get(item.values[i]) ?? { value: '' }])),
      });
    }
  });
  return properties;
}

// Conversation (`conversation` = true): rates only last day + last week,
// totals only last week at 1-hour resolution — the key space is too
// large for meaningful month/year graphs, only a week of data is kept.
async function customTab(title: string, netflow: TimeseriesCustom['netflow'], help: Help, nameLabel?: string, conversation = false): Promise<Tab> {
  return await buildCustomTab(title, netflow, help, nameLabel, conversation) ?? noExporterTab(title, help);
}

// null = no data for the tab
async function buildCustomTab(title: string, netflow: TimeseriesCustom['netflow'], help: Help, nameLabel?: string, conversation = false): Promise<Tab | null> {
  const items = await customItems(netflow, conversation ? CONVERSATION_RANGES : CUSTOM_RANGES);
  if (!items.length) return null;

  const factory = new TabFactory(ClassKey.LAN, HwTypeKey.NETFLOW, 'conversations', items.map(i => i.uuid));
  const dimensions = NetflowTimeseries.dimensions(netflow);
  const options: TabOptions = {
    custom: { netflow },
    label: nameLabel ?? NETFLOW_DIMENSION_LABELS[dimensions[0]],
    // aggregated = series are items (one line per key), not metrics of a single item
    setAggregated: true,
    properties: await customProperties(dimensions, items),
  };
  if (conversation) {
    return trafficTab(title, 'conversations', help, metric => [
      factory.buildBox(stacked(metric), BOX_TYPE.SingleGraphBox, 'day', options),
      factory.buildBox(stacked(metric), BOX_TYPE.SingleGraphBox, 'week', options),
    ], metric => [
      factory.buildBox(stacked(metric), BOX_TYPE.SingleGraphBox, 'week', { ...options, overrideInterval: 60 }),
    ]);
  }
  return trafficTab(title, 'conversations', help,
    metric => [factory.buildBox(stacked(metric), BOX_TYPE.FourGraphBox, undefined, options)],
    metric => [factory.buildBox(stacked(metric), BOX_TYPE.SingleGraphBox, 'year', options)]);
}

const CONVERSATION_DIMENSIONS: NetflowDimension[] = ['src_ip', 'dst_ip', 'protocol', 'service_port'];
const NETFLOW_HELP: Help = { url: 'https://xormon.com/LAN-NetFlow.php', text: 'How it works?' };

// lazy tab of a device page: LanNetflowPage.getTab(NETFLOW_DEVICE_TAB) with ?item_id=
const NETFLOW_DEVICE_TAB = 'device';
const NETFLOW_TAB_TITLE = 'NetFlow';

// IP addresses assigned directly to the item (not to its children), plus
// those of the agent mapped to it (agent_mappings item_id -> agent_id) — the
// agent often knows IPs the item itself (e.g. a VM) doesn't
async function itemIps(itemId: string): Promise<string[]> {
  const mappings = await getDataSource().getRepository(AgentMapping).find({ where: { item_id: itemId } });
  const ids = [itemId, ...mappings.map(mapping => mapping.agent_id)];
  const rows = await getDataSource().getRepository(ItemIp).find({ where: { item_id: In(ids) } });
  return [...new Set(rows.map(row => row.ip))];
}

async function hasNetflowData(ips: string[]): Promise<boolean> {
  // await License.checkTechnology('lan')
  return ips.length > 0 && await NetflowTimeseries.hasData(ips);
}

/**
 * Lazy NetFlow tab of an item page (see NetflowInterceptor): only checks that
 * the item's IPs have NetFlow data (cheap), the graphs are built when the tab
 * is opened (LanNetflowPage.getTab). Null when there's nothing to show.
 */
export async function netflowLazyTab(itemId: string): Promise<Tab | null> {
  if (!(await hasNetflowData(await itemIps(itemId)))) return null;
  return {
    title: NETFLOW_TAB_TITLE,
    content: [],
    lazyContent: createLazyContentURL('lan', 'netflow', NETFLOW_DEVICE_TAB, encodeURIComponent(itemId)),
  };
}

/**
 * NetFlow tab of a single device (VM, server, ...): the Conversation graphs
 * (last day + last week) limited to traffic of the given IP address(es) in
 * either direction. Null when there's no LAN license or no NetFlow data for
 * them, so the page can just skip the tab.
 */
export async function addNetflowTab(ips: string | string[], title = NETFLOW_TAB_TITLE): Promise<Tab | null> {
  const ip = ([] as string[]).concat(ips).filter(Boolean);
  if (!(await hasNetflowData(ip))) return null;
  return buildCustomTab(title, { source: 'conversations', group_by: CONVERSATION_DIMENSIONS, ip }, NETFLOW_HELP, undefined, true);
}

// Fleet-wide (not per-exporter) synthetic item_ids backing
// metrics_netflow_protocol/metrics_netflow_application/metrics_netflow_qos —
// must match netflow-collector/main.ts's PROTOCOL_GROUP_IDS/
// APPLICATION_CATALOG/QOS_CATALOG exactly. Fixed constants (not derived
// from observed data), so Protocol/Application/QoS below need no dynamic
// item discovery — just these. (Flow Count/Throughput/Bandwidth are per
// exporter instead, see exporterItemIds().)
//
// These ids are registered as real object_items rows (hw_type 'netflow')
// by the Netflow migration(s) — required not just for ACL, but
// because PerformanceBuilder.init() resolves every item_id's
// hw_type/subsystem (and thus which metrics_<hwtype>_<subsystem> table to
// query) via a lookup against object_items; with no row there, it finds
// zero items and returns no data at all, for every user including admins.
// Deferred: correlating netflow exporters to real monitored devices so
// these could reuse that device's own item_id/ACL instead.
const PROTOCOL_GROUP_IDS = ['netflow_fleet_tcp', 'netflow_fleet_udp', 'netflow_fleet_icmp', 'netflow_fleet_other'];

// Flow Count/Throughput ('totals') and Bandwidth ('bandwidth') are stacked
// per exporter: the collector registers one object_items row per exporter
// per subsystem when it first sees it (netflow-collector/main.ts
// ensureExporterItems), so the item list is read from there. GraphTable
// shows one row per exporter plus its automatic Total row.
async function exporterItemIds(subsystem: 'totals' | 'bandwidth', request: Request): Promise<string[]> {
  const items = await getDataSource().getRepository(ObjectItem).find({
    where: { hw_type: 'netflow', subsystem },
    order: { label: 'ASC' },
  });
  // return ACLCheck.filterItemsWithRequest(request, items.filter(i => i.item_id.startsWith('netflow_exp_')).map(i => i.item_id));
  return items.filter(i => i.item_id.startsWith('netflow_exp_')).map(i => i.item_id);
}

// Name column header of the GraphTable legend under the per-exporter graphs.
const EXPORTER_COLUMN = 'Exporter IP';

function noExporterTab(title: string, help: Help): Tab {
  return {
    title,
    content: [{ type: BOX_TYPE.HtmlTextBox, html: 'No NetFlow exporter has sent data yet.' } as HtmlTextBox],
    help,
  };
}

// Flows/s (metrics_netflow_totals.flows_per_sec, 'avg') and flows per
// bucket (flows, 'sum'), both directly in the tab — it's itself a subtab of
// Exporter, so no further subtabs.
async function flowCountTab(help: Help, request: Request): Promise<Tab> {
  const ids = await exporterItemIds('totals', request);
  if (!ids.length) return noExporterTab('Flow Count', help);
  const factory = new TabFactory(ClassKey.LAN, HwTypeKey.NETFLOW, 'totals', ids);
  const options: TabOptions = { setAggregated: true, label: EXPORTER_COLUMN };
  return {
    title: 'Flow Count',
    content: [
      factory.buildBox(stacked('flows_per_sec'), BOX_TYPE.FourGraphBox, undefined, options),
      // factory.buildBox(stacked('flows'), BOX_TYPE.SingleGraphBox, 'year', options),
    ],
    help,
  };
}

// Protocol/Application/QoS: rates ('avg' columns) and totals ('sum' columns)
async function catalogTab(title: string, subsystem: string, catalogIds: string[], help: Help, request: Request): Promise<Tab> {
  //const ids = await ACLCheck.filterItemsWithRequest(request, catalogIds);
  const ids = catalogIds;
  const factory = new TabFactory(ClassKey.LAN, HwTypeKey.NETFLOW, subsystem, ids);
  const options: TabOptions = { setAggregated: true };
  return trafficTab(title, subsystem, help,
    metric => [factory.buildBox(stacked(metric), BOX_TYPE.FourGraphBox, undefined, options)],
    metric => [factory.buildBox(stacked(metric), BOX_TYPE.SingleGraphBox, 'year', options)]);
}

// "Bandwidth" = true rate (bits/s) — backed by its own
// metrics_netflow_bandwidth table (column metricType 'avg'), so it stays
// a correct average at every zoom level (day/week/month/year), not a
// growing period sum. See netflowBandwidth.entity.ts for why this isn't
// just another column on metrics_netflow_totals. Packet-rate graph
// dropped for now — may return in its own tab later.
async function bandwidthTab(help: Help, request: Request): Promise<Tab> {
  const ids = await exporterItemIds('bandwidth', request);
  if (!ids.length) return noExporterTab('Bandwidth', help);
  const factory = new TabFactory(ClassKey.LAN, HwTypeKey.NETFLOW, 'bandwidth', ids);
  return {
    title: 'Bandwidth',
    content: [
      factory.buildBox({ metric: 'bits_per_sec', default: MPDefault.AREA_STACKED }, BOX_TYPE.FourGraphBox, undefined, { setAggregated: true, label: EXPORTER_COLUMN }),
    ],
    help,
  };
}

// "Throughput" = period totals (bytes transferred) — backed by
// metrics_netflow_totals.bytes, column metricType 'sum', so it correctly
// grows with the window width (a month's total = sum of its days).
// Separate tab from Bandwidth because the two don't share a
// continuous-aggregate rollup function (avg vs sum) on the same column.
// Packets dropped — a period total packet count isn't very meaningful on
// its own.
async function throughputTab(help: Help, request: Request): Promise<Tab> {
  const ids = await exporterItemIds('totals', request);
  if (!ids.length) return noExporterTab('Throughput', help);
  const factory = new TabFactory(ClassKey.LAN, HwTypeKey.NETFLOW, 'totals', ids);
  return {
    title: 'Throughput',
    content: [
      factory.buildBox({ metric: 'bytes', default: MPDefault.AREA_STACKED }, BOX_TYPE.FourGraphBox, undefined, { setAggregated: true, label: EXPORTER_COLUMN }),
    ],
    help,
  };
}

function protocolTab(help: Help, request: Request): Promise<Tab> {
  return catalogTab('Protocol', 'protocol', PROTOCOL_GROUP_IDS, help, request);
}

// Fixed ~50-service catalog + 4 fallback buckets (see
// netflowApplicationCatalog.ts) — same fixed-item-set shape as
// PROTOCOL_GROUP_IDS above, just bigger. Replaces the old dynamic
// top-10-by-volume-plus-Others query, which couldn't back a fixed
// item_ids list.
const APPLICATION_ITEM_IDS = [
  ...APPLICATION_CATALOG.map(e => e.id),
  ...Object.values(APPLICATION_FALLBACK_IDS),
];

function applicationTab(help: Help, request: Request): Promise<Tab> {
  return catalogTab('Application', 'application', APPLICATION_ITEM_IDS, help, request);
}

// Fixed DSCP catalog + 1 fallback bucket (see netflowQosCatalog.ts) — same
// fixed-item-set shape as PROTOCOL_GROUP_IDS/APPLICATION_ITEM_IDS above.
const QOS_ITEM_IDS = [...QOS_CATALOG.map(e => e.id), QOS_FALLBACK_ID];

function qosTab(help: Help, request: Request): Promise<Tab> {
  return catalogTab('QoS', 'qos', QOS_ITEM_IDS, help, request);
}

// Top-level tabs of the NetFlow page, all lazy (LanNetflowPage.getTab) —
// each one queries its own items / aggregates, so the page itself loads fast
const LAZY_TABS: Record<string, { title: string; build: (help: Help, request: Request) => Promise<Tab>; }> = {
  application: { title: 'Application', build: applicationTab },
  protocol: { title: 'Protocol', build: protocolTab },
  qos: { title: 'QoS', build: qosTab },
  source: { title: 'Source', build: help => customTab('Source', { source: 'talkers', group_by: ['host_ip'], role: ['src'] }, help, 'Source') },
  destination: { title: 'Destination', build: help => customTab('Destination', { source: 'talkers', group_by: ['host_ip'], role: ['dst'] }, help, 'Destination') },
  conversation: { title: 'Conversation', build: help => customTab('Conversation', { source: 'conversations', group_by: CONVERSATION_DIMENSIONS }, help, undefined, true) },
  exporter: {
    title: 'Exporter',
    build: async (help, request) => ({
      title: 'Exporter',
      content: [],
      help,
      subTabs: [
        await bandwidthTab(help, request),
        await throughputTab(help, request),
        await flowCountTab(help, request),
      ],
    }),
  },
  // Interface hidden for now — would be:
  // interface: { title: 'Interface', build: help => customTab('Interface', { source: 'interfaces' }, help) },
};

export class LanNetflowPage extends LanSimplePage {
  title: string = 'NetFlow';

  // lazy content of the page's tabs (LAZY_TABS) and of netflowLazyTab()
  // (NETFLOW_DEVICE_TAB — NetFlow tab of the item `itemId`)
  async getTab(tab: string): Promise<Tab> {
    // TODO ACL — netflow has no ACL yet. MenuAccessInterceptor passes getTab
    // through, so check access here the same way getPage is checked: the item
    // for an item tab, the LAN class otherwise
    // const groupIds: number[] = await ACLCheck.getUserGroupsFromRequest(this.request);
    // const granted = ACLCheck.isEverythingGranted(groupIds);

    if (tab === NETFLOW_DEVICE_TAB) {
      // if (!granted && await ACLCheck.getItemStatus(groupIds, this.itemId, false) === ITEM_STATUS.denied) {
      //   throw new XormonException('Access denied', HttpStatus.FORBIDDEN);
      // }
      return await addNetflowTab(await itemIps(this.itemId)) ?? noExporterTab(NETFLOW_TAB_TITLE, NETFLOW_HELP);
    }

    if (!Object.prototype.hasOwnProperty.call(LAZY_TABS, tab)) {
      throw new XormonException('Unknown NetFlow tab', HttpStatus.NOT_FOUND, `Unknown NetFlow tab ${tab}`);
    }
    // if (!granted && await ACLCheck.getClassStatus(groupIds, 'lan', false) === ITEM_STATUS.denied) {
    //   throw new XormonException('Access denied', HttpStatus.FORBIDDEN);
    // }
    return LAZY_TABS[tab].build(NETFLOW_HELP, this.request);
  }

  async getPage() {
    // if (!(await License.checkTechnology('lan'))) {
    //   this.page = new Page('NetFlow', [{
    //     title: 'NetFlow',
    //     content: [Topology.getTopologyLicenseBox('LAN')],
    //     help: NETFLOW_HELP,
    //   }]);
    //   return this.page;
    // }

    const tabs: Tab[] = Object.entries(LAZY_TABS).map(([key, { title }]) => ({
      title,
      content: [],
      lazyContent: createLazyContentURL('lan', 'netflow', key),
    }));

    this.page = new Page('NetFlow', tabs);
    return this.page;
  }
}
