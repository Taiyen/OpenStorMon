jest.mock('@entity/healthStatus.entity', () => ({
  Status: { OK: 'ok', WARNING: 'warning', ERROR: 'error', UNKNOWN: 'unknown', IGNORED: 'ignored', TEST: 'test' },
}));
jest.mock('@entity/hostcfg.entity', () => ({ HostCfg: class HostCfg {} }));
jest.mock('@xormon/interceptor/healthStatus.interceptor', () => ({
  HealthStatusInterceptor: class HealthStatusInterceptor {},
}));
jest.mock('@xormon/pipe/joiValidation.pipe', () => ({
  JoiValidationPipe: class JoiValidationPipe {
    constructor(schema: unknown) {
      this.schema = schema;
    }
    schema: unknown;
  },
}));
jest.mock('@xormon/service/health_status/healthStatus.service', () => ({
  HealthStatusService: class HealthStatusService {},
}));
jest.mock('@xormon/service/metrics/Definitions', () => ({
  getStatusDefinitions: () => ({
    ibmts4500: { explicit: 'system' },
    netbackup: { explicit: 'system' },
    nutanix: { explicit: 'cluster' },
  }),
}));

import { HttpStatus } from '@nestjs/common';
import { HealthStatusPublicController } from './healthStatus.public.controller';

/** A device row exactly as HealthStatusService.getDeviceHS hands it over. */
function deviceRow(partial: {
  item_id: string;
  label: string;
  hw_type: string;
  status?: string;
  updatedAt?: number;
  ignored?: boolean;
}) {
  return {
    class: 'backup',
    hw_type: partial.hw_type,
    hw_type_label: partial.hw_type.toUpperCase(),
    label: partial.label,
    item_id: partial.item_id,
    updatedAt: partial.updatedAt,
    note: '',
    status: partial.status,
    data: 0,
    connection: 0,
    ignored: partial.ignored === true,
    ignore_reason: null,
    url: 'https://xormon/health-status',
  };
}

const MEDIA_SERVER = deviceRow({ item_id: 'hc-nbu', label: 'nbu-media-01', hw_type: 'netbackup', status: 'error', updatedAt: 300 });
const OLDER_MEDIA_SERVER = deviceRow({ item_id: 'hc-nbu-2', label: 'nbu-media-02', hw_type: 'netbackup', status: 'error', updatedAt: 100 });
/** getDeviceHS leaves the status undefined when no item under the device carries a health row. */
const LIBRARY_WITHOUT_HEALTH_ROW = deviceRow({ item_id: 'hc-tape', label: 'SIM - ibmts4500', hw_type: 'ibmts4500', updatedAt: 100 });

const HOSTCFGS = [
  {
    hostcfg_id: 'hc-nbu',
    relations: [{ _item: { subsystem: 'system', health_status: [{ type: 'health' }] } }],
  },
  { hostcfg_id: 'hc-tape', relations: [] },
];

