import { HttpStatus, Injectable } from '@nestjs/common';
import { In, IsNull } from 'typeorm';
import type { Item } from '@dto/architecture.dto';
import type { PublicRelationRowDTO, PublicRelationsDataDTO } from './architecture.public.dto';
import { getDataSource } from '../../../config/dataSource';
import { HealthStatus, StatusType } from '../../../entity/healthStatus.entity';
import { ItemRelation } from '../../../entity/itemRelation.entity';
import { ObjectItem } from '../../../entity/objectItem.entity';
import { XormonException } from '../../../exception/xormon.exception';
import { ACLCheck } from '../../acl/ACLCheck';
import { sortItemsLikeUi } from '../common/item.public.resolve';
import type { PublicCaller } from '../common/public-caller';
import { PublicItemResolver } from '../common/public-item.resolver';

export type PublicRelationsQuery = {
  direction: 'parents' | 'children' | 'ancestry';
  kind?: string;
  hw_type?: string;
  item_hw_type?: string;
  item_subsystem?: string;
  depth?: number;
};

type Related = {
  item_id: string;
  label: string;
  hw_type: string;
  subsystem: string;
  depth: number;
};

/** An object's own health row, as NG keeps it for that item (null when it keeps none). */
export type PublicItemHealth = {
  status: string;
  note: string | null;
  updated_at: number | null;
};

export type PublicParentRef = {
  item_id: string;
  label: string;
  hw_type: string;
  subsystem: string;
};

@Injectable()
export class RelationsPublicService {
  constructor(private readonly itemResolver: PublicItemResolver) {}

  async query(caller: PublicCaller, itemRef: string, query: PublicRelationsQuery): Promise<PublicRelationsDataDTO> {
    if (query.kind || query.hw_type) {
      await this.itemResolver.validateSubject({ subsystem: query.kind, hw_type: query.hw_type });
    }

    const source = await this.resolveSource(caller, itemRef, query);
    const depthMax = query.direction === 'ancestry' ? clampDepth(query.depth) : 1;
    let related: Related[] = [];
    if (query.direction === 'parents') {
      related = (await this.neighbors(source.item_id, 'parents')).map((item) => toRelated(item, 1));
    } else if (query.direction === 'children') {
      related = (await this.neighbors(source.item_id, 'children')).map((item) => toRelated(item, 1));
    } else {
      related = await this.ancestry(source.item_id, depthMax);
    }

    if (query.kind) {
      related = related.filter((item) => item.subsystem === query.kind);
    }
    if (query.hw_type) {
      related = related.filter((item) => item.hw_type === query.hw_type);
    }

    const allowed = new Set(related.length ? await ACLCheck.filterItems(caller.group_ids, related.map((item) => item.item_id)) : []);
    const hidden = related.filter((item) => !allowed.has(item.item_id)).length;
    const visible = related.filter((item) => allowed.has(item.item_id));
    const roots = await this.rootIds(visible.map((item) => item.item_id));
    const health = await this.healthOf([source.item_id, ...visible.map((item) => item.item_id)]);

    const items: (PublicRelationRowDTO & { health: PublicItemHealth | null })[] = sortItemsLikeUi(visible).sort((a, b) => a.depth - b.depth || compareLabels(a.label, b.label))
      .map((item) => ({
        item_id: item.item_id,
        label: item.label,
        hw_type: item.hw_type,
        subsystem: item.subsystem,
        depth: item.depth,
        is_root: roots.has(item.item_id),
        health: health.get(item.item_id) ?? null,
      }));

    const item = {
      item_id: source.item_id,
      label: source.label,
      hw_type: source.hw_type,
      subsystem: source.subsystem,
      health: health.get(source.item_id) ?? null,
    };
    return {
      item,
      direction: query.direction,
      ...(query.direction === 'ancestry' ? { depth_max: depthMax } : {}),
      items,
      items_dropped: hidden,
    };
  }

  /** Visible direct parents of each item, sorted by label; one query. */
  async parentsOf(groupIds: number[], itemIds: string[]): Promise<Map<string, PublicParentRef[]>> {
    const ids = [...new Set(itemIds.filter(Boolean))];
    if (ids.length === 0) {
      return new Map();
    }
    const rows = await getDataSource().getRepository(ItemRelation).find({
      where: { child: In(ids), deletedAt: IsNull() },
      relations: { _parent: true },
    });
    const parentIds = [...new Set(rows.map((row) => row._parent?.item_id).filter(Boolean))];
    const allowed = new Set(parentIds.length ? await ACLCheck.filterItems(groupIds, parentIds) : []);

    const byChild = new Map<string, PublicParentRef[]>();
    for (const row of rows) {
      const parent = row._parent;
      if (!parent || !allowed.has(parent.item_id)) {
        continue;
      }
      const listed = byChild.get(row.child) ?? [];
      if (!listed.some((one) => one.item_id === parent.item_id)) {
        // a parent may be on another platform
        listed.push({ item_id: parent.item_id, label: parent.label, hw_type: parent.hw_type, subsystem: parent.subsystem });
      }
      byChild.set(row.child, listed);
    }
    for (const listed of byChild.values()) {
      listed.sort((a, b) => compareLabels(a.label, b.label));
    }
    return byChild;
  }

