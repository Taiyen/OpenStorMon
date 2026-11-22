import type { PublicPropertyDTO } from '../architecture/architecture.public.dto';
import type { IConfiguration } from '@xormon/service/metrics/Classes';

/** Legacy `{property_name, label}` shape; with `typed` adds dictionary type/unit/defaultPrefix, null where the dictionary is silent. */
export function toPublicPropertyList(definitions: IConfiguration, typed: boolean): PublicPropertyDTO[] {
  const rows: PublicPropertyDTO[] = [];
  for (const propertyKey of Object.keys(definitions || {})) {
    const definition = definitions[propertyKey];
    const row: PublicPropertyDTO = {
      property_name: propertyKey,
      label: definition && definition.label ? definition.label : propertyKey,
    };
    if (typed) {
      row.type = definition?.type ?? null;
      row.unit = definition?.unit ?? null;
      row.defaultPrefix = definition?.defaultPrefix ?? null;
    }
    rows.push(row);
  }
  return rows;
}

/** `?typed=true` (also `1`) switches a list door to the typed rows. */
export function isTypedFlag(value: unknown): boolean {
  return value === true || value === 'true' || value === '1' || value === 1;
}
