import { BOX_TYPE } from '@xormon/common/constants/pageResponse.constants';
import { SHORTCUT, UNIT } from '@xormon/common/constants/subsystemMetricsResponse.constants';
import { HeatmapBox, HeatmapContent, Page, StorageHeatmapBox, StorageHeatmapItem, StorageHeatmapTier, Tab, TableBox, TextBox } from '@xormon/common/pageResponse.dto';
import { getDataSource } from '@xormon/config/dataSource';
import { Heatmap as HeatmapEntity } from '@xormon/entity/heatmap.entity';
import { HeatmapTier } from '@xormon/entity/heatmapTier.entity';
import { HeatmapTierItem } from '@xormon/entity/heatmapTierItem.entity';
import { ItemRelation } from '@xormon/entity/itemRelation.entity';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import { ObjectItemToArchItem, addRootParent } from '@xormon/service/metrics/Definitions';
import { MetricSimpleItem } from '@xormon/service/metrics/Metric';
import { ILastMetricItem, MetricsWrapper } from '@xormon/service/metrics/MetricsWrapper';
import { Request } from 'express';
import { Any, In, Like, MoreThan, Not, And, Repository } from 'typeorm';
import { ITableColumn, Table } from './Table';
import { URL } from './URL';
import { Color } from '@const/color.constants';
import { HeatmapTierInterval } from '@xormon/common/elements/heatmapTier.elements';
import { getLinuxExcludedIds, getLinuxMapping } from './Linux';
import { createLazyContentURL } from './MenuDefinitions';
import { User } from '@xormon/service/users/User';
import { ClassKey } from '@xormon/common/constants/class.constants';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { isFortigateGraphTrafficPort } from './fortigate/FortigateSummarySupport';
import { Item } from '@xormon/common/architecture.dto';
import { HwType } from '@xormon/entity/hwType.entity';
import { AgentMapping } from '@xormon/entity/agentMapping.entity';
import { IAgentHeatmapOverride } from '@xormon/service/metrics/Classes';
import { Virtualization } from '@xormon/service/metrics/class/Virtualization';

interface IHeatmapBox {
  label: string;
  metric: string;
  items: IHeatmapBoxItem[];
}

interface IHeatmapBoxItem {
  item_id: string;
  label: string;
  percent: number;
  url: string;
}

export class HeatmapMetric {
  label: string;
  metric?: string;
  metricUsed?: string;
  metricTotal?: string;
  metricFree?: string;
}

interface Interval {
  color: string;
  limit: number;
}
interface TierItems {
  label: string;
  limit_pool: number;
  limit_volume: number;
  read_intervals: Interval[];
  write_intervals: Interval[];
  pool_item_id: string;
}

interface TempMetric {
  [item_id: string]: {
    label: string;
    subsystem: string;
    device: string;
    pool?: string;
    resp_t_r?: number;
    resp_t_w?: number;
    resp_t?: number;
    io_rate?: number;
    read_io?: number;
    write_io?: number;
    tier?: string;
    limit?: number;
    line?: string;
    color_limit?: number;
    color?: string;
    read_intervals?: Interval[];
    write_intervals?: Interval[];
    //[metric: string]: number | string;
  };
}

interface HeatmapTieredItem {
  [item_id: string]: {
    tier_label: string;
    heatmap_tier_id: string;
    value: number;
    color?: string;
  };
}

function formatDate(date: Date) {
  let formattedDate = new Intl.DateTimeFormat('sv-SE', {
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric'
  }).format(new Date(date).getTime());

  return formattedDate;
}

/**
 * Reads `agent_mappings` joined to `object_items` for items of the given hw_type, optionally
 * excludes those items from heatmapItems (hideMicroserviceData), and appends the corresponding
 * Linux agent items remapped to the target identity (item_id / hw_type / subsystem).
 * Returns the new heatmapItems array. Config comes from Virtualization.technology[hwType].agentHeatmapOverride.
 */
async function applyHeatmapAgentOverride(
  heatmapItems: ObjectItem[],
  hwType: string,
  cfg: IAgentHeatmapOverride,
  objectItemsRepository: Repository<ObjectItem>,
): Promise<ObjectItem[]> {
  const rows: { agent_id: string, item_id: string, subsystem: string }[] = await getDataSource().query(`
    SELECT am.agent_id, am.item_id, oi.subsystem
    FROM public.agent_mappings am
    JOIN public.object_items oi ON oi.item_id = am.item_id
    WHERE oi.hw_type = $1
  `, [hwType]);
  if (rows.length === 0) return heatmapItems;

  const agentToTarget: { [agent_id: string]: { item_id: string, subsystem: string } } = {};
  const itemsWithAgent = new Set<string>();
  for (const row of rows) {
    agentToTarget[row.agent_id] = { item_id: row.item_id, subsystem: row.subsystem };
    itemsWithAgent.add(row.item_id);
  }

  let result = cfg.hideMicroserviceData
    ? heatmapItems.filter(i => !itemsWithAgent.has(i.item_id))
    : heatmapItems;

  const agentItems = (await objectItemsRepository.find({
    where: { item_id: In(Object.keys(agentToTarget)) },
    relations: { heatmaps: true },
    order: { heatmaps: { metric: 'ASC' } },
  })).map(i => {
    const target = agentToTarget[i.item_id];
    return {
      ...i,
      item_id: target.item_id,
      hw_type: hwType,
      subsystem: target.subsystem,
      heatmaps: cfg.includeOnlyAgentMetrics
        ? (i.heatmaps || []).filter(h => cfg.includeOnlyAgentMetrics!.includes(h.metric))
        : i.heatmaps,
    };
  });

  return result.concat(agentItems);
}

export class CrossHeatmap {
  private objectItemsRepository = getDataSource().getRepository(ObjectItem);
  private lastUpdateAt: Date = null;

  constructor(
    private request: Request
  ) { }

