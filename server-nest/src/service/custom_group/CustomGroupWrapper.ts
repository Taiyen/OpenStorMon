import { IMetric, Item, Property } from "@xormon/common/architecture.dto";
import { BOX_TYPE, CHART_TYPE } from "@xormon/common/constants/pageResponse.constants";
import { SHORTCUT, UNIT } from "@xormon/common/constants/subsystemMetricsResponse.constants";
import { ItemStructure } from "@xormon/common/customGroup.dto";
import { Box, FourGraphBox, HtmlTextBox, Metric, Tab } from "@xormon/common/pageResponse.dto";
import { getDataSource } from "@xormon/config/dataSource";
import { CustomGroup } from "@xormon/entity/customGroup.entity";
import { ItemGroup } from "@xormon/entity/itemGroup.entity";
import { ItemGroupItem } from "@xormon/entity/itemGroupItem.entity";
import { ItemGroupParent } from "@xormon/entity/itemGroupParent.entity";
import { ItemGroupRegexParent } from "@xormon/entity/itemGroupRegexParent.entity";
import { ObjectItem } from "@xormon/entity/objectItem.entity";
import { In } from "typeorm";
import { v4 as uuidv4 } from 'uuid';
import { ACLCheck } from '../acl/ACLCheck';
import { ItemRegexWrapper } from '../architecture/ItemRegexWrapper';
import { IMetric as ICMetric } from '../metrics/Classes';
import { MetricTypeKey, metricTypes, getMandatoryProperties } from '../metrics/Definitions';
import { ParentType } from '../metrics/Metric';
import { ILastMetricItem, MetricsWrapper } from '../metrics/MetricsWrapper';
import { User } from '../users/User';
import { ClassKey } from '@const/class.constants';
import { HwTypeKey } from '@const/hwTypeKey.constants';
import { Subsystem } from '@entity/subsystem.entity';
import { HwType } from '@entity/hwType.entity';
import { Class } from '@entity/class.entity';
import { CUSTOM_GROUP_AGG_PREFIX } from '@const/customGroupAggregation.constants';
import { Heatmap, HeatmapLan, HeatmapSan, HeatmapStorage } from '../menu/menu/Heatmap';
import { ItemGroupWrapper } from "./ItemGroupWrapper";
import { Request } from 'express';
import { HEATMAP_TAB_TITLE } from '@xormon/common/constants/dashboard.constants';
import { Metric as MetricsWrapperOld } from '../metrics/Metric';
import { ConfigurationTable } from "../menu/menu/ConfigurationTable";
import { AgentMapping } from "@xormon/entity/agentMapping.entity";

interface ErrorCheck {
  valid: boolean;
  message?: string;
}

export interface CustomGroupDefinition {
  class: string;
  hw_type: string;
  subsystem: string;
  subsystemLabel: string;
  hwTypeLabel: string;
  classLabel: string;
  isClassDefined: boolean;
  parentType: Partial<ParentType>;
  customGroups: CustomGroup[];
  items: Item[];
}

interface ConfigurationTableTemplate {
  label: string;
  properties: string[];
  tableLabel: string;
  sortByColumn: number;
  parents?: string[];
}
interface CustomTabTemplate {
  [hwTypeOrClass: string]: {
    [subsystem: string]: ConfigurationTableTemplate[];
  };
}

export class CustomGroupWrapper {
  public static DEFAULT_FREE_MAX_ITEMS = 4;

  /**
   * Determines if a metric should use 1-hour override interval
   */
  private static shouldUse1HourInterval(hwType: string, subsystem: string, metricName: string): boolean {
    // Cybernetics VTL: gauge speeds with automaticMax peaks (no counters, see wiki gap G1)
    if (hwType === HwTypeKey.CYBERNETICSVTL) {
      return new Set(['write_max', 'read_max', 'data_rate_max']).has(metricName);
    }

    // Tape libraries (IBM TS4500, Quantum Scalar)
    if ([HwTypeKey.IBMTS4500, HwTypeKey.QUANTUMSCALAR].includes(hwType as HwTypeKey)) {
      const tapeOneHourMetrics = new Set([
        'write_max',
        'read_max',
        'data_rate_max',
        'compressed_data_write_max',
        'compression_ratio_max',
        'mounts_max',
        'cleans_max',        // drives only
        'imports_max',       // device only
        'exports_max',       // device only
        'read_error_max',
        'write_error_max',
        'uncorected_error_max'
      ]);
      return tapeOneHourMetrics.has(metricName);
    }

    // Commvault libraries
    if (hwType === 'commvault' && subsystem === 'library') {
      const commvaultLibraryOneHourMetrics = new Set([
        'throughput_1h'
        //'bytes_backed_up_1h'
      ]);
      return commvaultLibraryOneHourMetrics.has(metricName);
    }

    return false;
  }