  /** Fills each row's visible direct parents. */
  async fillParents(groupIds: number[], rows: Item[]): Promise<void> {
    if (rows.length === 0) {
      return;
    }
    const parents = await this.parentsOf(groupIds, rows.map((row) => row.item_id));
    for (const row of rows) {
      row.parents = parents.get(row.item_id) ?? [];
    }
  }

  private async resolveSource(caller: PublicCaller, itemRef: string, query: PublicRelationsQuery): Promise<Item> {
    const byId = await getDataSource().getRepository(ObjectItem).findOneBy({ item_id: itemRef });
    if (byId) {
      const [item] = await this.itemResolver.requireVisibleByIds(caller, [byId.item_id]);
      return item;
    }
    const subject = query.item_hw_type || query.item_subsystem
      ? await this.itemResolver.validateSubject({ hw_type: query.item_hw_type, subsystem: query.item_subsystem })
      : undefined;
    const [item] = await this.itemResolver.resolveNames(caller, [itemRef], subject);
    return item;
  }

  private async neighbors(id: string, direction: 'parents' | 'children'): Promise<ObjectItem[]> {
    const repo = getDataSource().getRepository(ItemRelation);
    if (direction === 'parents') {
      const rows = await repo.find({
        where: { child: id, deletedAt: IsNull() },
        relations: { _parent: { hw_type_entity: true } },
      });
      return rows.map((row) => row._parent).filter(Boolean);
    }
    const rows = await repo.find({
      where: { parent: id, deletedAt: IsNull() },
      relations: { _child: { hw_type_entity: true } },
    });
    return rows.map((row) => row._child).filter(Boolean);
  }

  private async ancestry(sourceId: string, depthMax: number): Promise<Related[]> {
    const visited = new Set<string>([sourceId]);
    const queue: { id: string; depth: number }[] = [{ id: sourceId, depth: 0 }];
    const found: Related[] = [];

    while (queue.length > 0) {
      const current = queue.shift();
      if (current.depth >= depthMax) {
        continue;
      }
      const parents = await this.neighbors(current.id, 'parents');
      for (const parent of parents) {
        if (visited.has(parent.item_id)) {
          continue;
        }
        visited.add(parent.item_id);
        const depth = current.depth + 1;
        found.push(toRelated(parent, depth));
        queue.push({ id: parent.item_id, depth });
      }
    }
    return found;
  }

  // the health row NG keeps per item (a device's parts have their own), read once for all ids
  private async healthOf(ids: string[]): Promise<Map<string, PublicItemHealth>> {
    const unique = [...new Set(ids.filter(Boolean))];
    if (unique.length === 0) {
      return new Map();
    }
    const rows = await getDataSource().getRepository(HealthStatus).find({ where: { item_id: In(unique), type: StatusType.HEALTH } });
    return new Map((rows || []).map((row) => [row.item_id, {
      status: String(row.status),
      note: row.data ? String(row.data) : null,
      updated_at: row.updatedAt ? new Date(row.updatedAt).getTime() : null,
    }]));
  }

  private async rootIds(ids: string[]): Promise<Set<string>> {
    if (ids.length === 0) {
      return new Set();
    }
    const rows = await getDataSource().getRepository(ItemRelation).find({
      where: { child: In(ids), deletedAt: IsNull() },
    });
    const hasParent = new Set(rows.map((row) => row.child));
    return new Set(ids.filter((id) => !hasParent.has(id)));
  }
}

function compareLabels(left: string, right: string): number {
  return (left ?? '').localeCompare(right ?? '', undefined, { numeric: true, sensitivity: 'base' });
}

function clampDepth(depth?: number): number {
  const value = depth ?? 6;
  if (value < 1 || value > 10) {
    throw new XormonException('depth must be between 1 and 10', HttpStatus.BAD_REQUEST);
  }
  return value;
}

function toRelated(item: ObjectItem, depth: number): Related {
  return {
    item_id: item.item_id,
    label: item.label,
    hw_type: item.hw_type,
    subsystem: item.subsystem,
    depth,
  };
}