  async gen(): Promise<Page> {
    const tabs: Tab[] = [];

    let heatmapItems = await this.objectItemsRepository.find({
      where: {
        hw_type: In([
          'power', 'vmware', 'nutanix', 'proxmox', 'oraclevm', 'linux', 'ovirt', 'solaris', 'openshift', 'windows', 'morpheus'
        ]),
        subsystem: In([
          'vm', 'server', 'esxi', 'node', 'host', 'ldom', 'cdom'
        ]),
        item_id: Not(In(await getLinuxExcludedIds()))
      },
      relations: {
        heatmaps: true
      },
      order: {
        heatmaps: {
          metric: 'ASC'
        }
      }
    });

    // Universal agent override: for each tech that declares `agentHeatmapOverride` in
    // Virtualization.technology, optionally drop its native heatmap entries from the
    // main set and append linux agent's heatmaps remapped to that tech's identity.
    for (const [hwType, techCfg] of Object.entries(Virtualization.technology)) {
      if (techCfg?.agentHeatmapOverride) {
        heatmapItems = await applyHeatmapAgentOverride(
          heatmapItems, hwType, techCfg.agentHeatmapOverride, this.objectItemsRepository,
        );
      }
    }

    if (this.request) {
      heatmapItems = await ACLCheck.filterObjectItemsWithRequest(this.request, heatmapItems);
    }

    const itemIds = heatmapItems.map(item => item.item_id);
    const itemsWithRelations = await this.objectItemsRepository.find({
      relations: {
        parents: {
          _parent: true
        }
      },
      where: {
        item_id: In(itemIds)
      }
    });
    const itemsWithParents = addRootParent(
      ObjectItemToArchItem(
        itemsWithRelations
      )
    );

    let tabLabel: { [metric: string]: string; } = {};
    let metric: { [metric: string]: IHeatmapBox; } = {};
    let mapping: { [item_id: string]: { hw_type: string, subsystem: string; }; } = {};
    for (const heatmapItem of heatmapItems) {
      mapping[heatmapItem.item_id] = {
        hw_type: heatmapItem.hw_type,
        subsystem: heatmapItem.subsystem
      };

      if (heatmapItem.hw_type === 'linux' && heatmapItem.item_id.startsWith('nohmc_')) {
        heatmapItem.hw_type = 'power';
        heatmapItem.subsystem = 'agentstandalone';
      }

      const itemWithParents = itemsWithParents.find(item => item.item_id === heatmapItem.item_id);
      for (const heatmapData of heatmapItem.heatmaps) {

        if (heatmapData.value === undefined || heatmapData.value === null) {
          continue;
        }

        if (heatmapData.updatedAt > this.lastUpdateAt) {
          this.lastUpdateAt = heatmapData.updatedAt;
        }

        if (!tabLabel[heatmapData.metric]) {
          if (heatmapData.metric.includes("cpu")) {
            tabLabel[heatmapData.metric] = "CPU";
          } else if (heatmapData.metric.includes("mem")) {
            tabLabel[heatmapData.metric] = "Memory";
          }
        }

        if (metric[heatmapData.metric]) {
          metric[heatmapData.metric]['items'].push({
            item_id: heatmapItem.item_id,
            label: itemWithParents && itemWithParents.root_parent
              ? `[${itemWithParents.root_parent.label}]: ${heatmapItem.label}`
              : heatmapItem.label,
            percent: heatmapData.value,
            url: URL.generate(heatmapItem.hw_type, heatmapItem.subsystem, heatmapItem.item_id, undefined, tabLabel[heatmapData.metric])
          });
        } else {
          metric[heatmapData.metric] = {
            label: null,
            metric: heatmapData.metric,
            items: [{
              item_id: heatmapItem.item_id,
              label: itemWithParents && itemWithParents.root_parent
                ? `[${itemWithParents.root_parent.label}]: ${heatmapItem.label}`
                : heatmapItem.label,
              percent: heatmapData.value,
              url: URL.generate(heatmapItem.hw_type, heatmapItem.subsystem, heatmapItem.item_id, undefined, tabLabel[heatmapData.metric])
            }]
          };
        }
      }
    }

    const hwTypes = await getDataSource().getRepository(HwType).find();

    const createHeatmapTable = (data: IHeatmapBox): TableBox => {

      let vmTable = new Table()
        .addHeader({ value: 'Item' })
        .addHeader({ value: 'Parent' })
        .addHeader({ value: 'HW Type' })
        .addHeader({ value: data.label.includes("CPU") ? 'CPU' : "Memory", unit: UNIT.percent, number: true, styleClass: 'heatmap' });

      for (const item of data.items) {
        let parent: string;
        let label: string;
        const labelSplit = item.label.split("]:");
        if (labelSplit[1]) {
          parent = labelSplit[0].replace("[", "");
          label = labelSplit[1];
        } else {
          label = item.label;
        }

        const hwType = hwTypes.find(hwType => hwType.hw_type === mapping[item.item_id].hw_type)?.label;

        vmTable.addRow([
          { order: 0, value: label, url: item.url },
          { order: 1, value: parent },
          { order: 2, value: hwType ?? '' },
          { order: 3, value: item.percent }
        ]);
      }
      vmTable.setBoxExport(data.label.toLowerCase().replace(" ", "_") + "_heatmap_export");
      return vmTable.generateBox();
    };

    // VM CPU
    let vmCpuHeatmap: IHeatmapBox = {
      label: 'VM CPU%',
      metric: 'cpu_utilization_percent',
      items: []
    };
    for (const metricItem in metric) {
      if (['cpu_utilization_percent', 'cpu_util', 'utilizedProcUnitsDeductIdlePercent', 'cpu_utilization', 'cpu_usage_proc'].includes(metric[metricItem].metric)) {
        vmCpuHeatmap.items.push(...(metric[metricItem].items.filter(item => ['vm', 'ldom'].includes(mapping[item.item_id].subsystem) || (mapping[item.item_id].subsystem === 'server' && mapping[item.item_id].hw_type === 'linux'))));
      }
    }
    vmCpuHeatmap.items.sort((a, b) => (a.percent < b.percent || a.percent === null || Number.isNaN(a.percent)) ? 1 : ((b.percent < a.percent || b.percent === null || Number.isNaN(b.percent)) ? -1 : 0));

    if (vmCpuHeatmap.items && vmCpuHeatmap.items.length >= 1) {
      tabs.push({
        title: 'VM CPU',
        content: [],
        subTabs: [
          {
            title: 'Heatmap',
            content: [
              {
                type: BOX_TYPE.HeatmapBox,
                metrics: [vmCpuHeatmap],
              } as HeatmapBox,
              {
                type: BOX_TYPE.TextBox,
                text: "Last update at " + (this.lastUpdateAt ? formatDate(this.lastUpdateAt) : "unknown")
              } as TextBox,
              {
                type: BOX_TYPE.TextBox,
                text: "Heatmap shows average utilization from last 1 hour."
              } as TextBox,
            ]
          }, {
            title: 'Table',
            content: [
              createHeatmapTable(vmCpuHeatmap)
            ]
          }
        ]
      });
    }

    // VM Mem
    let vmMemHeatmap: IHeatmapBox = {
      label: 'VM Mem',
      metric: 'mem_util',
      items: []
    };
    for (const metricItem in metric) {
      if (['memory_proc', 'memory', 'memory_usage', 'mem_util', 'mem_percent'].includes(metric[metricItem].metric)) {
        vmMemHeatmap.items.push(...(metric[metricItem].items.filter(item => ['vm'].includes(mapping[item.item_id].subsystem) || (mapping[item.item_id].subsystem === 'server' && mapping[item.item_id].hw_type === 'linux'))));
      }
    }
    vmMemHeatmap.items.sort((a, b) => (a.percent < b.percent || a.percent === null || Number.isNaN(a.percent)) ? 1 : ((b.percent < a.percent || b.percent === null || Number.isNaN(b.percent)) ? -1 : 0));

    if (vmMemHeatmap.items && vmMemHeatmap.items.length >= 1) {
      tabs.push({
        title: 'VM Mem',
        content: [],
        subTabs: [
          {
            title: 'Heatmap',
            content: [
              {
                type: BOX_TYPE.HeatmapBox,
                metrics: [vmMemHeatmap],
              } as HeatmapBox,
              {
                type: BOX_TYPE.TextBox,
                text: "Last update at " + (this.lastUpdateAt ? formatDate(this.lastUpdateAt) : "unknown")
              } as TextBox,
              {
                type: BOX_TYPE.TextBox,
                text: "Heatmap shows average utilization from last 1 hour."
              } as TextBox,
            ]
          }, {
            title: 'Table',
            content: [
              createHeatmapTable(vmMemHeatmap)
            ]
          }
        ]
      });
    }

    // Server CPU
    let serverCpuHeatmap: IHeatmapBox = {
      label: 'Server CPU%',
      metric: 'cpu_utilization_percent',
      items: []
    };
    for (const metricItem in metric) {
      if (['cpu_utilization_percent', 'utilizedProcUnitsDeductIdlePercent', 'cpu_usage_perc', 'cpu_utilization'].includes(metric[metricItem].metric)) {
        serverCpuHeatmap.items.push(...(metric[metricItem].items.filter(item => ['server', 'node', 'host', 'esxi', 'cdom'].includes(mapping[item.item_id].subsystem) && mapping[item.item_id].hw_type !== 'linux')));
      }
    }
    serverCpuHeatmap.items.sort((a, b) => (a.percent < b.percent || a.percent === null) ? 1 : ((b.percent < a.percent || b.percent === null) ? -1 : 0));

    if (serverCpuHeatmap.items && serverCpuHeatmap.items.length >= 1) {
      tabs.push({
        title: 'Server CPU',
        content: [],
        subTabs: [
          {
            title: 'Heatmap',
            content: [
              {
                type: BOX_TYPE.HeatmapBox,
                metrics: [serverCpuHeatmap],
              } as HeatmapBox,
              {
                type: BOX_TYPE.TextBox,
                text: "Last update at " + (this.lastUpdateAt ? formatDate(this.lastUpdateAt) : "unknown")
              } as TextBox,
              {
                type: BOX_TYPE.TextBox,
                text: "Heatmap shows average utilization from last 1 hour."
              } as TextBox,
            ]
          }, {
            title: 'Table',
            content: [
              createHeatmapTable(serverCpuHeatmap)
            ]
          }
        ]
      });
    }

    const checkAnyItem = async (_class: string, subsystem: string): Promise<boolean> => {
      return await this.objectItemsRepository.findOne({
        relations: {
          hw_type_entity: true
        }, where: {
          hw_type_entity: {
            class: _class
          },
          subsystem: subsystem
        }
      }) !== null;
    };

    // Storage
    if (await checkAnyItem('storage', 'pool')) {
      tabs.push({
        title: 'Storage Pool',
        lazyContent: createLazyContentURL('storage', 'heatmap', 'pool')
      });
      tabs.push({
        title: 'Storage Volume',
        lazyContent: createLazyContentURL('storage', 'heatmap', 'volume')
      });
    }

    // SAN
    if (await checkAnyItem('san', 'device')) {
      tabs.push({
        title: 'SAN In',
        lazyContent: createLazyContentURL('san', 'heatmap', 'in')
      });
      tabs.push({
        title: 'SAN Out',
        lazyContent: createLazyContentURL('san', 'heatmap', 'out')
      });
    }

    // LAN
    if (await checkAnyItem('lan', 'device')) {
      tabs.push({
        title: 'LAN In',
        lazyContent: createLazyContentURL('lan', 'heatmap', 'in')
      });
      tabs.push({
        title: 'LAN Out',
        lazyContent: createLazyContentURL('lan', 'heatmap', 'out')
      });
    }

    return {
      title: "Global Heatmap",
      tabs: tabs
    };
  }
}

export class HeatmapSan {
  private objectItemsRepository = getDataSource().getRepository(ObjectItem);
  private generatedBox: HeatmapBox;
  private lastUpdateAt: Date = null;

  constructor(
    public request?: Request, public itemIds?: string[]) {
  }

  async table(metric?: 'data_in_util' | 'data_out_util'): Promise<TableBox> {
    let portTable = new Table()
      .addHeader({ value: 'Port' })
      .addHeader({ value: 'Switch' });

    const withDataIn = metric === undefined || metric === 'data_in_util';
    const withDataOut = metric === undefined || metric === 'data_out_util';

    if (withDataIn) {
      portTable.addHeader({ value: 'Data in util', unit: UNIT.percent, number: true, styleClass: 'heatmap' });
    }
    if (withDataOut) {
      portTable.addHeader({ value: 'Data out util', unit: UNIT.percent, number: true, styleClass: 'heatmap' });
    }

    const sanIds = this.generatedBox.metrics && this.generatedBox.metrics[0]
      ? this.generatedBox.metrics[0].items.map(i => i.item_id)
      : [];

    let ports = await this.objectItemsRepository.find({
      where: {
        item_id: In(sanIds), // acl filtered ids
        parents: {
          _parent: {
            subsystem: 'device',
          }
        },
      },
      relations: {
        parents: {
          _parent: true
        }
      }
    });

    const dataInUtil = this.generatedBox.metrics.find(m => m.metric === 'data_in_util');
    const dataOutUtil = this.generatedBox.metrics.find(m => m.metric === 'data_out_util');

    for (const port of ports) {
      const device = port.parents.find(parent => parent?._parent?.subsystem === 'device');

      const data_in_util = dataInUtil.items.find(i => i.item_id === port.item_id);
      const data_out_util = dataOutUtil.items.find(i => i.item_id === port.item_id);

      let row: ITableColumn[] = [
        { order: 0, value: port.label, url: URL.generate(port.hw_type, 'sanport', port.item_id) },
        { order: 1, value: device ? device._parent.label : 'undefined' }
      ];
      let i = 2;

      if (withDataIn) {
        row.push(
          { order: i, value: data_in_util ? data_in_util.percent : null }
        );
        i++;
      }

      if (withDataOut) {
        row.push(
          { order: i, value: data_out_util ? data_out_util.percent : null }
        );
      }

      portTable.addRow(row);
    }

    portTable.sortByIndex(2);
    portTable.setBoxExport("san_heatmap_port_export");

    return portTable.generateBox();
  }

