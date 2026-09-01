import { EntitySchema, EntitySchemaColumnOptions } from "typeorm";

export type ColumnMetric = string | [key: string, rest: EntitySchemaColumnOptions];

export function getEntitySchema(hwType: string, subsystem: string, columns: ColumnMetric[]): EntitySchema {
  function getColumns(): Record<string, EntitySchemaColumnOptions> {
    const meticColumns: Record<string, EntitySchemaColumnOptions> = {};

    columns.forEach(clm => {
      if (typeof clm == 'string') {
        meticColumns[clm] = {
          type: 'float4',
          nullable: true,
        };

        return;
      }

      const [key, rest] = clm;
      meticColumns[key] = rest;

    });

    return meticColumns;
  }

  return new EntitySchema({
    schema: 'metrics',
    name: `metrics_${hwType}_${subsystem}`,
    columns: {
      time: {
        type: 'timestamp with time zone',
        primary: true,
        nullable: false,
      },
      item_id: {
        type: String,
        primary: true,
        nullable: false,
      },
      ...getColumns()
    }
  });
}