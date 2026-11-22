import { IMetric, Item, Property } from '@dto/architecture.dto';
import { ItemGroup as ItemGroupData, ItemGroupWithLabels, ItemGroupTag as ItemGroupTag2 } from '@dto/customGroup.dto';
import { getDataSource } from '@xormon/config/dataSource';
import { ItemGroup } from '@entity/itemGroup.entity';
import { ItemGroupItem } from '@entity/itemGroupItem.entity';
import { ItemGroupParent } from '@entity/itemGroupParent.entity';
import { ItemGroupParentTag } from '@entity/itemGroupParentTag.entity';
import { ItemGroupRegexParent } from '@entity/itemGroupRegexParent.entity';
import { ItemGroupTag } from '@entity/itemGroupTag.entity';
import { ObjectItem } from '@entity/objectItem.entity';
import { EntityManager, In } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';
import { ItemRegexWrapper } from '../architecture/ItemRegexWrapper';
import { MetricsWrapper } from '../metrics/MetricsWrapper';
import { sortStorageMetrics } from '../menu/menu/Stor';
import { TagWrapper } from '../tag/TagWrapper';
import { Metric } from '../metrics/Metric';
import { AgentMapping } from '@entity/agentMapping.entity';
import { SHORTCUT } from "../../common/constants/subsystemMetricsResponse.constants";
import { getMandatoryProperties } from '../metrics/Definitions';
import { OneMinutePingClasses, OneMinutePingSubsystems, pingMetric } from "../../common/elements/alert.elements";
import { ClassKey } from "../../common/constants/class.constants";

export class ItemGroupWrapper {
  /**
   * Returns item group entity item
   * @param {string} item_group_id
   * @returns {ItemGroup} or null if not found
   */
  static async getItemGroup(item_group_id: string, tool?: 'export' | 'report' | 'alerting' | 'hw_event' | 'cfg_tracker_filter' | 'dashboard_graph'): Promise<ItemGroup> {
    // check if withDeleted is true for this item group
    const withDeleted = await getDataSource().getRepository(ItemGroup).findOneBy({
      item_group_id: item_group_id,
    });

    return await getDataSource()
      .getRepository(ItemGroup)
      .findOne({
        where: {
          item_group_id: item_group_id,
        },
        relations: {
          export: tool && tool == 'export' ? true : undefined,
          alertingGroup: tool && tool == 'alerting' ? true : undefined,
          report_item: tool && tool == 'report' ? true : undefined,
          deviceGroup: tool && tool == 'hw_event' ? true : undefined,
          itemPropertyChangeFilterRules: tool && tool == 'cfg_tracker_filter' ? true : undefined,
          dashboardCustomGraph: tool && tool == 'dashboard_graph' ? true : undefined,
          items: {
            _item: true,
          },
          parents: {
            _item: true,
          },
          regex_parents: true,
          tags: {
            _tag: true
          },
          parent_tags: {
            _tag: true
          },
        },
        withDeleted: withDeleted?.withDeleted === true ? true : undefined
      });
  }

