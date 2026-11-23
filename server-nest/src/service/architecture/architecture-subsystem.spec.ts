jest.mock('../metrics/Classes', () => ({}));
jest.mock('../metrics/MetricsWrapper', () => ({ MetricsWrapper: {} }));
jest.mock('../metrics/Definitions', () => ({}));
jest.mock('../configuration/App', () => ({ App: {} }));
jest.mock('../configuration/PM', () => ({ PM: {} }));
jest.mock('../configuration/Item', () => ({}));
jest.mock('../users/User', () => ({ User: class {} }));
jest.mock('./Architecture', () => ({ Architecture: {} }));
jest.mock('../public/hostcfg/publicApiMap', () => ({}));
jest.mock('../../config/dataSource', () => ({}));

import { NotFoundException } from '@nestjs/common';
import { ArchitectureService } from './architecture.service';

describe('canonical subsystem keys', () => {
  let service: ArchitectureService;

  beforeEach(() => {
    service = Object.create(ArchitectureService.prototype);
    service.getSubsystems = jest.fn().mockResolvedValue([
      { subsystem: 'vm' }, { subsystem: 'resourcePool' },
    ]);
  });

  it.each(['resourcePool', 'resourcepool', 'RESOURCEPOOL'])('returns the stored key for %s', async (key) => {
    expect(await service.checkSubsystem('morpheus', key)).toBe('resourcePool');
    expect(service.getSubsystems).toHaveBeenCalledWith(false, undefined, 'morpheus');
  });

  it('preserves lower-case keys and still refuses unknown kinds', async () => {
    expect(await service.checkSubsystem('morpheus', 'VM')).toBe('vm');
    await expect(service.checkSubsystem('morpheus', 'vme_vm')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('passes the canonical key through combined validation', async () => {
    service.checkClass = jest.fn().mockResolvedValue('virtualization');
    service.checkHwType = jest.fn().mockResolvedValue('morpheus');
    expect(await service.checkClassHwTypeSubsystem('virtualization', 'morpheus', 'resourcepool'))
      .toEqual(['virtualization', 'morpheus', 'resourcePool']);
  });

  it.each([['resourcePool', 'resourcepool'], ['resourcepool', 'resourcePool']])(
    'keeps exact matches and refuses an ambiguous case-fold for %s / %s', async (first, second) => {
      service.getSubsystems = jest.fn().mockResolvedValue([{ subsystem: first }, { subsystem: second }]);
      expect(await service.checkSubsystem('morpheus', first)).toBe(first);
      expect(await service.checkSubsystem('morpheus', second)).toBe(second);
      await expect(service.checkSubsystem('morpheus', 'RESOURCEPOOL')).rejects.toBeInstanceOf(NotFoundException);
    });
});
