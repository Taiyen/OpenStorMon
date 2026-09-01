import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { propertyHelpers, sharedProperties, ToolDefinition } from './ToolDefinition';
import { getDataSource } from '@xormon/config/dataSource';
import { ILike, In, FindOptionsRelations, Any } from 'typeorm';
import { TagValueItem } from '@xormon/entity/tagValueItem.entity';
import { MetricsWrapper } from '@xormon/service/metrics/MetricsWrapper';
import { getParentsData, getVendors, getWwnData } from './configuration.tool';
import { Item } from '@xormon/service/configuration/Item';
import { Request } from 'express';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import { Storage } from '@xormon/service/metrics/class/Storage';
import { URL } from '../../menu/menu/URL';

const ITEM_LIMIT: number = 500;

export const SearchTool: ToolDefinition = {
  NAME: 'search',
  DESCRIPTION: `Searches for items based on subsystem and optionally parent. If you have technology available, fill it out.`,
  INPUT_SCHEMA: {
    type: 'object',
    properties: {
      item: sharedProperties.item,
      subsystem: sharedProperties.subsystem,
      parent: sharedProperties.parent,
      technology: sharedProperties.technology,
      property: sharedProperties.property,
      os: sharedProperties.os,
      tags: sharedProperties.tags,
      limited: {
        type: 'boolean',
        description: `If true, limits the number of items to ${ITEM_LIMIT}. Default is true.`,
      },
      withProperties: {
        type: 'boolean',
        description: `If true, includes properties in the search. Default is true. If I search items for "top" tool, set this to false to speed up the search.`,
      },
      onlyId: {
        type: 'boolean',
        description: `If true, includes the item IDs in the search results. Default is false. If I search items for "top" tool, set this to true`,
      }
    },
    required: [],
  },
  execute: async (input: { [key: string]: string | string[] | boolean }, url?: string, request?: Request): Promise<string> => {
    if (input.subsystem === 'storage') {
      input.subsystem = 'device'; // 'storage' is an alias for 'device'
      input.class = 'storage';
    }

    console.log(input);

    const { items, returnMessage } = await findItems<string>({
      labels: input.item as string,
      subsystem: input.subsystem as string,
      parent: input.parent as string,
      returnObjectItem: false,
      technology: input.technology as string,
      os: input.os as string,
      withProperties: (input.withProperties as boolean) == true,
      tags: input.tags as string[],
      property: input.property as string,
      onlyId: (input.onlyId as boolean) == true,
    }, (input.limited as boolean) == true, request);

    //console.log(items, returnMessage);

    if (returnMessage) {
      return returnMessage;
    }

    if (items.length > 0) {
      return `Found items: ${items}.`;
    } else {
      return `No items found.`;
    }
  },
};

export const handleTechnology = (subsystem: string, technology: string, os?: string): { subsystems: string[], hwType?: string, _class?: string, properties: { key: string, value: string, like?: boolean }[] } => {
  let subsystems: string[] = [subsystem];
  let hwType: string = undefined;
  let _class: string = undefined;
  let properties: { key: string, value: string, like?: boolean }[] = [];

  if (['aix', 'vios', 'lpar', 'ibmi', 'power'].includes(technology) || ['aix', 'vios', 'ibmi'].includes(subsystem)) {
    if (technology == 'vios' || os == 'vios' || subsystem == 'vios') {
      properties.push({ key: 'PartitionType', value: 'Virtual IO Server' });
    } else if (technology == 'ibmi' || os == 'ibmi' || subsystem == 'ibmi') {
      properties.push({ key: 'PartitionType', value: 'OS400' });
    } else if (os == 'linux') {
      properties.push({ key: 'ReferenceCode', value: 'Linux', like: true });
    }
    technology = 'power';
  }

  _class = ['pool', 'volume', 'device'].includes(subsystem) 
    ? 'storage' 
    : ['vm', 'ec2', 'server'].includes(subsystem)
      ? 'virtualization'
      : undefined;

  if (subsystem === 'storage') {
    subsystem = 'device';
    _class = 'storage';
  } else if (subsystem === 'switch') {
    subsystems = ['device'];
    if (['san', 'lan', 'SAN', 'LAN'].includes(technology)) {
      _class = technology.toLowerCase();
    }
  } else if (subsystem === 'port') {
    subsystems = ['sanport', 'physical'];
  } else if (['lpar', 'LPAR'].includes(subsystem)) {
    subsystems = ['vm'];
    hwType = 'power';
  } else if (['host', 'server', 'node'].includes(subsystem) && !technology) {
    subsystems = ['host', 'server', 'node', 'esxi'];
  }

  if (technology) {
    if (['storage', 'san', 'lan', 'backup', 'virtualization'].includes(technology)) {
      _class = technology;
    } else {
      hwType = technology;
    }
  }

  return { subsystems, hwType, _class, properties };
}