  static transformItemGroupEntity(itemGroupEntity: ItemGroup): ItemGroupData {
    let item_ids: string[], excluded_item_ids: string[];
    if (itemGroupEntity.items && itemGroupEntity.items.length >= 1) {
      item_ids = itemGroupEntity.items.filter(i => !i.exclude).map(i => i.item_id);
      excluded_item_ids = itemGroupEntity.items.filter(i => i.exclude).map(i => i.item_id);
    }

    let tags: string[], excluded_tags: string[];
    if (itemGroupEntity.tags && itemGroupEntity.tags.length >= 1) {
      tags = itemGroupEntity.tags.filter(t => !t.exclude).map(t => t.tag_value_id);
      excluded_tags = itemGroupEntity.tags.filter(t => t.exclude).map(t => t.tag_value_id);
    }

    return {
      item_ids: item_ids?.length >= 1 ? item_ids : undefined,
      tags: tags?.length >= 1 ? tags : undefined,
      regex: itemGroupEntity.regex ? itemGroupEntity.regex : undefined,
      parents:
        (itemGroupEntity.parents && itemGroupEntity.parents.length >= 1) ||
          (itemGroupEntity.parent_tags && itemGroupEntity.parent_tags.length >= 1) ||
          (itemGroupEntity.regex_parents && itemGroupEntity.regex_parents.length >= 1)
          ? {
            intersection: itemGroupEntity.intersection,
            item_ids:
              itemGroupEntity.parents && itemGroupEntity.parents.length >= 1 ? itemGroupEntity.parents.map((p) => p.item_id) : undefined,
            tags:
              itemGroupEntity.parent_tags && itemGroupEntity.parent_tags.length >= 1
                ? itemGroupEntity.parent_tags.map((t) => {
                  return {
                    tag_id: t.tag_value_id,
                    subsystem: t.subsystem,
                  };
                })
                : undefined,
            regex:
              itemGroupEntity.regex_parents && itemGroupEntity.regex_parents.length >= 1
                ? itemGroupEntity.regex_parents.map((r) => {
                  return {
                    regex: r.regex,
                    subsystem: r.subsystem,
                  };
                })
                : undefined,
          }
          : undefined,
      exclude: (excluded_item_ids?.length >= 1 || excluded_tags || itemGroupEntity.exclude_regex?.length >= 1) ? {
        item_ids: excluded_item_ids?.length >= 1 ? excluded_item_ids : undefined,
        tags: excluded_tags?.length >= 1 ? excluded_tags : undefined,
        regex: itemGroupEntity.exclude_regex ?? undefined,
      } : undefined
    };
  }

  static async saveItemGroup(group: ItemGroupData, oldItemGroupId?: string, customGroupId?: string, entityManager?: EntityManager, otelSelectionId?: string): Promise<string> {
    const igId = oldItemGroupId ? oldItemGroupId : uuidv4();

    if (entityManager) {
      await this.saveItemGroupTransaction(entityManager, group, igId, oldItemGroupId, customGroupId, otelSelectionId);
    } else {
      // new transaction
      await getDataSource().transaction(async (transactionalEntityManager) => {
        await this.saveItemGroupTransaction(transactionalEntityManager, group, igId, oldItemGroupId, customGroupId, otelSelectionId);
      });
    }

    return igId;
  }

