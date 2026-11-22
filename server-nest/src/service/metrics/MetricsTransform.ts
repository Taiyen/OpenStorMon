import { TimeseriesItem } from '@dto/timeseriesResponse.dto';
import { getDataSource } from '@xormon/config/dataSource';
import { ObjectItem } from '@entity/objectItem.entity';
import { In } from 'typeorm';
import { MetricItems } from './metrics.controller';
import { HwTypeKey } from '@const/hwTypeKey.constants';
import { CUSTOM_GROUP_AGG_PREFIX } from '@const/customGroupAggregation.constants';
import { CustomGroupWrapper } from '../custom_group/CustomGroupWrapper';

export interface ItemMap {
  [item_id: string]: string;
}

export interface Transform {
  hwType: string;
  subsystem: string;
}

export class MetricsTransform {
  private itemIdsToTransform: string[] = [];
  private itemIdsTransformed: string[] = [];

  private mappedItems: { [hw_type: string]: { [subsystem: string]: string[] } } = {};

  private customGroupMode: boolean = false;
  private itemToGroups: { [item_id: string]: string[]; } = {}; // item_id -> prefixed group uuids
  private groupLabels: { [groupUuid: string]: string; } = {};

  constructor(itemIdsToTransform: string[]) {
    this.itemIdsToTransform = itemIdsToTransform;
  }

  getIdsToTransform(): string[] {
    return this.itemIdsToTransform;
  }

  getIdsTransformed(): string[] {
    return this.itemIdsTransformed;
  }

  static mapping = {
    sanbrcd: {
      fabric: 'device',
    },
    sannav: {
      fabric: 'device',
    },
    sancisco: {
      fabric: 'sanport',
    },
    sanbrcdrestapi: {
      fabric: 'device',
    },
  };

  static mappedHwTypes = {
    sanbrcd: ['sanbrcd', 'sanbrcdrestapi'],
    sannav: ['sannav'],
    sancisco: ['sancisco'],
    sanbrcdrestapi: ['sanbrcdrestapi', 'sanbrcd'],
  }

  static async check(hwType: HwTypeKey, subsystem: string): Promise<boolean> {
    if (MetricsTransform[hwType] && MetricsTransform[hwType][subsystem]) {
      return true;
    }
    return false;
  }

  static async checkId(itemId: string): Promise<boolean> {
    if (itemId?.startsWith(CUSTOM_GROUP_AGG_PREFIX)) {
      return true;
    }
    const itemToCheck = await getDataSource().getRepository(ObjectItem).findOneBy({ item_id: itemId });
    if (
      itemToCheck &&
      this.mapping[itemToCheck.hw_type] &&
      this.mapping[itemToCheck.hw_type][itemToCheck.subsystem] &&
      this.check(itemToCheck.hw_type as HwTypeKey, itemToCheck.subsystem)
    ) {
      return true;
    }
    return false;
  }

  async transformIds(): Promise<void> {
    if (this.itemIdsToTransform[0]?.startsWith(CUSTOM_GROUP_AGG_PREFIX)) {
      await this.transformCustomGroupIds();
      return;
    }

    const items = await getDataSource()
      .getRepository(ObjectItem)
      .findBy({ item_id: In(this.itemIdsToTransform) });
    let finalIds: string[] = [];

    for (const item of items) {
      if (MetricsTransform.mapping[item.hw_type][item.subsystem]) {
        if (!this.mappedItems[item.hw_type]) {
          this.mappedItems[item.hw_type] = {
            [item.subsystem]: [item.item_id],
          };
        } else if (!this.mappedItems[item.hw_type][item.subsystem]) {
          this.mappedItems[item.hw_type][item.subsystem] = [item.item_id];
        } else {
          this.mappedItems[item.hw_type][item.subsystem].push(item.item_id);
        }
      }
    }

    for (const hwType in this.mappedItems) {
      for (const subsystem in this.mappedItems[hwType]) {
        const transfomedItems = await getDataSource()
          .getRepository(ObjectItem)
          .find({
            relations: {
              parents: {
                _parent: true,
              },
            },
            where: {
              parents: {
                parent: In(this.mappedItems[hwType][subsystem]),
              },
              subsystem: MetricsTransform.mapping[hwType][subsystem],
              hw_type: In(MetricsTransform.mappedHwTypes[hwType as HwTypeKey]),
            },
          });
        finalIds = finalIds.concat(transfomedItems.map((item) => item.item_id));
      }
    }

    this.itemIdsTransformed = finalIds;
  }

