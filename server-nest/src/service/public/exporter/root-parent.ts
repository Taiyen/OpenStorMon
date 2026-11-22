import type { Item } from '@dto/architecture.dto';
import { ACLCheck } from '../../acl/ACLCheck';
import type { PublicRootParentDTO } from '../architecture/architecture.public.dto';
import type { PublicCaller } from '../common/public-caller';

/** Root parent of an item as a public row names it; null when there is none. */
export function rootParentOf(item: Item): PublicRootParentDTO | null {
  const parent = item.root_parent;
  if (!parent) {
    return null;
  }
  return {
    item_id: parent.item_id ?? null,
    label: parent.label ?? null,
    hw_type: parent.hw_type ?? null,
    subsystem: parent.subsystem ?? null,
  };
}

/** Drops root_parent where the caller may not see the parent. */
export async function withVisibleRootParents<T extends { root_parent?: PublicRootParentDTO | null }>(caller: PublicCaller, rows: T[]): Promise<T[]> {
  const ids = [...new Set(rows.map((row) => row.root_parent?.item_id).filter((id): id is string => !!id))];
  if (ids.length === 0) {
    return rows;
  }
  const visible = new Set(await ACLCheck.filterItems(caller.group_ids, ids));
  return rows.map((row) => (row.root_parent?.item_id && !visible.has(row.root_parent.item_id) ? { ...row, root_parent: null } : row));
}
