import { TOP_INTERVAL } from '@xormon/common/constants/exporter.constants';
import { BOX_TYPE, EXPORT_METHOD } from '@xormon/common/constants/pageResponse.constants';
import { TopInterval } from '@xormon/common/exporter.dto';
import { Tab, TableCell, TextBox, TopBox, TopBoxTable } from '@xormon/common/pageResponse.dto';
import { TopOrderByField } from '@xormon/common/reportItem.dto';
import { Unit } from '@xormon/common/subsystemMetricsResponse.dto';
import { getDataSource } from '@xormon/config/dataSource';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { Top as TopEntity } from '@xormon/entity/top.entity';
import { ItemRegexWrapper } from '@xormon/service/architecture/ItemRegexWrapper';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';

import { MetricItem } from '@xormon/service/metrics/Metric';
import { MetricsWrapper } from '@xormon/service/metrics/MetricsWrapper';
import { In, MoreThan } from 'typeorm';
import { HeaderDefinition, ITableColumn, Table } from './Table';
import { URL } from './URL';
import { Request } from 'express';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import { Subsystem } from '@xormon/entity/subsystem.entity';
import { IMetric } from '@xormon/common/architecture.dto';
import { getLinuxMappedIds, getLinuxMapping } from './Linux';

interface TopExport {
  item_id: string;
  label: string;
  max: number;
  avg: number;
}

interface TopExportMultiplyMetric {
  [item_id: string]: {
    [key: string]: {
      max: number | null;
      avg: number | null;
    }
  }
}

interface Item {
  item_id: string;
  label: string;
  parents?: {
    subsystem: string;
    item_id: string;
    label: string;
    hw_type: string;
  }[];
}

interface TopIntervals {
  [key: string]: TopMetrics;
}

interface TopMetrics {
  [key: string]: MetricItem;
}

interface TopIntervalDefinition {
  key: string;
  label: string;
  interval: number;
  bucket: Bucket
}

export type Bucket = '1m' | '5m' | '20m' | '1h' | '6h' | '1d';

export const BucketToOverride: { [key in Bucket]: 60 | 1 | 5 | 20 | 360 | 1440 } = {
  '1m': 1,
  '5m': 5,
  '20m': 20,
  '1h': 60,
  '6h': 360,
  '1d': 1440,
};

export class Top {
  private hwType: string;
  private subsystem: Subsystem;
  private subsystemKey: string;
  private parentSubsystems: Subsystem[];
  private parentSubsystemKeys: string[];
  private itemIds: string[];
  private items: Item[] = [];
  private metrics: string[] = undefined;
  private interval: TopInterval = undefined;
  private request: Request;
  private lastUpdateAt: Date;

  private headers: HeaderDefinition[] = [];
  private values: TableCell[][];

  private objectItemsRepository = getDataSource().getRepository(ObjectItem);
  private topRepository = getDataSource().getRepository(TopEntity);

  static intervals: TopIntervalDefinition[] = [
    {
      key: 'day',
      label: 'Last day',
      interval: 1440,
      bucket: '5m'
    },
    {
      key: 'week',
      label: 'Last week',
      interval: 10080,
      bucket: '20m'
    },
    {
      key: 'month',
      label: 'Last month',
      interval: 43200,
      bucket: '1h'
    },
    {
      key: 'year',
      label: 'Last year',
      interval: 525600,
      bucket: '1d'
    },
  ];

  constructor() { }

  async loadSubsystems() {
    if (this.subsystemKey) {
      this.subsystem = await getDataSource().getRepository(Subsystem).findOneBy({
        hw_type: this.hwType,
        subsystem: this.subsystemKey
      });
    }
    if (this.parentSubsystemKeys && this.parentSubsystemKeys.length > 0) {
      this.parentSubsystems = await getDataSource().getRepository(Subsystem).findBy({
        hw_type: this.hwType,
        subsystem: In(this.parentSubsystemKeys)
      });
      // a parent can live under a different hw_type (e.g. an nvidia GPU's parent is a linux server);
      // resolve any keys not found under this hw_type from any hw_type
      const foundKeys = new Set(this.parentSubsystems.map(s => s.subsystem));
      const missingKeys = this.parentSubsystemKeys.filter(key => !foundKeys.has(key));
      if (missingKeys.length > 0) {
        const fallback = await getDataSource().getRepository(Subsystem).findBy({
          subsystem: In(missingKeys)
        });
        for (const key of missingKeys) {
          const row = fallback.find(s => s.subsystem === key);
          if (row) {
            this.parentSubsystems.push(row);
          }
        }
      }
    }
  }

  setSubsystem(hwType: string, subsystemKey: string) {
    this.hwType = hwType;
    this.subsystemKey = subsystemKey;
  }

