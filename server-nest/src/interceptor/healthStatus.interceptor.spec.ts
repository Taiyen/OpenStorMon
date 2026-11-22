jest.mock('@entity/user.entity', () => ({ User: class User {} }));
jest.mock('@dto/menuResponse.dto', () => ({}));
jest.mock('@xormon/service/acl/ACLCheck', () => ({
  ACLCheck: { getItemStatus: jest.fn(), getHwTypeStatus: jest.fn() },
}));
jest.mock('@xormon/service/users/User', () => ({ User: { getUserByRequest: jest.fn() } }));
jest.mock('@xormon/service/public/ApiKey', () => ({ ApiKey: { getUserByRequest: jest.fn() } }));

import { ExecutionContext, HttpStatus } from '@nestjs/common';
import { lastValueFrom, of } from 'rxjs';
import { ITEM_STATUS } from '@const/aclResponse.constants';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import { ApiKey } from '@xormon/service/public/ApiKey';
import { User } from '@xormon/service/users/User';
import { HealthStatusInterceptor } from './healthStatus.interceptor';

const ADMIN = { user_id: 1, groups: [{ group_id: 1 }] };
const RESTRICTED = { user_id: 7, groups: [{ group_id: 7 }] };
const VISIBLE_IDS = new Set(['hc-seen']);
const VISIBLE_HW_TYPES = new Set(['netbackup']);

function device(item_id: string | undefined, status: string, hw_type = 'ibmts4500') {
  return { item_id, label: `device ${item_id ?? hw_type}`, hw_type, status, updatedAt: 1 };
}

/** The buckets exactly as HealthStatusPublicController answers them, counted before any access check. */
function listAnswer() {
  const seen = device('hc-seen', 'error');
  const hidden = [device('hc-hidden-1', 'error'), device('hc-hidden-2', 'error')];
  const hiddenWarning = device('hc-hidden-3', 'warning');
  const byPlatform = device(undefined, 'ok', 'netbackup');
  return {
    statusCode: HttpStatus.OK,
    data: [
      { status: 'OK', count: 1, devices: [byPlatform] },
      { status: 'WARNING', count: 1, devices: [hiddenWarning] },
      { status: 'ERROR', count: 3, devices: [seen, ...hidden] },
      { status: 'UNKNOWN', count: 0, devices: [] },
    ],
  };
}

function contextFor(url: string): ExecutionContext {
  const request = { url, headers: {} };
  return {
    switchToHttp: () => ({ getRequest: () => request, getResponse: () => ({ req: request }) }),
    getHandler: () => function getHealthStatus() { },
  } as unknown as ExecutionContext;
}

async function through(url: string, answer: ReturnType<typeof listAnswer>) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const interceptor = new HealthStatusInterceptor({} as any);
  const stream = await interceptor.intercept(contextFor(url), { handle: () => of(answer) });
  return lastValueFrom(stream);
}

describe('HealthStatusInterceptor', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (ACLCheck.getItemStatus as jest.Mock).mockImplementation(async (_groups: number[], itemId: string) => (
      VISIBLE_IDS.has(itemId) ? ITEM_STATUS.granted : ITEM_STATUS.denied
    ));
    (ACLCheck.getHwTypeStatus as jest.Mock).mockImplementation(async (_groups: number[], hwType: string) => (
      VISIBLE_HW_TYPES.has(hwType) ? ITEM_STATUS.granted : ITEM_STATUS.denied
    ));
  });

  it('a restricted user gets each count equal to the devices it may see, never the count before the access check', async () => {
    (ApiKey.getUserByRequest as jest.Mock).mockResolvedValue(RESTRICTED);

    const answer = await through('/api/public/v1/health_status', listAnswer());

    expect(answer.statusCode).toBe(HttpStatus.OK);
    for (const bucket of answer.data) {
      expect(bucket.count).toBe(bucket.devices.length);
    }
    expect(answer.data.find((bucket) => bucket.status === 'ERROR')).toEqual({ status: 'ERROR', count: 1, devices: [device('hc-seen', 'error')] });
    expect(answer.data.find((bucket) => bucket.status === 'OK')).toEqual({ status: 'OK', count: 1, devices: [device(undefined, 'ok', 'netbackup')] });
    expect(JSON.stringify(answer)).not.toContain('hc-hidden');
    expect(ApiKey.getUserByRequest).toHaveBeenCalledWith(expect.anything(), true);
    expect(User.getUserByRequest).not.toHaveBeenCalled();
  });

  it('a bucket with nothing the restricted user may see stays, counted 0, as the admin gets it', async () => {
    (ApiKey.getUserByRequest as jest.Mock).mockResolvedValue(RESTRICTED);

    const answer = await through('/api/public/v1/health_status', listAnswer());

    expect(answer.data.map((bucket) => bucket.status)).toEqual(['OK', 'WARNING', 'ERROR', 'UNKNOWN']);
    expect(answer.data.find((bucket) => bucket.status === 'WARNING')).toEqual({ status: 'WARNING', count: 0, devices: [] });
  });

  it('one severity for a restricted user who sees none of its devices is that bucket counted 0', async () => {
    (ApiKey.getUserByRequest as jest.Mock).mockResolvedValue(RESTRICTED);
    const errorOnly = { statusCode: HttpStatus.OK, data: [{ status: 'ERROR', count: 2, devices: [device('hc-hidden-1', 'error'), device('hc-hidden-2', 'error')] }] };

    const answer = await through('/api/public/v1/health_status/error', errorOnly);

    expect(answer).toEqual({ statusCode: HttpStatus.OK, data: [{ status: 'ERROR', count: 0, devices: [] }] });
  });

  it('the admin group gets the answer untouched, without an access check', async () => {
    (ApiKey.getUserByRequest as jest.Mock).mockResolvedValue(ADMIN);
    const original = listAnswer();

    const answer = await through('/api/public/v1/health_status', original);

    expect(answer).toBe(original);
    expect(answer.data.find((bucket) => bucket.status === 'ERROR').count).toBe(3);
    expect(ACLCheck.getItemStatus).not.toHaveBeenCalled();
    expect(ACLCheck.getHwTypeStatus).not.toHaveBeenCalled();
  });
});
