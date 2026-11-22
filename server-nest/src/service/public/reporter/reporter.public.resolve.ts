import { HttpStatus } from '@nestjs/common';
import type { PublicMailGroupCandidate, PublicReportCandidate } from './reporter.public.dto';
import { XormonException } from '../../../exception/xormon.exception';
import type { PublicCaller } from '../common/public-caller';

export const REPORT_UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ReportVisibilityRow = {
  report_id: string;
  label: string;
  user_id?: number | null;
  group_id?: number | null;
  recurrence?: { freq?: string } | null;
};

export type MailGroupVisibilityRow = {
  mail_group_id: number;
  label: string;
  user_id?: number | null;
  group_id?: number | null;
};

export function isReportUuid(ref: string): boolean {
  return REPORT_UUID_RE.test(ref);
}

export function isMailGroupId(ref: string): boolean {
  return /^\d+$/.test(ref);
}

/** Personal = owner and no user-group; shared = in one of the caller's user-groups. */
export function isReportVisible(row: { user_id?: number | null; group_id?: number | null }, caller: PublicCaller): boolean {
  if (row.group_id == null) {
    return row.user_id === caller.user_id;
  }
  return caller.group_ids.includes(row.group_id);
}

export function toReportCandidate(row: ReportVisibilityRow): PublicReportCandidate {
  return {
    report_id: row.report_id,
    label: row.label,
    group_id: row.group_id != null ? row.group_id : null,
    schedule: row.recurrence?.freq ?? null,
  };
}

export function toMailGroupCandidate(row: MailGroupVisibilityRow): PublicMailGroupCandidate {
  return {
    mail_group_id: row.mail_group_id,
    label: row.label,
    group_id: row.group_id != null ? row.group_id : null,
  };
}

export function pickUniqueVisibleByLabel<T extends { label: string }>(
  visible: T[],
  label: string,
  notFound: string,
  conflict: string,
  toCandidate: (row: T) => unknown,
): T {
  const matches = visible.filter((row) => row.label === label);
  if (matches.length === 0) {
    throw new XormonException(notFound, HttpStatus.NOT_FOUND);
  }
  if (matches.length > 1) {
    throw new XormonException(conflict, HttpStatus.CONFLICT, conflict, matches.map(toCandidate));
  }
  return matches[0];
}