  private async transformCustomGroupIds(): Promise<void> {
    this.customGroupMode = true;
    const seen = new Set<string>();
    const finalIds: string[] = [];

    for (const rawId of this.itemIdsToTransform) {
      if (!rawId.startsWith(CUSTOM_GROUP_AGG_PREFIX)) {
        continue;
      }
      const groupUuid = rawId; // keep the prefixed id as the series uuid
      const customGroupId = rawId.slice(CUSTOM_GROUP_AGG_PREFIX.length);

      const customGroup = await CustomGroupWrapper.getCustomGroup(customGroupId);
      this.groupLabels[groupUuid] = customGroup ? customGroup.label : customGroupId;

      const items = await CustomGroupWrapper.getItems(customGroupId);
      for (const item of items) {
        (this.itemToGroups[item.item_id] ??= []).push(groupUuid);
        if (!seen.has(item.item_id)) {
          seen.add(item.item_id);
          finalIds.push(item.item_id);
        }
      }
    }

    this.itemIdsTransformed = finalIds;
  }

  private transformCustomGroupData(items: MetricItems, metadata, interval: number): TimeseriesItem[] {
    const groupItems: { [groupUuid: string]: TimeseriesItem; } = {};

    for (const itemId in items) {
      const groups = this.itemToGroups[itemId];
      if (!groups) {
        continue;
      }
      for (const groupUuid of groups) {
        const groupItem = groupItems[groupUuid];
        if (groupItem) {
          for (const i in items[itemId].timeseries) {
            groupItem.timeseries[i] += items[itemId].timeseries[i];
          }
        } else {
          groupItems[groupUuid] = {
            metadata: {
              ...metadata[itemId],
              uuid: groupUuid,
              name: this.groupLabels[groupUuid],
              interval: interval,
              url: '/api/custom_group/v1/menu/item/' + groupUuid.slice(CUSTOM_GROUP_AGG_PREFIX.length),
            },
            timeseries: [...(items[itemId].timeseries as number[])],
          };
        }
      }
    }

    const result: TimeseriesItem[] = [];
    for (const groupUuid in groupItems) {
      const groupItem = groupItems[groupUuid];
      const filtered = (groupItem.timeseries as number[]).filter((e): e is number => e !== null);
      const sum = (groupItem.timeseries as number[]).reduce((a, b) => a + b, 0);

      groupItem.metadata['start'] = groupItem.metadata['start'] / 1000;
      groupItem.metadata['end'] = groupItem.metadata['end'] / 1000;
      groupItem.metadata['min'] = filtered.length ? Math.min(...filtered) : 0;
      groupItem.metadata['max'] = filtered.length ? Math.max(...filtered) : 0;
      groupItem.metadata['avg'] = +Number(sum / filtered.length).toPrecision(5) || 0;

      result.push(groupItem);
    }

    return result;
  }

  async transformData(items: MetricItems, metadata, interval: number) {
    if (this.customGroupMode) {
      return this.transformCustomGroupData(items, metadata, interval);
    }

    let fabricItems: TimeseriesItem[] = [];
    for (const hwType in this.mappedItems) {
      for (const subsystem in this.mappedItems[hwType]) {
        if (MetricsTransform[hwType] && MetricsTransform[hwType][subsystem]) {
          fabricItems = fabricItems.concat(await MetricsTransform[hwType][subsystem](items, metadata, interval));
        }
      }
    }
    return fabricItems;
  }