  setParentSubsystem(parentSubsystem: string | string[]) {
    if (Array.isArray(parentSubsystem)) {
      this.parentSubsystemKeys = parentSubsystem;
    } else {
      this.parentSubsystemKeys = [parentSubsystem];
    }
  }

  setMetrics(metrics: string[]) {
    this.metrics = metrics;
  }

  setInterval(interval: TopInterval) {
    this.interval = interval;
  }

  setItemIds(itemIds: string[]) {
    this.itemIds = itemIds;
  }

  setAcl(request: Request) {
    this.request = request;
  }

  private async getItems(): Promise<Item[]> {
    if (this.items.length === 0) {
      await this.loadItems();
    }
    return this.items;
  }

  private async loadItems() {

    const itemIdsDefined = this.itemIds !== undefined && this.items.length === 0;

    this.items = this.parentSubsystems?.length > 0
      ? (await this.objectItemsRepository.find({
        relations: {
          parents: {
            _parent: true
          }
        },
        where: {
          hw_type: this.hwType,
          subsystem: this.subsystemKey,
          item_id: itemIdsDefined
            ? In(this.itemIds)
            : undefined,
          parents: {
            _parent: {
              subsystem: In(this.parentSubsystemKeys)
            }
          }
        }
      })).map(item => {
        return {
          label: item.label,
          item_id: item.item_id,
          parents: item.parents.map(rel => {
            return {
              subsystem: rel._parent?.subsystem,
              item_id: rel._parent?.item_id,
              label: rel._parent?.label,
              hw_type: rel._parent?.hw_type
            };
          })
        };
      })
      : (await this.objectItemsRepository.find({
        where: {
          item_id: itemIdsDefined
            ? In(this.itemIds)
            : undefined,
          hw_type: itemIdsDefined
            ? undefined
            : this.hwType,
          subsystem: itemIdsDefined
            ? undefined
            : this.subsystemKey
        }
      })).map(item => {
        return {
          label: item.label,
          item_id: item.item_id,
        };
      });

    this.itemIds = this.items.map((item) => item.item_id);

    if (this.request) {
      const ids = await ACLCheck.filterItemsWithRequest(this.request, this.items.map(item => item.item_id));
      this.items = this.items.filter(item => ids.includes(item.item_id));
      this.itemIds = ids;
    }
  }

  private isOld(now: number, top: TopEntity): boolean {
    let old: boolean = false;
    if (top.interval === TOP_INTERVAL.day && now - top.updatedAt.getTime() >= 24 * 60 * 60 * 1000) {
      old = true;
    } else if (top.interval === TOP_INTERVAL.week && now - top.updatedAt.getTime() >= 7 * 24 * 60 * 60 * 1000) {
      old = true
    } else if (top.interval === TOP_INTERVAL.month && now - top.updatedAt.getTime() >= 31 * 24 * 60 * 60 * 1000) {
      old = true
    } else if (top.interval === TOP_INTERVAL.year && now - top.updatedAt.getTime() >= 365 * 24 * 60 * 60 * 1000) {
      old = true
    }
    return old;
  }

  async getValues(): Promise<TopIntervals> {
    await this.loadItems();

    let ids = this.itemIds;

    const now = new Date().getTime();
    let values: TopIntervals = {};
    let cond = {
      where: {
        item_id: In(ids),
        updatedAt: MoreThan(new Date(Date.now() - (48 * 60 * 60 * 1000)))
      }
    };

    // if specific metrics
    if (this.metrics) {
      cond.where['metric'] = In(this.metrics);
    }

    // if specific interval
    if (this.interval) {
      cond.where['interval'] = this.interval;
    }

    const tops = await this.topRepository.find(cond);
    for (const top of tops) {
      const old: boolean = this.isOld(now, top);
      if (!old && !this.lastUpdateAt) {
        this.lastUpdateAt = top.updatedAt;
      }
      if (values[top.interval]) {
        if (values[top.interval][top.metric]) {
          values[top.interval][top.metric][top.item_id] = {
            avg: !old ? top.avg : null,
            max: !old ? top.max : null,
          };
        } else {
          values[top.interval][top.metric] = {
            [top.item_id]: {
              avg: !old ? top.avg : null,
              max: !old ? top.max : null,
            },
          };
        }
      } else {
        values[top.interval] = {
          [top.metric]: {
            [top.item_id]: {
              avg: !old ? top.avg : null,
              max: !old ? top.max : null,
            },
          },
        };
      }
    }
    return values;
  }

