import { ParentRegex, ParentTag } from '@dto/customGroup.dto';

export interface ParentRelationLike {
  parent: string;
  _parent?: { subsystem?: string; label?: string; alias?: string | null; } | null;
}

export interface ItemLike {
  parents?: ParentRelationLike[];
}

export interface ParentConstraint {
  intersection?: boolean;
  item_ids?: string[];
  regex?: ParentRegex[];
  tags?: ParentTag[];
}

const matchesRegexEntry = (item: ItemLike, entry: ParentRegex): boolean => {
  let re: RegExp | null = null;
  try {
    re = new RegExp(entry.regex);
  } catch {
    return false;
  }
  return (item.parents || []).some(p => {
    const parent = p._parent;
    if (!parent || parent.subsystem !== entry.subsystem) {
      return false;
    }
    const text = (parent.alias !== null && parent.alias !== undefined && parent.alias !== '') ? parent.alias : (parent.label ?? '');
    return re.test(text);
  });
};

const matchesTagEntry = (item: ItemLike, parentTag: ParentTag, tagMemberSets: { [tag_value_id: string]: Set<string>; }): boolean => {
  const members = tagMemberSets[parentTag.tag_id];
  if (!members) {
    return false;
  }
  return (item.parents || []).some(p => {
    const parent = p._parent;
    if (!parent || parent.subsystem !== parentTag.subsystem) {
      return false;
    }
    return members.has(p.parent);
  });
};

export function itemMatchesParents(
  item: ItemLike,
  parents: ParentConstraint,
  tagMemberSets: { [tag_value_id: string]: Set<string>; } = {}
): boolean {
  if (!parents) {
    return true;
  }
  const intersection = parents.intersection === true;

  if (parents.item_ids && parents.item_ids.length >= 1) {
    const parentIds = new Set((item.parents || []).map(p => p.parent));
    return intersection
      ? parents.item_ids.every(r => parentIds.has(r))
      : parents.item_ids.some(r => parentIds.has(r));
  }

  if (parents.regex && parents.regex.length >= 1) {
    return intersection
      ? parents.regex.every(e => matchesRegexEntry(item, e))
      : parents.regex.some(e => matchesRegexEntry(item, e));
  }

  if (parents.tags && parents.tags.length >= 1) {
    return intersection
      ? parents.tags.every(parentTag => matchesTagEntry(item, parentTag, tagMemberSets))
      : parents.tags.some(parentTag => matchesTagEntry(item, parentTag, tagMemberSets));
  }

  return true;
}