  async gen(): Promise<HeatmapContent> {
    let metrics: IHeatmapBox[] = [];

    let ports = await this.objectItemsRepository.find({
      relations: {
        hw_type_entity: true,
        heatmaps: true,
        properties: true,
        parents: {
          _parent: true
        }
      },
      where: {
        hw_type_entity: {
          class: 'san'
        },
        subsystem: 'sanport',
        item_id: this.itemIds ? In(this.itemIds) : undefined
      }
    });

    // ACL Check
    ports = await ACLCheck.filterObjectItemsWithRequest(this.request, ports);

    const labels = {
      'data_in_util': 'Data In',
      'data_out_util': 'Data Out'
    };

    let metric = {};
    for (const heatmapItem of ports) {
      //skip unused ports
      //if (heatmapItem.properties.find(property => property.property_name === 'working_state' && property.property_value === 'unused')) {
      //  continue;
      //}
      //show only online ports
      const device = heatmapItem.parents.find(parent => parent?._parent?.subsystem === 'device');
      if (heatmapItem.properties.find(property => property.property_name === 'operational_status' && (property.property_value === 'up' || property.property_value === 'online' || property.property_value === 'Online'))) {
        for (const heatmapData of heatmapItem.heatmaps) {
          if (heatmapData.updatedAt > this.lastUpdateAt) {
            this.lastUpdateAt = heatmapData.updatedAt;
          }
          if (metric[heatmapData.metric]) {
            metric[heatmapData.metric]['items'].push({
              item_id: heatmapItem.item_id,
              label: device ? device._parent.label + ': ' + heatmapItem.label : heatmapItem.label,
              percent: heatmapData.value,
              url: URL.generate(heatmapItem.hw_type, heatmapItem.subsystem, heatmapItem.item_id)
            });
          } else {
            metric[heatmapData.metric] = {
              label: labels[heatmapData.metric] ? labels[heatmapData.metric] : heatmapData.metric,
              metric: heatmapData.metric,
              items: [{
                item_id: heatmapItem.item_id,
                label: device ? device._parent.label + ': ' + heatmapItem.label : heatmapItem.label,
                percent: heatmapData.value,
                url: URL.generate(heatmapItem.hw_type, heatmapItem.subsystem, heatmapItem.item_id)
              }]
            };
          }
        }
      }
    }

    for (const metricItem in metric) {
      metrics.push(metric[metricItem]);
    }

    for (const metricItem of metrics) {
      metricItem.items.sort((a, b) => (a.percent < b.percent) ? 1 : ((b.percent < a.percent) ? -1 : 0));
    }

    this.generatedBox = {
      type: BOX_TYPE.HeatmapBox,
      metrics: metrics,
    };

    return {
      heatmapBox: this.generatedBox,
      textBox: {
        type: BOX_TYPE.TextBox,
        text: "Last update at " + (this.lastUpdateAt ? formatDate(this.lastUpdateAt) : "unknown")
      } as TextBox,
      textBox2: {
        type: BOX_TYPE.TextBox,
        text: "Heatmap shows average utilization from last 1 hour."
      } as TextBox,
    };
  }
}

function lanHeatmapDeviceParent(port: ObjectItem): ObjectItem | undefined {
  const deviceParents = port.parents?.filter(p => p?._parent?.subsystem === 'device') ?? [];
  if (port.hw_type === HwTypeKey.FORTISWITCH) {
    return deviceParents.find(p => p._parent.hw_type === HwTypeKey.FORTISWITCH)?._parent
      ?? deviceParents[0]?._parent;
  }
  return deviceParents[0]?._parent;
}

function isLanHeatmapEligiblePort(port: ObjectItem): boolean {
  if (port.hw_type === HwTypeKey.FORTIGATE) {
    return isFortigateGraphTrafficPort(port);
  }
  return port.properties?.some(
    p => p.property_name === 'working_state' && p.property_value === 'used',
  ) ?? false;
}

export class HeatmapLan {
  private objectItemsRepository = getDataSource().getRepository(ObjectItem);
  private generatedBox: HeatmapBox;
  private lastUpdateAt: Date = null;

  constructor(
    public request?: Request, public itemIds?: string[]) {
  }

  async table(metric?: 'data_in_util' | 'data_out_util'): Promise<TableBox> {
    let portTable = new Table()
      .addHeader({ value: 'Port' })
      .addHeader({ value: 'Switch' });

    const withDataIn = metric === undefined || metric === 'data_in_util';
    const withDataOut = metric === undefined || metric === 'data_out_util';

    if (withDataIn) {
      portTable.addHeader({ value: 'Data in util', unit: UNIT.percent, number: true, styleClass: 'heatmap' });
    }
    if (withDataOut) {
      portTable.addHeader({ value: 'Data out util', unit: UNIT.percent, number: true, styleClass: 'heatmap' });
    }

    const lanIds = this.generatedBox.metrics && this.generatedBox.metrics[0]
      ? this.generatedBox.metrics[0].items.map(i => i.item_id)
      : [];

    let ports = await this.objectItemsRepository.find({
      where: {
        item_id: In(lanIds), // acl filtered ids
        parents: {
          _parent: {
            subsystem: 'device',
          }
        },
      },
      relations: {
        parents: {
          _parent: true
        }
      }
    });

    const dataInUtil = this.generatedBox.metrics.find(m => m.metric === 'data_in_util');
    const dataOutUtil = this.generatedBox.metrics.find(m => m.metric === 'data_out_util');

    for (const port of ports) {
      const device = lanHeatmapDeviceParent(port);

      const data_in_util = dataInUtil.items.find(i => i.item_id === port.item_id);
      const data_out_util = dataOutUtil.items.find(i => i.item_id === port.item_id);

      let row: ITableColumn[] = [
        { order: 0, value: port.label, url: URL.generate(port.hw_type, port.subsystem, port.item_id) },
        { order: 1, value: device ? device.label : 'undefined' }
      ];
      let i = 2;

      if (withDataIn) {
        row.push(
          { order: i, value: data_in_util ? data_in_util.percent : null }
        );
        i++;
      }

      if (withDataOut) {
        row.push(
          { order: i, value: data_out_util ? data_out_util.percent : null }
        );
      }

      portTable.addRow(row);
    }

    portTable.sortByIndex(2);
    portTable.setBoxExport("lan_heatmap_port_export");

    return portTable.generateBox();
  }

  async gen(): Promise<HeatmapContent> {
    let metrics: IHeatmapBox[] = [];

    let ports = await this.objectItemsRepository.find({
      relations: {
        hw_type_entity: true,
        heatmaps: true,
        properties: true,
        parents: {
          _parent: true
        },
        server_group_items: {
          _server_group: true
        }
      },
      where: {
        hw_type_entity: {
          class: 'lan'
        },
        subsystem: 'physical',
        item_id: this.itemIds ? In(this.itemIds) : undefined
      }
    });

    const user = await User.getUserByRequest(this.request);
    const url = new URL();

    // ACL Check
    ports = await ACLCheck.filterObjectItemsWithRequest(this.request, ports);

    const labels = {
      'data_in_util': 'Data In',
      'data_out_util': 'Data Out'
    };

    let metric = {};
    for (const heatmapItem of ports) {
      const device = lanHeatmapDeviceParent(heatmapItem);
      if (isLanHeatmapEligiblePort(heatmapItem)) {
        for (const heatmapData of heatmapItem.heatmaps) {
          if (heatmapData.updatedAt > this.lastUpdateAt) {
            this.lastUpdateAt = heatmapData.updatedAt;
          }
          if (metric[heatmapData.metric]) {
            metric[heatmapData.metric]['items'].push({
              item_id: heatmapItem.item_id,
              label: device ? device.label + ': ' + heatmapItem.label : heatmapItem.label,
              percent: heatmapData.value,
              url: url.generateFromObject(heatmapItem, null, null, user)
            });
          } else {
            metric[heatmapData.metric] = {
              label: labels[heatmapData.metric] ? labels[heatmapData.metric] : heatmapData.metric,
              metric: heatmapData.metric,
              items: [{
                item_id: heatmapItem.item_id,
                label: device ? device.label + ': ' + heatmapItem.label : heatmapItem.label,
                percent: heatmapData.value,
                url: url.generateFromObject(heatmapItem, null, null, user)
              }]
            };
          }
        }
      }
    }

    for (const metricItem in metric) {
      metrics.push(metric[metricItem]);
    }

    for (const metricItem of metrics) {
      metricItem.items.sort((a, b) => (a.percent < b.percent) ? 1 : ((b.percent < a.percent) ? -1 : 0));
    }

    this.generatedBox = {
      type: BOX_TYPE.HeatmapBox,
      metrics: metrics,
    };

    return {
      heatmapBox: this.generatedBox,
      textBox: {
        type: BOX_TYPE.TextBox,
        text: "Last update at " + (this.lastUpdateAt ? formatDate(this.lastUpdateAt) : "unknown")
      } as TextBox,
      textBox2: {
        type: BOX_TYPE.TextBox,
        text: "Heatmap shows average utilization from last 1 hour."
      } as TextBox,
    };
  }
}

export class HeatmapStorageCapacity {
  private objectItemsRepository = getDataSource().getRepository(ObjectItem);
  private userId: number;
  private userGroupIds: number[];
  private lastUpdateAt: Date = null;

