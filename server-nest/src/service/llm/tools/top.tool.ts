import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { sharedProperties, ToolDefinition } from './ToolDefinition';
import { Item } from '../../configuration/Item';
import { IMetric } from '../../../common/architecture.dto';
import { LastValueInterval, PerformanceBuilder } from '../../metrics/PerformanceBuilder';
import { ILastMetricItem, IMetricItem } from '@xormon/service/metrics/MetricsWrapper';
import { ExporterValuesEnum } from '@xormon/common/constants/exporter.constants';
import { findItems } from './search.tool';
import { getDataSource } from '@xormon/config/dataSource';
import { Any } from 'typeorm';

export const TopTool: ToolDefinition = {
  NAME: 'top',
  DESCRIPTION: 'Find TOP items based on subsystem. Metric is optional.',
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
      metric: {
        type: 'string',
        description: 'The name of the metric for which you want to calculate the TOP. You can get the available metrics via the tool calls "metrics"',
      },
      number: {
        type: 'number',
        description: `number of items to return`,
      },
      aggregation: {
        type: 'string',
        description: `aggregation function to apply (e.g., avg, max, last)`,
      },
      startTime: sharedProperties.startTime,
      endTime: sharedProperties.endTime,
      interval: sharedProperties.interval,
    },
    required: ['items', 'metric', 'number'],
  },
  execute: async (input: { [key: string]: string | string[] | number}): Promise<string> => {
    const items = await getDataSource().getRepository(ObjectItem).find({
      where: {
        item_id: Any(input.items as string[])
      }
    });
    if (items.length === 0) {
      return `No items found for subsystem ${input.subsystem}.`;
    }
    let itemMap: { [key: string]: ObjectItem } = {};
    for (const item of items) {
      itemMap[item.item_id] = item;
    }

    const allMetrics = (await Item.getMetrics(items.map(i => i.item_id))).filter(m => !m.metric.endsWith("_max"));
    if (allMetrics.length === 0) {
      return `No metrics found for subsystem ${input.subsystem}.`;
    }

    let metricsMap: { [key: string]: IMetric } = {};
    for (const metric of allMetrics) {
      metricsMap[metric.metric] = metric;
    }

    const metric = allMetrics.find(m => m.metric === input.metric);
    if (!metric) {
      return `Metric ${input.metric} not found.`;
    }

    let data: ILastMetricItem = {};
    if (input.interval || input.startTime || input.endTime) {
      const [startTime, endTime, error] = handleInterval(input.interval as string, input.startTime as string, input.endTime as string);
      if (error) {
        return `Error: ${error}`;
      }
      const perfBuilder = new PerformanceBuilder([metric.metric], items.map(i => i.item_id));

      let agData: IMetricItem = {};
      if (input.aggregation && ['avg', 'max'].includes(input.aggregation as string)) {
        agData = (await perfBuilder.aggregates(startTime.getTime() / 1000, endTime.getTime() / 1000, [ExporterValuesEnum[input.aggregation as string]]))
          .transormAggregateToSingleType(ExporterValuesEnum[input.aggregation as string]);
      } else {
        agData = await perfBuilder.getLastValuesForTimeRange(startTime.getTime() / 1000, endTime.getTime() / 1000) as IMetricItem;
      }

      // to ILastMetricItem conversion
      for (const itemId in agData) {
        for (const metric in agData[itemId]) {
          for (const int in agData[itemId][metric]) {
            if (!data[itemId]) {
              data[itemId] = {};
            }
            data[itemId][metric] = agData[itemId][metric][int]; 
          }
        }
      }
    } else {
      const perfBuilder = new PerformanceBuilder([metric.metric], items.map(i => i.item_id));
      data = await perfBuilder.getLastValues(LastValueInterval.LAST_HOUR);
    }

    if (Object.keys(data).length === 0) {
      return `No performance data found for subsystem ${input.subsystem}.`;
    }


    let sortedData: {[itemId: string]: number} = {};
    for (const itemId in data) {
      if (data[itemId][metric.metric] !== undefined) {
        sortedData[itemId] = data[itemId][metric.metric] as number;
      }
    }
    sortedData = Object.fromEntries(
      Object.entries(sortedData).sort(([, a], [, b]) => b - a)
    );

    let i = 1;
    let response = `TOP ${input.number} items for metric ${metric.label} ${metric.shortcut ? `[${metric.shortcut}]` : ''}:\n`;
    for (const itemId in sortedData) {
      if (i > (input.number as number)) {
        break;
      }

      response += ` ${i}. ${itemMap[itemId].label}: ${sortedData[itemId]}\n`;
      i++;
    }
    
    return response + "\nShow with values and unit. Max 2 decimal places. Convert units from bytes & bytes per second & B/s.";
  }
};

export const handleInterval = (interval: string, startTime: string, endTime: string): [Date, Date, string?] => {
  if (interval) {
    const now = new Date();
    const split = interval.split(' ');
    let int = split[2] ?? split[1];
    let value = 1;
    if (split[0] !== 'last') {
      value = parseInt(split[0]);
    } else if (split[2] !== undefined) {
      value = parseInt(split[1]);
    }

    switch (int) {
      case 'day':
      case 'days':
        return [new Date(now.getTime() - value * 24 * 60 * 60 * 1000), now];
      case 'weeks':
      case 'week':
        return [new Date(now.getTime() - value * 7 * 24 * 60 * 60 * 1000), now];
      case 'month':
      case 'months':
        return [new Date(now.getFullYear(), now.getMonth() - value, now.getDate()), now];
      case 'year':
      case 'years':
        return [new Date(now.getFullYear() - value, now.getMonth(), now.getDate()), now];
      default:
        return [undefined, undefined, `Unknown interval: ${interval}`];
    }
  } else if (startTime && endTime) {
    return [new Date(startTime), new Date(endTime)];
  }
}