  static async saveItemGroupTransaction(transactionalEntityManager: EntityManager, group: ItemGroupData, itemGroupId: string, oldItemGroupId?: string, customGroupId?: string, otelSelectionId?: string): Promise<void> {
    await transactionalEntityManager.getRepository(ItemGroup).save({
      item_group_id: itemGroupId,
      regex: group.regex ?? null,
      exclude_regex: group.exclude?.regex ?? null,
      intersection: group.parents ? group.parents.intersection === true : false,
      custom_group_id: customGroupId ?? undefined,
      otel_selection_id: otelSelectionId ?? undefined,
      withDeleted: group.withDeleted === true ? true : false
    });

    const cgItems: ItemGroupItem[] = [];
    const parentItems: ItemGroupParent[] = [];
    const parentRegexItems: Partial<ItemGroupRegexParent>[] = [];
    const tags: ItemGroupTag[] = [];
    const parentTags: ItemGroupParentTag[] = [];

    if (group.item_ids) {
      group.item_ids.forEach((itemId) => {
        cgItems.push({
          item_id: itemId,
          item_group_id: itemGroupId,
          exclude: false
        });
      });
    }

    if (group.exclude?.item_ids) {
      group.exclude.item_ids.forEach((itemId) => {
        cgItems.push({
          item_id: itemId,
          item_group_id: itemGroupId,
          exclude: true
        });
      });
    }

    if (group.tags) {
      group.tags.forEach((tag) => {
        tags.push({
          tag_value_id: tag,
          item_group_id: itemGroupId,
          exclude: false
        });
      });
    }

    if (group.exclude?.tags) {
      group.exclude.tags.forEach((tag) => {
        tags.push({
          tag_value_id: tag,
          item_group_id: itemGroupId,
          exclude: true
        });
      });
    }

    if (group.parents && group.parents.item_ids) {
      group.parents.item_ids.forEach((itemId) => {
        parentItems.push({
          item_id: itemId,
          item_group_id: itemGroupId,
        });
      });
    }

    if (group.parents && group.parents.regex) {
      group.parents.regex.forEach((regex) => {
        parentRegexItems.push({
          regex: regex.regex,
          subsystem: regex.subsystem,
          item_group_id: itemGroupId,
        });
      });
    }

    if (group.parents && group.parents.tags) {
      group.parents.tags.forEach((tag) => {
        parentTags.push({
          tag_value_id: tag.tag_id,
          subsystem: tag.subsystem,
          item_group_id: itemGroupId,
        });
      });
    }

    if (oldItemGroupId) {
      // delete old rows
      await transactionalEntityManager.getRepository(ItemGroupItem).delete({
        item_group_id: oldItemGroupId,
      });
      await transactionalEntityManager.getRepository(ItemGroupParent).delete({
        item_group_id: oldItemGroupId,
      });
      await transactionalEntityManager.getRepository(ItemGroupRegexParent).delete({
        item_group_id: oldItemGroupId,
      });
      await transactionalEntityManager.getRepository(ItemGroupTag).delete({
        item_group_id: oldItemGroupId,
      });
      await transactionalEntityManager.getRepository(ItemGroupParentTag).delete({
        item_group_id: oldItemGroupId,
      });
    }

    if (cgItems.length >= 1) {
      await transactionalEntityManager.getRepository(ItemGroupItem).save(cgItems);
    }
    if (parentItems.length >= 1) {
      await transactionalEntityManager.getRepository(ItemGroupParent).save(parentItems);
    }
    if (parentRegexItems.length >= 1) {
      await transactionalEntityManager.getRepository(ItemGroupRegexParent).save(parentRegexItems);
    }
    if (tags.length >= 1) {
      await transactionalEntityManager.getRepository(ItemGroupTag).save(tags);
    }
    if (parentTags.length >= 1) {
      await transactionalEntityManager.getRepository(ItemGroupParentTag).save(parentTags);
    }
  }

  static async deleteItemGroup(item_group_id: string, entityManager?: EntityManager): Promise<void> {
    const run = async (em: EntityManager) => {
      await em.getRepository(ItemGroupItem).delete({ item_group_id });
      await em.getRepository(ItemGroupParent).delete({ item_group_id });
      await em.getRepository(ItemGroupRegexParent).delete({ item_group_id });
      await em.getRepository(ItemGroupTag).delete({ item_group_id });
      await em.getRepository(ItemGroupParentTag).delete({ item_group_id });
      await em.getRepository(ItemGroup).delete({ item_group_id });
    };

    if (entityManager) {
      await run(entityManager);
    } else {
      await getDataSource().transaction(run);
    }
  }

  static async getTechnology(
    item_group_id: string,
    tool?: 'export' | 'report' | 'alerting' | 'hw_event' | 'cfg_tracker_filter' | 'dashboard_graph',
  ): Promise<[string, string, string]> {
    const group = await this.getItemGroup(item_group_id, tool);

    if (!group) {
      return [undefined, undefined, undefined];
    }

    let _class: string = undefined;
    let hwType: string = undefined;
    let subsystem: string = undefined;

    if (tool === 'export' && group.export) {
      _class = group.export.class;
      hwType = group.export.hw_type;
      subsystem = group.export.subsystem;
    } else if (tool === 'alerting' && group.alertingGroup) {
      _class = group.alertingGroup.class;
      hwType = group.alertingGroup.hw_type;
      subsystem = group.alertingGroup.subsystem;
    } else if (tool === 'report' && group.report_item) {
      _class = group.report_item.class;
      hwType = group.report_item.hw_type;
      subsystem = group.report_item.subsystem;
    } else if (tool === 'hw_event' && group.deviceGroup) {
      _class = group.deviceGroup.class;
      hwType = group.deviceGroup.hw_type;
      subsystem = group.deviceGroup.subsystem;
    } else if (tool === 'cfg_tracker_filter' && group.itemPropertyChangeFilterRules) {
      _class = group.itemPropertyChangeFilterRules.class;
      hwType = group.itemPropertyChangeFilterRules.hw_type;
      subsystem = group.itemPropertyChangeFilterRules.subsystem;
    } else if (tool == 'dashboard_graph' && group.dashboardCustomGraph) {
      _class = group.dashboardCustomGraph.class;
      hwType = group.dashboardCustomGraph.hw_type;
      subsystem = group.dashboardCustomGraph.subsystem;
    }
    return [_class, hwType, subsystem];
  }