  constructor(private request?: Request) { }

  async gen(deviceId?: string): Promise<HeatmapContent> {
    let metrics: IHeatmapBox[] = [];

    let items = await this.objectItemsRepository.find({
      relations: {
        hw_type_entity: true,
        heatmaps: true,
        parents: {
          _parent: true
        }
      },
      where: {
        hw_type_entity: {
          class: 'storage'
        },
        heatmaps: {
          metric: 'capacity_used_proc'
        },
        subsystem: In(['pool', 'site']),
        parents: deviceId ? {
          parent: deviceId
        } : undefined
      }
    });

    if (this.request) {
      //const user = this.request ? await User.getUserByRequest(this.request, true) : null;
      //const ids = await ACLCheck.filterItems(user.groups.map(group => group.group_id), items.map((item) => item.item_id));
      //items = items.filter(item => ids.includes(item.item_id));
      items = await ACLCheck.filterObjectItemsWithRequest(this.request, items);
    }

    let metric = {};
    for (const heatmapItem of items) {
      const device = heatmapItem.parents.find(parent => parent?._parent?.subsystem === 'device');
      for (const heatmapData of heatmapItem.heatmaps) {
        if (heatmapData.updatedAt > this.lastUpdateAt) {
          this.lastUpdateAt = heatmapData.updatedAt;
        }
        if (metric[heatmapData.metric]) {
          metric[heatmapData.metric]['items'].push({
            item_id: heatmapItem.item_id,
            label: device ? '[' + device._parent.label + '] ' + heatmapItem.label : heatmapItem.label,
            percent: heatmapData.value,
            url: URL.generate(heatmapItem.hw_type, heatmapItem.subsystem, heatmapItem.item_id, undefined, 'Capacity')
          });
        } else {
          metric[heatmapData.metric] = {
            label: 'Capacity Used',
            metric: heatmapData.metric,
            items: [{
              item_id: heatmapItem.item_id,
              label: device ? '[' + device._parent.label + '] ' + heatmapItem.label : heatmapItem.label,
              percent: heatmapData.value,
              url: URL.generate(heatmapItem.hw_type, heatmapItem.subsystem, heatmapItem.item_id, undefined, 'Capacity')
            }]
          };
        }
      }
    }

    for (const metricItem in metric) {
      metrics.push(metric[metricItem]);
    }

    for (const metricItem of metrics) {
      metricItem.items.sort((a, b) => (a.percent < b.percent) ? 1 : ((b.percent < a.percent) ? -1 : 0));
    }

    return {
      heatmapBox: {
        type: BOX_TYPE.HeatmapBox,
        metrics: metrics,
      },
      textBox: {
        type: BOX_TYPE.TextBox,
        text: "Last update at " + (this.lastUpdateAt ? formatDate(this.lastUpdateAt) : "unknown")
      } as TextBox,
      textBox2: {
        type: BOX_TYPE.TextBox,
        text: "Heatmap shows average utilization from last 1 hour."
      } as TextBox,
    };
  }
}

export class HeatmapStorage {
  private heatmapRepository = getDataSource().getRepository(HeatmapEntity);
  private heatmapTierRepository = getDataSource().getRepository(HeatmapTier);
  private heatmapTierItemRepository = getDataSource().getRepository(HeatmapTierItem);
  private itemRelationsRepository = getDataSource().getRepository(ItemRelation);
  private objectItemsRepository = getDataSource().getRepository(ObjectItem);

  private volumes: ObjectItem[] = [];
  private pools: ObjectItem[] = [];

  private volumeData;
  private poolData;
  private deviceId: string;

  private lastUpdateAt: Date = null;

  constructor(
    public request?: Request,
    public itemIds?: string[]) {
  }

  async loadItems(subsystem: string, parentId?: string) {
    if (subsystem === 'volume') {
      this.volumes = await this.objectItemsRepository.find({
        relations: {
          heatmaps: true,
          parents: {
            _parent: true
          }
        },
        where: {
          item_id: this.itemIds ? In(this.itemIds) : undefined,
          subsystem: subsystem,
          parents: {
            _parent: {
              subsystem: In(['pool', 'device'])
            }
          },
          heatmaps: {
            updatedAt: MoreThan(new Date(Date.now() - (90 * 60 * 1000)))
          }
        }
      });
      if (parentId) {
        this.volumes = this.volumes.filter(volume => volume.parents.find(relation => relation.parent === parentId));
      }
      if (this.request) {
        const ids = await ACLCheck.filterItemsWithRequest(this.request, this.volumes.map(item => item.item_id));
        this.volumes = this.volumes.filter(item => ids.includes(item.item_id));
      }
    } else {
      this.pools = await this.objectItemsRepository.find({
        relations: {
          heatmaps: true,
          parents: {
            _parent: true
          }
        },
        where: {
          subsystem: subsystem,
          item_id: this.itemIds ? In(this.itemIds) : undefined,
          parents: {
            parent: parentId
              ? parentId
              : undefined,
            _parent: {
              subsystem: 'device'
            }
          },
          heatmaps: {
            updatedAt: MoreThan(new Date(Date.now() - (90 * 60 * 1000)))
          }
        }
      });
      if (this.request) {
        const ids = await ACLCheck.filterItemsWithRequest(this.request, this.pools.map(item => item.item_id));
        this.pools = this.pools.filter(item => ids.includes(item.item_id));
      }
    }
  }

  getColor(intervals: HeatmapTierInterval[], value: number): string {

    // sort by interval
    intervals.sort((a, b) => {
      return a.limit - b.limit;
    });

    let color = Color.heatmap.default;
    const greaterIndex = intervals.findIndex(interval => interval.limit > value);

    if (greaterIndex !== undefined && greaterIndex !== -1) {
      if (greaterIndex > 0) {
        color = intervals[greaterIndex].color;
      }
      else if (greaterIndex === 0) {
        color = intervals[0].color;
      }
    } else {
      color = intervals[intervals.length - 1].color;
    }

    return color;
  }

