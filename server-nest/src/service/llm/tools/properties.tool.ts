import { sharedProperties, ToolDefinition } from './ToolDefinition';
import { MetricsWrapper } from '@xormon/service/metrics/MetricsWrapper';

export const PropertiesTool: ToolDefinition = {
  NAME: 'properties',
  DESCRIPTION: 'Returns all properties for a given technology and subsystem. For tools calls, use keys only.',
  INPUT_SCHEMA: {
    type: 'object',
    properties: {
      technology: sharedProperties.technology,
      subsystem: sharedProperties.subsystem,
    },
    required: ['technology', 'subsystem'],
  },
  execute: async (input: { [key: string]: string | string[] }): Promise<string> => {
    const properties = await MetricsWrapper.getConfigurationFindClass(input.technology as string, input.subsystem as string);
    if (!properties) {
      return `No properties found for technology ${input.technology} and subsystem ${input.subsystem}. Please check the available subsystems by calling the "subsystems" tool.`;
    }

    let response = '';
    for (const key in properties) {
      const property = properties[key];
      response += `Label: ${property.label}, Key: ${key}\n`;
    }
    
    return response;
  },
};