export const findItems = async <T = string | ObjectItem[]>(props: {subsystem: string; parent?: string; returnObjectItem?: boolean; technology?: string; labels?: string, os?: string, withProperties?: boolean, tags?: string[], property?: string, onlyId?: boolean}, limited: boolean = true, request: Request): Promise<{items: T, returnMessage?: string}> => {

  if (props.technology?.includes(", ") || props.subsystem?.includes(", ")) {
    return { items: [] as T, returnMessage: "Multiple values for technology or subsystem are not supported." }
  }

  let { subsystems, hwType, _class, properties } = handleTechnology(props.subsystem, props.technology, props.os);
  
  //console.log("Searching items with", { subsystems, hwType, _class, properties });

  let relations:FindOptionsRelations<ObjectItem> = {};
  if (props.parent) {
    relations.parents = {
      _parent: true
    };
  }
  if (_class) {
    relations.hw_type_entity = true;
  }

  if (properties || props.withProperties) {
    relations.properties = true;
  }
  
  //console.log(hwType, subsystems, _class, props.parent, properties)
  
  let items = (
    await getDataSource()
      .getRepository(ObjectItem)
      .find({
        relations: Object.keys(relations).length > 0 
          ? relations 
          : undefined,
        where: {
          label: props.labels
            ? props.labels.includes(",")
              ? Any(props.labels.split(",").map(l => l.trim()).filter(l => l.length > 0))
              : ILike(`%${props.labels}%`)
            : undefined,

          // label: props.labels 
          //   //? props.labels.includes(",")
          //     ? Any(props.labels.split(",").map(l => l.trim()).filter(l => l.length > 0)) 
          //     //: ILike(`%${props.labels}%`)
          //   : undefined,
          hw_type: hwType,
          subsystem: subsystems.length > 0  && subsystems[0] !== undefined ? In(subsystems) : undefined,
          parents: props.parent ? {
            _parent: {
              //label: ILike(`%${props.parent}%`),  
              label: props.parent,
            }
          } : undefined,
          hw_type_entity: _class
            ? {
                class: _class,
              }
            : undefined,
          properties: properties.length > 0 || props.property ? {
            property_name: Any(properties.map(p => p.key).concat(props.property ? [props.property] : [])),
          } : undefined
        },
      })
  );

  // if I find the exact label return only 1 item
  if (items.length > 1 && props.labels && !props.labels.includes(",")) {
    if (items.filter(i => i.label.toLowerCase() === props.labels.toLowerCase()).length === 1) {
      items = [
        items.find(i => i.label.toLowerCase() === props.labels.toLowerCase())
      ];
    }
  }

  // filter items without URL
  const withoutURL = URL.withoutUrl;
  items = items.filter(i => {
    return !(withoutURL[i.hw_type]?.[i.subsystem] || withoutURL[i.hw_type_entity?.class]?.[i.subsystem])
  })

  items = await ACLCheck.filterObjectItemsWithRequest(request, items);

  if (properties) {
    items = items.filter(item => properties.every(prop => item.properties.find(p => p.property_name === prop.key && (p.property_value === prop.value || (prop.like && p.property_value.includes(prop.value))))));
  }

  if (props.tags) {
    const tags = await getDataSource().getRepository(TagValueItem).find({
      relations: {
        tagValue: {
          tagLabel: true
        }
      }, where: [{
        item_id: Any(items.map(i => i.item_id)),
        tagValue: {
          value: Any(props.tags)
        }
      }, {
         item_id: Any(items.map(i => i.item_id)),
         tagValue: {
            tagLabel: {
              include_self: true,
              label: Any(props.tags)
            }
         }
      }]
    })

    items = items.filter(i => tags.find(t => t.item_id === i.item_id));
  }

  if (props.onlyId) {
    return { items: "IDs: " + items.map(i => i.item_id).join(", ") as T };
  }

  //console.log("-------\n",items.length,"-------\n");

  let configurations = items.length >= 1 && !props.returnObjectItem
    ? await Item.getConfigurations(items.map(i => i.item_id))
    : undefined

  // sorry, but no one has implemented conf for storage devices yet
  if (_class == 'storage') {
    configurations = { ...configurations, ...Storage.configurations};
  }

  // const configurations = items.length >= 1 && !props.returnObjectItem 
  //   ? await MetricsWrapper.getConfigurationFindClass(items[0].hw_type, items[0].subsystem)
  //   : undefined

  //console.log(configurations);

  if (props.returnObjectItem) {
    return { items: items as T };
  }

  if (props.withProperties) {

    if (limited && items.length > ITEM_LIMIT) {
      return { items: [] as T, returnMessage: `Too many items found. Maximum allowed: ${ITEM_LIMIT}` };
    }

    const wwnData = await getWwnData(items.map(i => i.item_id));

    const vendors = subsystems.includes('device')
      ? await getVendors(items)
      : {};

    const parents = await getParentsData(items.map(i => i.item_id));

    items.forEach(i => {
      i.properties = i.properties.filter(p => configurations?.[p.property_name] !== undefined)
      if (wwnData[i.item_id]) {
        i.properties.push({
          item_id: i.item_id,
          property_name: 'wwn',
          property_value: wwnData[i.item_id],
        } as any);
      }
      if (vendors[i.item_id]) {
        i.properties.push({
          item_id: i.item_id,
          property_name: 'Vendor',
          property_value: vendors[i.item_id],
        } as any);
      }
      if (parents[i.item_id]) {
        i.properties.push({
          item_id: i.item_id,
          property_name: 'Parents',
          property_value: parents[i.item_id],
        } as any);
      }
    });

    // let csv = "Label;";
    // csv += Object.values(configurations).map(c => c.label).join(";") + "\n";
    // items.forEach(i => {
    //   let line = `${i.label};`;
    //   for (const key in configurations) {
    //     const prop = i.properties.find(p => p.property_name === key);
    //     line += prop ? prop.property_value : '';
    //     line += ";";
    //   }
    //   csv += line + "\n";
    // })

    // let json: {} = {};

    // items.forEach(i => {
    //   json[i.label] = {};
    //   for (const key in configurations) {
    //     const prop = i.properties.find(p => p.property_name === key);
    //     json[i.label][configurations[key].label] = prop ? prop.property_value : '';
    //   }
    // })

    // let response = "";

    // items.forEach(i => {
    //   const item = {};
    //   for (const key in configurations) {
    //     const prop = i.properties.find(p => p.property_name === key);
    //     item[configurations[key].label] = prop ? prop.property_value : '';
    //   }
    //   response += `[${i.label}]: ${JSON.stringify(item)}\n`;
    // })

    //console.log(json);

    //console.log(csv);

    return {
      items: items.map(i => `Item: ${i.label} (subsystem: ${i.subsystem}, ${i.properties.map(p => `${configurations?.[p.property_name] ? configurations[p.property_name].label : p.property_name}: ${p.property_value}${configurations?.[p.property_name]?.shortcut ? ` [${configurations[p.property_name].shortcut}]` : ``}`).join(', ')})`).join('\n') as T
      //items: "Items:\n" + csv as T
      //items: `All items: ${items.map(i => i.label).join(', ') as T}\nItems with configuration data: ${response}` as T
    };
  }

  return {
    items: items.map(i => `${i.label}`).join(', ') as T
  };

  //return { items: props.returnObjectItem ? items as T : items.map(i => props.withProperties ? `${i.label} (${i.properties.map(p => `${configurations?.[p.property_name] ? configurations[p.property_name].label : p.property_name}: ${p.property_value}`).join(', ')})` : i.label).join('\n') as T };
};

