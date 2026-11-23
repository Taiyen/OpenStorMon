import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Repository } from 'typeorm';
import type {
  PublicMailGroupCard,
  PublicReportCard,
  PublicReportDetail,
  PublicReportItem,
  PublicReportRecipient,
} from './reporter.public.dto';
import { MailGroup } from '../../../entity/mailGroup.entity';
import { Report } from '../../../entity/report.entity';
import { XormonException } from '../../../exception/xormon.exception';
import type { PublicCaller } from '../common/public-caller';
import {
  carriedSchedules,
  matchesSchedule,
  parseScheduleQuery,
} from './report-schedule';
import {
  isMailGroupId,
  isReportUuid,
  isReportVisible,
  pickUniqueVisibleByLabel,
  toMailGroupCandidate,
  toReportCandidate,
} from './reporter.public.resolve';

export type PublicReportsListQuery = {
  recipient?: string;
  schedule?: string;
  label?: string;
};

export type PublicMailGroupsListQuery = {
  recipient?: string;
  label?: string;
};

const NOT_VISIBLE = 'Report not visible';
const MAIL_GROUP_NOT_VISIBLE = 'Mail group not visible';

@Injectable()
export class ReporterPublicService {
  constructor(
    @InjectRepository(Report) private readonly reports: Repository<Report>,
    @InjectRepository(MailGroup) private readonly mailGroups: Repository<MailGroup>,
  ) {}

  async listReports(caller: PublicCaller, query: PublicReportsListQuery = {}): Promise<PublicReportCard[]> {
    let reports = await this.visibleReports(caller);
    if (query.recipient) {
      const mailGroup = await this.resolveRecipient(caller, query.recipient);
      reports = reports.filter((report) => (report.mail_groups ?? []).some((group) => group.mail_group_id === mailGroup.mail_group_id));
    }
    if (query.schedule) {
      const asked = parseScheduleQuery(query.schedule, carriedSchedules(reports.map((report) => report.recurrence ?? null)));
      reports = reports.filter((report) => matchesSchedule(report.recurrence ?? null, asked));
    }
    if (query.label) {
      reports = reports.filter((report) => report.label === query.label);
    }
    return reports.map(toCard).sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
  }

  async getReport(caller: PublicCaller, reportRef: string): Promise<PublicReportDetail> {
    const report = await this.resolveReport(caller, reportRef);
    return {
      ...toCard(report),
      items: (report.report_items ?? []).map(toItem),
      time_range: (report as { time_range?: PublicReportDetail['time_range'] }).time_range ?? null,
    };
  }

  async listMailGroups(caller: PublicCaller, query: PublicMailGroupsListQuery = {}): Promise<PublicMailGroupCard[]> {
    let groups = await this.visibleMailGroups(caller);
    if (query.recipient) {
      groups = await this.byRecipient(caller, groups, query.recipient);
    }
    if (query.label) {
      groups = groups.filter((group) => group.label === query.label);
    }
    const reports = await this.visibleReports(caller);
    return groups
      .map((group) => ({
        mail_group_id: group.mail_group_id,
        label: group.label,
        mails_count: mailsCount(group.mails),
        shared: group.group_id != null,
        group_id: group.group_id != null ? group.group_id : null,
        reports_count: reports.filter((report) => (report.mail_groups ?? []).some((row) => row.mail_group_id === group.mail_group_id)).length,
      }))
      .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
  }

  async resolveRecipient(caller: PublicCaller, recipient: string): Promise<MailGroup> {
    if (isMailGroupId(recipient)) {
      const row = await this.mailGroups.findOneBy({ mail_group_id: Number(recipient) });
      if (!row || !isReportVisible(row, caller)) {
        throw new XormonException(MAIL_GROUP_NOT_VISIBLE, HttpStatus.FORBIDDEN);
      }
      return row;
    }
    return pickUniqueVisibleByLabel(
      await this.visibleMailGroups(caller),
      recipient,
      'Mail group not found',
      'Multiple mail groups match this label',
      toMailGroupCandidate,
    ) as MailGroup;
  }

  private async byRecipient(caller: PublicCaller, groups: MailGroup[], recipient: string): Promise<MailGroup[]> {
    if (isMailGroupId(recipient)) {
      const named = await this.resolveRecipient(caller, recipient);
      return groups.filter((group) => group.mail_group_id === named.mail_group_id);
    }
    const wanted = recipient.toLowerCase();
    const matches = groups.filter((group) => group.label === recipient || addresses(group.mails).includes(wanted));
    if (matches.length === 0) {
      throw new XormonException(`No visible mail group is labelled or addressed '${recipient}'`, HttpStatus.NOT_FOUND);
    }
    return matches;
  }

  private async resolveReport(caller: PublicCaller, ref: string): Promise<Report> {
    if (isReportUuid(ref)) {
      const row = await this.reports.findOne({
        where: { report_id: ref },
        relations: { mail_groups: true, _group: true, report_items: true },
      });
      if (!row || !isReportVisible(row, caller)) {
        throw new XormonException(NOT_VISIBLE, HttpStatus.FORBIDDEN);
      }
      return row;
    }
    return pickUniqueVisibleByLabel(
      await this.visibleReports(caller),
      ref,
      'Report not found',
      'Multiple reports match this label',
      toReportCandidate,
    ) as Report;
  }

  private async visibleReports(caller: PublicCaller): Promise<Report[]> {
    return this.reports.find({
      where: visibleWhere(caller),
      relations: { mail_groups: true, _group: true, report_items: true },
    });
  }

  private async visibleMailGroups(caller: PublicCaller): Promise<MailGroup[]> {
    return this.mailGroups.find({
      where: visibleWhere(caller),
    });
  }
}

function visibleWhere(caller: PublicCaller) {
  const personal = { user_id: caller.user_id, group_id: IsNull() };
  if (caller.group_ids.length === 0) {
    return [personal];
  }
  return [personal, { group_id: In(caller.group_ids) }];
}

function mailsCount(mails: unknown): number {
  return Array.isArray(mails) ? mails.length : 0;
}

function addresses(mails: unknown): string[] {
  return Array.isArray(mails)
    ? mails.filter((mail): mail is string => typeof mail === 'string').map((mail) => mail.toLowerCase())
    : [];
}

function toCard(report: Report): PublicReportCard {
  return {
    report_id: report.report_id,
    label: report.label,
    disabled: report.disabled,
    schedule: report.recurrence ?? null,
    last_run_at: report.last_run_at ? report.last_run_at.toISOString() : null,
    shared: report.group_id != null,
    group_id: report.group_id != null ? report.group_id : null,
    recipients: (report.mail_groups ?? []).map((group): PublicReportRecipient => ({
      mail_group_id: group.mail_group_id,
      label: group.label,
      mails_count: mailsCount(group.mails),
    })),
    items_count: (report.report_items ?? []).length,
  };
}

function toItem(item: NonNullable<Report['report_items']>[number]): PublicReportItem {
  return {
    report_item_id: item.report_item_id,
    class: item.class,
    hw_type: item.hw_type,
    subsystem: item.subsystem,
    type: item.type,
    format: item.format,
    item_index: item.item_index,
    item_group_id: item.item_group_id,
    custom_group_id: item.custom_group_id,
    data: item.data,
  };
}
