import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { sharedProperties, ToolDefinition } from './ToolDefinition';
import { getDataSource } from '@xormon/config/dataSource';
import { Any, In } from 'typeorm';
import { findItems } from './configuration.tool';
import { HealthStatus } from '@xormon/entity/healthStatus.entity';

export const HealthStatusTool: ToolDefinition = {
  NAME: 'healthStatus',
  DESCRIPTION: 'Returns the health status of selected items',
  INPUT_SCHEMA: {
    type: 'object',
    properties: {
      items: {
        type: "array",
        items: {
          type: "string"
        },
        description: 'The ids of the items you want to include in the TOP calculation. If you only have a subsystem and a technology, you must call the "search" tool first with parameter "onlyId" to true, "limited" to false and "withProperties" to false.',
      },
    },
    required: [],
  },
  execute: async (input: { [key: string]: string | string[] }): Promise<string> => {
    if (input.items && (input.items as string[]).length > 0) {
      const items = await getDataSource().getRepository(ObjectItem).find({
        where: {
          item_id: Any(input.items as string[])
        }
      });
      if (items.length === 0) {
        return `No items found for subsystem ${input.subsystem}.`;
      }


      if (items.length > 0) {
        return await getHealthStatus(items);
      } else {
        return `Items ${input.items.toString()} not found`;
      }
    } else {
      return await getHealthStatus();
    }
  },
};

export const getHealthStatus = async (items?: ObjectItem[]): Promise<string> => {
  const rows = items ? await getDataSource().getRepository(HealthStatus).findBy({
    item_id: In(items.map(i => i.item_id)),
  }) : await getDataSource().getRepository(HealthStatus).find();

  if (rows.length === 0) {
    return `No health status found for items ${items.map(i => i.label).join(",")}.`;
  }

  if (!items) {
    items = await getDataSource().getRepository(ObjectItem).findBy({
      item_id: In(rows.map(r => r.item_id))
    })
  }

  let itemsMap: { [key: string]: ObjectItem } = {};
  for (const item of items) {
    itemsMap[item.item_id] = item;
  }

  let response = 'Health Status:\n';
  for (const hs of rows) {
    if (!itemsMap[hs.item_id]) {
      continue;
    }
    response += `Item: ${itemsMap[hs.item_id].label}, Status Type: ${hs.type}, Status: ${hs.status}, Reason: ${hs.data}, Timestamp: ${hs.updatedAt.toISOString()}\n`;
  }

  return response;
};
