jest.mock('../../../entity/mailGroup.entity', () => ({ MailGroup: class MailGroup {} }));
jest.mock('../../../entity/report.entity', () => ({ Report: class Report {} }));
jest.mock('../../../entity/reportItem.entity', () => ({ ReportItem: class ReportItem {} }));

import { HttpStatus } from '@nestjs/common';
import { XormonException } from '../../../exception/xormon.exception';
import { ReporterPublicService } from './reporter.public.service';

const UUID_MINE = '3d2c1b0a-9f8e-4d3c-8b7a-6c5d4e3f2a10';
const UUID_THEIRS = '4e3d2c1b-0a9f-4e8d-9c7b-5d4e3f2a1b00';
const UUID_SHARED = '5f4e3d2c-1b0a-4f9e-8d7c-6e5d4c3b2a11';
const UUID_UNKNOWN = '00000000-0000-4000-8000-000000000000';

const CALLER = { user_id: 1, group_ids: [4] };
const OTHER = { user_id: 109, group_ids: [] };

type FakeReport = {
  report_id: string;
  label: string;
  user_id?: number;
  group_id?: number | null;
  disabled: boolean;
  last_run_at: Date | null;
  recurrence: { freq: string } | null;
  mail_groups: { mail_group_id: number; label: string; mails: string[] }[];
  report_items: { report_item_id: string; class: string; hw_type: string; subsystem: string; type: string; format: string }[];
};

function report(partial: Partial<FakeReport> & { report_id: string; label: string }): FakeReport {
  return {
    disabled: false,
    last_run_at: null,
    recurrence: { freq: 'daily' },
    mail_groups: [{ mail_group_id: 25, label: 'lujelin', mails: ['hidden@example.com'] }],
    report_items: [{ report_item_id: 'ri-1', class: 'virtualization', hw_type: 'vmware', subsystem: 'vm', type: 'table', format: 'pdf' }],
    ...partial,
  };
}