  static transformFabric(devices: ObjectItem[], items: MetricItems, metadata, interval: number): TimeseriesItem[] {
    let itemMap: ItemMap = {};
    let fabricLabels: { [item_id: string]: string } = {};
    for (const device of devices) {
      const parent = device.parents ? device.parents[0].parent : undefined;
      if (parent) {
        itemMap[device.item_id] = parent;
        fabricLabels[parent] = device.parents[0]._parent.label;
      }
    }

    let fabricItems: TimeseriesItem[] = [];

    for (const itemId in items) {
      if (!itemMap[itemId]) {
        continue;
      }

      const fabricItem = fabricItems.find((fabricItem) => fabricItem.metadata.uuid === itemMap[itemId]);
      if (fabricItem) {
        for (const i in items[itemId].timeseries) {
          fabricItem.timeseries[i] += items[itemId].timeseries[i];
        }
      } else {
        fabricItems.push({
          metadata: {
            ...metadata[itemId],
            uuid: itemMap[itemId],
            name: fabricLabels[itemMap[itemId]],
            interval: interval,
          },
          timeseries: items[itemId].timeseries,
        });
      }
    }

    for (const fabricItem of fabricItems) {
      const filtered = (fabricItem.timeseries as number[]).filter((e): e is number => {
        return e !== null;
      });
      const sum = (fabricItem.timeseries as number[]).reduce((a, b) => a + b, 0);

      fabricItem.metadata['start'] = fabricItem.metadata['start'] / 1000;
      fabricItem.metadata['end'] = fabricItem.metadata['end'] / 1000;
      fabricItem.metadata['min'] = Math.min(...filtered);
      fabricItem.metadata['max'] = Math.max(...filtered);
      fabricItem.metadata['avg'] = +Number(sum / filtered.length).toPrecision(5) || 0;
    }

    return fabricItems;
  }

  static sanbrcd = class {
    static async fabric(items: MetricItems, metadata, interval: number): Promise<TimeseriesItem[]> {
      const devices = await getDataSource()
        .getRepository(ObjectItem)
        .find({
          relations: {
            parents: {
              _parent: true,
            },
          },
          where: {
            subsystem: 'device',
            parents: {
              _parent: {
                hw_type: 'sanbrcd',
                subsystem: 'fabric',
              },
            },
            item_id: In(Object.keys(items)),
          },
        });

      return MetricsTransform.transformFabric(devices, items, metadata, interval);
    }
  };

  static sancisco = class {
    static async fabric(items: MetricItems, metadata, interval: number): Promise<TimeseriesItem[]> {
      const ports = await getDataSource()
        .getRepository(ObjectItem)
        .find({
          relations: {
            parents: {
              _parent: true,
            },
          },
          where: {
            subsystem: 'sanport',
            parents: {
              _parent: {
                hw_type: 'sancisco',
                subsystem: 'fabric',
              },
            },
            item_id: In(Object.keys(items)),
          },
        });

      return MetricsTransform.transformFabric(ports, items, metadata, interval);
    }
  };

  static sannav = class {
    static async fabric(items: MetricItems, metadata, interval: number): Promise<TimeseriesItem[]> {
      const devices = await getDataSource()
        .getRepository(ObjectItem)
        .find({
          relations: {
            parents: {
              _parent: true,
            },
          },
          where: {
            subsystem: 'device',
            parents: {
              _parent: {
                hw_type: 'sannav',
                subsystem: 'fabric',
              },
            },
            item_id: In(Object.keys(items)),
          },
        });

      return MetricsTransform.transformFabric(devices, items, metadata, interval);
    }
  };

  static sanbrcdrestapi = class {
    static async fabric(items: MetricItems, metadata, interval: number): Promise<TimeseriesItem[]> {
      const devices = await getDataSource()
        .getRepository(ObjectItem)
        .find({
          relations: {
            parents: {
              _parent: true,
            },
          },
          where: {
            subsystem: 'device',
            parents: {
              _parent: {
                hw_type: 'sanbrcd',
                subsystem: 'fabric',
              },
            },
            item_id: In(Object.keys(items)),
          },
        });

      return MetricsTransform.transformFabric(devices, items, metadata, interval);
    }
  };
}