  /**
   * Returns custom group entity item
   * @param {string} custom_group_id
   * @returns {CustomGroup} or null if not found
   */
  static async getCustomGroup(custom_group_id: string, withDeleted: boolean = undefined): Promise<CustomGroup> {
    return await getDataSource()
      .getRepository(CustomGroup)
      .findOne({
        where: {
          custom_group_id: custom_group_id,
        },
        relations: {
          groups: {
            items: {
              _item: true,
            },
            parents: {
              _item: true,
            },
            regex_parents: true,
            tags: true,
            parent_tags: true,
          },
        },
        withDeleted
      });
  }

  // static async saveInternalCustomGroup(itemStructure: ItemStructure): Promise<CustomGroup> {
  //   const check = this.checkItemStructure(itemStructure);
  //   if (check.valid === false) {
  //     throw new Error('[CheckInternalCustomGroupError]: ' + check.valid);
  //   }

  //   let savedCustomGroup: CustomGroup;
  //   await getDataSource().transaction(async (transactionalEntityManager) => {
  //     const cgId = uuidv4();

  //     savedCustomGroup = await transactionalEntityManager.getRepository(CustomGroup).save({
  //       custom_group_id: cgId,
  //       class: itemStructure.class,
  //       hw_type: itemStructure.hw_type,
  //       subsystem: itemStructure.subsystem,
  //       label: 'unlabeled',
  //       internal: true,
  //       user_id: null,
  //     });

  //     for (const group of itemStructure.groups) {
  //       const igId = uuidv4();

  //       const igItems: ItemGroupItem[] = [];
  //       const parentItems: ItemGroupParent[] = [];
  //       const parentRegexItems: Partial<ItemGroupRegexParent>[] = [];

  //       if (group.item_ids) {
  //         group.item_ids.forEach((itemId) => {
  //           igItems.push({
  //             item_id: itemId,
  //             item_group_id: igId,
  //           });
  //         });
  //       }

  //       if (group.parents && group.parents.item_ids) {
  //         group.parents.item_ids.forEach((itemId) => {
  //           parentItems.push({
  //             item_id: itemId,
  //             item_group_id: igId,
  //           });
  //         });
  //       }

  //       if (group.parents && group.parents.regex) {
  //         group.parents.regex.forEach((regex) => {
  //           parentRegexItems.push({
  //             regex: regex.regex,
  //             subsystem: regex.subsystem,
  //             item_group_id: igId,
  //           });
  //         });
  //       }

  //       await transactionalEntityManager.getRepository(ItemGroup).save({
  //         item_group_id: igId,
  //         custom_group_id: cgId,
  //         regex: group.regex,
  //       });

  //       if (igItems.length >= 1) {
  //         transactionalEntityManager.getRepository(ItemGroupItem).save(igItems);
  //       }
  //       if (parentItems.length >= 1) {
  //         transactionalEntityManager.getRepository(ItemGroupParent).save(parentItems);
  //       }
  //       if (parentRegexItems.length >= 1) {
  //         transactionalEntityManager.getRepository(ItemGroupRegexParent).save(parentRegexItems);
  //       }
  //     }
  //   });
  //   return savedCustomGroup;
  // }

  static checkItemStructure(itemStructure: ItemStructure): ErrorCheck {
    // class required
    if (itemStructure.class === undefined) {
      return {
        valid: false,
        message: 'class is required',
      };
    }

    for (const group of itemStructure.groups) {
      if (!group.item_ids || !group.regex) {
        return {
          valid: false,
          message: 'item_ids or regex is required',
        };
      }
    }

    if (itemStructure.class == (ClassKey.STORAGE as string) || itemStructure.class == (ClassKey.SAN as string)) {
      // storage/san class needs subsystem
      if (itemStructure.subsystem === undefined) {
        return {
          valid: false,
          message: 'subsystem is required',
        };
      }
    } else {
      // other classes needs hw_type & subsystem
      if (itemStructure.hw_type === undefined) {
        return {
          valid: false,
          message: 'hw_type is required',
        };
      } else if (itemStructure.subsystem === undefined) {
        return {
          valid: false,
          message: 'subsystem is required',
        };
      }
    }

    return {
      valid: true,
    };
  }