const MINE = report({ report_id: UUID_MINE, label: 'mine', user_id: 1, group_id: null });
const THEIRS = report({ report_id: UUID_THEIRS, label: 'test-report', user_id: 109, group_id: null, mail_groups: [{ mail_group_id: 3, label: 'iva', mails: ['a@x', 'b@x'] }] });
const SHARED = report({ report_id: UUID_SHARED, label: 'Ema2SharedReport', user_id: 7, group_id: 4, mail_groups: [] });
const TWIN_A = report({ report_id: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeee1', label: 'twin', user_id: 1, group_id: null, mail_groups: [] });
const TWIN_B = report({ report_id: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeee2', label: 'twin', user_id: 1, group_id: null, mail_groups: [] });

const LUJELIN = { mail_group_id: 25, label: 'lujelin', user_id: 1, group_id: null, mails: ['hidden@example.com'] };
const FOREIGN_MAIL = { mail_group_id: 99, label: 'foreign', user_id: 109, group_id: null, mails: ['x@y'] };

function serviceWith(reports: ReturnType<typeof report>[], mailGroups: typeof LUJELIN[] = [LUJELIN]) {
  const reportRepo = {
    find: jest.fn(async ({ where }) => {
      const clauses = Array.isArray(where) ? where : [where];
      return reports.filter((row) => clauses.some((clause) => matchesWhere(row, clause)));
    }),
    findOne: jest.fn(async ({ where }) => reports.find((row) => row.report_id === where.report_id) ?? null),
    findOneBy: jest.fn(async (where) => reports.find((row) => row.report_id === where.report_id) ?? null),
  };
  const mailRepo = {
    find: jest.fn(async ({ where }) => {
      const clauses = Array.isArray(where) ? where : [where];
      return mailGroups.filter((row) => clauses.some((clause) => matchesWhere(row, clause)));
    }),
    findOneBy: jest.fn(async (where) => mailGroups.find((row) => row.mail_group_id === where.mail_group_id) ?? null),
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { service: new ReporterPublicService(reportRepo as any, mailRepo as any), reportRepo, mailRepo };
}

function operatorType(op: unknown): string | undefined {
  if (op == null || typeof op !== 'object') {
    return undefined;
  }
  return (op as { type?: string; _type?: string }).type ?? (op as { _type?: string })._type;
}

function operatorValue(op: unknown): unknown {
  if (op == null || typeof op !== 'object') {
    return op;
  }
  return (op as { value?: unknown; _value?: unknown }).value ?? (op as { _value?: unknown })._value;
}

function matchesWhere(row: { user_id?: number; group_id?: number | null }, clause: { user_id?: number; group_id?: unknown }) {
  if (clause.user_id != null && row.user_id !== clause.user_id) {
    return false;
  }
  const type = operatorType(clause.group_id);
  if (type === 'isNull') {
    return row.group_id == null;
  }
  if (type === 'in') {
    const values = operatorValue(clause.group_id);
    return Array.isArray(values) && values.includes(row.group_id);
  }
  return clause.group_id === undefined ? true : row.group_id === clause.group_id;
}

async function statusOf(promise: Promise<unknown>): Promise<number> {
  const error = await promise.then(() => null, (e) => e);
  expect(error).toBeInstanceOf(XormonException);
  return (error as XormonException).getStatus();
}

describe('ReporterPublicService', () => {
  it('lists only personal and shared-in-my-group reports; recipients have a count, never addresses', async () => {
    const { service } = serviceWith([MINE, THEIRS, SHARED]);
    const cards = await service.listReports(CALLER);
    expect(cards.map((row) => row.report_id).sort()).toEqual([UUID_MINE, UUID_SHARED].sort());
    expect(JSON.stringify(cards)).not.toContain('@');
    expect(cards.find((row) => row.report_id === UUID_MINE).recipients[0]).toEqual({
      mail_group_id: 25,
      label: 'lujelin',
      mails_count: 1,
    });
  });

  it('a personal report of someone else is 403 by id, 404 by label, and absent from the list', async () => {
    const { service } = serviceWith([MINE, THEIRS]);
    expect((await service.listReports(CALLER)).map((row) => row.label)).toEqual(['mine']);
    expect(await statusOf(service.getReport(CALLER, UUID_THEIRS))).toBe(HttpStatus.FORBIDDEN);
    expect(await statusOf(service.getReport(CALLER, 'test-report'))).toBe(HttpStatus.NOT_FOUND);
    expect(await statusOf(service.getReport(CALLER, UUID_UNKNOWN))).toBe(HttpStatus.FORBIDDEN);
  });

  it('a shared report in my group is visible; two visible reports with one label are 409', async () => {
    const { service } = serviceWith([SHARED, TWIN_A, TWIN_B]);
    expect((await service.getReport(CALLER, UUID_SHARED)).label).toBe('Ema2SharedReport');
    expect(await statusOf(service.getReport(CALLER, 'twin'))).toBe(HttpStatus.CONFLICT);
    expect((await service.listReports(CALLER, { label: 'twin' })).map((row) => row.report_id)).toHaveLength(2);
  });

  it('recipient by a hidden id is 403; an unused visible mail group lists as []', async () => {
    const { service } = serviceWith([MINE], [LUJELIN, FOREIGN_MAIL]);
    expect(await statusOf(service.listReports(CALLER, { recipient: '99' }))).toBe(HttpStatus.FORBIDDEN);
    expect(await service.listReports(CALLER, { recipient: 'lujelin' })).toEqual([
      expect.objectContaining({ report_id: UUID_MINE }),
    ]);
    const unused = serviceWith([SHARED], [LUJELIN]);
    expect(await unused.service.listReports(CALLER, { recipient: 'lujelin' })).toEqual([]);
  });

  it('schedule=none keeps reports without a recurrence; an unknown word is 400', async () => {
    const none = report({ report_id: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeee3', label: 'once', user_id: 1, group_id: null, recurrence: null, mail_groups: [] });
    const { service } = serviceWith([MINE, none]);
    expect((await service.listReports(CALLER, { schedule: 'none' })).map((row) => row.label)).toEqual(['once']);
    expect(await statusOf(service.listReports(CALLER, { schedule: 'hourly-ish' }))).toBe(HttpStatus.BAD_REQUEST);
  });

  it('schedule takes the freq word and the cadence form; a cadence nothing runs on is 200 and an empty list', async () => {
    const { service } = serviceWith([MINE]);

    expect((await service.listReports(CALLER, { schedule: 'daily' })).map((row) => row.label)).toEqual(['mine']);
    expect((await service.listReports(CALLER, { schedule: 'every 1 day' })).map((row) => row.label)).toEqual(['mine']);
    expect(await service.listReports(CALLER, { schedule: 'every 5 minutes' })).toEqual([]);
  });

  it('an unknown schedule is 400 listing the accepted forms and the schedules the visible reports carry', async () => {
    const { service } = serviceWith([MINE]);

    const error = await service.listReports(CALLER, { schedule: 'banana' }).then(() => null, (caught) => caught);

    expect(error).toBeInstanceOf(XormonException);
    expect(error.getStatus()).toBe(HttpStatus.BAD_REQUEST);
    expect(error.getResponse().message).toContain('every <N> minutes|hours|days');
    expect(error.getResponse().data.carried).toEqual(['daily']);
  });

  it('mail groups never put addresses on the card', async () => {
    const { service } = serviceWith([MINE], [LUJELIN]);
    const groups = await service.listMailGroups(CALLER);
    expect(groups).toEqual([{
      mail_group_id: 25,
      label: 'lujelin',
      mails_count: 1,
      shared: false,
      group_id: null,
      reports_count: 1,
    }]);
    expect(JSON.stringify(groups)).not.toContain('@');
    expect((await service.listMailGroups(OTHER))).toEqual([]);
  });

  it('mail groups take recipient as GET reports does — id or label — and also one address they send to', async () => {
    const { service } = serviceWith([MINE], [LUJELIN, FOREIGN_MAIL]);

    expect((await service.listMailGroups(CALLER, { recipient: 'lujelin' })).map((row) => row.mail_group_id)).toEqual([25]);
    expect((await service.listMailGroups(CALLER, { recipient: '25' })).map((row) => row.mail_group_id)).toEqual([25]);
    expect((await service.listMailGroups(CALLER, { recipient: 'Hidden@Example.com' })).map((row) => row.mail_group_id)).toEqual([25]);
    expect(JSON.stringify(await service.listMailGroups(CALLER, { recipient: 'hidden@example.com' }))).not.toContain('@');
  });

  it('a recipient no visible mail group answers to is 404; a hidden id is 403, as on GET reports', async () => {
    const { service } = serviceWith([MINE], [LUJELIN, FOREIGN_MAIL]);

    expect(await statusOf(service.listMailGroups(CALLER, { recipient: 'nobody@example.com' }))).toBe(HttpStatus.NOT_FOUND);
    expect(await statusOf(service.listMailGroups(CALLER, { recipient: '99' }))).toBe(HttpStatus.FORBIDDEN);
  });
});
