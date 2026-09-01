import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Any, Between, In, LessThan, MoreThan, Not, Repository } from 'typeorm';
import { ItemPropertyChange } from '@xormon/entity/itemPropertyChange.entity';
import { IConfiguration } from '../metrics/Classes';
import { ConfigurationDetection, PropertyArchitecture } from './ConfigurationDetection';
import { ConfigurationChange, ConfigurationChangeFilter, ConfigurationChangeFilterBase, ConfigurationChangeFilterRule, GetConfigurationChangeFilterRule, SaveConfigurationChangeFilterRule } from '@xormon/common/configurationChanges.dto';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { addRootParent, ObjectItemToArchItem } from '../metrics/Definitions';
import { IMetric, Item } from '@xormon/common/architecture.dto';
import { UnitUtil } from '@xormon/common/util/UnitUtil';
import { Request } from "express";
import { ACLCheck } from '../acl/ACLCheck';
import { ItemPropertyChangeFilter } from '@xormon/entity/itemPropertyChangeFilter.entity';
import { ItemPropertyChangeFilterRule } from '@xormon/entity/itemPropertyChangeFilterRule.entity';
import { ItemGroupWrapper } from '../custom_group/ItemGroupWrapper';
import { getDataSource } from "../../config/dataSource";
import { AgentMapping } from "../../entity/agentMapping.entity";

@Injectable()
export class ConfigurationChangesService {

  private propertyArchitecture: PropertyArchitecture;

  constructor(
    @InjectRepository(ItemPropertyChange) private itemPropertyChangeRepository: Repository<ItemPropertyChange>,
    @InjectRepository(ObjectItem) private objectItemRepository: Repository<ObjectItem>,
    @InjectRepository(ItemPropertyChangeFilter) private itemPropertyChangeFilterRepository: Repository<ItemPropertyChangeFilter>,
    @InjectRepository(ItemPropertyChangeFilterRule) private itemPropertyChangeFilterRuleRepository: Repository<ItemPropertyChangeFilterRule>,
  ) { }

  async getConfigurationChangesByFilter(request: Request, filterId: string, start: number, end: number): Promise<ConfigurationChange[]>{
    const filter = await this.itemPropertyChangeFilterRepository.findOne({
      relations: {
        rules: true
      },
      where: {
        filter_id: filterId
      }
    });

    const itemIds = [];
    for (const rule of filter.rules) {
      const items = await ItemGroupWrapper.getItems(rule.item_group_id, 'cfg_tracker_filter');
      itemIds.push(...items.map(item => item.item_id));
    }

    return this.getConfigurationChanges(request, itemIds, start, end, undefined, undefined, undefined, filter.rules.some(r => r.properties) ? filter.rules.flatMap(r => r.properties) : undefined);
  }