  /**
   * Returns items from custom group
   * @param {string} custom_group_id
   * @returns {Array<Item>}
   */
  static async getItems(custom_group_id: string, withArch: boolean = false, request?: Request, withDeleted: boolean = undefined): Promise<Item[]> {
    const customGroup = await this.getCustomGroup(custom_group_id, withDeleted);
    if (!customGroup) {
      return [];
    }

    let cgItems = [];

    for (const group of customGroup.groups) {
      const items = await ItemGroupWrapper.getItemsByData(
        ItemGroupWrapper.transformItemGroupEntity(group), customGroup.subsystem, customGroup.hw_type, customGroup.class, withArch
        ? {
          hw_type: true,
          subsystem: true
        }
        : undefined
      );

      cgItems = cgItems.concat(items.map(item => {
        return {
          item_id: item.item_id,
          label: item.label,
          subsystem: withArch ? item.subsystem : undefined,
          hw_type: withArch ? item.hw_type : undefined
        };
      }));
    }
    //const isFree = !(await License.checkTechnology(customGroup.hw_type));
    //return isFree ? cgItems.slice(0, this.DEFAULT_FREE_MAX_ITEMS) : cgItems;

    // delete duplicate
    const ids = [];
    cgItems = cgItems.filter((cgItem) => {
      const isDuplicate = ids.includes(cgItem.item_id);
      if (!isDuplicate) {
        ids.push(cgItem.item_id);
        return true;
      }
      return false;
    });

    // acl filter
    if (customGroup.user_id) {
      const user = request
        ? await User.getUserByRequest(request, true)
        : await User.getUserById(customGroup.user_id, true); // there is an error with ldap & sso users
      const itemIds = await ACLCheck.filterItemsByRulesTopDown(
        user.groups.map((group) => group.group_id),
        cgItems.map((item) => item.item_id)
      );
      cgItems = cgItems.filter((cgItem) => itemIds.includes(cgItem.item_id));
    }

    return cgItems;
  }

  static async getMetrics(custom_group_id: string, withRawMetric: boolean = false, request?: Request): Promise<ICMetric[]> {
    const customGroup = await this.getCustomGroup(custom_group_id);
    if (!customGroup) {
      return [];
    }

    let metrics: ICMetric[] = [];

    if (!customGroup.hw_type && customGroup.class) {
      if (customGroup.class === 'virtualization') {
        // only cpu_utilization_percent & cpu_utilization_cores
        return [
          {
            ...metricTypes.cpu_core,
            metric: 'cpu_utilization_cores',
            label: 'CPU',
          },
          //{
          //    ...metricTypes.cpu_core,
          //    metric: "cpu_utilization_cores_max",
          //    label: 'CPU (Peak)',
          //},
          {
            ...metricTypes.cpu_percent,
            metric: 'cpu_utilization_percent',
            label: 'CPU %',
          },
          //{
          //    ...metricTypes.cpu_percent,
          //    metric: "cpu_utilization_percent_max",
          //    label: 'CPU % (Peak)',
          //},
        ];
      }

      const items = await this.getItems(custom_group_id, undefined, request);
      const hwTypes = (
        await getDataSource()
          .getRepository(ObjectItem)
          .createQueryBuilder('object_items')
          .where({
            item_id: In(items.map((item) => item.item_id)),
          })
          .distinctOn(['object_items.hw_type'])
          .getMany()
      ).map((item) => item.hw_type);
      for (const hwType of hwTypes) {
        const hMetrics = await MetricsWrapper.getMetrics(hwType, customGroup.subsystem, 'customGroup');

        hMetrics.forEach(metric => {
          metric.minInterval = MetricsWrapperOld.getLocf(metric.metric, hwType, customGroup.subsystem, false) * 5;
        });

        if (['storage', 'san', 'lan'].includes(customGroup.class)) {
          // union
          if (metrics.length === 0) {
            metrics = hMetrics;
            continue;
          } else {
            for (const hMetric of hMetrics) {
              if (metrics.find((metric) => metric.metric === hMetric.metric) === undefined) {
                metrics.push(hMetric);
              }
            }
          }
        } else {
          // intersection
          if (metrics.length === 0) {
            metrics = hMetrics;
            continue;
          } else {
            metrics = hMetrics.filter((hMetric) => metrics.find((metric) => metric.metric === hMetric.metric) !== undefined);
          }
        }
      }
    } else if (customGroup.hw_type) {
      metrics = await MetricsWrapper.getMetrics(customGroup.hw_type, customGroup.subsystem, 'customGroup');

      if (metrics.length === 0) {
        // try find agent metrics
        const items = await this.getItems(custom_group_id);

        const agentMapping = await getDataSource().getRepository(AgentMapping).findBy({
          item_id: In(items.map(i => i.item_id)),
        });

        if (agentMapping.length > 0) {
          // add agent metrics
          metrics = await ItemGroupWrapper.addAgentMetrics(metrics, 'customGroup', {
            linux: agentMapping.some(m => m.type === 'linux' || m.type === 'power'),
            as400: agentMapping.some(m => m.type === 'as400'),
            windows: agentMapping.some(m => m.type === 'windows'),
          });
        }
      }

      metrics.forEach(metric => {
        metric.minInterval = MetricsWrapperOld.getLocf(metric.metric, customGroup.hw_type, customGroup.subsystem, false) * 5;
      });
    }

    return withRawMetric ? metrics : MetricsWrapper.handleLongLabel(metrics);
  }