  async genTabs(): Promise<Tab[]> {
    let tabs: Tab[] = [];
    await this.loadSubsystems();
    let values: TopIntervals = await this.getValues();
    //const topMetrics = await MetricsWrapper.getTopMetrics(this.hwType, this.subsystemKey);

    let linuxTabs: Tab[];

    const _class = await MetricsWrapper.findClassKey(this.hwType);
    const subsystem = MetricsWrapper.getSubsystemDefinition(_class, this.hwType, this.subsystemKey, true);

    for (const interval of Top.intervals) {

      let tab: Tab = {
        title: interval.label,
        content: [],
        subTabs: []
      }

      for (const group in subsystem.top) {

        const tables: TopBoxTable[] = [];
        let subTab: Tab = {
          title: group,
          content: []
        }
        const topMetrics = subsystem.top[group];

        for (const metric of topMetrics) {
          if (values[interval.key] && values[interval.key][metric]) {
            let metricDef = await MetricsWrapper.getMetricFindClass(this.hwType, this.subsystemKey, metric);
            if (!metricDef || Object.keys(metricDef).length === 0) {
              metricDef = await MetricsWrapper.getAgentMetric(metric);
            }
            const table = this.genTable(values[interval.key][metric], metricDef);
            tables.push({
              ...table,
              label: metricDef ? `${metricDef.longLabel ? metricDef.longLabel : metricDef.label} [${metricDef.defaultPrefix ? metricDef.defaultPrefix : ''}${metricDef.shortcut}]` : metric,
              export: {
                url: '/api/exporter/v1/values',
                method: EXPORT_METHOD.POST,
                fileName: "export-top-" + this.hwType + "-" + this.subsystemKey + "-" + metric,
                body: {
                  headers: this.headers.map(h => `${h.value}${h.shortcut ? " [" + h.shortcut + "]" : ""}`),
                  values: this.values.map(r => r.map(c => {
                    if (c.url && c.value.toString() === 'link') {
                      return c.url.toString();
                    } else {
                      return c.value.toString();
                    }
                  }))
                }
              },
            });
          }
        }

        const topBox: TopBox = {
          type: BOX_TYPE.TopBox,
          tables: tables,
        };

        subTab.content = [topBox, {
          type: BOX_TYPE.TextBox,
          text: "Note that this page is refreshed once a day after midnight." + (this.lastUpdateAt ? " Last refresh on " + this.lastUpdateAt.toDateString() : "Failed to find last update, last refresh happened more than 48 hours ago")
        } as TextBox,
        ]

        tab.subTabs.push(subTab);
      }

      if (linuxTabs) {
        const linuxTab = linuxTabs.find(tab => tab.title === interval.label);
        if (linuxTab && linuxTab.subTabs) {
          tab.subTabs.push(...linuxTab.subTabs.filter(subTab => subTab.title !== 'CPU'));
        }
      }

      // if there is only one subtab, insert the content into the tab
      if (tab.subTabs.length === 1) {
        tab.content = tab.subTabs[0].content;
        tab.subTabs = undefined;
      }

      tabs.push(tab);
    }

    return tabs;
  }

  private genTable(metrics: MetricItem, metricDef: Partial<IMetric>) {
    let table = new Table()
      .addHeader({ value: this.subsystem ? this.subsystem.label : this.subsystemKey })


    if (this.parentSubsystems && this.parentSubsystems.length > 0) {
      for (const parentSubsystem of this.parentSubsystems) {
        table.addHeader({ value: parentSubsystem.label });
      }
    }

    table.addHeader({
      value: 'Avg',
      unit: metricDef ? metricDef.unit : undefined,
      number: true,
      prefix: metricDef ? metricDef.defaultPrefix : undefined,
      decimal: metricDef ? metricDef.defaultPrecision : undefined,
      sort: 'desc'
    })
      .addHeader({
        value: 'Max',
        unit: metricDef ? metricDef.unit : undefined,
        prefix: metricDef ? metricDef.defaultPrefix : undefined,
        decimal: metricDef ? metricDef.defaultPrecision : undefined,
        number: true,
      });

    for (const item of this.items) {
      if (metrics[item.item_id] && metrics[item.item_id]['avg'] !== undefined && metrics[item.item_id]['avg'] !== null) {

        const row: ITableColumn[] = [
          { order: 0, value: item.label, url: item ? URL.generate(this.hwType, this.subsystemKey, item.item_id) : undefined }
        ];
        let i = 1;

        if (this.parentSubsystems && this.parentSubsystems.length > 0) {
          for (const parentSubsystem of this.parentSubsystems) {
            const parent = item.parents.find(p => p.subsystem === parentSubsystem.subsystem);
            row.push({
              order: i,
              value: parent ? parent.label : null,
              url: parent ? URL.generate(parent.hw_type ?? this.hwType, parentSubsystem.subsystem, parent.item_id) : undefined
            });
            i++;
          }
        }

        row.push(
          { order: i, value: metrics[item.item_id] ? metrics[item.item_id]['avg'] : null },
          { order: i + 1, value: metrics[item.item_id] ? metrics[item.item_id]['max'] : null },
        );

        table.addRow(row);
      }
    }
    this.headers = table.getHeaders();
    this.values = table.getRows();
    table.sortByIndex(this.parentSubsystems && this.parentSubsystems.length > 0 ? this.parentSubsystems.length + 1 : 1, true);

    return table.generate();
  }

