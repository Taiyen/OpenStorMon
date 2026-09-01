import { getClassDefinitions } from '@xormon/service/metrics/Definitions';
import { Request } from 'express';
interface SchemaProperty {
  type: string;
  description?: string;
  enum?: string[];
  lazyDescription?: () => Promise<string>;
  items?: {
    type: string;
  },
  properties?: { [property: string]: SchemaProperty };
  required?: string[];
}

export interface InputSchema {
  type: string;
  properties: { [key: string]: SchemaProperty; };
  required?: string[];
}

export interface ToolDefinition {
  readonly NAME: string;
  readonly DESCRIPTION: string;
  readonly INPUT_SCHEMA: InputSchema;
  execute(input: { [key: string]: string }, url?: string, request?: Request): Promise<string>;
}

export const propertyHelpers: {[property: string]: string} = {
  subsystem: 'You can find the available subsystems by calling the "subsystems" tool function.',
  technology: 'You can find the available technologies by calling the "technologies" tool function.',
  metrics: 'You can find the available metrics by calling the "metrics" tool function with the appropriate technology and subsystem.',
}

export const sharedProperties:{[property: string]: SchemaProperty} = {
  item: {
    type: 'string',
    description: 'The name of the item, which is one word, can also be an IP address. If only one item is identified',
  },
  items: {
    type: "array",
    items: {
      type: "string"
    },
    description: 'The name of the items, which is one word, can also be an IP addresses.',
  },
  subsystem: {
    type: 'string',
    //description: `The subsystem of the item, allowed subsystems: ${ALLOWED_SUBSYSTEMS.join(', ')}. If the specified subsystem does not match, offer similar available subsystems`,
    description: `The subsystem of the item. First call the "subsystems" tools function to find out the enabled subsystems and use "key". If the specified subsystem does not match, offer similar available subsystems`,
  },
  property: {
    type: 'string',
    //description: `The subsystem of the item, allowed subsystems: ${ALLOWED_SUBSYSTEMS.join(', ')}. If the specified subsystem does not match, offer similar available subsystems`,
    description: `The configuration property. First call the "properties" tools function to find out the available properties. Insert only key without value. If the specified property does not match, offer similar available properties. `,
  },
  startTime: {
    type: 'string',
    description: `The start time for the performance data query. Convert time to ISO format.`,
  },
  endTime: {
    type: 'string',
    description: `The end time for the performance data query. Convert time to ISO format.`,
  },
  interval: {
    type: 'string',
    description: `The interval for the performance data query. Eg: last day, last week, last month, last year`,
  },
  technology: {
    type: 'string',
    description: `The technology, class or vendor of the subsystem or item. First call the "technologies" tools function to find out the available technologies and use "key".`,
    //description: `The technology, class or vendor of the subsystem or item. Allowed technologies (use key): ${TECHNOLOGIES().filter(t => t !== 'linux').join(', ')}.`,
  },
  os: {
    type: 'string',
    description: `The operating system of the subsystem or item. Allowed operating systems: linux, windows, aix, ibmi.`,
  },
  parent: {
    type: 'string',
    description: `label of parent of given items, can also be an IP address. Most often used when I'm looking for something "under" something and it's not technology.`,
  },
  tags: {
    type: "array",
    items: {
      type: "string"
    },
    description: `Tags associated with the item. Only if the word tag is directly mentioned in the text.`,
  },
}
