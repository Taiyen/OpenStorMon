import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { sharedProperties, ToolDefinition } from './ToolDefinition';
import { getDataSource } from '@xormon/config/dataSource';
import { ItemProperty } from '@xormon/entity/itemProperty.entity';
import { Any, FindOptionsWhere, ILike, In } from 'typeorm';
import { MetricsWrapper } from '@xormon/service/metrics/MetricsWrapper';
import { LastValueInterval, PerformanceBuilder } from '@xormon/service/metrics/PerformanceBuilder';
import { ClassKey } from '@xormon/common/constants/class.constants';
import { StorageMapping } from '@xormon/entity/storageMapping.entity';
import { handleTechnology } from './search.tool';
import { HostCfg } from '@xormon/entity/hostcfg.entity';
import { vendorsStorage } from '@xormon/common/constants/vendors.constants';
import { Request } from 'express';
import { URL } from '../../menu/menu/URL';
import { ItemRelation } from '@xormon/entity/itemRelation.entity';

export const ConfigurationTool: ToolDefinition = {
  NAME: 'configuration',
  DESCRIPTION: 'Find out configuration information about the item',
  INPUT_SCHEMA: {
    type: 'object',
    properties: {
      //item: sharedProperties.item,
      items: {
        type: "array",
        items: {
          type: "string"
        },
        description: 'The ids of the items. If you only have a subsystem and a technology, you must call the "search" tool first with parameter "onlyId" to true, "limited" to false and "withProperties" to false.',
      },
      property: sharedProperties.property,
      technology: sharedProperties.technology,
      subsystem: sharedProperties.subsystem,
    },
    required: ['items'],
  },
  execute: async (input: { [key: string]: string | string[] }, url: string, request: Request): Promise<string> => {
    const items = await getDataSource().getRepository(ObjectItem).find({
      where: {
        item_id: Any(input.items as string[])
      }
    });
    if (items.length === 0) {
      return `No items found for subsystem ${input.subsystem}.`;
    }

    const foundSubsystems = new Set(items.map(i => i.subsystem));
    if (foundSubsystems.size > 1) {
      return `Found items with different subsystems: ${Array.from(foundSubsystems).join(', ')}. Please specify the subsystem.`;
    }

    const properties = await findAllProperties(items.map(i => i.item_id));
    const wwnData = await getWwnData(items.map(i => i.item_id));

    if (properties.length === 0 && Object.keys(wwnData).length === 0) {
      return `Items ${input.items.toString()} have no properties.`;
    }

    const configurations = items[0].hw_type_entity?.class && ['storage', 'san', 'lan'].includes(items[0].hw_type_entity.class)
      ? await MetricsWrapper.getClassConfigurations(items[0].hw_type_entity.class as ClassKey)
      : await MetricsWrapper.getConfigurationFindClass(items[0].hw_type, items[0].subsystem);

    const vendors = items[0].subsystem === 'device'
      ? await getVendors(items)
      : {};
    
    let response = `Configuration data: \n`;
    for (const item of items) {
      let values = '';
      for (const property of properties.filter(p => p.item_id === item.item_id)) {
        if (configurations[property.property_name]) {
          values += `${configurations[property.property_name].label}: ${property.property_value}${configurations[property.property_name].shortcut ? ` [${configurations[property.property_name].shortcut}]` : ''},`;
        }
      }

      if (['device', 'pool', 'volume'].includes(item.subsystem)) {
        const capacityData = await getCapacityData(item.item_id);
        if (capacityData.total) {
          values += `Capacity: ${capacityData.used ? `${capacityData.used} bytes used, ` : ''}${capacityData.free ? `${capacityData.free} bytes free, ` : ''}${capacityData.total} bytes total.`;
        }
      }

      if (wwnData[item.item_id]) {
        values += `WWN: ${wwnData[item.item_id]}`;
      }

      if (vendors[item.item_id]) {
        values += `Vendor: ${vendors[item.item_id]}`;
      }

      response += `[${item.label}]: ${values}`;
    }
    return response + "\n Convert units from bytes.";
  },
};

export const findItems = async (items: string[], subsystem?: string): Promise<ObjectItem[]> => {
  return isIpAddress(items[0])
    ? await findItemByIp(items)
    : await findItemsByLabel(items as string[], subsystem as string);
}

export const findItemByIp = async (ip: string | string[]): Promise<ObjectItem[]> => {
  return await getDataSource()
    .getRepository(ObjectItem)
    .find({
      relations: {
        properties: true,
        hw_type_entity: true,
      },
      where: {
        properties: {
          property_name: In(['ip_address', 'host_name', 'ip']),
          property_value: Array.isArray(ip) ? In(ip) : ip,
        },
      },
    });
};

