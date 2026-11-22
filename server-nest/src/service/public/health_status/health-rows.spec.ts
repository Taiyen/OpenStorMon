import { DeviceHealthRow, filterPublicHealthRows, healthSubsystemOf, withSubsystem } from './health-rows';

const HOSTCFG_WITH_HEALTH = {
  hostcfg_id: 'hc-1',
  relations: [
    { _item: { subsystem: 'agent', health_status: [{ type: 'data' }] } },
    { _item: { subsystem: 'system', health_status: [{ type: 'health' }] } },
  ],
};

const HOSTCFG_WITHOUT_HEALTH = {
  hostcfg_id: 'hc-2',
  relations: [{ _item: { subsystem: 'system', health_status: [] } }],
};

function row(partial: Partial<DeviceHealthRow>): DeviceHealthRow {
  return { item_id: 'hc-1', label: 'esxi-01.production.lab.local', hw_type: 'ibmts4500', status: 'ok', ...partial };
}

describe('public health rows', () => {
  it('the subsystem is the one that carries the health row, else the explicit one of the technology', () => {
    expect(healthSubsystemOf(HOSTCFG_WITH_HEALTH, 'device')).toBe('system');
    expect(healthSubsystemOf(HOSTCFG_WITHOUT_HEALTH, 'device')).toBe('device');
    expect(healthSubsystemOf({}, undefined)).toBeNull();
  });

  it('adds the subsystem and leaves everything else of the row as it came', () => {
    const rows = withSubsystem(
      [row({ item_id: 'hc-1', status: 'error', ignored: true }), row({ item_id: 'hc-2' })],
      [HOSTCFG_WITH_HEALTH, HOSTCFG_WITHOUT_HEALTH],
      () => 'device',
    );

    expect(rows).toEqual([
      { ...row({ item_id: 'hc-1', status: 'error', ignored: true }), subsystem: 'system' },
      { ...row({ item_id: 'hc-2' }), subsystem: 'device' },
    ]);
  });

  it('hw_type and item_id are exact and case-insensitive; nothing else narrows', () => {
    const rows = [
      row({ item_id: 'hc-1', label: 'SIM - ibmts4500', hw_type: 'ibmts4500' }),
      row({ item_id: 'hc-2', label: 'nbu-media-01', hw_type: 'netbackup' }),
    ];

    expect(filterPublicHealthRows(rows, { hw_type: 'NetBackup' }).map((r) => r.item_id)).toEqual(['hc-2']);
    expect(filterPublicHealthRows(rows, { item_id: 'HC-1' }).map((r) => r.item_id)).toEqual(['hc-1']);
    expect(filterPublicHealthRows(rows, { hw_type: 'netbackup', item_id: 'hc-1' })).toEqual([]);
    expect(filterPublicHealthRows(rows, { label: 'nbu-media-01', subsystem: 'x', parent: 'y' } as never)).toHaveLength(2);
    expect(filterPublicHealthRows(rows, {})).toHaveLength(2);
  });
});