  async tableBox(subsystem: string): Promise<TableBox> {
    let items: ObjectItem[] = [];
    let heatBox: StorageHeatmapBox;

    if (subsystem === 'volume') {
      items = this.volumes;
      heatBox = this.volumeData;
    } else {
      items = this.pools;
      heatBox = this.poolData;
    }

    // ACL Check
    items = await ACLCheck.filterObjectItemsWithRequest(this.request, items);

    let columns: string[];
    if (this.deviceId) {
      const device = await this.objectItemsRepository.findOneBy({ item_id: this.deviceId });
      columns = MetricsWrapper.getMetricsFromEntity(device.hw_type, subsystem);
    }

    const tierRows = await this.heatmapTierItemRepository.find({
      relations: {
        _item: true,
        _heatmap_tier: true
      }
    });

    let headers = [
      { metric: 'resp_t_w', header: { value: 'Latency Write', number: true, unit: UNIT.millisecond, shortcut: SHORTCUT.millisecond } },
      { metric: 'write_io', header: { value: 'IO Write', number: true, unit: UNIT.IOPS, shortcut: SHORTCUT.IOPS } },
      { metric: 'resp_t_r', header: { value: 'Latency Read', number: true, unit: UNIT.millisecond, shortcut: SHORTCUT.millisecond } },
      { metric: 'read_io', header: { value: 'IO Read', number: true, unit: UNIT.IOPS, shortcut: SHORTCUT.IOPS } },
      { metric: 'resp_t', header: { value: 'Latency', number: true, unit: UNIT.millisecond, shortcut: SHORTCUT.millisecond } },
      { metric: 'io_rate', header: { value: 'IO', number: true, unit: UNIT.IOPS, shortcut: SHORTCUT.IOPS } }
    ];

    let table = new Table()
      .addHeader({ value: subsystem.charAt(0).toUpperCase() + subsystem.slice(1) })
      .addHeader({ value: 'Storage' })
      .addHeader({ value: 'Tier' });

    let h = 0;
    for (const header of headers) {
      if (!columns || columns.includes(header.metric)) {
        table.addHeader(header.header);
        h++;
      }
    }

    // let table = new Table()
    //   .addHeader({ value: subsystem.charAt(0).toUpperCase() + subsystem.slice(1) })
    //   .addHeader({ value: 'Storage' })
    //   .addHeader({ value: 'Tier' })
    //   .addHeader({ value: 'Latency Write', number: true, unit: UNIT.millisecond, shortcut: SHORTCUT.millisecond })
    //   .addHeader({ value: 'IO Write', number: true, unit: UNIT.IOPS, shortcut: SHORTCUT.IOPS })
    //   .addHeader({ value: 'Latency Read', number: true, unit: UNIT.millisecond, shortcut: SHORTCUT.millisecond })
    //   .addHeader({ value: 'IO Read', number: true, unit: UNIT.IOPS, shortcut: SHORTCUT.IOPS })
    //   .addHeader({ value: 'Latency', number: true, unit: UNIT.millisecond, shortcut: SHORTCUT.millisecond })
    //   .addHeader({ value: 'IO', number: true, unit: UNIT.IOPS, shortcut: SHORTCUT.IOPS })
    // //.addHeader({ value: 'Color' });

    let tierItemsRead: HeatmapTieredItem = {};
    let tierItemsWrite: HeatmapTieredItem = {};
    let tierItemsTotal: HeatmapTieredItem = {};
    for (const item of items) {

      let poolId: string = '';
      if (subsystem === 'volume') {
        const pool = item.parents.find(parent => parent?._parent?.subsystem === 'pool');
        if (pool) {
          poolId = pool._parent.item_id;
        }
      } else {
        poolId = item.item_id;
      }

      const tier = tierRows.find(tierItem => tierItem.item_id === poolId);

      if (!tier) {
        continue;
      }

      const heatItemTier = heatBox.tiers[tier._heatmap_tier.label];
      if (!heatItemTier) {
        console.warn(`[StorageHeatmapTable] [${tier._heatmap_tier.label}] not found`);
        continue;
      }
      const heatItemTierItem = heatItemTier.items.find(tierItem => tierItem.item_id === item.item_id);

      tierItemsRead[item.item_id] = {
        tier_label: tier._heatmap_tier.label,
        heatmap_tier_id: tier.heatmap_tier_id,
        color: heatItemTierItem && heatItemTierItem.read ? heatItemTierItem.read.color : undefined,
        value: item.heatmaps.find(heatItem => heatItem.metric === 'resp_t_r')?.value
      };
      tierItemsWrite[item.item_id] = {
        tier_label: tier._heatmap_tier.label,
        heatmap_tier_id: tier.heatmap_tier_id,
        color: heatItemTierItem && heatItemTierItem.write ? heatItemTierItem.write.color : undefined,
        value: item.heatmaps.find(heatItem => heatItem.metric === 'resp_t_w')?.value
      };
      if (!tierItemsWrite[item.item_id].color || !tierItemsRead[item.item_id].color)
        tierItemsTotal[item.item_id] = {
          tier_label: tier._heatmap_tier.label,
          heatmap_tier_id: tier.heatmap_tier_id,
          color: heatItemTierItem && heatItemTierItem.total ? heatItemTierItem.total.color : undefined,
          value: item.heatmaps.find(heatItem => heatItem.metric === 'resp_t')?.value
        };
    }

    const heatMetrics = ['resp_t', 'resp_t_w', 'resp_t_r', 'io_rate', 'write_io', 'read_io'];

    for (const item of items) {
      let heatItems = {};
      for (const heatMetric of heatMetrics) {
        const heatmapRow = item.heatmaps.find(heatItem => heatItem.metric === heatMetric);

        // skip old data
        if (heatmapRow && Date.now() - heatmapRow.updatedAt.getTime() < (90 * 60 * 1000)) {
          heatItems[heatMetric] = item.heatmaps.find(heatItem => heatItem.metric === heatMetric);
        }
      }

      const storage = item.parents.find(parent => parent?._parent?.subsystem === 'device');

      let tableRow: ITableColumn[] = [
        { order: 0, value: item.label, url: URL.generate(item.hw_type, item.subsystem, item.item_id) },
        { order: 1, value: storage ? storage._parent.label : '' },
        { order: 2, value: tierItemsRead[item.item_id] ? tierItemsRead[item.item_id].tier_label : '' }
      ];

      const metricRows = [
        { metric: 'resp_t_w', row: { value: heatItems['resp_t_w'] ? heatItems['resp_t_w']['value'] : null, bgColor: tierItemsWrite[item.item_id] ? tierItemsWrite[item.item_id].color : undefined } },
        { metric: 'write_io', row: { value: heatItems['write_io'] ? heatItems['write_io']['value'] : null } },
        { metric: 'resp_t_r', row: { value: heatItems['resp_t_r'] ? heatItems['resp_t_r']['value'] : null, bgColor: tierItemsRead[item.item_id] ? tierItemsRead[item.item_id].color : undefined } },
        { metric: 'read_io', row: { value: heatItems['read_io'] ? heatItems['read_io']['value'] : null } },
        { metric: 'resp_t', row: { value: heatItems['resp_t'] ? heatItems['resp_t']['value'] : null, bgColor: tierItemsTotal[item.item_id] ? tierItemsTotal[item.item_id].color : undefined } },
        { metric: 'io_rate', row: { value: heatItems['io_rate'] ? heatItems['io_rate']['value'] : null } }
      ];

      let i = 3;
      for (const row of metricRows) {
        if (!columns || columns.includes(row.metric)) {
          tableRow.push({ order: i, ...row.row });
          i++;
        }
      }

      table.addRow(tableRow);

      // table.addRow([
      //   { order: 0, value: item.label, url: URL.generate(item.hw_type, item.subsystem, item.item_id) },
      //   { order: 1, value: storage ? storage._parent.label : '' },
      //   { order: 2, value: tierItemsRead[item.item_id] ? tierItemsRead[item.item_id].tier_label : '' },
      //   { order: 3, value: heatItems['resp_t_w'] ? heatItems['resp_t_w']['value'] : null, bgColor: tierItemsWrite[item.item_id] ? tierItemsWrite[item.item_id].color : undefined },
      //   { order: 4, value: heatItems['write_io'] ? heatItems['write_io']['value'] : null },
      //   { order: 5, value: heatItems['resp_t_r'] ? heatItems['resp_t_r']['value'] : null, bgColor: tierItemsRead[item.item_id] ? tierItemsRead[item.item_id].color : undefined },
      //   { order: 6, value: heatItems['read_io'] ? heatItems['read_io']['value'] : null },
      //   { order: 7, value: heatItems['resp_t'] ? heatItems['resp_t']['value'] : null, bgColor: tierItemsTotal[item.item_id] ? tierItemsTotal[item.item_id].color : undefined },
      //   { order: 8, value: heatItems['io_rate'] ? heatItems['io_rate']['value'] : null },
      //   //{ order: 9, value: tierItems[item.item_id] ? tierItems[item.item_id].value : undefined, bgColor: tierItems[item.item_id] ? tierItems[item.item_id].color : undefined },
      // ]);
    }

    if (h === 6) {
      table.sortByIndex(7);
    } else {
      table.sortByIndex(3);
    }

    table.setBoxExport("storage-heatmap");
    return table.generateBox();
  }

  async heatmapBox(subsystem: string, deviceId?: string): Promise<HeatmapContent> {
    await this.loadItems(subsystem, deviceId ? deviceId : undefined);
    const data = await this.heatmapStorageBox(subsystem);
    if (subsystem === 'volume') {
      this.volumeData = data.heatmapBox;
    } else {
      this.poolData = data.heatmapBox;
    }
    if (deviceId) {
      this.deviceId = deviceId;
    }
    return data;
  }

  async heatmapStorageBox(subsystem: string): Promise<HeatmapContent> {
    let poolVolumesMapping: { [item_id: string]: string[]; } = {}; // pool_id to volumes ids

    if (this.pools.length === 0 && this.volumes.length === 0) {
      await this.loadItems(subsystem);
    }

    let objectItems: ObjectItem[] = [];
    if (subsystem === 'volume') {
      // need to find tier id
      objectItems = this.volumes;

      // volume to pool mapping
      for (const volume of objectItems) {
        const poolId = volume.parents.find(parent => parent?._parent?.subsystem === 'pool')?.parent;
        if (poolId) {
          if (!poolVolumesMapping[poolId]) {
            poolVolumesMapping[poolId] = [volume.item_id];
          } else {
            poolVolumesMapping[poolId].push(volume.item_id);
          }
        }
      }
    } else {
      // pools
      objectItems = this.pools;
    }

    let heatmapItems: HeatmapEntity[] = [];
    for (const objectItem of objectItems) {
      for (const heatmapRow of objectItem.heatmaps) {
        if (heatmapRow.updatedAt > this.lastUpdateAt) {
          this.lastUpdateAt = heatmapRow.updatedAt;
        }
        heatmapItems.push(heatmapRow);
      }
    }

    const heatmapTiers = await this.heatmapTierRepository.find({
      relations: {
        _heatmap_tier_items: true
      },
      where: {
        _heatmap_tier_items: {
          item_id: subsystem === 'volume' ? In(Object.keys(poolVolumesMapping)) : In(objectItems.map((item) => item.item_id))
        }
      }
    });

    let data: Record<string, StorageHeatmapTier> = {};

    const processHeatmapItem = (objectItem: ObjectItem, heatmapMetrics: HeatmapEntity[], read_intervals: HeatmapTierInterval[], write_intervals: HeatmapTierInterval[], limit: number): StorageHeatmapItem => {
      let storageHeatmapItem: StorageHeatmapItem = {
        item_id: objectItem.item_id,
        device: heatmapMetrics[0].device,
        label: objectItem.label,
        url: URL.generate(objectItem.hw_type, objectItem.subsystem, objectItem.item_id)
      };

      // read
      const resp_t_r = heatmapMetrics.find(heatmapMetric => heatmapMetric.metric === 'resp_t_r');
      const read_io = heatmapMetrics.find(heatmapMetric => heatmapMetric.metric === 'read_io') ?? heatmapMetrics.find(heatmapMetric => heatmapMetric.metric === 'io_rate');
      if (resp_t_r && read_io && read_io.value > limit) {
        storageHeatmapItem.read = {
          line: `${resp_t_r.device}: ${objectItem.label}: read ${resp_t_r.value} ms, ${read_io.value} IOPS`,
          color: this.getColor(read_intervals, resp_t_r.value),
          value: resp_t_r.value
        };
      }

      // write
      const resp_t_w = heatmapMetrics.find(heatmapMetric => heatmapMetric.metric === 'resp_t_w');
      const write_io = heatmapMetrics.find(heatmapMetric => heatmapMetric.metric === 'write_io') ?? heatmapMetrics.find(heatmapMetric => heatmapMetric.metric === 'io_rate');
      if (resp_t_w && write_io && write_io.value > limit) {
        storageHeatmapItem.write = {
          line: `${resp_t_w.device}: ${objectItem.label}: write ${resp_t_w.value} ms, ${write_io.value} IOPS`,
          color: this.getColor(write_intervals, resp_t_w.value),
          value: resp_t_w.value
        };
      }

      // total (if not read & write)
      if (!resp_t_w && !resp_t_r) {
        const resp_t = heatmapMetrics.find(heatmapMetric => heatmapMetric.metric === 'resp_t');
        const io_rate = heatmapMetrics.find(heatmapMetric => heatmapMetric.metric === 'io_rate');
        if (resp_t && io_rate && io_rate.value > limit) {
          storageHeatmapItem.total = {
            line: `${resp_t.device}: ${objectItem.label}: write ${resp_t.value} ms, ${io_rate.value} IOPS`,
            color: this.getColor(read_intervals, resp_t.value),
            value: resp_t.value
          };
        }
      }
      //console.log(storageHeatmapItem.total);

      return storageHeatmapItem;
    };

    // add heatmap tiers
    for (const heatmapTier of heatmapTiers) {
      data[heatmapTier.label] = {
        read_intervals: heatmapTier.read_intervals,
        write_intervals: heatmapTier.write_intervals,
        items: []
      };

      for (const heatmapTierItem of heatmapTier._heatmap_tier_items) {
        if (subsystem === 'volume') {
          for (const volumeId of poolVolumesMapping[heatmapTierItem.item_id]) {
            const objectItem = objectItems.find((item) => item.item_id === volumeId);
            const heatmapMetrics = heatmapItems.filter(item => item.item_id === volumeId);

            if (heatmapMetrics.length >= 1) {
              const storageHeatmapItem = processHeatmapItem(objectItem, heatmapMetrics, heatmapTier.read_intervals, heatmapTier.write_intervals, heatmapTier.limit_volume);
              if (storageHeatmapItem.read || storageHeatmapItem.write || storageHeatmapItem.total) {
                data[heatmapTier.label].items.push(storageHeatmapItem);
              }
            }
          }
        } else {
          // per pool
          const objectItem = objectItems.find((item) => item.item_id === heatmapTierItem.item_id);
          const heatmapMetrics = heatmapItems.filter(item => item.item_id === heatmapTierItem.item_id);

          if (heatmapMetrics.length >= 1) {
            const storageHeatmapItem = processHeatmapItem(objectItem, heatmapMetrics, heatmapTier.read_intervals, heatmapTier.write_intervals, heatmapTier.limit_pool);
            if (storageHeatmapItem.read || storageHeatmapItem.write || storageHeatmapItem.total) {
              data[heatmapTier.label].items.push(storageHeatmapItem);
            }
          }
        }

        // sort magic ( total - write - read )
        data[heatmapTier.label].items.forEach(i => {
          if (i.total?.value !== undefined) {
            i.sortValue = i.total?.value;
          } else if (i.write?.value !== undefined) {
            i.sortValue = i.write?.value;
          } else if (i.read?.value !== undefined) {
            i.sortValue = i.read?.value;
          } else {
            i.sortValue = 0;
          }
        });

        data[heatmapTier.label].items.sort((a, b) => (a.sortValue < b.sortValue) ? 1 : ((b.sortValue < a.sortValue) ? -1 : 0));

      }
    }

    return {
      heatmapBox: {
        type: BOX_TYPE.StorageHeatmapBox,
        tiers: data,
      },
      textBox: {
        type: BOX_TYPE.TextBox,
        text: "Last update at " + (this.lastUpdateAt ? formatDate(this.lastUpdateAt) : "unknown")
      } as TextBox,
      textBox2: {
        type: BOX_TYPE.TextBox,
        text: "Heatmap shows average utilization from last 1 hour."
      } as TextBox,
    };
  }


