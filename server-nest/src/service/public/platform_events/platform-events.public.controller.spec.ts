const mockCaller = { user_id: 7, group_ids: [5] };

jest.mock('../common/public-caller', () => ({ requirePublicCaller: jest.fn(async () => mockCaller) }));
jest.mock('./platform-events.public.service', () => ({ PlatformEventsPublicService: class {} }));

import { requirePublicCaller } from '../common/public-caller';
import { PLATFORM_EVENTS_BODY_SCHEMA, PlatformEventsPublicController } from './platform-events.public.controller';

describe('PlatformEventsPublicController', () => {
  it("reads with the rights of the key's own user", async () => {
    const query = jest.fn(async () => ({ count: 0 }));
    const controller = new PlatformEventsPublicController({ query } as never);
    const request = { headers: {} } as never;
    const body = { item_ids: ['ntnx-1'] } as never;

    const answer = await controller.query(request, body);

    expect(requirePublicCaller).toHaveBeenCalledWith(request);
    expect(query).toHaveBeenCalledWith(mockCaller, body);
    expect(answer).toEqual({ statusCode: 200, data: { count: 0 } });
  });

  it('reads nothing for a key whose user is gone', async () => {
    (requirePublicCaller as jest.Mock).mockRejectedValueOnce(new Error('Unauthorized'));
    const query = jest.fn();
    const controller = new PlatformEventsPublicController({ query } as never);
    await expect(controller.query({} as never, {} as never)).rejects.toThrow('Unauthorized');
    expect(query).not.toHaveBeenCalled();
  });

  it.each([
    [{ item_ids: ['a'], subject: { hw_type: 'nutanix' } }],
    [{ from: 1 }],
    [{ item_ids: [] }],
    [{ limit: 501 }],
    [{ order: 'by_severity' }],
    [{ match: [{ column: 'Severity', values: [] }] }],
    [{ item_ids: Array.from({ length: 51 }, (_v, at) => `id-${at}`) }],
  ])('refuses the body %j', (body) => {
    expect(PLATFORM_EVENTS_BODY_SCHEMA.validate(body).error).toBeDefined();
  });

  it.each([
    [{}],
    [{ item_ids: ['a'], from: 0, to: 1, match: [{ column: 'Severity', values: ['kCritical'] }], text: 'disk', count: true }],
    [{ subject: { hw_type: 'openshift', subsystem: 'cluster' }, order: 'oldest_first', page: 2, limit: 500, facets: true }],
  ])('takes the body %j', (body) => {
    expect(PLATFORM_EVENTS_BODY_SCHEMA.validate(body).error).toBeUndefined();
  });
});