  static async getPropertiesByData(
    group: Partial<CustomGroup>,
  ): Promise<Property[]> {
    let properties: Property[] = [];

    const items = await this.getItems(group.custom_group_id, true);

    let hwTypes: string[] = [];
    for (const item of items) {
      if (!hwTypes.includes(item.hw_type)) {
        hwTypes.push(item.hw_type);
      }
    }

    let mandatoryProps: Property[] = [];

    const _class = group.class;
    const subsystem = group.subsystem;
    const _mandatoryProps = getMandatoryProperties(_class);
    // Determine if there are mandatory properties for this class and subsystem
    const hasMandatory = _class && _mandatoryProps[_class]?.[subsystem]?.length > 0;
    const mandatoryNames = hasMandatory ? new Set(_mandatoryProps[_class][subsystem]) : null;
    const useMandatory = hasMandatory;
    const generateFlatList = hwTypes.length === 1;

    for (const hwType of hwTypes) {
      const hProperties = await MetricsWrapper.getConfigurationFindClass(hwType, subsystem);
      let props: Property[] = [];
      for (const propertyKey in hProperties) {
        // if (type && type === 'tracker' && hProperties[propertyKey].detection !== true) {
        //   continue;
        // }
        props.push({
          property_name: propertyKey,
          label: hProperties[propertyKey] && hProperties[propertyKey].label ? hProperties[propertyKey].label : propertyKey,
          unit: hProperties[propertyKey]?.unit,
          shortcut: hProperties[propertyKey]?.unit && SHORTCUT[hProperties[propertyKey]?.unit]
            ? SHORTCUT[hProperties[propertyKey].unit]
            : undefined,
          defaultPrefix: hProperties[propertyKey]?.defaultPrefix
        });
      }
      if (properties.length === 0) {
        if (useMandatory) {
          // Separate mandatory and non-mandatory properties
          for (const p of props) {
            if (mandatoryNames.has(p.property_name) && !mandatoryProps.find(mp => mp.property_name === p.property_name)) {
              if (generateFlatList) {
                // Set isMandatory attribute of the property by creating a new object
                mandatoryProps.push({ ...p });
              } else {
                // Set isMandatory attribute of the property by creating a new object
                mandatoryProps.push({ ...p, isMandatory: true });
              }
            } else if (!mandatoryNames.has(p.property_name)) {
              properties.push(p);
            }
          }
        } else {
          properties.push(...props);
        }
        continue;
      } else {
        const existingNames = new Set(properties.map(p => p.property_name));
        if (useMandatory) {
          // collect all properties
          for (const p of props) {
            if (mandatoryNames.has(p.property_name) && !mandatoryProps.find(mp => mp.property_name === p.property_name)) {
              // Set isMandatory attribute of the property by creating a new object
              mandatoryProps.push({ ...p, isMandatory: true });
            } else if (!existingNames.has(p.property_name) && !mandatoryNames.has(p.property_name)) {
              properties.push(p);
            }
          }
        } else {
          for (const p of props) {
            if (!existingNames.has(p.property_name)) {
              properties.push(p);
            }
          }
        }
      }
    }

    // Sort properties alphabetically by property_name
    properties.sort((a, b) => a.property_name.localeCompare(b.property_name));
    // Add mandatory properties at the beginning if used
    if (useMandatory) {
      properties = mandatoryProps.concat(properties);
    }

    return properties;
  }