  /**
   * Returns items from item_group
   * @param {string} item_group_id
   * @returns {Array<Item>}
   */
  static async getItems(
    item_group_id: string,
    tool?: 'export' | 'report' | 'alerting' | 'hw_event' | 'cfg_tracker_filter' | 'dashboard_graph',
    withArch: boolean = false,
    withDeleted: boolean = false
  ): Promise<Item[]> {
    const group = await this.getItemGroup(item_group_id, tool);

    if (!group) {
      return [];
    }

    let _class: string = undefined;
    let hwType: string = undefined;
    let subsystem: string = undefined;

    if (tool === 'export' && group.export) {
      _class = group.export.class;
      hwType = group.export.hw_type;
      subsystem = group.export.subsystem;
    } else if (tool === 'alerting' && group.alertingGroup) {
      _class = group.alertingGroup.class;
      hwType = group.alertingGroup.hw_type;
      subsystem = group.alertingGroup.subsystem;
    } else if (tool === 'report' && group.report_item) {
      _class = group.report_item.class;
      hwType = group.report_item.hw_type;
      subsystem = group.report_item.subsystem;
    } else if (tool === 'hw_event' && group.deviceGroup) {
      _class = group.deviceGroup.class;
      hwType = group.deviceGroup.hw_type;
      subsystem = group.deviceGroup.subsystem;
    } else if (tool === 'cfg_tracker_filter' && group.itemPropertyChangeFilterRules) {
      _class = group.itemPropertyChangeFilterRules.class;
      hwType = group.itemPropertyChangeFilterRules.hw_type;
      subsystem = group.itemPropertyChangeFilterRules.subsystem;
    } else if (tool == 'dashboard_graph' && group.dashboardCustomGraph) {
      _class = group.dashboardCustomGraph.class;
      hwType = group.dashboardCustomGraph.hw_type;
      subsystem = group.dashboardCustomGraph.subsystem;
    }

    if (!_class && !hwType) {
      return [];
    }

    return await this.getItemsByData(
      this.transformItemGroupEntity(group),
      subsystem,
      hwType,
      _class,
      withArch
        ? {
          hw_type: true,
          subsystem: true,
        }
        : undefined,
      group.withDeleted
    );
  }

