jest.mock('@xormon/pipe/joiValidation.pipe', () => ({ JoiValidationPipe: class JoiValidationPipe { constructor(public schema: unknown) {} transform(value: unknown) { return value; } } }));
jest.mock('./data-status.public.service', () => ({ DataStatusPublicService: class DataStatusPublicService {} }));
jest.mock('../common/public-caller', () => ({ requirePublicCaller: async () => ({ user_id: 7, group_ids: [1] }) }));
jest.mock('../common/object-pages-by-id', () => ({ pagesOfIds: (...args: unknown[]) => mockPagesOfIds(...args) }));

import { HttpStatus } from '@nestjs/common';
import { Request } from 'express';
import { DataStatusPublicController } from './data-status.public.controller';

const mockPagesOfIds = jest.fn();

const ROW = {
  asked_item_ids: ['vol-1'],
  connection: { hostcfg_id: 'h-1', label: 'array-1', hw_type: 'vspg', hw_type_label: 'VSP G', enabled: true, ignored: false, ignore_reason: null },
  recorded_for: { item_id: 'dev-1', label: 'array-1' },
  devices: [{ item_id: 'dev-1', label: 'array-1' }, { item_id: 'dev-2', label: 'array-2' }],
  state: { connection: null, data: null },
  last_success_at: null,
  runs: null,
};

describe('POST data_status', () => {
  it('the objects a row names get their UI page, read once; every other field stays as it was', async () => {
    mockPagesOfIds.mockResolvedValue(new Map([['dev-1', '/storage/type/vspg/device?item_id=dev-1'], ['dev-2', null]]));
    const read = jest.fn(async () => [JSON.parse(JSON.stringify(ROW)), { ...JSON.parse(JSON.stringify(ROW)), recorded_for: null, devices: [] }]);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const answer = await new DataStatusPublicController({ read } as any).read({ headers: {} } as Request, { item_ids: ['vol-1'] });

    expect(answer.statusCode).toBe(HttpStatus.OK);
    expect(answer.data[0]).toEqual({
      ...ROW,
      recorded_for: { item_id: 'dev-1', label: 'array-1', ui_path: '/storage/type/vspg/device?item_id=dev-1' },
      devices: [
        { item_id: 'dev-1', label: 'array-1', ui_path: '/storage/type/vspg/device?item_id=dev-1' },
        // NG has no page for it: null, never a guess
        { item_id: 'dev-2', label: 'array-2', ui_path: null },
      ],
    });
    expect(answer.data[1]).toMatchObject({ recorded_for: null, devices: [] });
    expect(mockPagesOfIds).toHaveBeenCalledTimes(1);
    expect(mockPagesOfIds.mock.calls[0][0]).toEqual(['dev-1', 'dev-1', 'dev-2', undefined]);
  });
});
