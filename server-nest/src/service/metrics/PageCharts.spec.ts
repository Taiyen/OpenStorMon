// the real class definitions, as NG loads them; only the DB and modules that need a running NG are stand-ins
jest.mock('@xormon/config/dataSource', () => ({ getDataSource: jest.fn() }));
jest.mock('@xormon/service/architecture/Architecture', () => ({ Architecture: { getClasses: jest.fn(async () => []) } }));
jest.mock('./Heartbeat', () => ({ Heartbeat: {} }));
jest.mock('./Metric', () => ({ Metric: {} }));
jest.mock('../menu/menu/Top', () => ({}));
// uuid ships ESM only, and dayjs can't be resolved from the shared common/ folder under jest
jest.mock('uuid', () => ({ v4: () => '00000000-0000-4000-8000-000000000000', v5: () => '00000000-0000-5000-8000-000000000000' }));
jest.mock('@common/util/DateUtil', () => ({ DateUtil: {} }));

import { ClassKey } from '@const/class.constants';
import { MetadataRegistry } from './MetadataRegistry';
import { PageChart, PageCharts } from './PageCharts';
import { MetricsWrapper } from './MetricsWrapper';

function named(rows: PageChart[], title: string, place?: string): PageChart {
  const found = rows.filter((row) => row.title === title && (!place || row.place === place));
  expect(found).toHaveLength(1);
  return found[0];
}

describe('the FortiGate device', () => {
  const rows = PageCharts.of(ClassKey.LAN, 'fortigate', 'device');

  it('"WAN Data [b]" draws data in and out of the physical interfaces, as their total', () => {
    expect(named(rows, 'WAN Data [b]')).toEqual({
      title: 'WAN Data [b]',
      within: null,
      place: 'overview',
      metrics: [{ metric: 'bits_data_in', subsystem: 'physical' }, { metric: 'bits_data_out', subsystem: 'physical' }],
      children: true,
      total: true,
    });
  });

  it('a chart of the device itself is drawn from the device, and a simple graph keeps its one metric', () => {
    expect(named(rows, 'Setup Rate', 'overview')).toMatchObject({ metrics: [{ metric: 'setup_rate', subsystem: 'device' }], children: false, total: false });
    expect(named(rows, 'Sessions', 'overview')).toMatchObject({ metrics: [{ metric: 'sessions_total', subsystem: 'device' }], children: false });
  });

  it('tabs keep their label, a sub-tab says the tab it sits in, and a tab of sub-tabs alone is no chart', () => {
    expect(named(rows, 'SSL VPN', 'tab').metrics.map((one) => one.metric)).toEqual(['ssl_users', 'ssl_tunnels', 'ssl_connections']);
    expect(named(rows, 'Total', 'tab')).toMatchObject({ within: 'Sessions', children: false, total: false });
    expect(rows.filter((row) => row.title === 'Sessions' && row.place === 'tab')).toEqual([]);
  });

  it('titles stay verbatim and every row names at least one metric', () => {
    for (const row of rows) {
      expect(row.title.length).toBeGreaterThan(0);
      expect(row.metrics.length).toBeGreaterThan(0);
    }
  });

  it('the WAN links table exists only in page code, so the definitions give no such title', () => {
    expect(rows.filter((row) => row.title.toLowerCase().includes('links'))).toEqual([]);
  });
});

describe('the FortiSwitch device', () => {
  const rows = PageCharts.of(ClassKey.LAN, 'fortiswitch', 'device');

  it('its "Ports" table lists each physical port, not a total', () => {
    expect(named(rows, 'Ports')).toEqual({
      title: 'Ports',
      within: null,
      place: 'table',
      metrics: ['bits_data_in', 'bits_data_out', 'error_in', 'error_out', 'discards_in', 'discards_out']
        .map((metric) => ({ metric, subsystem: 'physical' })),
      children: true,
      total: false,
    });
  });

  it('a tab whose childSubsystem names the ports draws them; how the page sums them is left to the page', () => {
    expect(named(rows, 'In [b]', 'tab')).toMatchObject({ metrics: [{ metric: 'bits_data_in', subsystem: 'physical' }], children: true, total: null });
    expect(named(rows, 'CPU %', 'tab')).toMatchObject({ metrics: [{ metric: 'cpu_usage', subsystem: 'device' }], children: false, total: false });
  });
});

describe('other classes', () => {
  it('storage: a sub-tab drawn from a child kind and a totals tab inside its page', () => {
    const rows = PageCharts.of(ClassKey.STORAGE, 'swiz', 'pool');
    expect(named(rows, 'Logical Used Tier Aggregated', 'tab')).toMatchObject({
      within: 'Capacity', metrics: [{ metric: 'logical_capacity_used', subsystem: 'pool_tier' }], children: true, total: null,
    });
    const totals = rows.filter((row) => row.place === 'totals' && row.within === 'Capacity');
    expect(totals.length).toBeGreaterThan(0);
    expect(totals.every((row) => row.metrics.every((one) => one.subsystem === 'pool'))).toBe(true);
  });

  it('tape: a device graph of its drives, and backup: one graph over several child kinds names each', () => {
    expect(named(PageCharts.of(ClassKey.TAPE, 'ibmts4500', 'device'), 'Drives Write')).toMatchObject({
      metrics: [{ metric: 'write_max', subsystem: 'drive' }], children: true, total: true,
    });
    expect(named(PageCharts.of(ClassKey.BACKUP, 'veeam', 'device'), 'Backup Repository - Capacity Used %').metrics).toEqual(
      ['backuprepositoryinfo', 'objectstorageinfo', 'scaleoutrepositoryinfo'].map((subsystem) => ({ metric: 'capacity_used_percent', subsystem })),
    );
  });

  it('counterexample: a kind NG does not define has no titles', () => {
    expect(PageCharts.of(ClassKey.LAN, 'nosuchplatform', 'device')).toEqual([]);
    expect(PageCharts.of(ClassKey.LAN, 'fortigate', 'nosuchkind')).toEqual([]);
  });

  it('the registry passes the same rows on', () => {
    expect(MetadataRegistry.chartsOf(ClassKey.LAN, 'fortigate', 'device')).toEqual(PageCharts.of(ClassKey.LAN, 'fortigate', 'device'));
  });
});

describe('over every real kind', () => {
  it('no row repeats and no row lacks a title or a metric', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      for (const classKey of Object.values(ClassKey)) {
        const technology = MetricsWrapper.getClassDefinition(classKey) ?? {};
        for (const hwType of Object.keys(technology)) {
          for (const subsystem of Object.keys(technology[hwType]?.subsystems ?? {})) {
            const rows = PageCharts.of(classKey, hwType, subsystem);
            const keys = rows.map((row) => JSON.stringify([row.title, row.place, row.metrics]));
            expect(new Set(keys).size).toBe(keys.length);
            for (const row of rows) {
              expect(typeof row.title === 'string' && row.title.trim() !== '').toBe(true);
              expect(row.metrics.every((one) => typeof one.metric === 'string' && typeof one.subsystem === 'string')).toBe(true);
            }
          }
        }
      }
    } finally {
      warn.mockRestore();
    }
  });
});
