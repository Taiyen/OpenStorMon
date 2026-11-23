import { CHART_TYPE } from "@const/pageResponse.constants";
import { IMetrics } from "@metrics/Classes";
import { Color } from "@const/color.constants";
import { lanMetrics } from './metrics';
import { lanTabs } from './tabs';

/** Metrics stored on device after port rollup (LAN fleet Data/Packet). */
export function deviceRollupMetrics() {
  return {
    bits_data_in:       lanMetrics.bits_data_in,
    bits_data_out:      lanMetrics.bits_data_out,
    data_in:            lanMetrics.data_in,
    data_out:           lanMetrics.data_out,
    unicast_pkts_in:    lanMetrics.unicast_pkts_in,
    unicast_pkts_out:   lanMetrics.unicast_pkts_out,
    error_in:           lanMetrics.error_in,
    error_out:          lanMetrics.error_out,
    discards_in:        lanMetrics.discards_in,
    discards_out:       lanMetrics.discards_out,
    // Device-level health from managed-switch/health (FortiSwitch only).
    cpu_usage:           lanMetrics.cpu_usage,
    memory_used_percent: lanMetrics.memory_used_percent,
    temperature:         lanMetrics.temperature,
  };
}

/** FortiGate device rollup — interface/select has no discard counters. */
export function fortigateDeviceRollupMetrics() {
  return {
    bits_data_in:     lanMetrics.bits_data_in,
    bits_data_out:    lanMetrics.bits_data_out,
    data_in:          lanMetrics.data_in,
    data_out:         lanMetrics.data_out,
    unicast_pkts_in:  lanMetrics.unicast_pkts_in,
    unicast_pkts_out: lanMetrics.unicast_pkts_out,
    error_in:         lanMetrics.error_in,
    error_out:        lanMetrics.error_out,
  };
}

/**
 * FortiGate device metrics hidden from custom group, alerting, and reporter.
 * Detail breakdowns belong on the device page only.
 */
export function fortigateDeviceToolExcludedMetrics(): string[] {
  return [
    'cpu_user',
    'cpu_system',
    'cpu_idle',
    'cpu_wait',
    'memory_used',
    'memory_free',
    'memory_freeable',
    'sensor_temperature',
    'sensor_alarms_total',
  ];
}