  private async getTierColor(tierItems: HeatmapTieredItem, interval: string, subsystem: string): Promise<HeatmapTieredItem> {
    try {
      const heatmapTiers = await getDataSource().getRepository(HeatmapTier).find();
      const heatmapTierColors: { [heatmap_tier_id: string]: { color: string, limit: number; }[]; } = {};
      let heatmapTiersMapped = {};
      //console.log(heatmapTiers);
      //console.log(heatmapTierColors);
      for (const heatmapTier of heatmapTiers) {
        //console.log(heatmapTier);
        // read / write
        heatmapTiersMapped[heatmapTier.heatmap_tier_id] = heatmapTier;
        heatmapTierColors[heatmapTier.heatmap_tier_id] = heatmapTier[interval];
        //console.log(heatmapTierColors[heatmapTier.heatmap_tier_id]);
        heatmapTierColors[heatmapTier.heatmap_tier_id].sort((a, b) => a.limit - b.limit);
      }

      //const limitMetric = "write_intervals" ? 'write_io' : 'read_io';
      //const limitMetric = "write_intervals" ? 'write_io' : 'read_io';
      const limitMetric = 'write_io';

      const maxAvgValues = await new MetricsWrapper([limitMetric], Object.keys(tierItems)).getAvgAndMaxByTime((Date.now() / 1000) - (90 * 60), Date.now() / 1000);
      //console.log(maxAvgValues);

      for (const itemId in tierItems) {
        if (tierItems[itemId].value && tierItems[itemId].heatmap_tier_id && heatmapTierColors[tierItems[itemId].heatmap_tier_id]) {

          const limit = heatmapTiersMapped[tierItems[itemId].heatmap_tier_id][`limit_${subsystem}`];
          //console.log(maxAvgValues[itemId]);
          if (maxAvgValues[itemId] && maxAvgValues[itemId][limitMetric]['avg'] !== undefined && maxAvgValues[itemId][limitMetric]['avg'] < limit) {
            tierItems[itemId].color = Color.heatmap.default;
          } else {
            const greaterIndex = heatmapTierColors[tierItems[itemId].heatmap_tier_id].findIndex(interval => interval.limit > tierItems[itemId].value);
            if (greaterIndex && greaterIndex !== -1) {
              if (greaterIndex > 0) {
                tierItems[itemId].color = heatmapTierColors[tierItems[itemId].heatmap_tier_id][greaterIndex - 1].color;
              } else {
                tierItems[itemId].color = heatmapTierColors[tierItems[itemId].heatmap_tier_id][greaterIndex].color;
              }
            } else {
              tierItems[itemId].color = heatmapTierColors[tierItems[itemId].heatmap_tier_id][heatmapTierColors[tierItems[itemId].heatmap_tier_id].length - 1].color;
            }
          }
        }
      }

      return tierItems;
    } catch (e) {
      console.error(e);
      return tierItems;
    }
  }
}

export class Heatmap {
  private hw_type: string;
  private subsystem: string;
  private table: boolean;
  private itemIds: string[];
  private metrics: HeatmapMetric[] = [];
  private box: HeatmapBox;
  private objectItemsRepository = getDataSource().getRepository(ObjectItem);
  private parentSubsystem: string;
  private itemsWithParents: Item[];
  private itemsFromDB?: ObjectItem[];

  private lastUpdateAt: Date = null;

  private readonly PAGE_LIMIT = 1000;

  constructor(hw_type: string, subsystem: string, table: boolean = false, itemIds?: string[]) {
    this.hw_type = hw_type;
    this.subsystem = subsystem;
    this.table = table;
    if (itemIds) {
      this.itemIds = itemIds;
    }
  }

  addMetric(metric: HeatmapMetric) {
    this.metrics.push(metric);
    return this;
  }

  async generateUrl(it: ObjectItem, request: Request, tabLabel?: string) {
    if (it.server_group_items && it.server_group_items.length) {
      const group = it.server_group_items.find(sg => sg._server_group.user_id === request.session['userId']);
      return URL.generate(it.hw_type, it.subsystem, it.item_id, undefined, tabLabel, group ? group.server_group_id : undefined);
    }

    if (it.hw_type === 'linux' && it.item_id.startsWith('nohmc_')) {
      return URL.generate('power', 'agentstandalone', it.item_id, undefined, tabLabel);
    }

    return URL.generate(it.hw_type, it.subsystem, it.item_id, undefined, tabLabel);
  }