  static async reduceItems(itemIds: string[], metric: string, max?: number, lastValues?: ILastMetricItem | {}): Promise<string[]> {
    if (max === undefined) {
      max = CustomGroupWrapper.DEFAULT_FREE_MAX_ITEMS;
    }

    const metricsWrapper = new MetricsWrapper([metric], itemIds);

    // reduce items to top N
    lastValues = lastValues ? lastValues : await metricsWrapper.getLastDailyValuesFromTable();
    let mappedItemData: { itemId: string; value: number; }[] = [];

    // if 1d data is missing
    if (lastValues === undefined || Object.keys(lastValues).length <= max) {
      return itemIds.slice(0, max);
    }

    for (const itemId in lastValues) {
      if (!itemIds.includes(itemId)) {
        continue;
      }
      // top by avg
      if (lastValues[itemId][metric] !== undefined) {
        mappedItemData.push({
          itemId: itemId,
          value: lastValues[itemId][metric],
        });
      }
    }

    mappedItemData.sort((a, b) => b.value - a.value);
    return mappedItemData.map((iData) => iData.itemId).slice(0, max);
  }

  static async getInfoAndParent(
    customGroup: CustomGroup
  ): Promise<{ isClassDefined: boolean; subsystemLabel: string; parentType: Partial<ParentType>; }> {
    let isClassDefined: boolean = false;
    let subsystemLabel: string = customGroup.subsystem;
    let parentType: Partial<ParentType> = undefined;
    if (customGroup.class == ClassKey.STORAGE || customGroup.class == ClassKey.SAN || customGroup.class == ClassKey.LAN) {
      isClassDefined = true;
      if (customGroup.subsystem !== 'device') {
        const subsystemDefinition = await getDataSource()
          .getRepository(Subsystem)
          .findOne({
            where: {
              hw_type_entity: {
                class: customGroup.class,
              },
              subsystem: customGroup.subsystem,
            },
            relations: {
              hw_type_entity: true,
            },
          });
        if (subsystemDefinition) {
          subsystemLabel = subsystemDefinition.label;
        }
        parentType = {
          label: 'Device',
          subsystem: 'device',
        };
      }
    } else if (!customGroup.hw_type && customGroup.class == ClassKey.VIRTUALIZATION && customGroup.subsystem === 'vm') {
      isClassDefined = true;
      subsystemLabel = 'VM';
      parentType = {
        label: 'Server',
        subsystem: 'server',
      };
    } else {
      const subsystem = await getDataSource()
        .getRepository(Subsystem)
        .findOne({
          where: {
            hw_type: customGroup.hw_type,
            subsystem: customGroup.subsystem,
          },
          relations: {
            hw_type_entity: true,
          },
        });
      if (subsystem) {
        parentType = MetricsWrapper.getParent(subsystem.hw_type_entity.class as ClassKey, customGroup.hw_type, customGroup.subsystem);
        subsystemLabel = subsystem.label;
      }
    }

    return {
      isClassDefined: isClassDefined,
      subsystemLabel: subsystemLabel,
      parentType: parentType,
    };
  }

  static async getHwTypeLabel(hw_type: string): Promise<string | undefined> {
    if (!hw_type) {
      return undefined;
    }
    const entity = await getDataSource().getRepository(HwType).findOneBy({ hw_type });
    return entity?.label ?? hw_type;
  }

  static async getClassLabel(_class: string): Promise<string | undefined> {
    if (!_class) {
      return undefined;
    }
    const entity = await getDataSource().getRepository(Class).findOneBy({ _class });
    return entity?.label ?? _class;
  }

  static async getFolderDefinitions(customGroups: CustomGroup[], request?: Request): Promise<CustomGroupDefinition[]> {
    const definitions = new Map<string, CustomGroupDefinition>();

    for (const customGroup of customGroups) {
      const key = `${customGroup.class}|${customGroup.hw_type ?? ''}|${customGroup.subsystem}`;
      let definition = definitions.get(key);
      if (!definition) {
        const info = await this.getInfoAndParent(customGroup);
        definition = {
          class: customGroup.class,
          hw_type: customGroup.hw_type,
          subsystem: customGroup.subsystem,
          subsystemLabel: info.subsystemLabel,
          hwTypeLabel: await this.getHwTypeLabel(customGroup.hw_type),
          classLabel: await this.getClassLabel(customGroup.class),
          isClassDefined: info.isClassDefined,
          parentType: info.parentType,
          customGroups: [],
          items: [],
        };
        definitions.set(key, definition);
      }
      definition.customGroups.push(customGroup);
    }

    for (const definition of definitions.values()) {
      const seen = new Set<string>();
      for (const customGroup of definition.customGroups) {
        const items = await this.getItems(customGroup.custom_group_id, false, request);
        for (const item of items) {
          if (!seen.has(item.item_id)) {
            seen.add(item.item_id);
            definition.items.push(item);
          }
        }
      }
    }

    return [...definitions.values()];
  }

