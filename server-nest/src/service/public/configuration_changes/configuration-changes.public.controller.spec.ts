const mockCaller = { user_id: 7, group_ids: [5] };

jest.mock('../common/public-caller', () => ({ requirePublicCaller: jest.fn(async () => mockCaller) }));
jest.mock('./configuration-changes.public.service', () => ({ ConfigurationChangesPublicService: class {} }));

import { requirePublicCaller } from '../common/public-caller';
import { ConfigurationChangesPublicController } from './configuration-changes.public.controller';

describe('ConfigurationChangesPublicController', () => {
  it("reads with the rights of the key's own user, never with the request alone", async () => {
    const query = jest.fn(async () => ({ items: [] }));
    const controller = new ConfigurationChangesPublicController({ query } as never);
    const request = { headers: {} } as never;
    const body = { all: true, start: 0, end: 1 } as never;

    const answer = await controller.query(request, body);

    expect(requirePublicCaller).toHaveBeenCalledWith(request);
    expect(query).toHaveBeenCalledWith(mockCaller, body);
    expect(answer).toEqual({ statusCode: 200, data: { items: [] } });
  });

  it('reads nothing for a key whose user is gone', async () => {
    (requirePublicCaller as jest.Mock).mockRejectedValueOnce(new Error('Unauthorized'));
    const query = jest.fn();
    const controller = new ConfigurationChangesPublicController({ query } as never);

    await expect(controller.query({} as never, { all: true, start: 0, end: 1 } as never)).rejects.toThrow('Unauthorized');
    expect(query).not.toHaveBeenCalled();
  });
});