  static async getMetrics(item_group_id: string, tool?: 'export' | 'report' | 'alerting' | 'dashboard_graph', items?: Item[]): Promise<IMetric[]> {
    let metrics: IMetric[] = [];

    let subsystem: string = undefined;
    const excludeType = tool === 'export' ? 'exporter' : tool === 'report' ? 'reporter' : tool;

    const group = await this.getItemGroup(item_group_id, tool);

    if (!items) {
      let _class: string = undefined;
      let hwType: string = undefined;

      if (tool === 'export' && group.export) {
        _class = group.export.class;
        hwType = group.export.hw_type;
        subsystem = group.export.subsystem;
      } else if (tool === 'alerting' && group.alertingGroup) {
        _class = group.alertingGroup.class;
        hwType = group.alertingGroup.hw_type;
        subsystem = group.alertingGroup.subsystem;
      } else if (tool === 'report' && group.report_item) {
        _class = group.report_item.class;
        hwType = group.report_item.hw_type;
        subsystem = group.report_item.subsystem;
      }

      if (!['san', 'storage', 'lan'].includes(_class) && hwType) {
        return MetricsWrapper.handleLongLabel(await MetricsWrapper.getMetrics(hwType, subsystem, excludeType));
      }

      items = await this.getItems(item_group_id, tool, true, group.withDeleted);
    }

    let hwTypes: string[] = [];
    for (const item of items) {
      if (!subsystem) {
        subsystem = item.subsystem;
      }
      if (!hwTypes.includes(item.hw_type)) {
        hwTypes.push(item.hw_type);
      }
    }

    for (const hwType of hwTypes) {
      const hMetrics = MetricsWrapper.handleLongLabel(await MetricsWrapper.getMetrics(hwType, subsystem, excludeType));

      hMetrics.forEach(metric => {
        metric.minInterval = Metric.getLocf(metric.metric, hwType, subsystem, false) * 5;
      });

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
    }

    const agentMapping = await getDataSource().getRepository(AgentMapping).find({
      where: {
        item_id: In(items.map(i => i.item_id))
      },
      withDeleted: group.withDeleted
    });

    if (agentMapping.length > 0) {
      // add agent metrics
      metrics = await this.addAgentMetrics(metrics, excludeType, {
        linux: agentMapping.some(m => m.type === 'linux' || m.type === 'power'),
        as400: agentMapping.some(m => m.type === 'as400'),
        windows: agentMapping.some(m => m.type === 'windows'),
      });
    }

    return metrics;
  }