export const getCapacityData = async (itemId: string): Promise<{ used: number; total: number, free: number }> => {
  const perfBuilder = new PerformanceBuilder(['capacity_used', 'capacity_free', 'capacity_total'], [itemId]);
  const data = await perfBuilder.getLastValues(LastValueInterval.LAST_HOUR);
  return {
    used: data[itemId]?.capacity_used || null,
    total: data[itemId]?.capacity_total || null,
    free: data[itemId]?.capacity_free || null,
  }
}

export const getWwnData = async (itemIds: string[]): Promise<{[itemId: string]: string}> => {
  const wwns = await getDataSource().getRepository(StorageMapping).findBy({
    item_id: In(itemIds),
  });
  let wwnMap: {[itemId: string]: string} = {};
  for (const wwn of wwns.filter(w => !w.target)) {
    wwnMap[wwn.item_id] = wwn.wwn;
  }
  return wwnMap;
}

export const getParentsData = async (itemIds: string[]): Promise<{[itemId: string]: string}> => {
  let relations = await getDataSource().getRepository(ItemRelation).find({
    relations: {
      _parent: true
    },
    where: {
      child: In(itemIds)
    }
  })

  const withoutURL = URL.withoutUrl;
  relations = relations.filter(r => {
    return r._parent && !(withoutURL[r._parent.hw_type]?.[r._parent.subsystem] || withoutURL[r._parent.hw_type_entity?.class]?.[r._parent.subsystem])
  })

  let parentsMap: {[itemId: string]: string} = {};
  for (const relation of relations) {
    if (parentsMap[relation.child]) {
      parentsMap[relation.child] += `, ${relation._parent.label} (${relation._parent.subsystem})`;
    } else {
      parentsMap[relation.child] = `${relation._parent.label} (${relation._parent.subsystem})`;
    }
  }

  return parentsMap;
}

//export const getMappingData = async (itemIds: string[]): Promise<{[itemId: string]: string}> => {
//}

export const getVendors = async (items: ObjectItem[]): Promise<{[itemId: string]: string}> => {
  const hostcfgs = await getDataSource().getRepository(HostCfg).findBy({
    hostcfg_id: Any(items.map(i => i.item_id)),
  });

  let vendorsMap: {[itemId: string]: string} = {};
  for (const hostcfg of hostcfgs) {
    const vendorKey = hostcfg.data?.['device'];
    const vendorDefinitionKey = Object.keys(vendorsStorage).find(v => vendorKey.includes(v));
    const deviceKey = vendorsStorage[vendorDefinitionKey]?.devices?.[vendorKey.replace(`${vendorDefinitionKey}__`, "")];
    if (deviceKey) {
      vendorsMap[hostcfg.hostcfg_id] = `${vendorsStorage[vendorDefinitionKey].label} ${deviceKey.label}`;
    }
  }

  return vendorsMap;
}

export const findItemByLabel = async (label: string, subsystem?: string): Promise<ObjectItem[]> => {
    //console.log(`Searching for item with label: ${label}`);
    return await getDataSource()
      .getRepository(ObjectItem)
      .findBy({
        label: ILike(`%${label}%`),
        subsystem: subsystem ? subsystem : undefined, // add some logic for exclude subsystems
      });
}

export const findItemsByLabel = async (labels: string[], subsystem?: string): Promise<ObjectItem[]> => {
    //console.log(`Searching for items with label: ${labels.join(', ')}`);
    
    let { subsystems, hwType, _class } = subsystem 
      ? handleTechnology(subsystem, undefined)
      : { subsystems: undefined, hwType: undefined, _class: undefined };
  
    let findOptions: FindOptionsWhere<ObjectItem>[] = [];
    for (const label of labels) {
      findOptions.push({
        hw_type: hwType,
        label: !['all', '*'].includes(label)
          ? ILike(`%${label}%`)
          : undefined,
        subsystem: subsystems?.length > 0 ? In(subsystems) : undefined, // add some logic for exclude subsystems
      });
    }
    
    return await getDataSource()
      .getRepository(ObjectItem)
      .find({
        relations: {
          hw_type_entity: true
        },
        where: findOptions
      });
}

const findAllProperties = async (itemIds: string[]): Promise<ItemProperty[]> => {
  return await getDataSource()
    .getRepository(ItemProperty)
    .find({
      where: {
        item_id: In(itemIds)
      },
    });
};

export const isIpAddress = (ip: string): boolean => {
  const regexExp = /^(([0-9]|[1-9][0-9]|1[0-9]{2}|2[0-4][0-9]|25[0-5])\.){3}([0-9]|[1-9][0-9]|1[0-9]{2}|2[0-4][0-9]|25[0-5])$/gi;
  return regexExp.test(ip);
};
