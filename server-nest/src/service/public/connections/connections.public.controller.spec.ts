jest.mock('@xormon/pipe/joiValidation.pipe', () => ({ JoiValidationPipe: class JoiValidationPipe { constructor(public schema: unknown) {} transform(value: unknown) { return value; } } }));
jest.mock('./connections.public.service', () => ({ ConnectionsPublicService: class ConnectionsPublicService {} }));
jest.mock('../common/public-caller', () => ({ requirePublicCaller: async () => ({ user_id: 7, group_ids: [1] }) }));
jest.mock('../common/object-pages-by-id', () => ({ pagesOfIds: (...args: unknown[]) => mockPagesOfIds(...args) }));

import { HttpStatus } from '@nestjs/common';
import { Request } from 'express';
import { ConnectionsPublicController } from './connections.public.controller';

const mockPagesOfIds = jest.fn();

const ROW = {
  connection_id: 'h-1', name: 'array-1', platform: 'vspg', platform_label: 'VSP G', class: 'storage', class_label: 'Storage',
  enabled: true, last_data_at: null, status: null, open_problems: [],
  objects: { count: 12, devices: [{ item_id: 'dev-1', label: 'array-1' }] },
};

describe('GET connections', () => {
  it("each device a connection names gets its UI page, read once; the connection's fields stay", async () => {
    mockPagesOfIds.mockResolvedValue(new Map([['dev-1', '/storage/type/vspg/device?item_id=dev-1']]));
    const list = jest.fn(async () => [JSON.parse(JSON.stringify(ROW))]);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const answer = await new ConnectionsPublicController({ list } as any).list({ headers: {} } as Request, {});

    expect(answer.statusCode).toBe(HttpStatus.OK);
    expect(answer.data).toEqual([{ ...ROW, objects: { count: 12, devices: [{ item_id: 'dev-1', label: 'array-1', ui_path: '/storage/type/vspg/device?item_id=dev-1' }] } }]);
    expect(mockPagesOfIds).toHaveBeenCalledTimes(1);
  });
});
