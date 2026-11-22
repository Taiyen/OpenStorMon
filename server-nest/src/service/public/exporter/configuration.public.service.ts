import { HttpStatus, Injectable } from '@nestjs/common';
import type { Item } from '@dto/architecture.dto';
import type { PublicConfigurationRequestDTO, PublicConfigurationRowDTO, PublicTypedPropertyValueDTO } from './exporter.public.dto';
import { coerceProperty, PropertyCondition } from '../../../common/util/PropertyCoerce';
import { XormonException } from '../../../exception/xormon.exception';
import { dedupeItems, sortItemsLikeUi } from '../common/item.public.resolve';
import { PropertyConditionFilter } from '../common/property-filter';
import type { PublicCaller } from '../common/public-caller';
import { PublicItemResolver } from '../common/public-item.resolver';
import { rootParentOf, withVisibleRootParents } from './root-parent';
import { withObjectPages } from '../common/object-pages';
import { resolveUiVisibleKeys, wantsUiView } from './ui-visible-properties';

/** Typed rows for POST exporter/configuration. The uuids-only body still goes through Exporter.configuration. */
@Injectable()
export class ConfigurationPublicService {
  constructor(
    private readonly itemResolver: PublicItemResolver,
    private readonly propertyFilter: PropertyConditionFilter,
  ) {}

  // uiVisible has to land here. Legacy Exporter.configuration dumps the whole store and would ignore the flag.
  static isTypedRequest(body: PublicConfigurationRequestDTO): boolean {
    return body.typed === true
      || body.uiVisible === true
      || body.view === 'ui'
      || (Array.isArray(body.names) && body.names.length > 0)
      || body.subject != null
      || (Array.isArray(body.conditions) && body.conditions.length > 0)
      || body.properties === '*';
  }

  /** Addressing: uuids (every one visible, else 403) → names (404 / item / 409) → subject (kind); union in UI order. */
  async resolveItems(caller: PublicCaller, body: PublicConfigurationRequestDTO): Promise<Item[]> {
    this.propertyFilter.assertConditions(body.conditions as PropertyCondition[] | undefined);

    const hasUuids = Array.isArray(body.uuids) && body.uuids.length > 0;
    const hasNames = Array.isArray(body.names) && body.names.length > 0;
    if (!hasUuids && !hasNames && !body.subject) {
      throw new XormonException('Give uuids, names or a subject', HttpStatus.BAD_REQUEST);
    }

    const subject = body.subject ? await this.itemResolver.validateSubject(body.subject) : undefined;
    if (subject && !hasUuids && !hasNames && !subject.hw_type && !subject.subsystem) {
      throw new XormonException('subject alone needs hw_type or subsystem (a class alone is every item of the estate)', HttpStatus.BAD_REQUEST);
    }

    let items: Item[] = [];
    if (hasUuids) {
      items = items.concat(await this.itemResolver.requireVisibleByIds(caller, body.uuids));
    }
    if (hasNames) {
      items = items.concat(await this.itemResolver.resolveNames(caller, body.names, subject));
    }
    if (subject && !hasUuids && !hasNames) {
      items = items.concat(await this.itemResolver.itemsOfSubject(caller, subject));
    }
    return sortItemsLikeUi(dedupeItems(items));
  }

  /** The resolved items that satisfy every condition (for the csv / xlsx legacy renderer). */
  async filterItems(items: Item[], body: PublicConfigurationRequestDTO): Promise<Item[]> {
    const loaded = await this.propertyFilter.filter(items, body.conditions as PropertyCondition[] | undefined, body.properties);
    return loaded.items;
  }

  /** Typed rows of the items that pass the conditions, with ui_path and visible root parents. */
  async typedRows(items: Item[], body: PublicConfigurationRequestDTO, caller?: PublicCaller): Promise<PublicConfigurationRowDTO[]> {
    const loaded = await this.propertyFilter.filter(items, body.conditions as PropertyCondition[] | undefined, body.properties);
    const requested = Array.isArray(body.properties) ? new Set(body.properties) : null;
    const uiView = wantsUiView(body);
    const visibleByKind = new Map<string, Set<string> | null>();
    const rows: PublicConfigurationRowDTO[] = [];

    for (const item of loaded.items) {
      const definitions = loaded.definitions[kindOf(item)] ?? {};
      const values = loaded.values[item.item_id] ?? {};
      const configuration: { [key: string]: PublicTypedPropertyValueDTO } = {};
      // Default public is the whole store. Only the UI-view flag strips to what NG shows.
      const allowed = requested ?? (uiView ? await visibleFor(item, visibleByKind) : null);
      for (const key of Object.keys(values)) {
        if (allowed && !allowed.has(key)) {
          continue;
        }
        configuration[key] = coerceProperty(key, definitions[key], values[key]);
      }
      rows.push({
        item_id: item.item_id,
        label: item.label,
        hw_type: item.hw_type,
        subsystem: item.subsystem,
        root_parent: rootParentOf(item),
        configuration,
      });
    }
    return withObjectPages(caller ? await withVisibleRootParents(caller, rows) : rows);
  }
}

function kindOf(item: Item): string {
  return `${item.hw_type}/${item.subsystem}`;
}

async function visibleFor(item: Item, cache: Map<string, Set<string> | null>): Promise<Set<string> | null> {
  const kind = kindOf(item);
  if (!cache.has(kind)) {
    cache.set(kind, await resolveUiVisibleKeys(item.hw_type || '', item.subsystem || ''));
  }
  return cache.get(kind) ?? null;
}
