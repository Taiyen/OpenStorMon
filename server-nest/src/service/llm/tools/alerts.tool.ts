import { ToolDefinition } from './ToolDefinition';

export const AlertTool: ToolDefinition = {
  NAME: 'alert',
  DESCRIPTION: 'Returns the last triggered alerts including severity (info, warning, critical, minor, major)',
  INPUT_SCHEMA: {
    type: 'object',
    properties: {
      severity: {
        type: 'enum',
        enum: ['info', 'warning', 'critical', 'minor', 'major'],
        description: 'Filter alerts by severity level',
      },
      triggered: {
        type: 'boolean',
        description: 'If true, only return currently triggered alerts',
      }
    },
    required: [],
  },
  execute: async (input: { [key: string]: string | string[] }): Promise<string> => {
   return '';
  }
};