  async computedHeatmapBox(_class: ClassKey, request?: Request): Promise<HeatmapContent> {
    let metrics: IHeatmapBox[] = [];

    const start_with = this.hw_type === "skytap" ? "skytap_%" : this.hw_type === "ibmcloud" ? "cloud_power_%" : undefined;

    const hwTypes = this.hw_type === 'power' && this.subsystem === 'vm'
      ? ['linux', 'power']
      : this.hw_type === 'ibmcloud' || this.hw_type === 'skytap'
        ? ["linux"]
        : [this.hw_type];

    const subsystems = this.hw_type === 'power' && this.subsystem === 'vm'
      ? ['vm', 'server']
      : this.hw_type === 'ibmcloud' || this.hw_type === 'skytap'
        ? ["server"]
        : [this.subsystem];

    let mappedIds: string[] = [];
    if (this.itemIds && this.hw_type === 'power') {
      mappedIds = (await getDataSource().getRepository(AgentMapping).findBy({
        item_id: Any(this.itemIds),
      })).map((item) => item.agent_id);
    }

    let heatmapItems = await this.objectItemsRepository.find({
      where: this.itemIds ? {
        item_id: Any(this.itemIds.concat(mappedIds))
      } : {
        hw_type: In(hwTypes),
        subsystem: In(subsystems),
        item_id: this.hw_type === 'linux'
          ? And(Not(Like('nohmc_%')), Not(Any(await getLinuxExcludedIds())))
          : start_with ? Like(start_with) : undefined
      },
      relations: {
        heatmaps: true,
        server_group_items: this.hw_type === "linux" ? {
          _server_group: true
        } : undefined
      },
      order: {
        heatmaps: {
          metric: 'ASC'
        }
      }
    });

    if (this.hw_type === "power" && this.subsystem === 'vm') {
      heatmapItems = heatmapItems.filter(
        item => !((item.subsystem === 'server' && item.hw_type === 'power'))
      );

      // Power: merge standalone agents with HMC LPARs = rename agent CPU % metric
      for (const heatmapItem of heatmapItems) {
        if (heatmapItem.item_id?.startsWith("nohmc")) {

          if (heatmapItem.heatmaps.length > 0) {
            for (const indx in heatmapItem.heatmaps) {
              if (heatmapItem.heatmaps[indx].metric === "cpu_util") {
                heatmapItem.heatmaps[indx].metric = "cpu_utilization_percent";
              }
            }
          }

        }
      }
    }

    heatmapItems = heatmapItems.filter(item => item.heatmaps && item.heatmaps.length && item.heatmaps[0].updatedAt.getTime() > (Date.now() - (24 * 60 * 60 * 1000)));

    // Mapping heatmap metrics from OS Agent
    if (this.hw_type === 'power' && this.subsystem === 'vm') {
      let heatmapItemsMapped: ObjectItem[] = [];
      let linuxMapping: { [linux_id: string]: string; } = {};
      const linuxMappingItems = await getLinuxMapping();
      for (const linuxMappingItem of linuxMappingItems) {
        linuxMapping[linuxMappingItem.agent_id] = linuxMappingItem.item_id;
      }

      for (const heatmapItem of heatmapItems) {
        if (heatmapItem.hw_type === 'linux') {

          if (linuxMapping[heatmapItem.item_id] && heatmapItem.item_id.startsWith("power_")) {
            heatmapItemsMapped.push({
              ...heatmapItem,
              item_id: linuxMapping[heatmapItem.item_id],
              subsystem: 'vm',
              hw_type: 'power'
            });
          }
          else if (heatmapItem.item_id.startsWith("nohmc_")) {
            heatmapItemsMapped.push(heatmapItem);
          }

        } else {
          heatmapItemsMapped.push(heatmapItem);
        }
      }
      heatmapItems = heatmapItemsMapped;
    }


    if (this.hw_type === 'ibmcloud' && this.subsystem === 'powervm' || this.hw_type === 'skytap' && this.subsystem === 'vm') {
      let heatmapItemsMapped: ObjectItem[] = [];
      let linuxMapping: { [linux_id: string]: string; } = {};
      const linuxMappingItems = await getLinuxMapping();
      for (const linuxMappingItem of linuxMappingItems) {
        linuxMapping[linuxMappingItem.agent_id] = linuxMappingItem.item_id;
      }

      for (const heatmapItem of heatmapItems) {
        if (heatmapItem.hw_type === 'linux') {
          if (linuxMapping[heatmapItem.item_id] && heatmapItem.item_id.startsWith("cloud_power_")) {
            heatmapItemsMapped.push({
              ...heatmapItem,
              item_id: linuxMapping[heatmapItem.item_id],
              subsystem: 'powervm',
              hw_type: 'ibmcloud'
            });
          } else if (linuxMapping[heatmapItem.item_id] && heatmapItem.item_id.startsWith("skytap_")) {
            heatmapItemsMapped.push({
              ...heatmapItem,
              item_id: linuxMapping[heatmapItem.item_id],
              subsystem: 'vm',
              hw_type: 'skytap'
            });
          }
          else {
            console.warn([`[Heatmap] ${heatmapItem.item_id} not found in linux mapping`]);
          }
        } else {
          heatmapItemsMapped.push(heatmapItem);
        }
      }
      heatmapItems = heatmapItemsMapped;
    }

    // ACL filter
    if (request) {
      //const user = await User.getUserByRequest(request, true);
      //const ids = await ACLCheck.filterItems(user.groups.map(group => group.group_id), heatmapItems.map(item => item.item_id));

      //heatmapItems = heatmapItems.filter(item => ids.includes(item.item_id));
      heatmapItems = await ACLCheck.filterObjectItemsWithRequest(request, heatmapItems);
    }

    const itemsWithRelations = await this.objectItemsRepository.find({
      relations: {
        parents: {
          _parent: true
        }
      },
      where: {
        item_id: Any(heatmapItems.map(i => i.item_id))
      }
    });
    this.itemsWithParents = addRootParent(
      ObjectItemToArchItem(
        itemsWithRelations
      )
    );

    let metric: { [metric: string]: IHeatmapBox; } = {};
    const labels = !this.hw_type && _class == ClassKey.VIRTUALIZATION
      ? { 'cpu_utilization_percent': 'CPU' }
      : MetricsWrapper.getHeatmapLabels(_class, this.hw_type, this.subsystem);
    for (const metricKey in labels) {
      metric[metricKey] = {
        label: labels[metricKey],
        metric: metricKey,
        items: []
      };
    }

    for (const heatmapItem of heatmapItems) {
      for (const heatmapData of heatmapItem.heatmaps) {

        if (heatmapData.value === undefined || heatmapData.value === null) {
          continue;
        }

        if (heatmapData.updatedAt > this.lastUpdateAt) {
          this.lastUpdateAt = heatmapData.updatedAt;
        }

        let parent: string;
        const itemWithParents = this.itemsWithParents.find(item => item.item_id === heatmapItem.item_id);
        if (this.parentSubsystem) {
          const itemParent = itemWithParents.parents.find(p => p?.subsystem === this.parentSubsystem);
          if (itemParent) {
            parent = itemParent.label;
          }
        } else if (itemWithParents.root_parent) {
          parent = itemWithParents.root_parent.label;
        } else if (heatmapItem.hw_type === 'linux' && heatmapItem.item_id.startsWith('nohmc_')) {
          parent = heatmapItem.item_id.replace(/.*(....\-...)\-(.......).*/, "$1\*$2");
        }

        if (metric[heatmapData.metric]) {
          metric[heatmapData.metric]['items'].push({
            item_id: heatmapItem.item_id,
            label: parent ? `[${parent}]: ${heatmapItem.label}` : heatmapItem.label,
            percent: heatmapData.value,
            url: await this.generateUrl(heatmapItem, request, metric[heatmapData.metric]?.label)
          });
        } else {
          if (labels[heatmapData.metric]) {
            metric[heatmapData.metric] = {
              label: labels[heatmapData.metric],
              metric: heatmapData.metric,
              items: [{
                item_id: heatmapItem.item_id,
                label: parent ? `[${parent}]: ${heatmapItem.label}` : heatmapItem.label,
                percent: heatmapData.value,
                url: await this.generateUrl(heatmapItem, request, metric[heatmapData.metric]?.label)
              }]
            };
          }
        }
      }
    }

    for (const metricItem in metric) {
      metrics.push(metric[metricItem]);
    }

    for (const metricItem of metrics) {
      metricItem.items.sort((a, b) => (a.percent < b.percent || a.percent === null || Number.isNaN(a.percent)) ? 1 : ((b.percent < a.percent || b.percent === null || Number.isNaN(b.percent)) ? -1 : 0));
    }

    this.box = {
      type: BOX_TYPE.HeatmapBox,
      metrics: metrics,
    };

    return {
      heatmapBox: {
        type: BOX_TYPE.HeatmapBox,
        metrics: metrics,
      },
      textBox: {
        type: BOX_TYPE.TextBox,
        text: "Last update at " + (this.lastUpdateAt ? formatDate(this.lastUpdateAt) : "unknown")
      } as TextBox,
      textBox2: {
        type: BOX_TYPE.TextBox,
        text: "Heatmap shows average utilization from last 1 hour."
      } as TextBox,
    };
  }

  addParent(subsystem: string) {
    this.parentSubsystem = subsystem;
  }

  genTable(itemLabel: string = 'VM'): TableBox {

    let table = new Table()
      .addHeader({ value: 'Parent' })
      .addHeader({ value: itemLabel });

    for (const metric of this.box.metrics) {
      table.addHeader({ value: metric.label, unit: UNIT.percent, number: true, styleClass: 'heatmap' });
    }

    let items: { [item_id: string]: { label: string, url: string, metrics: { label: string, metric: string, value: number; }[]; }; } = {};
    for (const data of this.box.metrics) {
      for (const item of data.items) {
        if (!items[item.item_id]) {
          items[item.item_id] = {
            label: item.label.includes("]: ")
              ? item.label.split("]: ")[1]
              : item.label,
            url: item.url,
            metrics: [{
              label: data.label,
              metric: data.metric,
              value: item.percent
            }]
          };
        } else {
          items[item.item_id].metrics.push({
            label: data.label,
            metric: data.metric,
            value: item.percent
          });
        }
      }
    }

    for (const itemId in items) {

      let parent: Item;
      const itemWithParents = this.itemsWithParents.find(item => item.item_id === itemId);
      if (this.parentSubsystem) {
        const itemParent = itemWithParents.parents.find(p => p.subsystem === this.parentSubsystem);
        if (itemParent) {
          parent = itemParent;
        }
      } else if (itemWithParents.root_parent) {
        parent = itemWithParents.root_parent;
      }

      let row: ITableColumn[] = [
        { order: 0, value: parent ? parent.label : '', url: parent ? URL.generate(parent.hw_type, parent.subsystem, parent.item_id) : undefined },
        { order: 1, value: items[itemId].label, url: items[itemId].url }
      ];
      let i = 2;
      for (const metric of this.box.metrics) {
        const iMetric = items[itemId].metrics.find(m => m.metric === metric.metric);
        row.push({
          order: i, value: iMetric ? iMetric.value : null
        });
      }
      table.addRow(row);
    }

    table.sortByIndex(2);
    table.setBoxExport("heatmap");

    return table.generateBox();
  }

  async virtHeatmapBox(request?: Request): Promise<HeatmapContent> {
    return this.computedHeatmapBox(ClassKey.VIRTUALIZATION, request);
  }

  async heatmapBox(): Promise<HeatmapBox> {
    let metrics = [];

    for (const metric of this.metrics) {
      if (metric.metricUsed && metric.metricTotal) {
        metrics.push({
          metric: metric.label,
          items: await this.getMetricByUsedAndTotal(metric.metricUsed, metric.metricTotal),
        });
      } else if (metric.metricFree && metric.metricTotal) {
        metrics.push({
          metric: metric.label,
          items: await this.getMetricByFreeAndTotal(metric.metricFree, metric.metricTotal),
        });
      } else if (metric.metric) {
        metrics.push({
          metric: metric.label,
          items: await this.getMetric(metric.metric),
        });
      }
    }

    return {
      type: BOX_TYPE.HeatmapBox,
      metrics: metrics,
    };
  }

