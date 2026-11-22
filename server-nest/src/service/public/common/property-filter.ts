import { HttpStatus, Injectable } from '@nestjs/common';
import { In } from 'typeorm';
import type { Item } from '@dto/architecture.dto';
import type { IConfiguration } from '@xormon/service/metrics/Classes';
import { getDataSource } from '../../../config/dataSource';
import { ItemProperty } from '../../../entity/itemProperty.entity';
import { XormonException } from '../../../exception/xormon.exception';
import {
  isNumericText,
  matchesCondition,
  PROPERTY_CONDITION_OPERATORS,
  PropertyCoerceError,
  PropertyCondition,
} from '../../../common/util/PropertyCoerce';
import { MetricsWrapper } from '../../metrics/MetricsWrapper';
import { resolveKindKey, resolvePropertyKey, unknownPropertyError } from './property-key';

type PropertyValues = { [itemId: string]: { [key: string]: string } };
type Definitions = { [kind: string]: IConfiguration };
/** Asked condition key → stored property name. */
type ResolvedKeys = { [conditionKey: string]: string };
/** Per kind (hw_type/subsystem): asked key → the name that kind keeps it under. */
type ResolvedByKind = { [kind: string]: ResolvedKeys };

const COERCE_ERROR = 'Property filter cannot be coerced';
const MEASURE_AXIS_HINT =
  "conditions on axis 'measure' belong to POST exporter/timeseries/aggregate (metricFilter); this door filters properties only";

export type PropertyFilterResult = {
  items: Item[];
  definitions: Definitions;
  values: PropertyValues;
  /** The first kind's names, as a single-kind set has always read them. */
  resolved_keys: ResolvedKeys;
  resolved_by_kind: ResolvedByKind;
};

type Loaded = {
  definitions: Definitions;
  values: PropertyValues;
  resolved: ResolvedKeys;
  byKind: ResolvedByKind;
  /** The name read for a kind that keeps a key under no name of its own. */
  union: ResolvedKeys;
};

/**
 * A text said without what follows it in a value: 'Oracle Linux' of 'Oracle Linux 9 (64-bit)', 'CentOS 8' of
 * 'CentOS 8 (64-bit)', never of 'CentOS 80'. The value begins with the asked text, case aside, and goes on after a
 * space. Never for a number.
 */
export function namesFamily(raw: string | null | undefined, asked: unknown): boolean {
  if (raw == null || typeof asked !== 'string') {
    return false;
  }
  const said = asked.trim();
  const value = String(raw);
  if (!said || isNumericText(said) || value.length <= said.length) {
    return false;
  }
  return value.slice(0, said.length).toLowerCase() === said.toLowerCase() && value[said.length].trim() === '';
}

@Injectable()
export class PropertyConditionFilter {
  assertConditions(conditions?: PropertyCondition[]): void {
    for (const condition of conditions ?? []) {
      if (condition.axis !== undefined && condition.axis !== 'property') {
        throw new XormonException(MEASURE_AXIS_HINT, HttpStatus.BAD_REQUEST);
      }
      if (!PROPERTY_CONDITION_OPERATORS.includes(condition.op)) {
        throw new XormonException(`Unknown operator '${condition.op}' on property '${condition.key}'`, HttpStatus.BAD_REQUEST);
      }
    }
  }

  async filter(items: Item[], conditions?: PropertyCondition[], properties?: string[] | '*'): Promise<PropertyFilterResult> {
    this.assertConditions(conditions);
    const loaded = await this.load(items, conditions, properties);
    return {
      items: items.filter((item) => this.passes(item, loaded, conditions ?? [])),
      definitions: loaded.definitions,
      values: loaded.values,
      resolved_keys: loaded.resolved,
      resolved_by_kind: loaded.byKind,
    };
  }