  /**
   * Exports Top data by hwType & subsystem
   * @param {HwTypeKey} hwType hw_type
   * @param {string} subsystem subsystem
   * @param {string} metric metric
   * @param {TopInterval} interval interval
   * @returns {Promise<TopExport[]>}
   */
  static async exportTopData(hwType: HwTypeKey, subsystem: string, metric: string, interval: TopInterval): Promise<TopExport[]> {
    const top = new Top();
    top.setSubsystem(hwType, subsystem);
    top.setMetrics([metric]);
    top.setInterval(interval);

    const values = await top.getValues();
    const items = await top.getItems();

    if (!values[interval] || !values[interval][metric]) {
      return [];
    }

    let topExport: TopExport[] = [];
    for (const item of items) {
      topExport.push({
        label: item.label,
        item_id: item.item_id,
        avg: values[interval][metric][item.item_id] ? values[interval][metric][item.item_id].avg : null,
        max: values[interval][metric][item.item_id] ? values[interval][metric][item.item_id].max : null,
      })
    }

    return topExport;
  }

  /**
   * Exports Top data by item ids
   * @param {string[]} itemIds item ids
   * @param {string} metric metric
   * @param {TopInterval} interval interval
   * @returns {Promise<TopExport[]>}
   */
  static async exportTopDataByItemIds(itemIds: string[], metric: string, interval: TopInterval, orderBy?: TopOrderByField): Promise<TopExport[]> {
    const top = new Top();
    top.setItemIds(itemIds);
    top.setMetrics([metric]);
    top.setInterval(interval);

    const values = await top.getValues();
    const items = await top.getItems();

    if (!values[interval] || !values[interval][metric]) {
      return [];
    }

    let topExport: TopExport[] = [];
    for (const item of items) {
      topExport.push({
        label: item.label,
        item_id: item.item_id,
        avg: values[interval][metric][item.item_id] ? values[interval][metric][item.item_id].avg : null,
        max: values[interval][metric][item.item_id] ? values[interval][metric][item.item_id].max : null,
      })
    }

    if (orderBy) {
      topExport.sort((a, b) => (a[orderBy] < b[orderBy]) ? 1 : ((b[orderBy] < a[orderBy]) ? -1 : 0))
    }

    return topExport;
  }

  /**
   * Exports Top data by regex
   * @param {string[]} regex
   * @param {string} hwType
   * @param {string} subsystem
   * @param {string} metric metric
   * @param {TopInterval} interval interval
   * @returns {Promise<TopExport[]>}
   */
  static async exportTopDataByRegex(regex: string[], hwType: string, subsystem: string, metric: string, interval: TopInterval, orderBy?: TopOrderByField): Promise<TopExport[]> {
    const items = await ItemRegexWrapper.getItemsByRegex(hwType, subsystem, regex);
    return this.exportTopDataByItemIds(items.map(item => item.item_id), metric, interval, orderBy);
  }

  /**
   * Exports top data for specified item IDs and multiple metrics within a given interval.
   *
   * @param itemIds - An array of item IDs for which the data should be exported.
   * @param metrics - A single metric or an array of metrics to be included in the result.
   * @param interval - The time interval for which the data should be retrieved.
   * @returns A promise that resolves to a map of item_id to metric statistics (avg, max).
   */
  static async exportTopDataByItemIdsMultipleMetrics(itemIds: string[], metrics: string | string[], interval: TopInterval): Promise<TopExportMultiplyMetric> {
    const top = new Top();

    const normalizedMetrics: string[] = Array.isArray(metrics) ? metrics : [metrics];

    top.setItemIds(itemIds);
    top.setMetrics(normalizedMetrics);
    top.setInterval(interval);

    const values = await top.getValues();
    const items = await top.getItems();

    if (!values[interval]) {
      return {};
    }

    type MetricStats = { avg: number | null; max: number | null };

    const createStats = (metric: string, itemId: string): MetricStats => {
      const metricMap = values[interval]?.[metric];
      if (!metricMap) return { avg: null, max: null };

      const record = metricMap[itemId];

      return {
        avg: record?.avg ?? null,
        max: record?.max ?? null,
      };
    };

    const result: TopExportMultiplyMetric = {};

    for (const item of items) {
      const perMetric: Record<string, MetricStats> = {};
      for (const metric of normalizedMetrics) {
        perMetric[metric] = createStats(metric, item.item_id);
      }
      result[item.item_id] = perMetric;
    }

    return result;
  }
}
