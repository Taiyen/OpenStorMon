jest.mock('@xormon/pipe/joiValidation.pipe', () => ({ JoiValidationPipe: class JoiValidationPipe { constructor(public schema: unknown) {} transform(value: unknown) { return value; } } }));
jest.mock('./health-history.public.service', () => ({ HealthHistoryPublicService: class HealthHistoryPublicService {} }));
jest.mock('../common/public-caller', () => ({ requirePublicCaller: async () => ({ user_id: 7, group_ids: [1] }) }));
jest.mock('../architecture/object-display.public', () => ({
  PublicObjectDisplay: { for: (...args: unknown[]) => mockDisplayFor(...args) },
}));

import { HttpStatus } from '@nestjs/common';
import { Request } from 'express';
import { HealthHistoryPublicController } from './health-history.public.controller';

const mockDisplayFor = jest.fn();
type Keys = { item_id?: string; hw_type?: string; subsystem?: string };

const ROWS = [
  { item_id: 'vm-1', label: 'db01', hw_type: 'vmware', subsystem: 'vm', changes: 1, periods: 1, ms_in_state: { error: 60_000 }, events: [], events_total: 1 },
  { item_id: 'lib-1', label: 'tape01', hw_type: 'ibmts4500', subsystem: 'device', changes: 0, periods: 0, ms_in_state: {}, events: [], events_total: 0 },
];

beforeEach(() => {
  mockDisplayFor.mockReset();
  // NG's UI page as the fake display reads it: none for the tape library
  mockDisplayFor.mockImplementation(async () => ({
    displayOf: (keys: Keys) => ({ ui_path: keys.hw_type === 'ibmts4500' ? null : `/virtualization/${keys.hw_type}/${keys.subsystem}?item_id=${keys.item_id}` }),
  }));
});

describe('POST health_history', () => {
  it("each row keeps its fields and ends with its object's UI page, read once for the answer", async () => {
    const read = jest.fn(async () => ROWS.map((row) => ({ ...row })));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const answer = await new HealthHistoryPublicController({ read } as any).read({ headers: {} } as Request, { item_ids: ['vm-1', 'lib-1'] });

    expect(answer.statusCode).toBe(HttpStatus.OK);
    expect(answer.data).toEqual([
      { ...ROWS[0], ui_path: '/virtualization/vmware/vm?item_id=vm-1' },
      // NG has no page for it: null, never a guess
      { ...ROWS[1], ui_path: null },
    ]);
    expect(Object.keys(answer.data[0])).toEqual([...Object.keys(ROWS[0]), 'ui_path']);
    expect(mockDisplayFor).toHaveBeenCalledTimes(1);
  });

  it('no rows: nothing is read for pages', async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const answer = await new HealthHistoryPublicController({ read: async () => [] } as any).read({ headers: {} } as Request, {});
    expect(answer.data).toEqual([]);
    expect(mockDisplayFor).not.toHaveBeenCalled();
  });
});
