import { In } from 'typeorm';
import { getDataSource } from '../../../config/dataSource';
import { ObjectItem } from '../../../entity/objectItem.entity';
import { PublicObjectDisplay } from '../architecture/object-display.public';
import { pageOf } from './object-pages';

/**
 * The pages of objects an answer names only by id and label (a connection's devices): their keys are read in one
 * query and their pages in one go. An id NG keeps no object for, or with no page, maps to null. Only ids the answer
 * already gives the caller are asked for: this adds no object to it.
 */
export async function pagesOfIds(ids: readonly (string | null | undefined)[]): Promise<Map<string, string | null>> {
  const wanted = [...new Set(ids.filter((id): id is string => typeof id === 'string' && id !== ''))];
  const pages = new Map<string, string | null>(wanted.map((id) => [id, null]));
  if (wanted.length === 0) {
    return pages;
  }
  const items = await getDataSource().getRepository(ObjectItem).find({
    select: { item_id: true, hw_type: true, subsystem: true },
    where: { item_id: In(wanted) },
  });
  const display = await PublicObjectDisplay.for(items ?? []);
  for (const item of items ?? []) {
    pages.set(item.item_id, pageOf(display, { item_id: item.item_id, hw_type: item.hw_type, subsystem: item.subsystem }));
  }
  return pages;
}
