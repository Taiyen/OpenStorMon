import { GlobalStatusDevice, filterGlobalStatusRows, toPublicRows } from './global-status-rows';

const HEALTH_AT = new Date('2026-09-29T08:00:00.000Z');
const CONNECTION_AT = new Date('2026-09-29T08:01:00.000Z');
const DATA_AT = new Date('2026-09-29T07:30:00.000Z');

/** A row as HealthStatus.getGlobalStatus builds it for NG's status page. */
function device(partial: Partial<GlobalStatusDevice> & { id: string }): GlobalStatusDevice {
  return {
    health: 'ok',
    connection: 'ok',
    data: 'ok',
    healthUpdatedAt: HEALTH_AT,
    connectionUpdatedAt: CONNECTION_AT,
    dataUpdatedAt: DATA_AT,
    name: partial.id,
    class: 'Network',
    hwTypeLabel: 'FortiGate',
    hwType: 'fortigate',
    subsystem: 'device',
    parent: 'FgT1',
    reason: '',
    url: '/api/menu/v1/page/fortigate/health-status',
    ignored: false,
    ignore_reason: null,
    ...partial,
  };
}

const GATEWAY = device({ id: 'conn-a_device', name: 'FgT1', health: 'error', reason: 'Sensor alarms: 1\n' });
const SWITCH = device({
  id: 'conn-a_managedswitch_S124', name: 'S124-sw', hwType: 'fortiswitch', hwTypeLabel: 'FortiSwitch', subsystem: 'device',
  health: 'ok', class: 'Lan',
});
/** No connection link: the status page shows it with an empty parent. */
const BACKUP_WITHOUT_LINK = device({
  id: '7d1453c6', name: 'ComvaultTestx', hwType: 'commvault', hwTypeLabel: 'Commvault', class: 'Backup',
  parent: '', health: 'warning', reason: '2 component(s) in error state\n',
});

describe('global status rows', () => {
  it('one row per status item, keyed by its own id, even when two share a connection', () => {
    const rows = toPublicRows([GATEWAY, SWITCH]);

    expect(rows.map((row) => [row.item_id, row.label, row.hw_type, row.status])).toEqual([
      ['conn-a_device', 'FgT1', 'fortigate', 'error'],
      ['conn-a_managedswitch_S124', 'S124-sw', 'fortiswitch', 'ok'],
    ]);
    expect(rows[0]).toEqual({
      item_id: 'conn-a_device',
      label: 'FgT1',
      hw_type: 'fortigate',
      hw_type_label: 'FortiGate',
      class: 'Network',
      subsystem: 'device',
      status: 'error',
      updatedAt: HEALTH_AT.getTime(),
      connection_status: 'ok',
      data_status: 'ok',
      connection_updated_at: CONNECTION_AT.getTime(),
      data_updated_at: DATA_AT.getTime(),
      note: 'Sensor alarms: 1\n',
      ignored: false,
      ignore_reason: null,
      parent: 'FgT1',
      url: '/api/menu/v1/page/fortigate/health-status',
    });
  });

  it('keeps a device without a connection link, with no parent', () => {
    const [row] = toPublicRows([BACKUP_WITHOUT_LINK]);

    expect(row.item_id).toBe('7d1453c6');
    expect(row.status).toBe('warning');
    expect(row.parent).toBeNull();
  });

  it("NG's 'undefined' is no state, never a word of its own", () => {
    const [health, connection] = toPublicRows([
      device({ id: 'veeam_1', health: 'undefined', healthUpdatedAt: null }),
      device({ id: 'veeam_3', connection: 'undefined', data: 'undefined', connectionUpdatedAt: null, dataUpdatedAt: undefined }),
    ]);

    expect([health.status, health.updatedAt]).toEqual([null, null]);
    expect([connection.connection_status, connection.data_status]).toEqual([null, null]);
    expect([connection.connection_updated_at, connection.data_updated_at]).toEqual([null, null]);
    expect(connection.status).toBe('ok');
  });

  it('an ignored device keeps why it is ignored', () => {
    const [row] = toPublicRows([
      device({ id: 'vbr_1', health: 'ignored', connection: 'ignored', data: 'ignored', ignored: true, ignore_reason: 'being replaced' }),
    ]);

    expect(row).toEqual(expect.objectContaining({ ignored: true, ignore_reason: 'being replaced', status: 'ignored' }));
  });

  it('carries the connection and data states beside the health', () => {
    const [row] = toPublicRows([
      device({ id: 'sy_device', health: 'unknown', data: 'error', connection: 'ok', reason: 'no available stats: error\n' }),
    ]);

    expect([row.status, row.connection_status, row.data_status]).toEqual(['unknown', 'ok', 'error']);
    expect(row.note).toBe('no available stats: error\n');
  });

  it('reads a time NG hands over as text or milliseconds too', () => {
    const [text, ms] = toPublicRows([
      device({ id: 'a', healthUpdatedAt: '2026-09-29T08:00:00.000Z' }),
      device({ id: 'b', healthUpdatedAt: HEALTH_AT.getTime() }),
    ]);

    expect([text.updatedAt, ms.updatedAt]).toEqual([HEALTH_AT.getTime(), HEALTH_AT.getTime()]);
  });

  it('hw_type and item_id are exact and case-insensitive', () => {
    const rows = toPublicRows([GATEWAY, SWITCH, BACKUP_WITHOUT_LINK]);

    expect(filterGlobalStatusRows(rows, { hw_type: 'FortiGate' }).map((row) => row.item_id)).toEqual(['conn-a_device']);
    expect(filterGlobalStatusRows(rows, { hw_type: 'commVAULT' }).map((row) => row.item_id)).toEqual(['7d1453c6']);
    expect(filterGlobalStatusRows(rows, { item_id: 'CONN-A_DEVICE' }).map((row) => row.item_id)).toEqual(['conn-a_device']);
    // a connection id is not a status item id, and a prefix is not a match
    expect(filterGlobalStatusRows(rows, { item_id: 'conn-a' })).toEqual([]);
    expect(filterGlobalStatusRows(rows, { hw_type: 'forti' })).toEqual([]);
    expect(filterGlobalStatusRows(rows, {})).toHaveLength(3);
  });
});