  async getConfigurationChanges(request: Request, itemIds?: string[], start?: number, end?: number, hwType?: string, _class?: string, subsystem?: string, properties?: string[]): Promise<ConfigurationChange[]> {

    if (!this.propertyArchitecture) {
      this.propertyArchitecture = ConfigurationDetection.getProperties();
    }

    const configurationChanges: ConfigurationChange[] = [];

    if (!itemIds) {
      // if itemIds are not provided, we need to find them based on the other parameters
      const oItems = await this.objectItemRepository.find({
        where: {
          hw_type_entity: _class ? {
            class: _class
          } : undefined,
          hw_type: hwType ? hwType : undefined,
          subsystem: subsystem ? subsystem : undefined,
          item_id: itemIds ? Any(itemIds) : undefined
        }, relations: {
          hw_type_entity: _class ? true : undefined,
        },
        withDeleted: true
      });
      itemIds = oItems.map(item => item.item_id);
    }

    if (request) {
      itemIds = await ACLCheck.filterItemsWithRequest(request, itemIds);
    }

    const agentIds = (await getDataSource().getRepository(AgentMapping).findBy({
      item_id: Any(itemIds)
    })).map(mapping => mapping.agent_id);

    let changes = await this.itemPropertyChangeRepository.find({
      order: {
        timestamp: 'DESC'
      }, where: {
        item_id: Any([...itemIds, ...agentIds]),
        timestamp: start && end
          ? Between(new Date(start * 1000), new Date(end * 1000))
          : start
            ? MoreThan(new Date(start * 1000))
            : end
              ? LessThan(new Date(end * 1000))
              : undefined,
        property_name: properties
          ? Any(properties)
          : undefined
      },
      withDeleted: true
    });

    const oItems = await this.objectItemRepository.find({
      relations: {
        parents: {
          _parent: true
        },
        agent: true
      }, where: {
        item_id: In(Array.from(new Set(changes.map(i => i.item_id)))) // only ids that have changes
      },
      withDeleted: true
    })

    let agentMapping: { [itemId: string]: string; } = {};
    for (const item of oItems) {
      if (item.agent) {
        agentMapping[item.item_id] = item.agent.agent_id;
      }
    }

    const items = addRootParent(
      ObjectItemToArchItem(
        oItems
      )
    );

    let rootParentMapping:{[itemId: string]: Item} = {};
    for (const item of items) {
      if (item.root_parent) {
        rootParentMapping[item.item_id] = item.root_parent
      }
    }

    let itemMapping: { [itemId: string]: Item & { agent?: boolean; }; } = {};
    for (const item of items) {
      if (agentIds.includes(item.item_id)) {
        continue;
      }
      if (agentMapping[item.item_id]) {
        itemMapping[agentMapping[item.item_id]] = { ...item, agent: true };
      } else {
        itemMapping[item.item_id] = item;
      }
    }

    for (const change of changes) {
      const mappedItem = itemMapping[change.item_id];
      if (!mappedItem) {
        continue;
      }

      if (mappedItem.agent && !['version', 'OS'].includes(change.property_name)) {
        // skip certain properties for mapped agents
        continue;
      }

      configurationChanges.push({
        item_id: mappedItem.item_id,
        label: mappedItem.label,
        root_parent: rootParentMapping[mappedItem.item_id]
          ? rootParentMapping[mappedItem.item_id].label
          : null,
        hw_type: mappedItem.hw_type,
        subsystem: mappedItem.subsystem,
        property: this.getPropertyLabel(mappedItem.agent ? 'linux' : mappedItem.hw_type, mappedItem.agent ? 'server' : mappedItem.subsystem, change.property_name),
        old_value: this.getFormattedValue(mappedItem.agent ? 'linux' : mappedItem.hw_type, mappedItem.agent ? 'server' : mappedItem.subsystem, change.property_name, change.old_value),
        new_value: this.getFormattedValue(mappedItem.agent ? 'linux' : mappedItem.hw_type, mappedItem.agent ? 'server' : mappedItem.subsystem, change.property_name, change.new_value),
        timestamp: change.timestamp.toISOString()
      })
    }

    return configurationChanges;
  }

  getPropertyLabel(hwType: string, subsystem: string, property: string): string {
    if (this.propertyArchitecture[hwType] && this.propertyArchitecture[hwType][subsystem] && this.propertyArchitecture[hwType][subsystem][property]) {
      return this.propertyArchitecture[hwType][subsystem][property].label ?? property;
    } else {
      return property;
    }
  }

  getFormattedValue(hwType: string, subsystem: string, property: string, value: number | string): string {
    if (value === null || value === undefined) {
      return '';
    }
    if (this.propertyArchitecture[hwType] && this.propertyArchitecture[hwType][subsystem] && this.propertyArchitecture[hwType][subsystem][property]) {
      const definition = this.propertyArchitecture[hwType][subsystem][property];
      if (definition.unit) {
        if (definition.unit === 'bytes') {
          return UnitUtil.formatSI(+value, definition.decimal ?? 2, false, { shortcut: 'B', unit: 'bytes' });
        } else if (definition.shortcut && definition.unit) {
          return UnitUtil.formatSI(+value, definition.decimal ?? 2, false, { shortcut: definition.shortcut, unit: definition.unit });
        }
      }
    }
    return value.toString();
  }

