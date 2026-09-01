import { sharedProperties, ToolDefinition } from './ToolDefinition';
import { getDataSource } from '@xormon/config/dataSource';
import { ILike } from 'typeorm';
import { Subsystem } from '@xormon/entity/subsystem.entity';
import { URL } from '../../menu/menu/URL';
import { MetricsWrapper } from '@xormon/service/metrics/MetricsWrapper';

export const MetricsTool: ToolDefinition = {
  NAME: 'metrics',
  DESCRIPTION: 'Returns all available metrics by the given technology and subsystem.',
  INPUT_SCHEMA: {
    type: 'object',
    properties: {
      technology: sharedProperties.technology,
      subsystem: sharedProperties.subsystem,
    },
    required: ['technology', 'subsystem'],
  },
  execute: async (input: { [key: string]: string | string[] }): Promise<string> => {
    const metrics = await MetricsWrapper.getMetrics(input.technology as string, input.subsystem as string);

    return metrics && metrics.length 
      ? metrics.map(m => `Label: ${m.label}, Key: ${m.metric}`).join('\n')
      : 'No metrics found for the given technology and subsystem.';
  },
};