  static async addAgentMetrics(metrics: IMetric[], excludeType: 'alerting' | 'exporter' | 'reporter' | 'customGroup' | 'dashboard_graph', agentTypes: { linux: boolean, as400: boolean, windows: boolean; }): Promise<IMetric[]> {
    let agentMetrics: IMetric[] = [];

    const types = [
      { hwType: 'linux', subsystem: 'server', prefix: '[Agent]' },
      { hwType: 'as400', subsystem: 'server', prefix: '[IBMi]' },
      { hwType: 'windows', subsystem: 'server', prefix: '[Win Agent]' },
    ];

    for (const type of types) {
      if (agentTypes[type.hwType]) {
        agentMetrics.push(
          ...MetricsWrapper.handleLongLabel(
            await MetricsWrapper.getMetrics(type.hwType, type.subsystem, excludeType)
          )
            .filter(metric => !metrics.find(m => m.metric === metric.metric))
            .map(metric => {
              return {
                ...metric,
                label: `${type.prefix} ${metric.label}`,
                longLabel: metric.longLabel ? `${type.prefix} ${metric.longLabel}` : undefined,
              };
            })
        );
      }
    }

    agentMetrics.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));

    metrics.push(...agentMetrics);
    return metrics;
  }

  /**
   * Returns items by ig data
   * @param {ItemGroup} group
   * @param {string} subsystem
   * @param {string} hwType
   * @param {string} _class
   * @returns {Array<Item>}
   */
  static async getItemsByData(
    group: Partial<ItemGroupData>,
    subsystem: string,
    hwType?: string,
    _class?: string,
    withProps?: { hw_type?: boolean; subsystem?: boolean; },
    withDeleted?: boolean
  ): Promise<Item[]> {
    if (!_class && !hwType) {
      return [];
    }

    let igItems = [];

    if (group.item_ids && group.item_ids.length >= 1) {
      igItems = igItems.concat(
        (
          await getDataSource()
            .getRepository(ObjectItem)
            .find({
              where: {
                item_id: In(group.item_ids),
              },
              withDeleted: withDeleted === true ? true : undefined
            })
        ).map((item) => {
          return {
            item_id: item.item_id,
            label: item.label,
            hw_type: withProps && withProps.hw_type ? item.hw_type : undefined,
            subsystem: withProps && withProps.subsystem ? item.subsystem : undefined,
            deleted: item.deletedAt !== undefined
              ? item.deletedAt !== null
              : undefined
          };
        })
      );
    } else if (group.tags && group.tags.length >= 1) {
      // use tag wrapper
      let items: ObjectItem[] = [];
      const filterHwType = hwType ? hwType : _class;
      const hasParentFilter = !!(group.parents && (
        (group.parents.item_ids && group.parents.item_ids.length >= 1) ||
        (group.parents.regex && group.parents.regex.length >= 1) ||
        (group.parents.tags && group.parents.tags.length >= 1)
      ));

      if (group.parents && group.parents.item_ids && group.parents.item_ids.length >= 1) {
        items = await TagWrapper.getItemsByParents(group.parents.item_ids, filterHwType, subsystem, group.tags, group.parents.intersection, withDeleted);
      } else if (group.parents && group.parents.regex && group.parents.regex.length >= 1) {
        items = await TagWrapper.getItemsByRegexParentsRegex(
          group.parents.regex,
          filterHwType,
          subsystem,
          group.tags,
          group.parents.intersection,
          withDeleted
        );
      } else if (group.parents && group.parents.tags && group.parents.tags.length >= 1) {
        items = await TagWrapper.getItemsByParentsTag(group.parents.tags, filterHwType, subsystem, group.tags, group.parents.intersection, withDeleted);
      } else {
        // without parents
        items = await TagWrapper.getItems(filterHwType, subsystem, group.tags, withDeleted);
      }

      const dynamicIds = await TagWrapper.resolveItemIdsForTagValues(group.tags, withDeleted);
      if (dynamicIds.length > 0) {
        const existing = new Set(items.map(i => i.item_id));
        const dynamicItems = hasParentFilter
          ? await TagWrapper.filterItemIdsByParents(dynamicIds, group.parents, filterHwType, subsystem, withDeleted)
          : await TagWrapper.getScopedObjectItemsByIds(dynamicIds, filterHwType, subsystem, withDeleted);
        for (const dynamicItem of dynamicItems) {
          if (!existing.has(dynamicItem.item_id)) {
            items.push(dynamicItem);
          }
        }
      }

      // exclude section
      if (group.exclude) {
        if (group.exclude.item_ids) {
          items = items.filter((item) => !group.exclude.item_ids.includes(item.item_id));
        } else if (group.exclude.tags) {
          const excludeItems = new Set(await TagWrapper.resolveItemIdsForTagValues(group.exclude.tags, withDeleted));
          items = items.filter((item) => !excludeItems.has(item.item_id));
        } else if (group.exclude.regex) {
          const regexItems = (await ItemRegexWrapper.getItemsByRegex(filterHwType, subsystem, group.exclude.regex, withDeleted))
            .map(item => item.item_id);
          items = items.filter((item) => !regexItems.includes(item.item_id));
        }
      }

      igItems = igItems.concat(
        items.map((item) => {
          return {
            item_id: item.item_id,
            label: item.label,
            hw_type: withProps && withProps.hw_type ? item.hw_type : undefined,
            subsystem: withProps && withProps.subsystem ? item.subsystem : undefined,
            deleted: item.deletedAt !== undefined
              ? item.deletedAt !== null
              : undefined
          };
        })
      );
    } else if (group.regex) {
      let items: ObjectItem[] = [];
      const filterHwType = hwType ? hwType : _class;
      if (group.parents && group.parents.item_ids && group.parents.item_ids.length >= 1) {
        items = await ItemRegexWrapper.getItemsByRegexParents(
          group.parents.item_ids,
          filterHwType,
          subsystem,
          group.regex,
          group.parents.intersection,
          withDeleted
        );
      } else if (group.parents && group.parents.regex && group.parents.regex.length >= 1) {
        items = await ItemRegexWrapper.getItemsByRegexParentsRegex(
          group.parents.regex,
          filterHwType,
          subsystem,
          group.regex,
          group.parents.intersection,
          withDeleted
        );
      } else if (group.parents && group.parents.tags && group.parents.tags.length >= 1) {
        items = await ItemRegexWrapper.getItemsByRegexParentsTag(
          group.parents.tags,
          filterHwType,
          subsystem,
          group.regex,
          group.parents.intersection,
          withDeleted
        );
      } else {
        // without parents
        items = await ItemRegexWrapper.getItemsByRegex(filterHwType, subsystem, group.regex, withDeleted);
      }

      // exclude section
      if (group.exclude) {
        if (group.exclude.item_ids) {
          items = items.filter((item) => !group.exclude.item_ids.includes(item.item_id));
        } else if (group.exclude.tags) {
          const excludeItems = new Set(await TagWrapper.resolveItemIdsForTagValues(group.exclude.tags, withDeleted));
          items = items.filter((item) => !excludeItems.has(item.item_id));
        } else if (group.exclude.regex) {
          const regexItems = (await ItemRegexWrapper.getItemsByRegex(filterHwType, subsystem, group.exclude.regex, withDeleted))
            .map(item => item.item_id);
          items = items.filter((item) => !regexItems.includes(item.item_id));
        }
      }

      igItems = igItems.concat(
        items.map((item) => {
          return {
            item_id: item.item_id,
            label: item.label,
            hw_type: withProps && withProps.hw_type ? item.hw_type : undefined,
            subsystem: withProps && withProps.subsystem ? item.subsystem : undefined,
            deleted: item.deletedAt !== undefined
              ? item.deletedAt !== null
              : undefined
          };
        })
      );
    } else {
      return [];
    }

    return igItems;
  }

  static async getMetricsByData(
    group: Partial<ItemGroupData>,
    subsystem: string,
    hwType?: string,
    _class?: string,
    type?: 'alerting' | 'customGroup' | 'exporter' | 'reporter' | 'alertingPing',
    withDeleted?: boolean
  ): Promise<IMetric[]> {
    let metrics: IMetric[] = [];


    if (type === 'alertingPing') {
      metrics = [{ ...pingMetric, minInterval: (OneMinutePingClasses.includes(_class) || OneMinutePingSubsystems.includes(subsystem)) ? 1 : 5 }];
      return metrics;
    }

    const items = await this.getItemsByData(group, subsystem, hwType, _class, { hw_type: true }, withDeleted);

    let hwTypes: string[] = [];
    for (const item of items) {
      if (!hwTypes.includes(item.hw_type)) {
        hwTypes.push(item.hw_type);
      }
    }

    for (const hwType of hwTypes) {
      const hMetrics = MetricsWrapper.handleLongLabel(await MetricsWrapper.getMetrics(hwType, subsystem, type));

      hMetrics.forEach(metric => {
        metric.minInterval = Metric.getLocf(metric.metric, hwType, subsystem, false) * 5;
      });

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
    }

    if (_class && _class === 'storage') {
      metrics = sortStorageMetrics(metrics);
    } else {
      metrics.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
    }

    const agentMapping = await getDataSource().getRepository(AgentMapping).findBy({
      item_id: In(items.map(i => i.item_id)),
    });

    if (agentMapping.length > 0) {
      // add agent metrics
      metrics = await this.addAgentMetrics(metrics, type, {
        linux: agentMapping.some(m => m.type === 'linux' || m.type === 'power'),
        as400: agentMapping.some(m => m.type === 'as400'),
        windows: agentMapping.some(m => m.type === 'windows'),
      });
    }

    return metrics;
  }

  static async getPropertiesByData(
    group: Partial<ItemGroupData>,
    subsystem: string,
    hwType?: string,
    _class?: string,
    type?: string,
    withDeleted?: boolean
  ): Promise<Property[]> {
    let properties: Property[] = [];

    const items = await this.getItemsByData(group, subsystem, hwType, _class, { hw_type: true }, withDeleted);

    let hwTypes: string[] = [];
    for (const item of items) {
      if (!hwTypes.includes(item.hw_type)) {
        hwTypes.push(item.hw_type);
      }
    }

    let mandatoryProps: Property[] = [];

    const _mandatoryProps = getMandatoryProperties(_class);
    // Determine if there are mandatory properties for this class and subsystem
    const hasMandatory = _class && _mandatoryProps[_class]?.[subsystem]?.length > 0;
    const mandatoryNames = hasMandatory ? new Set(_mandatoryProps[_class][subsystem]) : null;
    const useMandatory = hasMandatory;
    const generateFlatList = hwTypes.length === 1;

    for (const hwType of hwTypes) {
      const hProperties = await MetricsWrapper.getConfigurationFindClass(hwType, subsystem, type);
      let props: Property[] = [];
      for (const propertyKey in hProperties) {
        if (type && type === 'tracker' && hProperties[propertyKey].detection !== true) {
          continue;
        }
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

  static formatItemGroups<ItemGroupType>(groups: ItemGroup[]): ItemGroupType[] {
    return groups.map((group) => {
      return this.formatItemGroup<ItemGroupType>(group);
    });
  }

  static formatItemGroup<ItemGroupType>(group: ItemGroup): ItemGroupType {
    let items: Item[], excluded_items: Item[];
    if (group?.items && group.items.length >= 1) {
      items = group.items
        .filter(i => !i.exclude && i._item !== null && i._item !== undefined)
        .filter(i => group.withDeleted === true || !group.withDeleted && !i._item.deletedAt)
        .map((item) => {
          return {
            label: item._item.label,
            item_id: item.item_id,
            deleted: item._item.deletedAt !== undefined
          };
        });
      excluded_items = group.items
        .filter(i => i.exclude && i._item !== null && i._item !== undefined)
        .filter(i => group.withDeleted === true || !group.withDeleted && !i._item.deletedAt)
        .map((item) => {
          return {
            label: item._item.label,
            item_id: item.item_id,
            deleted: item._item.deletedAt !== undefined
          };
        });
    }

    let tags: ItemGroupTag2[], excluded_tags: ItemGroupTag2[];
    if (group?.tags && group.tags.length >= 1) {
      tags = group.tags
        .filter(t => !t.exclude)
        .map((tag) => {
          return {
            tag_id: tag.tag_value_id,
            tag: tag._tag.value,
          };
        });
      excluded_tags = group.tags
        .filter(t => t.exclude)
        .map((tag) => {
          return {
            tag_id: tag.tag_value_id,
            tag: tag._tag.value,
          };
        });
    }

    const itemGroup: ItemGroupWithLabels = {
      regex: group?.regex && group.regex.length >= 1 ? group.regex : null,
      items: items?.length >= 1 ? items : null,
      tags: tags?.length >= 1 ? tags : null,
      parents: group?.parents && group.parents.length >= 1
        || group?.regex_parents && group.regex_parents.length >= 1
        || group?.parent_tags && group.parent_tags.length >= 1
        ? {
          intersection: group?.intersection,
          items:
            group?.parents && group.parents.length >= 1
              ? group.parents
                .filter((item) => item._item !== null && item._item !== undefined) // skip items with deleted_at
                .filter(i => group.withDeleted === true || !group.withDeleted && !i._item.deletedAt)
                .map((parent) => {
                  return {
                    item_id: parent.item_id,
                    label: parent._item.label,
                    subsystem: parent._item.subsystem,
                    deleted: parent._item.deletedAt !== undefined
                  };
                })
              : null,
          regex:
            group?.regex_parents && group.regex_parents.length >= 1
              ? group.regex_parents.map((parent) => {
                return {
                  subsystem: parent.subsystem,
                  regex: parent.regex,
                };
              })
              : null,
          tags:
            group?.parent_tags && group.parent_tags.length >= 1
              ? group.parent_tags.map((tag) => {
                return {
                  tag_id: tag.tag_value_id,
                  tag: tag._tag.value,
                  subsystem: tag.subsystem,
                };
              })
              : null,
        }
        : null,
      exclude: (excluded_items?.length >= 1 || excluded_tags?.length >= 1 || group?.exclude_regex?.length >= 1) ? {
        items: excluded_items?.length >= 1 ? excluded_items : null,
        tags: excluded_tags?.length >= 1 ? excluded_tags : null,
        regex: group?.exclude_regex?.length >= 1 ? group.exclude_regex : null
      } : null,
      withDeleted: group?.withDeleted === true ? true : false
    };

    return itemGroup as ItemGroupType;
  }
}
