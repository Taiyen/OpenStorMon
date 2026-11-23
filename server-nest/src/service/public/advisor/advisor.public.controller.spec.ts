jest.mock('@xormon/pipe/joiValidation.pipe', () => ({ JoiValidationPipe: class JoiValidationPipe { constructor(public schema: unknown) {} transform(value: unknown) { return value; } } }));
jest.mock('./advisor.public.service', () => ({ AdvisorPublicService: class AdvisorPublicService {} }));
jest.mock('../common/public-caller', () => ({ requirePublicCaller: async () => ({ user_id: 7, group_ids: [1] }) }));
jest.mock('../architecture/object-display.public', () => ({
  PublicObjectDisplay: { for: (...args: unknown[]) => mockDisplayFor(...args) },
}));

import { HttpStatus } from '@nestjs/common';
import { Request } from 'express';
import { AdvisorPublicController } from './advisor.public.controller';

const mockDisplayFor = jest.fn();
type Keys = { item_id?: string; hw_type?: string; subsystem?: string };

const ITEM = { item_id: 'vm-1', label: 'db01', parent: 'esxi-01', score: 3,
  cpu: { current: 8, advice: 4, diff: -4, status: 'over', reason: null }, memory: null };

beforeEach(() => {
  mockDisplayFor.mockReset();
  mockDisplayFor.mockImplementation(async () => ({
    displayOf: (keys: Keys) => ({ ui_path: `/virtualization/${keys.hw_type}/${keys.subsystem}?item_id=${keys.item_id}` }),
  }));
});

describe('POST advisor', () => {
  it("each row ends with its object's UI page, read by the asked platform and kind; the rest of the answer stays", async () => {
    const data = { hw_type: 'vmware', kind: 'vm', window: 'week', items: [{ ...ITEM }], savings: null };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const answer = await new AdvisorPublicController({ query: async () => data } as any).query({ headers: {} } as Request, { hw_type: 'vmware', kind: 'vm' });

    expect(answer.statusCode).toBe(HttpStatus.OK);
    expect(answer.data).toEqual({ ...data, items: [{ ...ITEM, ui_path: '/virtualization/vmware/vm?item_id=vm-1' }] });
    expect(mockDisplayFor.mock.calls[0][0]).toEqual([{ item_id: 'vm-1', hw_type: 'vmware', subsystem: 'vm' }]);
  });

  it('an answer without rows (not generated yet) stays as it was and reads nothing', async () => {
    const data = { hw_type: 'vmware', kind: 'vm', window: 'week', items: [], savings: null, reason: 'not_generated_yet' };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const answer = await new AdvisorPublicController({ query: async () => data } as any).query({ headers: {} } as Request, { hw_type: 'vmware', kind: 'vm' });
    expect(answer.data).toEqual(data);
    expect(mockDisplayFor).not.toHaveBeenCalled();
  });
});