  static genAggregatedDefinitionTab(definition: CustomGroupDefinition, metric: IMetric): Tab {
    const stacked = MetricsWrapper.isStacked(metric);

    const customMetric: Metric = {
      type: stacked ? CHART_TYPE.area : CHART_TYPE.line,
      stacked: stacked,
      metric: metric.metric,
      order: 0,
      label: metric.label.replace("[Agent] ", ""),
      unit: metric.unit,
      shortcut: SHORTCUT[metric.unit],
      defaultPrecision: metric.defaultPrecision,
      defaultPrefix: metric.defaultPrefix,
      unitLabel: metric.unitLabel,
    };

    const box: FourGraphBox = {
      type: BOX_TYPE.FourGraphBox,
      metrics: [customMetric],
      uuids: definition.customGroups.map(cg => CUSTOM_GROUP_AGG_PREFIX + cg.custom_group_id),
      aggregated: true,
      label: definition.subsystemLabel,
      withoutDeleted: true,
    };

    return {
      title: metric.longLabel ? metric.longLabel : metric.label,
      tabId: `cg-total-${metric.metric}`,
      content: [box],
    };
  }

  static async hasItemStructureAnyItems(itemStructure: ItemStructure): Promise<boolean> {
    const hwTypeOrClass = itemStructure.hw_type ? itemStructure.hw_type : itemStructure.class;
    for (const group of itemStructure.groups) {
      if (group.item_ids && group.item_ids.length >= 1) {
        return true;
      }
      const items = await ItemGroupWrapper.getItemsByData(group, itemStructure.subsystem, itemStructure.hw_type, itemStructure.class);

      if (items.length >= 1) {
        return true;
      }
    }

    return false;
  }


  static async genTab(
    items: Item[],
    metric: IMetric,
    parentType: Partial<ParentType>,
    subsystemLabel: string,
    isFree: boolean,
    tabLabel?: string,
    lastValues?: ILastMetricItem | {},
    licensedTechnologies?: string[],
    overrideInterval?: number,
    hwType?: string,
    subsystem?: string
  ): Promise<Tab> {
    // Auto-detect 1h interval if not explicitly provided
    if (overrideInterval === undefined && hwType && subsystem) {
      if (this.shouldUse1HourInterval(hwType, subsystem, metric.metric)) {
        overrideInterval = 60;
      }
    }

    let stacked = MetricsWrapper.isStacked(metric);

    const customMetric: Metric = {
      type: stacked ? CHART_TYPE.area : CHART_TYPE.line,
      stacked: stacked,
      metric: metric.metric,
      order: 0,
      label: metric.label.replace("[Agent] ", ""),
      unit: metric.unit,
      shortcut: SHORTCUT[metric.unit],
      defaultPrecision: metric.defaultPrecision,
      defaultPrefix: metric.defaultPrefix,
      unitLabel: metric.unitLabel
    };

    let itemIds = items.map((item) => item.item_id);

    let max: number;
    let reduced: boolean = false;
    if (isFree) {
      max = ['port', 'sanport', 'san port', 'volume', 'physical'].includes(subsystemLabel.toLowerCase())
        ? 10
        : CustomGroupWrapper.DEFAULT_FREE_MAX_ITEMS;

      if (licensedTechnologies && licensedTechnologies.length >= 1) {
        let finalItemIds = [];
        let mappedItems: { [hwType: string]: string[]; } = {};
        for (const item of items) {
          if (!mappedItems[item.hw_type]) {
            mappedItems[item.hw_type] = [];
          }
          mappedItems[item.hw_type].push(item.item_id);
        }
        for (const technology of licensedTechnologies) {
          if (mappedItems[technology]) {
            finalItemIds.push(...mappedItems[technology]);
          }
        }
        if (finalItemIds.length >= max) {
          itemIds = finalItemIds;
        } else {
          itemIds = itemIds.filter((i) => !finalItemIds.includes(i));
          itemIds = await CustomGroupWrapper.reduceItems(itemIds, metric.metric, max - finalItemIds.length, lastValues);
          itemIds = itemIds.concat(finalItemIds);
        }
      } else {
        reduced = isFree && items.length >= max;
        itemIds = await CustomGroupWrapper.reduceItems(itemIds, metric.metric, max, lastValues);
      }
    }

    const box: FourGraphBox = {
      type: BOX_TYPE.FourGraphBox,
      metrics: [customMetric],
      uuids: itemIds,
      aggregated: true,
      parent: parentType
        ? {
          label: parentType.label,
          subsystem: parentType.subsystem,
        }
        : undefined,
      label: subsystemLabel,
      overrideInterval: overrideInterval,
      withoutDeleted: true,
    };

    return {
      title: tabLabel ? tabLabel : metric.customGroupLabel ? metric.customGroupLabel : metric.longLabel ? metric.longLabel : metric.label,
      tabId: `cg-${metric.metric}`,
      content: reduced
        ? [
          box,
          {
            type: BOX_TYPE.HtmlTextBox,
            html: `You have reached max number of items in one custom group. Only <b>first ${max ? max : CustomGroupWrapper.DEFAULT_FREE_MAX_ITEMS
              } items are graphed</b>.<br>It is a limitation of a <b>free XorMon</b> edition.<br>Unlimited number of items in a custom group is one of <a href="https://xormon.com/support-ng.php">benefits</a> of the Enterprise edition which is distributed to customers under support.`,
          } as HtmlTextBox,
        ]
        : [box],
    };
  }