  async saveConfigurationChangeFilter(trackerFilter: SaveConfigurationChangeFilterRule): Promise<string> {
    const filter = await this.itemPropertyChangeFilterRepository.save({
      label: trackerFilter.label,
      user_id: trackerFilter.user_id,
      group_id: trackerFilter.group_id ?? undefined
    });

    for (const rule of trackerFilter.rules) {
      const itemGroupId = await ItemGroupWrapper.saveItemGroup(rule, undefined);
      await this.itemPropertyChangeFilterRuleRepository.save({
        filter_id: filter.filter_id,
        class: rule.class,
        hw_type: rule.hw_type,
        subsystem: rule.subsystem,
        item_group_id: itemGroupId,
        properties: rule.properties
      });
    }

    return filter.filter_id;
  }

  async updateConfigurationChangeFilter(filterId: string, trackerFilter: SaveConfigurationChangeFilterRule): Promise<string> {
    const filter = await this.itemPropertyChangeFilterRepository.save({
      label: trackerFilter.label,
      user_id: trackerFilter.user_id,
      group_id: trackerFilter.group_id ?? undefined,
      filter_id: filterId
    });

    const savedRules = await this.itemPropertyChangeFilterRuleRepository.find({
      where: {
        filter_id: filterId
      }
    })

    for (const rule of trackerFilter.rules) {
      const savedRule = savedRules.find(savedRule => savedRule.filter_rule_id === rule.filter_rule_id);
      const itemGroupId = await ItemGroupWrapper.saveItemGroup(rule, savedRule ? savedRule.item_group_id : undefined);

      await this.itemPropertyChangeFilterRuleRepository.save({
        filter_rule_id: rule.filter_rule_id,
        filter_id: filter.filter_id,
        class: rule.class,
        hw_type: rule.hw_type,
        subsystem: rule.subsystem,
        item_group_id: itemGroupId,
        properties: rule.properties
      });
    }

    await this.itemPropertyChangeFilterRuleRepository.delete({
      filter_id: filterId,
      filter_rule_id: Not(In(trackerFilter.rules.map(rule => rule.filter_rule_id)))
    })

    return filter.filter_id;
  }

  async deleteConfigurationChangeFilter(filterId: string) {
    await this.itemPropertyChangeFilterRepository.delete({
      filter_id: filterId
    });
  }

  async getConfigurationChangeFilter(filterId: string): Promise<ConfigurationChangeFilter> {
    const filter = await this.itemPropertyChangeFilterRepository.findOne({
      relations: {
        rules: true
      },
      where: {
        filter_id: filterId
      }
    });

    let rules: GetConfigurationChangeFilterRule[] = [];
    for (const filterRule of filter.rules) {
      rules.push({
        filter_rule_id: filterRule.filter_rule_id,
        class: filterRule.class,
        hw_type: filterRule.hw_type,
        subsystem: filterRule.subsystem,
        properties: filterRule.properties,
        ...ItemGroupWrapper.formatItemGroup(
          await ItemGroupWrapper.getItemGroup(filterRule.item_group_id, 'cfg_tracker_filter')
        )
      });
    }

    return {
      filter_id: filter.filter_id,
      label: filter.label,
      user_id: filter.user_id,
      group_id: filter.group_id,
      rules: rules
    }
  }

  async getConfigurationChangeFilters(userId: number, groupIds: number[]): Promise<ConfigurationChangeFilter[]> {
    const filters = await this.itemPropertyChangeFilterRepository.find({
      where: [{
        user_id: userId,
        group_id: undefined
      }, {
        group_id: In(groupIds)
      }]
    })

    return filters.map(filter => {
      return {
        filter_id: filter.filter_id,
        label: filter.label,
        user_id: filter.user_id,
        group_id: filter.group_id
      }
    })
  }
}
