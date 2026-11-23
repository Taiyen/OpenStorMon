import { Request } from 'express';
import { Tab } from '@dto/pageResponse.dto';
import { MetricsWrapper } from "../../metrics/MetricsWrapper";
import { createLazyContentCMDBURL, createLazyContentURL } from "./MenuDefinitions";
import { ClassKey } from "@const/class.constants";
import { ConfigurationTable, ConfigurationTableWrapper } from "./ConfigurationTable";
import { getDataSource } from "@config/dataSource";
import { ObjectItem } from "@entity/objectItem.entity";
import { findChunkGenerator, spreadAllChunks } from "../utils";
import { StorConfigurationPage } from "./Stor";
import { Table } from "./Table";
import { request } from "node:http";

export class CMDBUtils {

  static readonly STUPID_CLASSES = ["storage", "san", "lan"];

  static async getSubsystemByHwTypeCounts(hw_type: string[]): Promise<{ [key: string]: { [key: string]: number; }; }> {
    const counts: { [key: string]: { [key: string]: number; }; } = {};

    const result = await getDataSource().getRepository(ObjectItem).createQueryBuilder("object_item")
      .select("object_item.hw_type", "hw_type")
      .addSelect("object_item.subsystem", "subsystem")
      .addSelect("COUNT(object_item.item_id)", "count")
      .where("object_item.hw_type IN (:...hw_types)", { hw_types: hw_type })
      .groupBy("object_item.hw_type")
      .addGroupBy("object_item.subsystem")
      .getRawMany();

    for (const row of result) {
      if (!counts[row.subsystem]) {
        counts[row.subsystem] = {};
      }
      counts[row.subsystem][row.hw_type] = parseInt(row.count, 10);
    }

    return counts;
  }

  static async getSubsystemCounts(hw_type: string[]) {
    const counts: { [key: string]: number; } = {};

    const result = await getDataSource().getRepository(ObjectItem).createQueryBuilder("object_item")
      .select("object_item.subsystem", "subsystem")
      .addSelect("COUNT(object_item.item_id)", "count")
      .where("object_item.hw_type IN (:...hw_types)", { hw_types: hw_type })
      .groupBy("object_item.subsystem")
      .getRawMany();

    for (const row of result) {
      counts[row.subsystem] = parseInt(row.count, 10);
    }

    return counts;
  }

  static async getCmdbTabs(className?: string, hw_type?: string, request?: Request): Promise<Tab[]> {
    const tabs: Tab[] = [];
    if (!hw_type) {
      const classDefinition = MetricsWrapper.getClassDefinition(className as ClassKey);
      const classCmdbConfig = MetricsWrapper.getClassCmdbConfiguration(className as ClassKey);
      const uniqueSubsystems: { [key: string]: string; } = {};
      const hw_types = Object.keys(classDefinition);

      if (className === "storage") {
        const storPage = new StorConfigurationPage(null, request, null);
        tabs.push(...(await (await storPage.getPage()).tabs));
      }

      const subsystemCounts = await CMDBUtils.getSubsystemByHwTypeCounts(hw_types);
      for (const hw_type of hw_types) {
        for (const subsystem in classDefinition[hw_type].subsystems) {
          if (subsystemCounts[subsystem] && subsystemCounts[subsystem][hw_type]) {
            if (classDefinition[hw_type].subsystems[subsystem].configuration) {
              uniqueSubsystems[subsystem] = classDefinition[hw_type].subsystems[subsystem].cmdbConf?.cmdbLabel || classDefinition[hw_type].subsystems[subsystem].label;
            }
          }
        }
      }
      if (classCmdbConfig && classCmdbConfig.excludedSubsystems) {
        for (const excluded of classCmdbConfig.excludedSubsystems) {
          delete uniqueSubsystems[excluded];
        }
      }
      for (const subsystem in uniqueSubsystems) {
        if (!tabs.find(t => t.title === uniqueSubsystems[subsystem])) {
          tabs.push({
            title: uniqueSubsystems[subsystem],
            lazyContent: createLazyContentCMDBURL(subsystem, className),
          });
        }
      }

    } else {
      const classCmdbConfig = MetricsWrapper.getClassCmdbConfiguration(className as ClassKey);
      const hwTypeDefinition = MetricsWrapper.getHwTypeDefinition(className as ClassKey, hw_type);
      const hwTypeCmdbConfiguration = MetricsWrapper.getHwTypeCmdbConfiguration(className as ClassKey, hw_type);
      let excludeSubsystems = classCmdbConfig?.excludedSubsystems || [];
      if (hwTypeCmdbConfiguration && hwTypeCmdbConfiguration.excludedSubsystems) {
        excludeSubsystems = excludeSubsystems.concat(hwTypeCmdbConfiguration.excludedSubsystems);
      }
      const rest: Tab[] = [];
      const subsystemCounts = await CMDBUtils.getSubsystemCounts([hw_type]);
      const subsystems = hwTypeCmdbConfiguration?.subsystems ? hwTypeCmdbConfiguration.subsystems : hwTypeDefinition.subsystems;
      for (const subsystem in subsystems) {
        if (!subsystemCounts[subsystem] || subsystemCounts[subsystem] === 0 || excludeSubsystems.includes(subsystem)) continue;
        const subDef = hwTypeDefinition.subsystems[subsystem];

        if (subDef.configuration) {
          (subDef.autoConfiguration ? tabs : rest).push({
            title: subDef.cmdbConf?.cmdbLabel || subDef.label || subsystem,
            lazyContent: createLazyContentCMDBURL(subsystem, className, hw_type),
          });
        }
      }
      tabs.push(...rest);
      //TODO: add first tab as actual content
    }
    if (className === "storage") {
      //get reorder tabs so Pool is second
      const poolIndex = tabs.findIndex(t => t.title.toLowerCase() === "pool");
      if (poolIndex > 1) {
        const [poolTab] = tabs.splice(poolIndex, 1);
        tabs.splice(1, 0, poolTab);
      }
    }
    if (tabs.length > 0 && tabs[0].lazyContent) {
      const subsystem = tabs[0].lazyContent?.split('/tab/')[1].split('?')[0];
      tabs[0].lazyContent = undefined;
      tabs[0] = await CMDBUtils.getCmdbTab(subsystem, className, hw_type, request);
    }
    return tabs;
  }

