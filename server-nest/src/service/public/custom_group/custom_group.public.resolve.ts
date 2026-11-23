import { HttpStatus } from '@nestjs/common';
import {
  PublicCustomGroupCandidate,
  PublicCustomGroupCard,
} from './custom_group.public.dto';
import { XormonException } from '../../../exception/xormon.exception';

export const CUSTOM_GROUP_UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type CustomGroupVisibilityRow = {
  custom_group_id: string;
  label: string;
  class: string;
  hw_type?: string | null;
  subsystem: string;
  user_id?: number;
  group_id?: number;
  custom_group_folder_id?: string;
};

export function isCustomGroupUuid(ref: string): boolean {
  return CUSTOM_GROUP_UUID_RE.test(ref);
}

/** Same visibility as getAllCustomGroups: personal = group_id null + owner; shared = group_id in caller user-groups. */
export function isCustomGroupVisible(
  group: CustomGroupVisibilityRow,
  userId: number,
  groupIds: number[],
): boolean {
  if (group.group_id == null) {
    return group.user_id === userId;
  }
  return groupIds.includes(group.group_id);
}

export function toPublicCustomGroupCandidate(
  group: CustomGroupVisibilityRow,
): PublicCustomGroupCandidate {
  return {
    custom_group_id: group.custom_group_id,
    label: group.label,
    class: group.class,
    hw_type: group.hw_type ?? null,
    subsystem: group.subsystem,
  };
}

export function toPublicCustomGroupCard(
  group: CustomGroupVisibilityRow,
): PublicCustomGroupCard {
  return {
    ...toPublicCustomGroupCandidate(group),
    group_id: group.group_id != null ? group.group_id : null,
    shared: group.group_id != null,
    custom_group_folder_id: group.custom_group_folder_id ?? null,
  };
}

export function matchVisibleByLabel<T extends { label: string }>(
  visible: T[],
  label: string,
): T[] {
  return visible.filter((group) => group.label === label);
}

// Resolved against the caller's visible set only: 0 -> 404, 1 -> that group, 2+ -> 409 + candidates.
export function pickUniqueVisibleByLabel<T extends CustomGroupVisibilityRow>(
  visible: T[],
  label: string,
): T {
  const matches = matchVisibleByLabel(visible, label);
  if (matches.length === 0) {
    throw new XormonException('Custom group not found', HttpStatus.NOT_FOUND);
  }
  if (matches.length > 1) {
    throw new XormonException(
      'Multiple custom groups match this label',
      HttpStatus.CONFLICT,
      'Multiple custom groups match this label',
      matches.map(toPublicCustomGroupCandidate),
    );
  }
  return matches[0];
}
