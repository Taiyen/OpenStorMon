jest.mock('../../acl/ACLCheck', () => ({
  ACLCheck: { filterItems: jest.fn(async (_groups: number[], ids: string[]) => ids) },
}));
jest.mock('../../../config/License', () => ({
  License: { checkTechnology: jest.fn(async () => true) },
}));
jest.mock('../common/public-item.resolver', () => ({
  PublicItemResolver: class PublicItemResolver {},
}));
jest.mock('../../menu/menu/Advisor', () => ({
  Advisor: class Advisor {
    constructor(private readonly hwType: string) {}
    supportedKinds() { return this.hwType === 'xenserver' ? [] : ['vm']; }
    kindSupported() { return this.hwType !== 'xenserver'; }
  },
  errorNoAvailablePerfData: class errorNoAvailablePerfData extends Error {},
}));

import { HttpStatus } from '@nestjs/common';
import { XormonException } from '../../../exception/xormon.exception';
import { AdvisorPublicService, toPublicAdvisorItem } from './advisor.public.service';

const CALLER = { user_id: 1, group_ids: [5] };

describe('AdvisorPublicService', () => {
  const service = new AdvisorPublicService({} as never);

  it('names XenServer in 400 instead of inventing a table', async () => {
    try {
      await service.query(CALLER, { hw_type: 'xenserver', kind: 'vm' });
      throw new Error('expected 400');
    } catch (err) {
      expect(err).toBeInstanceOf(XormonException);
      expect((err as XormonException).getStatus()).toBe(HttpStatus.BAD_REQUEST);
      expect(((err as XormonException).getResponse() as { message: string }).message).toContain('xenserver');
    }
  });

  it('memory is null when the page had no agent numbers', () => {
    const row = toPublicAdvisorItem({
      item_id: 'vm-1',
      label: 'docker-dev',
      parent: 'cluster-a',
      score: 4,
      cpuCurrent: 4,
      memoryCurrent: null,
      cpuAdvice: { entitlement: 'ok', virtualProcessor: 2, VPDiff: -2, statusVp: 'noted', tooltipVp: 'save' },
      memoryAdvice: { ram: '-', ramDiff: '-' },
    });

    expect(row.cpu).toEqual({
      current: 4,
      advice: 2,
      diff: -2,
      status: 'noted',
      reason: 'save',
    });
    expect(row.memory).toBeNull();
  });
});