  static async getCmdbTable(tab: string, className?: string, hw_type?: string, request?: Request): Promise<[ConfigurationTable, string]> {
    const takeCount = 5000;

    const itemIds: string[] = await spreadAllChunks<ObjectItem>(findChunkGenerator<ObjectItem>(
      getDataSource().getRepository(ObjectItem),
      {
        where: {
          hw_type_entity: hw_type ? undefined : {
            class: className
          },
          hw_type: hw_type,
          subsystem: tab,
        },
        select: ['item_id'],
      },
      takeCount
    )).then(items => items.map(i => i.item_id));
    if (!hw_type) {
      const classDefinition = MetricsWrapper.getClassDefinition(className as ClassKey);
      const classCmdbConfig = MetricsWrapper.getClassCmdbConfiguration(className as ClassKey);
      const uniqueConfKeys = new Set<string>();
      let label = undefined;
      if (classCmdbConfig && classCmdbConfig.subsystems && classCmdbConfig.subsystems[tab]?.autoConfiguration) {
        for (const key of classCmdbConfig.subsystems[tab].autoConfiguration) {
          uniqueConfKeys.add(key);
        }
      } else {
        for (const hw_type in classDefinition) {
          if (classDefinition[hw_type].subsystems && classDefinition[hw_type].subsystems[tab]?.configuration) {
            for (const key in classDefinition[hw_type].subsystems[tab].configuration) {
              uniqueConfKeys.add(key);
            }
            if (!label) {
              label = classDefinition[hw_type].subsystems[tab].cmdbConf?.cmdbLabel || classDefinition[hw_type].subsystems[tab].label;
            }
          }
        }
      }
      const parents = tab != "device" ? ["device"] : [];
      if (classCmdbConfig && classCmdbConfig.subsystems && classCmdbConfig.subsystems[tab]?.parentSubsystem) {
        for (const parent of classCmdbConfig.subsystems[tab].parentSubsystem) {
          if (!parents.includes(parent)) {
            parents.push(parent);
          }
        }
      }
      const table = new ConfigurationTable(itemIds, [...uniqueConfKeys], parents.length ? parents : undefined);
      if (!label) {
        label = tab.charAt(0).toUpperCase() + tab.slice(1);
      }
      table.setAcl(request);
      table.setTags();
      table.setItemLabel(label);
      table.setFilterEmpty();
      return [table, label];
    }
    const classCmdbConfig = MetricsWrapper.getClassCmdbConfiguration(className as ClassKey);
    const hwTypeDefinition = MetricsWrapper.getHwTypeDefinition(className as ClassKey, hw_type);
    const subDef = hwTypeDefinition.subsystems[tab];
    let parentSubsystems = hwTypeDefinition?.cmdbConf?.parentSubsystem ? hwTypeDefinition?.cmdbConf?.parentSubsystem : classCmdbConfig?.parentSubsystem ? classCmdbConfig?.parentSubsystem : undefined;
    parentSubsystems = subDef.cmdbConf?.parentSubsystem ? subDef.cmdbConf?.parentSubsystem : parentSubsystems;

    if (parentSubsystems && parentSubsystems?.includes(tab)) {
      parentSubsystems = undefined;
    }

    const label = subDef.cmdbConf?.cmdbLabel || subDef.label || tab;
    const table = ConfigurationTableWrapper.create(itemIds, className as ClassKey, tab, hw_type, label, parentSubsystems);
    table.setIsLinuxItems();
    table.setAcl(request);
    table.setTags();
    return [table, label];
  }

  static async getCmdbTab(tab: string, className?: string, hw_type?: string, request?: Request): Promise<Tab> {
    const [table, label] = await CMDBUtils.getCmdbTable(tab, className, hw_type, request);
    return {
      title: label,
      content: [
        await table.generate()
      ]
    };
  }
}



export class Cmdb {
  static async getTabs(request: Request, className: string, hw_type?: string): Promise<Tab[]> {
    return CMDBUtils.getCmdbTabs(className, hw_type, request);
  }

  static async getTab(request: Request, className: string, hw_type: string, tab: string): Promise<Tab> {
    return CMDBUtils.getCmdbTab(tab, className, hw_type, request);
  }

  static async getTable(request: Request, className: string, hw_type: string, tab: string): Promise<[ConfigurationTable, string]> {
    return CMDBUtils.getCmdbTable(tab, className, hw_type, request);
  }
}