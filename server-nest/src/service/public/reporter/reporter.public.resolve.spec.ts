import { HttpStatus } from '@nestjs/common';
import { XormonException } from '../../../exception/xormon.exception';
import {
  isReportUuid,
  isReportVisible,
  pickUniqueVisibleByLabel,
  toReportCandidate,
} from './reporter.public.resolve';

const CALLER = { user_id: 1, group_ids: [4] };

describe('reporter.public.resolve', () => {
  it('a personal report is visible only to its owner; a shared one only to the user-group', () => {
    expect(isReportVisible({ user_id: 1, group_id: null }, CALLER)).toBe(true);
    expect(isReportVisible({ user_id: 109, group_id: null }, CALLER)).toBe(false);
    expect(isReportVisible({ user_id: 7, group_id: 4 }, CALLER)).toBe(true);
    expect(isReportVisible({ user_id: 7, group_id: 9 }, CALLER)).toBe(false);
  });

  it('a uuid-shaped ref is treated as an id', () => {
    expect(isReportUuid('aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee')).toBe(true);
    expect(isReportUuid('test-report')).toBe(false);
  });

  it('pickUniqueVisibleByLabel is 404 / the row / 409', () => {
    const rows = [
      { report_id: 'r1', label: 'daily', group_id: 4, recurrence: { freq: 'daily' } },
      { report_id: 'r2', label: 'daily', group_id: null, recurrence: { freq: 'daily' } },
    ];
    try {
      pickUniqueVisibleByLabel(rows, 'missing', 'Report not found', 'Multiple reports match this label', toReportCandidate);
      throw new Error('expected 404');
    } catch (error) {
      expect(error).toBeInstanceOf(XormonException);
      expect((error as XormonException).getStatus()).toBe(HttpStatus.NOT_FOUND);
    }
    expect(pickUniqueVisibleByLabel([rows[0]], 'daily', 'Report not found', 'Multiple reports match this label', toReportCandidate)).toBe(rows[0]);
    try {
      pickUniqueVisibleByLabel(rows, 'daily', 'Report not found', 'Multiple reports match this label', toReportCandidate);
      throw new Error('expected 409');
    } catch (error) {
      expect(error).toBeInstanceOf(XormonException);
      expect((error as XormonException).getStatus()).toBe(HttpStatus.CONFLICT);
      expect((error as XormonException).getResponse() as { data: unknown[] }).toEqual(expect.objectContaining({ data: expect.any(Array) }));
      expect(((error as XormonException).getResponse() as { data: unknown[] }).data).toHaveLength(2);
    }
  });
});
