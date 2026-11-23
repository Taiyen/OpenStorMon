import { In } from 'typeorm';
import type { PublicTopologyNodeDTO, PublicTopologyWithNodesDTO } from './exporter.public.dto';
import { getDataSource } from '../../../config/dataSource';
import { ObjectItem } from '../../../entity/objectItem.entity';
import { ACLCheck } from '../../acl/ACLCheck';
import { PublicObjectDisplay } from '../architecture/object-display.public';

// objects the rows reference by id, described beside the rows (not inline, to avoid new hop-like columns); ids the caller can't see get no node

/** The ids a row names, read from its id columns ("<column> ID" or item_id) as the row filter reads them. */
export function topologyRowIds(rows: readonly Record<string, unknown>[]): string[] {
  const ids = new Set<string>();
  for (const row of rows) {
    for (const [key, value] of Object.entries(row)) {
      if ((key.endsWith(' ID') || key === 'item_id') && typeof value === 'string' && value !== '') {
        ids.add(value);
      }
    }
  }
  return [...ids];
}

export async function topologyWithNodes(rows: unknown, groupIds: number[]): Promise<PublicTopologyWithNodesDTO> {
  if (!Array.isArray(rows)) {
    throw new TypeError('nodes require a JSON topology array');
  }
  const ids = topologyRowIds(rows);
  const allowed = ids.length ? await ACLCheck.filterItems(groupIds, ids) : [];
  if (allowed.length === 0) {
    return { rows, nodes: {} };
  }
  const items = await getDataSource().getRepository(ObjectItem).find({
    select: { item_id: true, label: true, hw_type: true, subsystem: true },
    where: { item_id: In(allowed) },
  });
  const display = await PublicObjectDisplay.for(items);
  const nodes: Record<string, PublicTopologyNodeDTO> = {};
  for (const item of items) {
    nodes[item.item_id] = display.decorate({
      item_id: item.item_id,
      label: item.label,
      hw_type: item.hw_type,
      subsystem: item.subsystem,
    });
  }
  return { rows, nodes };
}
