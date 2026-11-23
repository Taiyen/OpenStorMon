jest.mock('../../log/log.service', () => ({
  LogService: class LogService {},
}));
jest.mock('../common/public-item.resolver', () => ({
  PublicItemResolver: class PublicItemResolver {},
}));
jest.mock('../../acl/ACLCheck', () => ({
  ACLCheck: { filterItems: jest.fn(async (_groups: number[], ids: string[]) => ids) },
}));
jest.mock('../../../config/dataSource', () => ({
  getDataSource: () => ({ getRepository: () => ({ find: mockFind, findOne: mockFindOne }) }),
}));
jest.mock('../../../entity/objectItem.entity', () => ({ ObjectItem: class ObjectItem {} }));
jest.mock('../../../entity/log.entity', () => ({ Log: class Log {} }));
jest.mock('../../../entity/logAix.entity', () => ({ LogAix: class LogAix {} }));

import { LogPublicService } from './log.public.service';

const mockFind = jest.fn();
const mockFindOne = jest.fn();
const CALLER = { user_id: 1, group_ids: [5] };

function serviceWith(item: object, logs: { getLogs?: jest.Mock } = {}) {
  const logService = {
    getLogs: logs.getLogs ?? jest.fn(async () => []),
    getAixAgentLogs: jest.fn(async () => []),
  };
  const itemResolver = {
    validateSubject: jest.fn(async (subject: unknown) => subject),
    resolveNames: jest.fn(async () => [item]),
  };
  mockFind.mockResolvedValue([item]);
  return { logService, service: new LogPublicService(logService as never, itemResolver as never) };
}

describe('LogPublicService', () => {
  beforeEach(() => {
    mockFindOne.mockReset();
  });

  it('a machine without an OS agent is 200 empty with os_agent_not_present, not invented rows', async () => {
    const { service, logService } = serviceWith({ item_id: 'vm-1', label: 'app-01', hw_type: 'vmware', agent: null });

    const answer = await service.query(CALLER, { names: ['app-01'], start: 1, end: 2 });

    expect(answer).toEqual({ items: [], reason: 'os_agent_not_present' });
    expect(logService.getLogs).not.toHaveBeenCalled();
  });

  it('a severity filter on AIX is refused, not silently dropped', async () => {
    const { service } = serviceWith({ item_id: 'lpar-1', label: 'p10-aix72', hw_type: 'power' });

    await expect(service.query(CALLER, { names: ['p10-aix72'], start: 1, end: 2, source: 'aix', severity: 'error' }))
      .rejects.toThrow('AIX log rows have no severity');
  });

  it('a Solaris item that is not the osagent one has nothing to ask', async () => {
    const { service, logService } = serviceWith({ item_id: 'sol-1', label: 'sol11', hw_type: 'solaris', subsystem: 'zone' });

    const answer = await service.query(CALLER, { names: ['sol11'], start: 1, end: 2 });

    expect(answer).toEqual({ items: [], reason: 'os_agent_not_present' });
    expect(logService.getLogs).not.toHaveBeenCalled();
  });

  it('a Linux machine that never wrote a row says so; an empty window alone does not', async () => {
    const item = { item_id: 'lin-1', label: 'ng-jindra', hw_type: 'linux', subsystem: 'server' };

    mockFindOne.mockResolvedValue(null);
    expect(await serviceWith(item).service.query(CALLER, { names: ['ng-jindra'], start: 1, end: 2 }))
      .toEqual({ items: [], reason: 'os_agent_not_present' });

    mockFindOne.mockResolvedValue({ item_id: 'lin-1' });
    expect(await serviceWith(item).service.query(CALLER, { names: ['ng-jindra'], start: 1, end: 2 }))
      .toEqual({ items: [] });
  });
});
