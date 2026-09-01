import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { sharedProperties, ToolDefinition } from './ToolDefinition';
import { ILastMetricItem, IMetricItem, MetricsWrapper } from '@xormon/service/metrics/MetricsWrapper';
import { LastValueInterval, PerformanceBuilder } from '@xormon/service/metrics/PerformanceBuilder';
import { findItems } from './configuration.tool';
import { IMetric } from '../../../common/architecture.dto';
import { getDataSource } from '@xormon/config/dataSource';
import { Any } from 'typeorm';
import { handleInterval } from './top.tool';
import { ExporterValuesEnum } from '@xormon/common/constants/exporter.constants';

export const PerformanceTool: ToolDefinition = {
  NAME: 'performance',
  DESCRIPTION: 'Find out performance information about the device',
  INPUT_SCHEMA: {
    type: 'object',
    properties: {
      items: {
        type: 'array',
        items: {
          type: 'string',
        },
        description:
          'The ids of the items you want to include in the TOP calculation. If you only have a subsystem and a technology, you must call the "search" tool first with parameter "onlyId" to true, "limited" to false and "withProperties" to false.',
      },
      metric: {
        type: 'string',
        description:
          'The name of the metric for which you want to calculate the TOP. You can get the available metrics via the tool calls "metrics"',
      },
      startTime: sharedProperties.startTime,
      endTime: sharedProperties.endTime,
      interval: sharedProperties.interval,
      aggregation: {
        type: 'string',
        description: `aggregation function to apply (e.g., avg, max, last)`,
      },
    },
    required: ['items', 'metric'],
  },
  execute: async (input: { [key: string]: string | string[] }): Promise<string> => {
    const items = await getDataSource()
      .getRepository(ObjectItem)
      .find({
        where: {
          item_id: Any(input.items as string[]),
        },
      });
    if (items.length === 0) {
      return `No items found.`;
    }

    let itemMap: { [key: string]: ObjectItem } = {};
    for (const item of items) {
      itemMap[item.item_id] = item;
    }

    const metrics = (await MetricsWrapper.getMetrics(items[0].hw_type, items[0].subsystem)).filter((m) => !m.metric.endsWith('_max'));
    let metricsMap: { [key: string]: IMetric } = {};
    for (const metric of metrics) {
      metricsMap[metric.metric] = metric;
    }

    let data: ILastMetricItem = {};
    if (input.interval || input.startTime || input.endTime) {
      const [startTime, endTime, error] = handleInterval(input.interval as string, input.startTime as string, input.endTime as string);
      if (error) {
        return `Error: ${error}`;
      }
      const perfBuilder = new PerformanceBuilder(
        [input.metric as string],
        items.map((i) => i.item_id)
      );

      let agData: IMetricItem = {};
      if (input.aggregation && ['avg', 'max'].includes(input.aggregation as string)) {
        agData = (
          await perfBuilder.aggregates(startTime.getTime() / 1000, endTime.getTime() / 1000, [
            ExporterValuesEnum[input.aggregation as string],
          ])
        ).transormAggregateToSingleType(ExporterValuesEnum[(input.aggregation as string) ?? 'avg']) as IMetricItem;
      } else {
        agData = (await perfBuilder.getLastValuesForTimeRange(startTime.getTime() / 1000, endTime.getTime() / 1000)) as IMetricItem;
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
      const perfBuilder = new PerformanceBuilder(
        [input.metric as string],
        items.map((i) => i.item_id)
      );
      data = await perfBuilder.getLastValues(LastValueInterval.LAST_HOUR);
    }

    let response = `Performance data: \n`;

    for (const itemId in data) {
      if (data[itemId][input.metric as string] !== undefined) {
        response += `${itemMap[itemId]?.label || itemId}: ${data[itemId][input.metric as string]} ${metricsMap[input.metric as string]?.shortcut ? `[${metricsMap[input.metric as string]?.shortcut}]` : ''}\n`
      }
    }

    response += 'If necessary, convert units from bytes, convert number to 2 decimal places.';

    //console.log(response);

    return response;
  },
};

export const getMetricsMap = async (subsystem: string, hwType: string): Promise<{ [metric: string]: IMetric }> => {
  const metrics = await MetricsWrapper.getMetrics(hwType, subsystem);
  let metricsMap: { [key: string]: IMetric } = {};
  for (const metric of metrics) {
    metricsMap[metric.metric] = metric;
  }
  return metricsMap;
};
