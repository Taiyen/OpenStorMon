import { HttpStatus } from '@nestjs/common';
import { Request } from 'express';
import { In } from 'typeorm';
import type { PublicPageChartDTO, PublicPageChartMemberDTO } from './architecture.public.dto';
import { getDataSource } from '@xormon/config/dataSource';
import { ObjectItem } from '@entity/objectItem.entity';
import { XormonException } from '@xormon/exception/xormon.exception';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import { PublicItemResolver } from '../common/public-item.resolver';
import type { PublicCaller } from '../common/public-caller';

type PageLike = { tabs?: unknown[] } | null | undefined;

/** What the object's page and its children are read with, passed in so the page stays NG's own code. */
export type ChartMembersDeps = {
  page: () => Promise<PageLike>;
  // existing (not deleted) items only
  items: (ids: string[]) => Promise<PublicPageChartMemberDTO[]>;
  visible: (ids: string[]) => Promise<string[]>;
};

const MAX_DEPTH = 12;

/** Every graph title the page draws with the objects it draws, in page order; a lazy tab has no content yet and is not opened. */
export function graphsOf(value: unknown, into: Map<string, string[]> = new Map(), depth = 0): Map<string, string[]> {
  if (depth > MAX_DEPTH || value === null || typeof value !== 'object') {
    return into;
  }
  if (Array.isArray(value)) {
    value.forEach((one) => graphsOf(one, into, depth + 1));
    return into;
  }
  const graph = value as { graphLabel?: unknown; uuids?: unknown };
  if (typeof graph.graphLabel === 'string' && graph.graphLabel && Array.isArray(graph.uuids)) {
    const held = into.get(graph.graphLabel) ?? [];
    for (const id of graph.uuids) {
      if (typeof id === 'string' && id && !held.includes(id)) {
        held.push(id);
      }
    }
    into.set(graph.graphLabel, held);
  }
  Object.values(value).forEach((one) => graphsOf(one, into, depth + 1));
  return into;
}

/** The rows with members on each row drawn from children: what the object's page draws under that title, as the UI builds it (page code may narrow it, e.g. FortiGate's WAN ports). */
export async function withChartMembers(rows: PublicPageChartDTO[], itemId: string, deps: ChartMembersDeps): Promise<PublicPageChartDTO[]> {
  if (!rows.some((row) => row.children)) {
    return rows;
  }
  let graphs: Map<string, string[]> | null = null;
  let byId = new Map<string, PublicPageChartMemberDTO>();
  try {
    graphs = graphsOf((await deps.page())?.tabs ?? []);
    const ids = [...new Set(rows.filter((row) => row.children).flatMap((row) => graphs?.get(row.title) ?? []))]
      .filter((id) => id !== itemId);
    if (ids.length) {
      const [items, visible] = await Promise.all([deps.items(ids), deps.visible(ids)]);
      const seen = new Set(visible);
      byId = new Map(items.filter((one) => seen.has(one.item_id)).map((one) => [one.item_id, one]));
    }
  } catch {
    // a page that cannot be built says nothing about its charts
    graphs = null;
  }
  return rows.map((row) => {
    if (!row.children) {
      return row;
    }
    const drawn = graphs?.get(row.title);
    const members = drawn ? drawn.filter((id) => id !== itemId && byId.has(id)).map((id) => byId.get(id)) : null;
    return { ...row, members };
  });
}

/** The charts route asked for one object: the caller must see it, and it must be of the asked kind. */
export async function chartMembersOf(rows: PublicPageChartDTO[], caller: PublicCaller, itemId: string, hwType: string,
  subsystem: string, request: Request): Promise<PublicPageChartDTO[]> {
  const [item] = await new PublicItemResolver().requireVisibleByIds(caller, [itemId]);
  if (item.hw_type !== hwType || item.subsystem !== subsystem) {
    throw new XormonException(`item_id is not a ${hwType} ${subsystem}`, HttpStatus.BAD_REQUEST);
  }
  return withChartMembers(rows, item.item_id, {
    page: async () => {
      // loaded when asked, so importing the route does not pull in every page definition
      const [{ URL }, { MenuHandler }] = await Promise.all([import('../../menu/menu/URL'), import('../../menu/MenuHandler')]);
      const at = URL.pageOf(item.hw_type, item.subsystem, item.item_id);
      return at ? new MenuHandler(at.hw_type, request).getPage(at.page, at.item_id) : null;
    },
    items: async (ids) => (await getDataSource().getRepository(ObjectItem).find({ where: { item_id: In(ids) } }))
      .map((one) => ({ item_id: one.item_id, label: one.label, hw_type: one.hw_type, subsystem: one.subsystem })),
    visible: (ids) => ACLCheck.filterItems(caller.group_ids, ids),
  });
}
