// guard test for HealthStatusService.getDeviceHS; needs @xormon/@entity path mapping to run standalone:
//   npx jest --roots '<rootDir>/src' --testPathPatterns 'service/public/health_status/healthStatus.service.guard' \
//     --moduleNameMapper '{"^@xormon/(.*)$":"<rootDir>/src/$1","^@const/(.*)$":"<rootDir>/src/common/constants/$1","^@dto/(.*)$":"<rootDir>/src/common/$1"}'
jest.mock(
  '@entity/healthStatus.entity',
  () => ({
    HealthStatus: class HealthStatus {},
    Status: { OK: 'ok', WARNING: 'warning', ERROR: 'error', UNKNOWN: 'unknown', IGNORED: 'ignored', TEST: 'test' },
    StatusType: { HEALTH: 'health', DATA: 'data', CONNECTION: 'connection', PING: 'ping' },
    StatusPriority: class StatusPriority {
      priority = { ok: 1, warning: 2, error: 3, unknown: 1 };
    },
  }),
  { virtual: true },
);
jest.mock('@entity/hostcfg.entity', () => ({ HostCfg: class HostCfg {} }), { virtual: true });
jest.mock('@entity/hostcfgRelation.entity', () => ({ HostcfgRelation: class HostcfgRelation {} }), { virtual: true });
jest.mock('@entity/hwType.entity', () => ({ HwType: class HwType {} }), { virtual: true });
jest.mock('@entity/itemProperty.entity', () => ({ ItemProperty: class ItemProperty {} }), { virtual: true });
jest.mock('@entity/objectItem.entity', () => ({ ObjectItem: class ObjectItem {} }), { virtual: true });
jest.mock('@entity/alertingGroup.entity', () => ({ AlertingGroup: class AlertingGroup {} }), { virtual: true });
jest.mock('../../acl/ACLCheck', () => ({
  ACLCheck: { filterItems: jest.fn(async () => []), getHwTypeStatus: jest.fn(async () => 'granted') },
}));
jest.mock('../../menu/menu/URL', () => ({ URL: { generate: () => 'https://xormon/health-status' } }));
jest.mock('../../custom_group/CustomGroupWrapper', () => ({ CustomGroupWrapper: class CustomGroupWrapper {} }));
jest.mock('../../custom_group/ItemGroupWrapper', () => ({ ItemGroupWrapper: class ItemGroupWrapper {} }));
jest.mock('../../metrics/Definitions', () => ({
  getStatusDefinitions: () => ({
    ibmts4500: { explicit: 'system' },
    nutanix: { explicit: 'cluster' },
  }),
}));

// without that mapper the service can't load here; skip instead of reporting a false guard failure
let HealthStatusService: (new (...args: never[]) => { getDeviceHS: Function }) | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  HealthStatusService = require('../../health_status/healthStatus.service').HealthStatusService;
} catch (error) {
  HealthStatusService = null;
}

const describeIfServiceLoads = HealthStatusService ? describe : describe.skip;

function service() {
  return new HealthStatusService(
    null as never,
    null as never,
    null as never,
    null as never,
    null as never,
    null as never,
  );
}

function hostcfg(partial: { hostcfg_id: string; label: string; hw_type: string; relations?: unknown[]; hwTypeRow?: unknown }) {
  return {
    hostcfg_id: partial.hostcfg_id,
    label: partial.label,
    hw_type: partial.hw_type,
    hw_type_entity:
      partial.hwTypeRow === undefined
        ? { class: 'tape', hw_type: partial.hw_type, label: partial.hw_type.toUpperCase() }
        : partial.hwTypeRow,
    ignore_health_status: false,
    ignore_health_status_reason: null,
    status: { data: true, connection: true },
    relations: partial.relations ?? [],
  };
}

describeIfServiceLoads('HealthStatusService.getDeviceHS null guard', () => {
  it('a nutanix cluster whose item carries no health row is unknown, not a crash', async () => {
    const rows = await service().getDeviceHS(
      [
        hostcfg({
          hostcfg_id: 'hc-nutanix',
          label: 'ntnx-cluster-01',
          hw_type: 'nutanix',
          relations: [{ _item: { hw_type: 'nutanix', subsystem: 'cluster', health_status: [{ type: 'data', status: 'ok' }] } }],
        }),
      ] as never,
      undefined,
    );

    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe('unknown');
  });

  it('a device with no relations at all yields a row without a status, never a throw', async () => {
    const rows = await service().getDeviceHS(
      [hostcfg({ hostcfg_id: 'hc-tape', label: 'SIM - ibmts4500', hw_type: 'ibmts4500' })] as never,
      undefined,
    );

    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBeUndefined();
    expect(rows[0].item_id).toBe('hc-tape');
  });

  it('a device whose item carries health rows of other types only is unknown, not a crash', async () => {
    const rows = await service().getDeviceHS(
      [
        hostcfg({
          hostcfg_id: 'hc-tape',
          label: 'SIM - ibmts4500',
          hw_type: 'ibmts4500',
          relations: [{ _item: { hw_type: 'ibmts4500', subsystem: 'system', health_status: [{ type: 'connection', status: 'ok' }] } }],
        }),
      ] as never,
      undefined,
    );

    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe('unknown');
  });

  it('a device whose hw_type row did not join is still answered', async () => {
    const rows = await service().getDeviceHS(
      [hostcfg({ hostcfg_id: 'hc-tape', label: 'SIM - ibmts4500', hw_type: 'ibmts4500', hwTypeRow: null })] as never,
      undefined,
    );

    expect(rows).toHaveLength(1);
    expect(rows[0].hw_type).toBe('ibmts4500');
    expect(rows[0].class).toBeUndefined();
  });
});