  private async load(items: Item[], conditions?: PropertyCondition[], properties?: string[] | '*'): Promise<Loaded> {
    // Empty address is 200 and an empty list, not an unknown-key error.
    if (items.length === 0) {
      return { definitions: {}, values: {}, resolved: {}, byKind: {}, union: {} };
    }

    const definitions: Definitions = {};
    for (const item of items) {
      const kind = kindOf(item);
      if (!definitions[kind]) {
        definitions[kind] = (await MetricsWrapper.getConfigurationFindClass(item.hw_type, item.subsystem)) ?? {};
      }
    }
    const kinds = Object.keys(definitions);

    const itemIds = items.map((item) => item.item_id);
    const conditionKeys = Array.from(new Set((conditions ?? []).map((condition) => condition.key)));
    const properties_ = Array.isArray(properties) ? properties : undefined;

    // each kind reads a key under its own name: a mixed set of VMs keeps the OS as OS, os or host_os
    const byKind: ResolvedByKind = {};
    kinds.forEach((kind) => (byKind[kind] = {}));
    for (const key of conditionKeys) {
      resolveOverKinds(key, kinds, definitions, byKind);
    }
    for (const key of properties_ ?? []) {
      if (conditionKeys.includes(key)) {
        continue;
      }
      try {
        resolveOverKinds(key, kinds, definitions, byKind);
      } catch (error) {
        // a property only asked to be shown is read as written when its name is ambiguous
        if (!(error instanceof XormonException)) {
          throw error;
        }
      }
    }

    // Unsettled keys are matched against stored rows, so that read cannot be narrowed by name.
    const unsettled = conditionKeys.filter((key) => kinds.every((kind) => !byKind[kind][key]));
    const resolvedNames = new Set<string>();
    kinds.forEach((kind) => Object.values(byKind[kind]).forEach((name) => resolvedNames.add(name)));
    const keys = properties_ && unsettled.length === 0
      ? Array.from(new Set([...properties_, ...conditionKeys, ...resolvedNames]))
      : undefined;

    const values: PropertyValues = {};
    const rows = await getDataSource().getRepository(ItemProperty).findBy({
      item_id: In(itemIds),
      property_name: keys ? In(keys) : undefined,
    });
    for (const row of rows) {
      (values[row.item_id] ??= {})[row.property_name] = row.property_value;
    }

    const storedByKind: { [kind: string]: Set<string> } = {};
    const allStored = new Set<string>();
    for (const item of items) {
      const names = (storedByKind[kindOf(item)] ??= new Set<string>());
      Object.keys(values[item.item_id] ?? {}).forEach((name) => {
        names.add(name);
        allStored.add(name);
      });
    }
    const dictionaryNames = new Set<string>();
    kinds.forEach((kind) => Object.keys(definitions[kind]).forEach((name) => dictionaryNames.add(name)));

    // a kind whose dictionary lacks the key reads it by the names it stores
    for (const key of Array.from(new Set([...conditionKeys, ...(properties_ ?? [])]))) {
      const strict = unsettled.includes(key);
      for (const kind of kinds) {
        if (byKind[kind][key]) {
          continue;
        }
        try {
          const hit = resolvePropertyKey(key, storedByKind[kind] ?? []);
          if (hit) {
            byKind[kind][key] = hit;
          }
        } catch (error) {
          // two stored names alike are 400 only where no kind's dictionary settles the key
          if (strict || !(error instanceof XormonException)) {
            throw error;
          }
        }
      }
    }
    for (const key of unsettled) {
      if (kinds.every((kind) => !byKind[kind][key])) {
        throw unknownPropertyError(key, new Set([...dictionaryNames, ...allStored]));
      }
    }

    // a kind that keeps the key under no name of its own reads it as the whole set always did
    const union: ResolvedKeys = {};
    for (const key of conditionKeys) {
      try {
        const hit = resolvePropertyKey(key, dictionaryNames) ?? resolvePropertyKey(key, allStored);
        if (hit) {
          union[key] = hit;
        }
      } catch (error) {
        if (!(error instanceof XormonException)) {
          throw error;
        }
      }
    }

    // a property asked by one name is answered under that name for every kind that keeps it under another
    for (const item of items) {
      const kind = kindOf(item);
      const own = values[item.item_id];
      if (!own || !properties_) {
        continue;
      }
      for (const key of properties_) {
        const stored = byKind[kind][key];
        if (stored && stored !== key && own[key] === undefined && own[stored] !== undefined) {
          own[key] = own[stored];
          if (definitions[kind][stored] && !definitions[kind][key]) {
            // a copy: the dictionary itself is NG's shared definition
            definitions[kind] = { ...definitions[kind], [key]: definitions[kind][stored] };
          }
        }
      }
    }

    const resolved: ResolvedKeys = {};
    for (const key of conditionKeys) {
      const first = kinds.map((kind) => byKind[kind][key]).find(Boolean);
      if (first) {
        resolved[key] = first;
      }
    }
    return { definitions, values, resolved, byKind, union };
  }

  private passes(item: Item, loaded: Loaded, conditions: PropertyCondition[]): boolean {
    if (conditions.length === 0) {
      return true;
    }
    const kind = kindOf(item);
    const definitions = loaded.definitions[kind] ?? {};
    const names = loaded.byKind[kind] ?? {};
    const values = loaded.values[item.item_id] ?? {};
    try {
      return conditions.every((condition) => {
        const key = names[condition.key] ?? loaded.union[condition.key] ?? condition.key;
        if ((condition.op === 'eq' || condition.op === 'ne') && namesFamily(values[key], condition.value)) {
          return condition.op === 'eq';
        }
        return matchesCondition(definitions[key], values[key], condition);
      });
    } catch (error) {
      if (error instanceof PropertyCoerceError) {
        throw new XormonException(COERCE_ERROR, HttpStatus.BAD_REQUEST, error.message, { property: error.property, reason: error.reason });
      }
      throw error;
    }
  }
}

/** One key resolved for every kind of the set: by its name first, then by NG's label (its own, or where found). */
function resolveOverKinds(key: string, kinds: string[], definitions: Definitions, byKind: ResolvedByKind): void {
  const labels: string[] = [];
  for (const kind of kinds) {
    const hit = resolvePropertyKey(key, Object.keys(definitions[kind]));
    if (hit) {
      byKind[kind][key] = hit;
      const label = definitions[kind][hit]?.label;
      if (label) {
        labels.push(label);
      }
    }
  }
  for (const kind of kinds) {
    if (!byKind[kind][key]) {
      const hit = resolveKindKey(key, definitions[kind], labels);
      if (hit) {
        byKind[kind][key] = hit;
      }
    }
  }
}

function kindOf(item: Item): string {
  return `${item.hw_type}/${item.subsystem}`;
}