function controllerWith(rows: ReturnType<typeof deviceRow>[]) {
  const service = {
    getHostsCfg: jest.fn(async () => HOSTCFGS),
    getDeviceHS: jest.fn(async () => rows.map((row) => ({ ...row }))),
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { controller: new HealthStatusPublicController(service as any), service };
}

describe('HealthStatusPublicController', () => {
  it('leaves out a device without a computed status, as it always did', async () => {
    const { controller } = controllerWith([MEDIA_SERVER, LIBRARY_WITHOUT_HEALTH_ROW]);

    const answer = await controller.getHealthStatus({});

    expect(answer.statusCode).toBe(HttpStatus.OK);
    expect(answer.data.map((bucket) => bucket.status)).toEqual(['OK', 'WARNING', 'ERROR', 'UNKNOWN', 'IGNORED', 'TEST']);
    expect(answer.data.map((bucket) => bucket.count)).toEqual([0, 0, 1, 0, 0, 0]);
    expect(answer.data.flatMap((bucket) => bucket.devices).map((device) => device.item_id)).toEqual(['hc-nbu']);
  });

  it('answers every row as getDeviceHS gave it, with the subsystem its health belongs to', async () => {
    const { controller } = controllerWith([MEDIA_SERVER]);

    const device = (await controller.getHealthStatus({})).data.find((bucket) => bucket.status === 'ERROR').devices[0];

    expect(device).toEqual({ ...MEDIA_SERVER, subsystem: 'system' });
  });

  it('an ignored device is in the ignored bucket and keeps its own status', async () => {
    const { controller } = controllerWith([{ ...MEDIA_SERVER, ignored: true }]);

    const answer = await controller.getHealthStatus({});

    expect(answer.data.find((bucket) => bucket.status === 'ERROR').count).toBe(0);
    const ignored = answer.data.find((bucket) => bucket.status === 'IGNORED');
    expect(ignored.count).toBe(1);
    expect(ignored.devices[0].status).toBe('error');
  });

  it('narrows by hw_type and item_id, on the list and on one severity', async () => {
    const { controller } = controllerWith([MEDIA_SERVER, OLDER_MEDIA_SERVER]);

    const byHwType = await controller.getHealthStatus({ hw_type: 'NetBackup' });
    const byItemId = await controller.getHealthStatus({ item_id: 'hc-nbu' });
    const onePath = await controller.getHealthStatusSpecificSeverity('error', { item_id: 'hc-nbu-2' });
    const otherType = await controller.getHealthStatusSpecificSeverity('error', { hw_type: 'ibmts4500' });

    expect(byHwType.data.find((bucket) => bucket.status === 'ERROR').count).toBe(2);
    expect(byItemId.data.find((bucket) => bucket.status === 'ERROR').devices.map((d) => d.item_id)).toEqual(['hc-nbu']);
    expect(onePath.data).toEqual([{ status: 'ERROR', count: 1, devices: [expect.objectContaining({ item_id: 'hc-nbu-2' })] }]);
    expect(otherType.data).toEqual([{ status: 'ERROR', count: 0, devices: [] }]);
  });

  it('one severity: newest first, read as before', async () => {
    const { controller, service } = controllerWith([OLDER_MEDIA_SERVER, MEDIA_SERVER, LIBRARY_WITHOUT_HEALTH_ROW]);

    const answer = await controller.getHealthStatusSpecificSeverity('error', {});

    expect(answer.data).toEqual([
      { status: 'ERROR', count: 2, devices: [expect.objectContaining({ item_id: 'hc-nbu' }), expect.objectContaining({ item_id: 'hc-nbu-2' })] },
    ]);
    expect(service.getHostsCfg).toHaveBeenCalledWith(undefined);
    expect(service.getDeviceHS).toHaveBeenCalledWith(HOSTCFGS, 'error');
  });

  it('ignored reads the ignored devices only', async () => {
    const { controller, service } = controllerWith([{ ...MEDIA_SERVER, ignored: true }]);

    const answer = await controller.getHealthStatusSpecificSeverity('ignored', {});

    expect(service.getHostsCfg).toHaveBeenCalledWith(true);
    expect(service.getDeviceHS).toHaveBeenCalledWith(HOSTCFGS, undefined);
    expect(answer.data).toEqual([{ status: 'IGNORED', count: 1, devices: [expect.objectContaining({ item_id: 'hc-nbu' })] }]);
  });

  it('critical is NG\'s name for the error state, so it reads the devices in error', async () => {
    const { controller } = controllerWith([MEDIA_SERVER]);

    const answer = await controller.getHealthStatusSpecificSeverity('critical', {});

    expect(answer).toEqual({ statusCode: HttpStatus.OK, data: [{ status: 'ERROR', count: 1, devices: [expect.objectContaining({ item_id: 'hc-nbu' })] }] });
  });

  it('critical in any case answers exactly what error answers, read with the stored error state', async () => {
    const rows = [OLDER_MEDIA_SERVER, MEDIA_SERVER, LIBRARY_WITHOUT_HEALTH_ROW];
    const { controller: byError } = controllerWith(rows);
    const { controller: byCritical, service } = controllerWith(rows);

    const asError = await byError.getHealthStatusSpecificSeverity('error', {});
    const asCritical = await byCritical.getHealthStatusSpecificSeverity('CRITICAL', {});

    expect(asCritical).toEqual(asError);
    expect(asCritical.data[0].count).toBe(2);
    expect(service.getHostsCfg).toHaveBeenCalledWith(undefined);
    expect(service.getDeviceHS).toHaveBeenCalledWith(HOSTCFGS, 'error');
  });

  it('critical leaves out warning devices and ignored devices in error, and narrows like error', async () => {
    const warningServer = deviceRow({ item_id: 'hc-warn', label: 'nbu-media-03', hw_type: 'netbackup', status: 'warning', updatedAt: 200 });
    const { controller } = controllerWith([MEDIA_SERVER, { ...OLDER_MEDIA_SERVER, ignored: true }, warningServer]);

    const all = await controller.getHealthStatusSpecificSeverity('critical', {});
    const otherType = await controller.getHealthStatusSpecificSeverity('critical', { hw_type: 'ibmts4500' });

    expect(all.data).toEqual([{ status: 'ERROR', count: 1, devices: [expect.objectContaining({ item_id: 'hc-nbu' })] }]);
    expect(otherType.data).toEqual([{ status: 'ERROR', count: 0, devices: [] }]);
  });

  it.each(['bogus', 'undefined', 'major', ''])('a severity NG does not know (%p) is a 400 naming the known ones, and reads nothing', async (asked) => {
    const { controller, service } = controllerWith([MEDIA_SERVER]);

    const failure = await controller.getHealthStatusSpecificSeverity(asked, {}).then(() => undefined, (error) => error);

    expect(failure).toBeDefined();
    expect(failure.getStatus()).toBe(HttpStatus.BAD_REQUEST);
    expect(failure.getResponse()).toEqual(expect.objectContaining({ statusCode: HttpStatus.BAD_REQUEST, message: expect.stringContaining('critical') }));
    expect(service.getHostsCfg).not.toHaveBeenCalled();
    expect(service.getDeviceHS).not.toHaveBeenCalled();
  });

  it.each([
    ['ok', 'OK'], ['Warning', 'WARNING'], ['error', 'ERROR'], ['unknown', 'UNKNOWN'], ['ignored', 'IGNORED'], ['test', 'TEST'],
  ])('every state NG stores (%p) is still read under its own bucket name', async (asked, bucket) => {
    const { controller } = controllerWith([]);

    const answer = await controller.getHealthStatusSpecificSeverity(asked, {});

    expect(answer).toEqual({ statusCode: HttpStatus.OK, data: [{ status: bucket, count: 0, devices: [] }] });
  });
});
