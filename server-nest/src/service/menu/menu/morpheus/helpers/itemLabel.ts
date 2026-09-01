import { ObjectItem } from '@xormon/entity/objectItem.entity';

/** User-facing item name: alias when set, otherwise discovery label. */
export function morpheusItemLabel(item: Pick<ObjectItem, 'alias' | 'label'>): string {
  return item.alias ?? item.label;
}