  static async genHeatmapTab(customGroup: CustomGroup, items: Item[], request: Request): Promise<Tab<Box>> {
    if (CustomGroupWrapper.checkCustomGroupHeatmap(customGroup.class as ClassKey, customGroup.subsystem)) {
      if (customGroup.class == ClassKey.VIRTUALIZATION || customGroup.class == ClassKey.CLOUD) {
        const heatmap = new Heatmap(
          customGroup.hw_type,
          customGroup.subsystem,
          true,
          items.map((i) => i.item_id)
        );
        return {
          title: HEATMAP_TAB_TITLE,
          content: [],
          subTabs: [
            {
              title: 'Heatmap',
              content: Object.values(await heatmap.computedHeatmapBox(customGroup.class as ClassKey, request)),
            },
            {
              title: 'Table',
              content: [heatmap.genTable()],
            },
          ],
        };
      } else if (customGroup.class == ClassKey.STORAGE) {
        const heatmap = new HeatmapStorage(
          request,
          items.map((i) => i.item_id)
        );
        return {
          title: HEATMAP_TAB_TITLE,
          content: [],
          subTabs: [
            {
              title: 'Heatmap',
              content: Object.values(await heatmap.heatmapBox(customGroup.subsystem)),
            },
            {
              title: 'Table',
              content: [await heatmap.tableBox(customGroup.subsystem)],
            },
          ],
        };
      } else if (customGroup.class == ClassKey.SAN) {
        const heatmap = new HeatmapSan(
          request,
          items.map((i) => i.item_id)
        );
        return {
          title: HEATMAP_TAB_TITLE,
          content: [],
          subTabs: [
            {
              title: 'Heatmap',
              content: Object.values(await heatmap.gen()),
            },
            {
              title: 'Table',
              content: [await heatmap.table()],
            },
          ],
        };
      } else if (customGroup.class == ClassKey.LAN) {
        const heatmap = new HeatmapLan(
          request,
          items.map((i) => i.item_id)
        );
        return {
          title: HEATMAP_TAB_TITLE,
          content: [],
          subTabs: [
            {
              title: 'Heatmap',
              content: Object.values(await heatmap.gen()),
            },
            {
              title: 'Table',
              content: [await heatmap.table()],
            },
          ],
        };
      }
    } else {
      return null;
    }
  }

  static checkCustomGroupHeatmap(_class: ClassKey, subsystem: string) {
    return (
      (_class == ClassKey.VIRTUALIZATION && ['vm', 'lpar', 'host', 'node', 'esxi'].includes(subsystem)) ||
      (_class == ClassKey.STORAGE && ['volume', 'pool'].includes(subsystem)) ||
      (_class == ClassKey.SAN && ['sanport'].includes(subsystem)) ||
      (_class == ClassKey.LAN && ['physical'].includes(subsystem)) ||
      (_class == ClassKey.CLOUD && ['ec2', 'compute', 'vm'].includes(subsystem))
    );
  }