/** Unicast / Multicast / Broadcast graphs grouped under the Packet tab. */
export function canonicalPacketSubTabs(opts?: { unicastOnly?: boolean }) {
  const tabs = [
    {
      label: 'Unicast',
      tabId: 'unicast',
      metrics: [
        { ...lanMetrics.unicast_pkts_in, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
        { ...lanMetrics.unicast_pkts_out, type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
      ],
    },
  ];
  if (!opts?.unicastOnly) {
    tabs.push(
      {
        label: 'Multicast',
        tabId: 'multicast',
        metrics: [
          { ...lanMetrics.multicast_pkts_in, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
          { ...lanMetrics.multicast_pkts_out, type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
        ],
      },
      {
        label: 'Broadcast',
        tabId: 'broadcast',
        metrics: [
          { ...lanMetrics.broadcast_pkts_in, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
          { ...lanMetrics.broadcast_pkts_out, type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
        ],
      },
    );
  }
  return tabs;
}

/**
 * Shared fleet / per-device Data totals tab definitions.
 * `shortLabels` switches to distinct In/Out [b]/[B]/[%] titles so the bits
 * and bytes tabs don't both render as "Data In"/"Data Out".
 */
export function canonicalPortDataTotals(opts?: { utilization?: boolean; sfp?: boolean; shortLabels?: boolean; }) {
  const tab = (key: keyof typeof lanTabs.totals.data, label: string) =>
    opts?.shortLabels ? { ...lanTabs.totals.data[key], label } : lanTabs.totals.data[key];
  const tabs: Record<string, typeof lanTabs.totals.data.bits_data_in> = {
    bits_data_in: tab('bits_data_in', 'In [b]'),
    bits_data_out: tab('bits_data_out', 'Out [b]'),
    data_in: tab('data_in', 'In [B]'),
    data_out: tab('data_out', 'Out [B]'),
  };
  if (opts?.utilization) {
    tabs.utilization_in = tab('utilization_in', 'In [%]');
    tabs.utilization_out = tab('utilization_out', 'Out [%]');
  }
  if (opts?.sfp) {
    tabs.sfp_power_in = lanTabs.totals.data.sfp_power_in;
    tabs.sfp_power_out = lanTabs.totals.data.sfp_power_out;
  }
  return { label: 'Data', tabs };
}

/** Shared fleet / per-device Packet totals tab definitions. */
export function canonicalPortPacketTotals(opts?: { omitDiscards?: boolean }) {
  const tabs: Record<string, typeof lanTabs.totals.packet.unicast_pkts_in> = {
    unicast_pkts_in:  lanTabs.totals.packet.unicast_pkts_in,
    unicast_pkts_out: lanTabs.totals.packet.unicast_pkts_out,
    error_in:         lanTabs.totals.packet.error_in,
    error_out:        lanTabs.totals.packet.error_out,
  };
  if (!opts?.omitDiscards) {
    tabs.discards_in = lanTabs.totals.packet.discards_in;
    tabs.discards_out = lanTabs.totals.packet.discards_out;
  }
  return { label: 'Packet', tabs };
}

/** Per-port single tab set shared by lancisco / fortigate / fortiswitch. */
export function canonicalPortSingle(opts?: { poe?: boolean; packetUnicastOnly?: boolean; omitDiscards?: boolean; flatPacket?: boolean; crc?: boolean }) {
  const packetTab = opts?.flatPacket
    ? {
        label: 'Packet',
        metrics: [
          { ...lanMetrics.unicast_pkts_in, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
          { ...lanMetrics.unicast_pkts_out, type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
        ],
      }
    : {
        label: 'Packet',
        subTabs: canonicalPacketSubTabs({ unicastOnly: opts?.packetUnicastOnly }),
      };
  const single = {
    bits_data:   lanTabs.single.data.bits_data,
    data:        lanTabs.single.data.data,
    utilization: lanTabs.single.data.utilization,
    packet:      packetTab,
    error:       lanTabs.single.packet.error,
    ...(opts?.omitDiscards ? {} : { discards: lanTabs.single.packet.discards }),
    ...(opts?.poe ? {
      poe: {
        label: 'PoE Power',
        metrics: [
          { ...lanMetrics.power_usage, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.generic },
        ],
      },
    } : {}),
    ...(opts?.crc ? {
      crc: {
        label: 'CRC',
        metrics: [
          { ...lanMetrics.crc_errors, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.generic },
        ],
      },
    } : {}),
  };
  return single;
}

/**
 * Palo Alto interface / VSYS Totals: one "Totals" page (page type `<subsystem>-total`)
 * with Data / Packet / Error / Discard tabs, each split into In / Out subtabs.
 */
export function paloaltoTrafficTotals(opts?: { utilization?: boolean }) {
  const subTab = (tabId: string, label: string, definition: { metrics: typeof lanTabs.totals.data.bits_data_in.metrics }) =>
    ({ label, tabId: `paloalto-totals-${tabId}`, metrics: definition.metrics });
  const data = lanTabs.totals.data;
  const packet = lanTabs.totals.packet;
  return {
    total: {
      label: 'Totals',
      tabs: {
        data: {
          label: 'Data',
          subTabs: [
            subTab('data-in-bits', 'In [b]', data.bits_data_in),
            subTab('data-out-bits', 'Out [b]', data.bits_data_out),
            subTab('data-in-bytes', 'In [B]', data.data_in),
            subTab('data-out-bytes', 'Out [B]', data.data_out),
            ...(opts?.utilization ? [
              subTab('data-in-util', 'In [%]', data.utilization_in),
              subTab('data-out-util', 'Out [%]', data.utilization_out),
            ] : []),
          ],
        },
        packet: {
          label: 'Packet',
          subTabs: [
            subTab('packet-in', 'In', packet.unicast_pkts_in),
            subTab('packet-out', 'Out', packet.unicast_pkts_out),
          ],
        },
        error: {
          label: 'Error',
          subTabs: [
            subTab('error-in', 'In', packet.error_in),
            subTab('error-out', 'Out', packet.error_out),
          ],
        },
        discard: {
          label: 'Discard',
          subTabs: [
            subTab('discard-in', 'In', packet.discards_in),
            subTab('discard-out', 'Out', packet.discards_out),
          ],
        },
      },
    },
  };
}

/** One Palo Alto Totals tab: a line chart of `metric`, one line per item. */
export function paloaltoLineTotal(label: string, metric: IMetrics[string]) {
  return { label, metrics: [{ ...metric, label, type: CHART_TYPE.line, stacked: false, order: 0 }] };
}

export function paloaltoPortSingle(opts?: { omitUtilization?: boolean }) {
  const directional = <T extends { label: string; metrics: Array<{ label?: string }> }>(definition: T) => ({
    ...definition,
    metrics: definition.metrics.map((metric, order) => ({
      ...metric,
      label: order === 0 ? 'In' : 'Out',
    })),
  });
  return {
    bits_data: directional(lanTabs.single.data.bits_data),
    data: directional(lanTabs.single.data.data),
    ...(opts?.omitUtilization ? {} : { utilization: directional(lanTabs.single.data.utilization) }),
    packet: {
      label: 'Packet',
      metrics: [
        { ...lanMetrics.unicast_pkts_in, label: 'In', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
        { ...lanMetrics.unicast_pkts_out, label: 'Out', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
      ],
    },
    error: directional(lanTabs.single.packet.error),
    discards: directional(lanTabs.single.packet.discards),
  };
}

/** Juniper port and port channel (ae*) tabs: both carry the same per-interface rates. */
export function juniperPortTabs() {
  return {
    totals: lanTrafficTotals({ utilization: true, packets: true, errors: true, discards: true }),
    single: {
      data: {
        label: 'Data [B]',
        metrics: [
          { ...lanMetrics.data_in, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
          { ...lanMetrics.data_out, type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
        ],
      },
      bits: {
        label: 'Data [b]',
        metrics: [
          { ...lanMetrics.bits_data_in, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
          { ...lanMetrics.bits_data_out, type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
        ],
      },
      utilization: {
        label: 'Data [%]',
        metrics: [
          { ...lanMetrics.utilization_in, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
          { ...lanMetrics.utilization_out, type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
        ],
      },
      packet: {
        label: 'Packet',
        metrics: [
          { ...lanMetrics.unicast_pkts_in, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
          { ...lanMetrics.unicast_pkts_out, type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
        ],
      },
      error: {
        label: 'Error',
        metrics: [
          { ...lanMetrics.error_in, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
          { ...lanMetrics.error_out, type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
        ],
      },
      discards: {
        label: 'Discards',
        metrics: [
          { ...lanMetrics.discards_in, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
          { ...lanMetrics.discards_out, type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
        ],
      },
    },
    metrics: {
      data_in: lanMetrics.data_in,
      data_out: lanMetrics.data_out,
      bits_data_in: lanMetrics.bits_data_in,
      bits_data_out: lanMetrics.bits_data_out,
      utilization_in: lanMetrics.utilization_in,
      utilization_out: lanMetrics.utilization_out,
      unicast_pkts_in: lanMetrics.unicast_pkts_in,
      unicast_pkts_out: lanMetrics.unicast_pkts_out,
      error_in: lanMetrics.error_in,
      error_out: lanMetrics.error_out,
      discards_in: lanMetrics.discards_in,
      discards_out: lanMetrics.discards_out,
    },
  };
}

/**
 * Juniper VLAN tabs: the port tabs limited to what a VLAN's L3 interface
 * (irb.N / vlan.N) reports — data and packets, no errors/discards, and no
 * utilization (a logical unit has no speed).
 */
export function juniperVlanTabs() {
  const port = juniperPortTabs();
  return {
    totals: lanTrafficTotals({ packets: true }),
    single: {
      data: port.single.data,
      bits: port.single.bits,
      packet: port.single.packet,
    },
    metrics: {
      data_in: lanMetrics.data_in,
      data_out: lanMetrics.data_out,
      bits_data_in: lanMetrics.bits_data_in,
      bits_data_out: lanMetrics.bits_data_out,
      unicast_pkts_in: lanMetrics.unicast_pkts_in,
      unicast_pkts_out: lanMetrics.unicast_pkts_out,
    },
  };
}

/** F5 BIG-IP Totals tab: `metric` as a line chart, one line per item. */
export function f5LineTab(label: string, metric: IMetrics[string]) {
  return { label, metrics: [{ ...metric, type: CHART_TYPE.line, stacked: false, order: 0 }] };
}

/** F5 BIG-IP Totals tab with In/Out subtabs (stacked area, one series per item). */
export function f5InOutTotalsTab(tabId: string, label: string, inMetric: IMetrics[string], outMetric: IMetrics[string]) {
  return {
    label,
    subTabs: [
      { label: 'In', tabId: `f5-totals-${tabId}-in`, metrics: [{ ...inMetric, type: CHART_TYPE.area, stacked: true, order: 0 }] },
      { label: 'Out', tabId: `f5-totals-${tabId}-out`, metrics: [{ ...outMetric, type: CHART_TYPE.area, stacked: true, order: 0 }] },
    ],
  };
}

/** F5 BIG-IP single-item tab: In and Out lines in one chart. */
export function f5InOutSingleTab(label: string, inMetric: IMetrics[string], outMetric: IMetrics[string]) {
  return {
    label,
    metrics: [
      { ...inMetric, label: 'In', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.read },
      { ...outMetric, label: 'Out', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
    ],
  };
}

/**
 * F5 BIG-IP port / trunk / VLAN Totals (same layout as paloaltoTrafficTotals). F5 reports
 * one combined error and discard counter per port, so Error has no In/Out split.
 */
export function f5TrafficTotals(opts: { utilization?: boolean; packets?: boolean; errors?: boolean }) {
  const subTab = (tabId: string, label: string, definition: { metrics: typeof lanTabs.totals.data.bits_data_in.metrics }) =>
    ({ label, tabId: `f5-totals-${tabId}`, metrics: definition.metrics });
  const data = lanTabs.totals.data;
  const packet = lanTabs.totals.packet;
  return {
    total: {
      label: 'Totals',
      tabs: {
        data: {
          label: 'Data',
          subTabs: [
            subTab('data-in-bits', 'In [b]', data.bits_data_in),
            subTab('data-out-bits', 'Out [b]', data.bits_data_out),
            subTab('data-in-bytes', 'In [B]', data.data_in),
            subTab('data-out-bytes', 'Out [B]', data.data_out),
            ...(opts.utilization ? [
              subTab('data-in-util', 'In [%]', data.utilization_in),
              subTab('data-out-util', 'Out [%]', data.utilization_out),
            ] : []),
          ],
        },
        ...(opts.packets ? {
          packet: {
            label: 'Packet',
            subTabs: [
              subTab('packet-in', 'In', packet.unicast_pkts_in),
              subTab('packet-out', 'Out', packet.unicast_pkts_out),
            ],
          },
        } : {}),
        ...(opts.errors ? {
          error: {
            label: 'Error',
            subTabs: [
              { label: 'Errors', tabId: 'f5-totals-errors', metrics: [{ ...lanMetrics.errors, type: CHART_TYPE.area, stacked: true, order: 0 }] },
              { label: 'Discards', tabId: 'f5-totals-discards', metrics: [{ ...lanMetrics.discards, type: CHART_TYPE.area, stacked: true, order: 0 }] },
            ],
          },
        } : {}),
      },
    },
  };
}

/**
 * Port Channel / VLAN Totals for lancisco / lanothers / firewallcisco / fortigate
 * (same layout as paloaltoTrafficTotals): one `total` page, Data / Packet / Error / Discard tabs.
 */
export function lanTrafficTotals(opts: { utilization?: boolean; packets?: boolean; errors?: boolean; discards?: boolean }) {
  const subTab = (tabId: string, label: string, definition: { metrics: typeof lanTabs.totals.data.bits_data_in.metrics }) =>
    ({ label, tabId: `lan-totals-${tabId}`, metrics: definition.metrics });
  const data = lanTabs.totals.data;
  const packet = lanTabs.totals.packet;
  return {
    total: {
      label: 'Totals',
      tabs: {
        data: {
          label: 'Data',
          subTabs: [
            subTab('data-in-bits', 'In [b]', data.bits_data_in),
            subTab('data-out-bits', 'Out [b]', data.bits_data_out),
            subTab('data-in-bytes', 'In [B]', data.data_in),
            subTab('data-out-bytes', 'Out [B]', data.data_out),
            ...(opts.utilization ? [
              subTab('data-in-util', 'In [%]', data.utilization_in),
              subTab('data-out-util', 'Out [%]', data.utilization_out),
            ] : []),
          ],
        },
        ...(opts.packets ? {
          packet: {
            label: 'Packet',
            subTabs: [
              subTab('packet-in', 'In', packet.unicast_pkts_in),
              subTab('packet-out', 'Out', packet.unicast_pkts_out),
            ],
          },
        } : {}),
        ...(opts.errors ? {
          error: {
            label: 'Error',
            subTabs: [
              subTab('error-in', 'In', packet.error_in),
              subTab('error-out', 'Out', packet.error_out),
            ],
          },
        } : {}),
        ...(opts.discards ? {
          discard: {
            label: 'Discard',
            subTabs: [
              subTab('discard-in', 'In', packet.discards_in),
              subTab('discard-out', 'Out', packet.discards_out),
            ],
          },
        } : {}),
      },
    },
  };
}

/** F5 BIG-IP port / trunk / VLAN single-item tabs (same layout as paloaltoPortSingle). */
export function f5PortSingle(opts: { utilization?: boolean; packets?: boolean; errors?: boolean }) {
  return {
    bits_data: f5InOutSingleTab('Data [b]', lanMetrics.bits_data_in, lanMetrics.bits_data_out),
    data: f5InOutSingleTab('Data [B]', lanMetrics.data_in, lanMetrics.data_out),
    ...(opts.utilization ? { utilization: f5InOutSingleTab('Utilization', lanMetrics.utilization_in, lanMetrics.utilization_out) } : {}),
    ...(opts.packets ? { packet: f5InOutSingleTab('Packet', lanMetrics.unicast_pkts_in, lanMetrics.unicast_pkts_out) } : {}),
    ...(opts.errors ? {
      error: {
        label: 'Error',
        metrics: [
          { ...lanMetrics.errors, type: CHART_TYPE.line, stacked: false, order: 0 },
          { ...lanMetrics.discards, type: CHART_TYPE.line, stacked: false, order: 1 },
        ],
      },
    } : {}),
  };
}

/** F5 BIG-IP Connection tab: active connections and new connections per second. */
export function f5ConnectionTab(totals: boolean) {
  const type = totals ? CHART_TYPE.area : CHART_TYPE.line;
  return {
    label: 'Connection',
    subTabs: [
      { label: 'Active', tabId: `f5-${totals ? 'totals' : 'single'}-conn-active`, metrics: [{ ...lanMetrics.f5_active_connections, type, stacked: totals, order: 0 }] },
      { label: 'Rate', tabId: `f5-${totals ? 'totals' : 'single'}-conn-rate`, metrics: [{ ...lanMetrics.connection_rate, type, stacked: totals, order: 0 }] },
    ],
  };
}

/**
 * F5 BIG-IP load balancing objects (virtual server, pool, pool member, node): Totals with
 * Connection / Data / Packet tabs (+ pool members, connection duration) and the matching
 * single-item tabs.
 */
export function f5LbObject(opts: { packets?: boolean; members?: boolean; duration?: boolean }) {
  const membersMetric = (metric: IMetrics[string], label: string) => ({ ...metric, label });
  const duration = lanMetrics.conn_duration_mean;
  return {
    totals: {
      total: {
        label: 'Totals',
        tabs: {
          data: f5InOutTotalsTab('data', 'Data', lanMetrics.bits_data_in, lanMetrics.bits_data_out),
          ...(opts.packets ? { packet: f5InOutTotalsTab('packet', 'Packet', lanMetrics.pkts_in, lanMetrics.pkts_out) } : {}),
          connection: f5ConnectionTab(true),
          ...(opts.members ? {
            member: {
              label: 'Member',
              subTabs: [
                { label: 'Active', tabId: 'f5-totals-members-active', metrics: [{ ...membersMetric(lanMetrics.active_members, 'Active'), type: CHART_TYPE.line, stacked: false, order: 0 }] },
                { label: 'Available', tabId: 'f5-totals-members-available', metrics: [{ ...membersMetric(lanMetrics.available_members, 'Available'), type: CHART_TYPE.line, stacked: false, order: 0 }] },
              ],
            },
          } : {}),
          // Short metric label: "Connection Duration (Mean) [ms]" is too long for the legend header.
          ...(opts.duration ? { duration: f5LineTab('Connection Duration', { ...duration, label: 'Mean Duration' }) } : {}),
        },
      },
    },
    single: {
      data: f5InOutSingleTab('Data', lanMetrics.bits_data_in, lanMetrics.bits_data_out),
      ...(opts.packets ? { packet: f5InOutSingleTab('Packet', lanMetrics.pkts_in, lanMetrics.pkts_out) } : {}),
      connection: f5ConnectionTab(false),
      ...(opts.members ? {
        member: {
          label: 'Member',
          metrics: [
            { ...membersMetric(lanMetrics.active_members, 'Active'), type: CHART_TYPE.line, stacked: false, order: 0 },
            { ...membersMetric(lanMetrics.available_members, 'Available'), type: CHART_TYPE.line, stacked: false, order: 1 },
            { ...membersMetric(lanMetrics.total_members, 'Total'), type: CHART_TYPE.line, stacked: false, order: 2 },
          ],
        },
      } : {}),
      ...(opts.duration ? {
        duration: {
          label: 'Connection Duration',
          metrics: [
            { ...lanMetrics.conn_duration_min, label: 'Min', type: CHART_TYPE.line, stacked: false, order: 0 },
            { ...duration, label: 'Mean', type: CHART_TYPE.line, stacked: false, order: 1 },
            { ...lanMetrics.conn_duration_max, label: 'Max', type: CHART_TYPE.line, stacked: false, order: 2 },
          ],
        },
      } : {}),
    },
  };
}

/** FortiSwitch device-level single tabs (aggregated across child ports). */
export function fortiswitchDeviceSingle() {
  const childSubsystem = 'physical';
  const areaIn = (metric: keyof typeof lanMetrics) => ({
    label: '',
    childSubsystem,
    metrics: [
      { ...lanMetrics[metric], type: CHART_TYPE.area, stacked: true, order: 0 },
    ],
  });
  return {
    bits_data_in:   { ...areaIn('bits_data_in'),   label: 'In [b]' },
    bits_data_out:  { ...areaIn('bits_data_out'),  label: 'Out [b]' },
    data_in:        { ...areaIn('data_in'),        label: 'In [B]' },
    data_out:       { ...areaIn('data_out'),       label: 'Out [B]' },
    utilization_in: {
      label: 'In [%]',
      childSubsystem,
      metrics: [
        { ...lanMetrics.utilization_in, type: CHART_TYPE.line, stacked: false, order: 0 },
      ],
    },
    utilization_out: {
      label: 'Out [%]',
      childSubsystem,
      metrics: [
        { ...lanMetrics.utilization_out, type: CHART_TYPE.line, stacked: false, order: 0 },
      ],
    },
    packet: {
      label: 'Packet',
      childSubsystem,
      metrics: [
        { ...lanMetrics.unicast_pkts_in, type: CHART_TYPE.area, stacked: true, order: 0 },
        { ...lanMetrics.unicast_pkts_out, type: CHART_TYPE.area, stacked: true, order: 1 },
      ],
    },
    crc: {
      label: 'CRC',
      childSubsystem,
      metrics: [
        { ...lanMetrics.crc_errors, type: CHART_TYPE.area, stacked: true, order: 0, color: Color.fortinet.generic },
      ],
    },
    poe: {
      label: 'PoE Power',
      childSubsystem,
      metrics: [
        { ...lanMetrics.power_usage, type: CHART_TYPE.area, stacked: true, order: 0, color: Color.fortinet.generic },
      ],
    },
    // Device-level health (managed-switch/health). No childSubsystem -> plotted
    // against the switch device item. Drives the per-switch System page tabs.
    cpu_percent: {
      label: 'CPU %',
      metrics: [
        { ...lanMetrics.cpu_usage, type: CHART_TYPE.line, stacked: false, order: 0 },
      ],
    },
    memory_percent: {
      label: 'Memory %',
      metrics: [
        { ...lanMetrics.memory_used_percent, type: CHART_TYPE.line, stacked: false, order: 0 },
      ],
    },
    temperature: {
      label: 'Temperature',
      metrics: [
        { ...lanMetrics.temperature, type: CHART_TYPE.line, stacked: false, order: 0, color: Color.fortinet.hardware.temperature },
      ],
    },
  };
}
