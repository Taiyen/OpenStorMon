import { OtelResource, OtelResourceRoute } from '@xormon/common/otel.dto';
import { getDataSource } from '@xormon/config/dataSource';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { getParentPerItem } from '@xormon/service/metrics/Definitions';
import { In } from 'typeorm';
import { OTEL_NAMESPACE } from './OtelNaming';

const RELATIONS = {
  hw_type_entity: true,
  hostcfg_relations: true,
  parents: { _parent: true },
  properties: true,
  tag_value_items: { tagValue: { tagLabel: true } },
};

const ns = (suffix: string) => `${OTEL_NAMESPACE}.${suffix}`;

export class OtelResourceResolver {
  static async resolve(
    itemIds: string[],
    routesByItem: Map<string, OtelResourceRoute[]>
  ): Promise<{ resources: OtelResource[]; unknown: string[]; }> {
    if (!itemIds.length) {
      return { resources: [], unknown: [] };
    }

    // via the repository so the afterLoad subscriber substitutes alias into label
    const items = await getDataSource().getRepository(ObjectItem).find({
      where: { item_id: In(itemIds) },
      relations: RELATIONS,
      withDeleted: true,
    });

    const found = new Set(items.map((item) => item.item_id));

    return {
      resources: this.toResources(items, routesByItem),
      unknown: itemIds.filter((itemId) => !found.has(itemId)),
    };
  }

  static async resolveAll(
    after: string | undefined,
    limit: number,
    routesByItem: Map<string, OtelResourceRoute[]>
  ): Promise<{ resources: OtelResource[]; next?: string; }> {
    const query = getDataSource()
      .getRepository(ObjectItem)
      .createQueryBuilder('item')
      .orderBy('item.item_id', 'ASC')
      .take(limit);

    if (after) {
      query.where('item.item_id > :after', { after });
    }

    const page = await query.getMany();
    if (!page.length) {
      return { resources: [] };
    }

    const { resources } = await this.resolve(
      page.map((item) => item.item_id),
      routesByItem
    );

    return {
      resources,
      next: page.length === limit ? page[page.length - 1].item_id : undefined,
    };
  }

  static async changedSince(since: Date | undefined): Promise<{ itemIds: string[]; revision: string; }> {
    const query = getDataSource()
      .getRepository(ObjectItem)
      .createQueryBuilder('item')
      .select(['item.item_id', 'item.updated_at'])
      .withDeleted()
      .orderBy('item.updated_at', 'ASC');

    if (since) {
      query.where('item.updated_at > :since', { since });
    }

    const rows = await query.getMany();

    return {
      itemIds: rows.map((row) => row.item_id),
      revision: (rows.length ? rows[rows.length - 1].updatedAt : (since ?? new Date())).toISOString(),
    };
  }

  private static toResources(
    items: ObjectItem[],
    routesByItem: Map<string, OtelResourceRoute[]>
  ): OtelResource[] {
    const rootParents = getParentPerItem(items);

    return items.map((item) => {
      const root = rootParents[item.item_id];

      const attributes: Record<string, string> = {
        'host.name': item.label,
        'service.instance.id': item.item_id,
        [ns('item.id')]: item.item_id,
        [ns('hw_type')]: item.hw_type,
        [ns('subsystem')]: item.subsystem,
      };

      if (item.hw_type_entity?.class) {
        attributes[ns('class')] = item.hw_type_entity.class;
      }

      if (root) {
        attributes[ns('root.id')] = root.item_id;
        attributes[ns('root.name')] = root.label;
        attributes[ns('root.subsystem')] = root.subsystem;
      }

      for (const entry of item.tag_value_items ?? []) {
        const label = entry.tagValue?.tagLabel?.label;
        if (!label) {
          continue;
        }
        attributes[ns(`tag.${label}`)] = entry.tagValue.value === 'self' ? 'true' : entry.tagValue.value;
      }

      const routes = routesByItem.get(item.item_id) ?? [];
      const wanted = new Set(routes.flatMap((route) => route.configuration ?? []));
      for (const property of item.properties ?? []) {
        if (wanted.has(property.property_name) && property.property_value != null) {
          attributes[ns(`cfg.${property.property_name}`)] = property.property_value;
        }
      }

      const hostcfgId = item.hostcfg_relations?.[0]?.hostcfg_id;
      if (hostcfgId) {
        attributes[ns('hostcfg_id')] = hostcfgId;
      }

      return {
        item_id: item.item_id,
        hostcfg_id: hostcfgId,
        attributes,
        routes,
        deleted: !!item.deletedAt,
        revision: (item.updatedAt ?? item.createdAt ?? new Date()).toISOString(),
      };
    });
  }
}