  static async addCustomTabs(tabs: Tab[], items: Item[], subsystem: string, hwType?: string, _class?: string) {
    const template: CustomTabTemplate = {
      'vmware': {
        'vm': [
          {
            'label': 'VM Space',
            'properties': ['Provisioned_Space_GB', 'Used_Space_GB'],
            'tableLabel': 'VM',
            'sortByColumn': 4,
            'parents': ['cluster', 'esxi']
          },
          {
            'label': 'Configuration',
            'properties': ['ip_address', 'vCPU', 'Limit_MHz', 'Memory_size', 'Provisioned_Space_GB', 'Used_Space_GB', 'powerState', 'OS'],
            'tableLabel': 'VM',
            'sortByColumn': 0,
            'parents': ['cluster', 'esxi']
          }
        ],
        'esxi': [{
          'label': 'Configuration',
          'properties': ['host_ghz', 'overallCpuUsage_ghz', 'host_memorySize_gb', 'overallMemoryUsage_gb', 'hw_numCpuCores', 'hw_numCpuThreads', 'sw_fullName', 'esxi_uptime_days', 'hw_vendor', 'hw_model', 'hw_cpuModel'],
          'tableLabel': 'ESXi',
          'sortByColumn': 0,
          'parents': ['cluster']
        }]
      },
      'power': {
        'server': [{
          'label': 'Configuration',
          'properties': ['State', 'MachineType', 'Model', 'SerialNumber', 'InstalledSystemProcessorUnits', 'CurrentAvailableSystemProcessorUnits', 'InstalledSystemMemory', 'ConfigurableSystemMemory', 'CurrentAvailableSystemMemory', 'ConfigurableSystemProcessorUnits', 'SystemFirmware'],
          'tableLabel': 'Server',
          'sortByColumn': 0
        }],
        'vm': [{
          'label': 'Configuration',
          'properties': ['PartitionState', 'CurrentProcessingUnits', 'CurrentProcessors', 'DesiredProcessors', 'DesiredVirtualProcessors', 'AllocatedVirtualProcessors', 'RunProcessors', 'CurrentMemory', 'MinimumMemory', 'MaximumMemory', 'CurrentSharingMode', 'CurrentUncappedWeight', 'SharedPoolLabel', 'OperatingSystemVersion'],
          'tableLabel': 'LPAR',
          'sortByColumn': 0,
          'parents': ['server']
        }]
      },
      'nutanix': {
        'host': [{
          'label': 'Configuration',
          'properties': ['ip_address', 'cpu_count', 'socket_count', 'cpu_model', 'memory', 'version'],
          'tableLabel': 'Host',
          'sortByColumn': 0
        }],
        'vm': [{
          'label': 'Configuration',
          'properties': ['ip_address', 'cpu_count', 'memory', 'hypervisor', 'os'],
          'tableLabel': 'VM',
          'sortByColumn': 0,
          'parents': ['host']
        }]
      },
      'proxmox': {
        'node': [{
          'label': 'Configuration',
          'properties': ['maxcpu', 'maxmem', 'maxdisk', 'status'],
          'tableLabel': 'Host',
          'sortByColumn': 0
        }],
        'vm': [{
          'label': 'Configuration',
          'properties': ['cpus', 'maxmem', 'maxdisk', 'status'],
          'tableLabel': 'VM',
          'sortByColumn': 0,
          'parents': ['node']
        }]
      },
      'ovirt': {
        'host': [{
          'label': 'Configuration',
          'properties': ['fqdn_or_ip', 'memory_size', 'swap_size', 'cpu_model', 'cpu_speed', 'number_of_cores', 'number_of_sockets', 'host_os', 'kernel_version', 'kvm_version', 'threads_per_core', 'hardware_product_name', 'hardware_serial_number'],
          'tableLabel': 'Host',
          'sortByColumn': 0,
          'parents': ['datacenter', 'cluster']
        }],
        'vm': [{
          'label': 'Configuration',
          'properties': ['vm_type', 'memory_size', 'cpu_per_socket', 'number_of_sockets', 'operating_system'],
          'tableLabel': 'VM',
          'sortByColumn': 0,
          'parents': ['datacenter', 'cluster']
        }]
      },
      'oraclevm': {
        'server': [{
          'label': 'Configuration',
          'properties': ['hostname', 'ip_address', 'total_memory', 'cpu_sockets', 'cpu_type', 'hypervisor_type', 'hypervisor_version', 'product_name', 'bios_version'],
          'tableLabel': 'Server',
          'sortByColumn': 0
        }],
        'vm': [{
          'label': 'Configuration',
          'properties': ['total_memory', 'cpu_count', 'os_type', 'domain_type'],
          'tableLabel': 'VM',
          'sortByColumn': 0,
        }]
      }
    };

    let data: ConfigurationTableTemplate[] = [];
    if (template[_class]?.[subsystem]) {
      data = template[_class][subsystem];
    } else if (template[hwType]?.[subsystem]) {
      data = template[hwType][subsystem];
    }

    for (const element of data) {
      const configurationTable = new ConfigurationTable(items.map(i => i.item_id), element.properties, element.parents ?? undefined);
      configurationTable.sortByColumn(element.sortByColumn, 'desc');
      configurationTable.setItemLabel(element.tableLabel);
      tabs.push({
        title: element.label,
        content: [
          await configurationTable.generate()
        ],
      });
    }

    return tabs;
  }
}
