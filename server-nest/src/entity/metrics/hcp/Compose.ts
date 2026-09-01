import { createSchema, defaultStorageDefinition, CustomColumnOptions } from '../CustomSchema';

export function getEntitySchema(hwType: string, subsystem: string, columns: Record<string, CustomColumnOptions>): ReturnType<typeof createSchema> {
  return createSchema({
    schema: 'metrics',
    name: `metrics_${hwType}_${subsystem}`,
    override: defaultStorageDefinition,
    columns,
  });
}