  async getData(isProxy?: boolean): Promise<any[]> {
    let metrics = [];

    for (const metric of this.metrics) {
      if (metric.metricUsed && metric.metricTotal) {
        metrics.push({
          metric: metric.label,
          items: await this.getMetricByUsedAndTotal(metric.metricUsed, metric.metricTotal, isProxy),
        });
      } else if (metric.metricFree && metric.metricTotal) {
        metrics.push({
          metric: metric.label,
          items: await this.getMetricByFreeAndTotal(metric.metricFree, metric.metricTotal, isProxy),
        });
      } else if (metric.metric) {
        metrics.push({
          metric: metric.label,
          items: await this.getMetric(metric.metric, isProxy),
        });
      }
    }
    return metrics;
  }

  async getDataByItems(items: ObjectItem[], now: Date): Promise<Partial<HeatmapEntity>[]> {
    let heatmaps: Partial<HeatmapEntity>[] = [];
    const metricList = [];
    for (const metric of this.metrics) {
      if (metric.metricUsed && metric.metricTotal) {
        metricList.push(metric.metricUsed);
        metricList.push(metric.metricTotal);
      } else if (metric.metricFree && metric.metricTotal) {
        metricList.push(metric.metricFree);
        metricList.push(metric.metricTotal);
      } else if (metric.metric) {
        metricList.push(metric.metric);
      }
    }
    const values = await (new MetricsWrapper(metricList, items.map((item) => item.item_id))).getLastHourValueFromTable();
    for (const metric of this.metrics) {
      if (metric.metricUsed && metric.metricTotal) {
        heatmaps.push(...this.transformByUsedAndTotal(metric.label, metric.metricUsed, metric.metricTotal, items, values, now));
      } else if (metric.metricFree && metric.metricTotal) {
        heatmaps.push(...this.transformByFreeAndTotal(metric.label, metric.metricFree, metric.metricTotal, items, values, now));
      } else if (metric.metric) {
        heatmaps.push(...this.transformMetric(metric.label, metric.metric, items, values, now));
      }
    }
    return heatmaps;
  }

  async getList() {
    let items = {};

    for (const metric of this.metrics) {
      if (metric.metricUsed && metric.metricTotal) {
        items[metric.label] = await this.getMetricByUsedAndTotalSimpleItem(metric.metricUsed, metric.metricTotal);
      } else if (metric.metric) {
        items[metric.label] = await this.getMetricSimpleItem(metric.metric);
      }
    }

    return items;
  }

  async getMetricByUsedAndTotal(metricUsed: string, metricTotal: string, isProxy?: boolean) {
    let items = [];
    const itemsFromDB = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hw_type,
        subsystem: this.subsystem
      },
      relations: {
        hostcfg_relations: isProxy ? {
          _hostcfg: {
            destinations: {
              _target_destination: true
            }
          }
        } : undefined
      }
    });
    const itemsIds = itemsFromDB.map((item) => item.item_id);

    const values = await (new MetricsWrapper([metricUsed, metricTotal], itemsIds)).getLastHourValueFromTable();
    for (const itemFromDB of itemsFromDB) {
      const percent = values[itemFromDB.item_id] ? values[itemFromDB.item_id][metricUsed] / (values[itemFromDB.item_id][metricTotal] / 100) : undefined;
      items.push({
        item_id: itemFromDB.item_id,
        label: itemFromDB.label,
        percent: percent !== undefined ? percent : null,
        url: URL.generate(this.hw_type, this.subsystem, itemFromDB.item_id),
        hostcfg_relations: itemFromDB.hostcfg_relations ? itemFromDB.hostcfg_relations : []
      });
    }
    return items;
  }

  transformByUsedAndTotal(metricLabel: string, metricUsed: string, metricTotal: string, items: ObjectItem[], values: ILastMetricItem, now: Date): Partial<HeatmapEntity>[] {
    let resultItems: Partial<HeatmapEntity>[] = [];
    for (const itemFromDB of items) {
      const percent = values[itemFromDB.item_id] && values[itemFromDB.item_id][metricTotal] && values[itemFromDB.item_id][metricUsed] ? (Number(values[itemFromDB.item_id][metricUsed])) / (Number(values[itemFromDB.item_id][metricTotal]) / 100) : undefined;
      resultItems.push({
        item_id: itemFromDB.item_id,
        metric: metricLabel,
        value: percent !== undefined ? percent : null,
        updatedAt: now,
      });
    }
    return resultItems;
  }

  async getMetricByFreeAndTotal(metricFree: string, metricTotal: string, isProxy?: boolean) {
    let items = [];
    const itemsFromDB = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hw_type,
        subsystem: this.subsystem
      },
      relations: {
        hostcfg_relations: {
          _hostcfg: {
            destinations: {
              _target_destination: true
            }
          }
        }
      }
    });
    const itemsIds = itemsFromDB.map((item) => item.item_id);

    const values = await (new MetricsWrapper([metricFree, metricTotal], itemsIds)).getLastHourValueFromTable();
    for (const itemFromDB of itemsFromDB) {
      const percent = values[itemFromDB.item_id] ? (values[itemFromDB.item_id][metricTotal] - values[itemFromDB.item_id][metricFree]) / (values[itemFromDB.item_id][metricTotal] / 100) : undefined;
      items.push({
        item_id: itemFromDB.item_id,
        label: itemFromDB.label,
        percent: percent !== undefined ? percent : null,
        url: URL.generate(this.hw_type, this.subsystem, itemFromDB.item_id),
        hostcfg_relations: itemFromDB.hostcfg_relations ? itemFromDB.hostcfg_relations : []
      });
    }
    return items;
  }

  transformByFreeAndTotal(metricLabel: string, metricFree: string, metricTotal: string, items: ObjectItem[], values: ILastMetricItem, now: Date): Partial<HeatmapEntity>[] {
    let resultItems: Partial<HeatmapEntity>[] = [];
    for (const itemFromDB of items) {
      const percent = values[itemFromDB.item_id] && values[itemFromDB.item_id][metricTotal] && values[itemFromDB.item_id][metricFree] ? (Number(values[itemFromDB.item_id][metricTotal]) - Number(values[itemFromDB.item_id][metricFree])) / (Number(values[itemFromDB.item_id][metricTotal]) / 100) : undefined;
      resultItems.push({
        item_id: itemFromDB.item_id,
        metric: metricLabel,
        value: percent !== undefined ? percent : null,
        updatedAt: now,
      });
    }
    return resultItems;
  }

  async getMetricByUsedAndTotalSimpleItem(metricUsed: string, metricTotal: string) {
    const itemsFromDB = await this.objectItemsRepository.findBy({ hw_type: this.hw_type, subsystem: this.subsystem });
    const itemsIds = itemsFromDB.map((item) => item.item_id);

    const values = await (new MetricsWrapper([metricUsed, metricTotal], itemsIds)).getLastHourValueFromTable();
    let metrics: MetricSimpleItem = {};
    for (const itemFromDB of itemsFromDB) {
      const percent = values[itemFromDB.item_id] !== undefined ? values[itemFromDB.item_id][metricUsed] / (values[itemFromDB.item_id][metricTotal] / 100) : undefined;
      metrics[itemFromDB.item_id] = percent ? percent : null;
    }
    return metrics;
  }

  async getMetric(metric: string, isProxy?: boolean) {
    let items = [];
    const itemsFromDB = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hw_type,
        subsystem: this.subsystem,
        properties: {
          property_name: Like('State'),
          property_value: Like('running')
        }
      },
      relations: {
        hostcfg_relations: isProxy ? {
          _hostcfg: {
            destinations: {
              _target_destination: true
            }
          }
        } : undefined
      }
    });
    const itemsIds = itemsFromDB.map((item) => item.item_id);

    const values = await (new MetricsWrapper([metric], itemsIds)).getLastHourValueFromTable();
    for (const itemFromDB of itemsFromDB) {
      const percent = values[itemFromDB.item_id] ? values[itemFromDB.item_id][metric] !== null ? +values[itemFromDB.item_id][metric] : null : undefined;
      items.push({
        item_id: itemFromDB.item_id,
        label: itemFromDB.label,
        percent: percent !== undefined ? percent : null,
        url: URL.generate(this.hw_type, this.subsystem, itemFromDB.item_id),
        hostcfg_relations: itemFromDB.hostcfg_relations ? itemFromDB.hostcfg_relations : []
      });
    }
    return items;
  }

  transformMetric(metricLabel: string, metric: string, items: ObjectItem[], values: ILastMetricItem, now: Date): Partial<HeatmapEntity>[] {
    let resultItems: Partial<HeatmapEntity>[] = [];
    for (const itemFromDB of items) {
      const percent = values[itemFromDB.item_id] ? +values[itemFromDB.item_id][metric] : undefined;
      resultItems.push({
        item_id: itemFromDB.item_id,
        metric: metricLabel,
        value: percent !== undefined ? percent : null,
        updatedAt: now,
      });
    }
    return resultItems;
  }

  async getMetrics(metrics: string[], itemIDs: string[]) {
    const values = await (new MetricsWrapper(metrics, itemIDs)).getLastHourValueFromTable();
    return values;
  }

  async getMetricSimpleItem(metric: string) {
    const itemsFromDB = await this.objectItemsRepository.findBy({ hw_type: this.hw_type, subsystem: this.subsystem });
    const itemsIds = itemsFromDB.map((item) => item.item_id);

    const values = await (new MetricsWrapper([metric], itemsIds)).getLastHourValueFromTable();
    let metrics: MetricSimpleItem = {};
    for (const itemFromDB of itemsFromDB) {
      const percent = +values[itemFromDB.item_id][metric];
      metrics[itemFromDB.item_id] = percent !== undefined ? percent : null;
    }
    return metrics;
  }
}
