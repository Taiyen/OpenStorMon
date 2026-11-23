import { HttpStatus } from '@nestjs/common';
import type { Item } from '@dto/architecture.dto';
import type { PublicItemCandidate } from './public-item.dto';
import { XormonException } from '../../../exception/xormon.exception';

// 0 matches -> 404, 1 -> the item, 2+ -> 409 with candidates, never a silent pick; no DB/ACL here so it stays unit-testable
export function toPublicItemCandidate(item: Item): PublicItemCandidate {
  return {
    item_id: item.item_id,
    label: item.label,
    class: item.class ?? null,
    hw_type: item.hw_type ?? null,
    subsystem: item.subsystem ?? null,
    parent: item.root_parent?.label ?? null,
  };
}

// candidateOf shapes the 409 candidates; the resolver passes one that adds display names and the UI page
export function pickUniqueVisibleByName<T extends Item>(
  visible: T[],
  name: string,
  candidateOf: (item: T) => PublicItemCandidate = toPublicItemCandidate,
): T {
  if (visible.length === 0) {
    throw new XormonException(`Item '${name}' not found`, HttpStatus.NOT_FOUND);
  }
  if (visible.length > 1) {
    throw new XormonException(
      `Multiple items match the name '${name}'`,
      HttpStatus.CONFLICT,
      `Multiple items match the name '${name}'`,
      visible.map((item) => candidateOf(item)),
    );
  }
  return visible[0];
}

export function dedupeItems<T extends { item_id: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    if (seen.has(item.item_id)) {
      return false;
    }
    seen.add(item.item_id);
    return true;
  });
}

/** The UI order: label, numeric-aware, case-insensitive. */
export function sortItemsLikeUi<T extends { label: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
}
