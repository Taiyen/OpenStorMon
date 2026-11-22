const mockStatusPage = {
  groups: [] as number[][],
  calls: [] as unknown[][],
  devices: [] as unknown[],
};

jest.mock('@xormon/pipe/joiValidation.pipe', () => ({
  JoiValidationPipe: class JoiValidationPipe {
    constructor(schema: unknown) {
      this.schema = schema;
    }
    schema: unknown;
  },
}));
jest.mock('@xormon/service/menu/menu/HealthStatus', () => ({
  HealthStatus: class HealthStatus {
    setAclGroups(groups: number[]) {
      mockStatusPage.groups.push(groups);
      return this;
    }
    async getGlobalStatus(...args: unknown[]) {
      mockStatusPage.calls.push(args);
      return mockStatusPage.devices;
    }
  },
}));
jest.mock('../common/public-caller', () => ({ requirePublicCaller: jest.fn() }));
jest.mock('../architecture/object-display.public', () => ({
  PublicObjectDisplay: { for: (...args: unknown[]) => mockDisplayFor(...args) },
}));

import { HttpStatus } from '@nestjs/common';
import { Request } from 'express';
import { requirePublicCaller } from '../common/public-caller';
import { GlobalStatusPublicController } from './global-status.public.controller';

const callerOf = requirePublicCaller as jest.Mock;
const mockDisplayFor = jest.fn();
type Keys = { item_id?: string; hw_type?: string; subsystem?: string; class?: string };
/** NG's UI page as the fake display reads it: a FortiGate device has one, a Commvault device none. */
function pageOf(keys: Keys): string | null {
  return keys.hw_type === 'fortigate' && !keys.class ? `/lan/type/${keys.hw_type}/${keys.subsystem}?item_id=${keys.item_id}` : null;
}
const REQUEST = { headers: { 'x-api-key': 'k' } } as unknown as Request;

function pageRow(id: string, hwType: string, health: string) {
  return {
    id, name: id, hwType, hwTypeLabel: hwType, class: 'Network', subsystem: 'device', health,
    connection: 'ok', data: 'ok', healthUpdatedAt: null, connectionUpdatedAt: null, dataUpdatedAt: null,
    reason: '', parent: '', url: `/api/menu/v1/page/${hwType}/health-status`, ignored: false, ignore_reason: null,
  };
}

beforeEach(() => {
  mockStatusPage.groups = [];
  mockStatusPage.calls = [];
  mockStatusPage.devices = [pageRow('conn-a_device', 'fortigate', 'error'), pageRow('7d1453c6', 'commvault', 'warning')];
  callerOf.mockReset();
  mockDisplayFor.mockReset();
  mockDisplayFor.mockImplementation(async () => ({ displayOf: (keys: Keys) => ({ ui_path: pageOf(keys) }) }));
});

describe('GlobalStatusPublicController', () => {
  it("reads the status page with the API key owner's groups and never by a list of ids", async () => {
    callerOf.mockResolvedValue({ user_id: 7, group_ids: [3, 5] });

    await new GlobalStatusPublicController().list(REQUEST, { item_id: 'conn-a_device' });

    expect(callerOf).toHaveBeenCalledWith(REQUEST);
    expect(mockStatusPage.groups).toEqual([[3, 5]]);
    // a fourth argument (customIDs) would skip the access check
    expect(mockStatusPage.calls).toEqual([[]]);
  });

  it('a caller without groups gets no rows and nothing is read', async () => {
    callerOf.mockResolvedValue({ user_id: 8, group_ids: [] });

    const answer = await new GlobalStatusPublicController().list(REQUEST, {});

    expect(answer).toEqual({ statusCode: HttpStatus.OK, data: [] });
    expect(mockStatusPage.groups).toEqual([]);
    expect(mockStatusPage.calls).toEqual([]);
  });

  it('filters after the read, on the rows the groups may see', async () => {
    callerOf.mockResolvedValue({ user_id: 7, group_ids: [1] });
    const controller = new GlobalStatusPublicController();

    const byItem = await controller.list(REQUEST, { item_id: '7D1453C6' });
    const byPlatform = await controller.list(REQUEST, { hw_type: 'FortiGate' });
    const nothing = await controller.list(REQUEST, { item_id: 'conn-a' });

    expect(byItem.data.map((row) => [row.item_id, row.status])).toEqual([['7d1453c6', 'warning']]);
    expect(byPlatform.data.map((row) => [row.item_id, row.status])).toEqual([['conn-a_device', 'error']]);
    expect(nothing.data).toEqual([]);
    expect(mockStatusPage.calls).toEqual([[], [], []]);
  });

  it('answers one flat list of rows', async () => {
    callerOf.mockResolvedValue({ user_id: 7, group_ids: [1] });

    const answer = await new GlobalStatusPublicController().list(REQUEST, undefined);

    expect(answer.statusCode).toBe(HttpStatus.OK);
    expect(answer.data.map((row) => row.item_id)).toEqual(['conn-a_device', '7d1453c6']);
    expect(answer.data[0]).toEqual(expect.objectContaining({
      item_id: 'conn-a_device', status: 'error', connection_status: 'ok', data_status: 'ok', parent: null,
    }));
  });

  it("each row ends with its device's UI page, read once by the device's keys: the row's class is a label", async () => {
    callerOf.mockResolvedValue({ user_id: 7, group_ids: [1] });

    const answer = await new GlobalStatusPublicController().list(REQUEST, undefined);

    expect(answer.data.map((row) => [row.item_id, row.ui_path])).toEqual([
      ['conn-a_device', '/lan/type/fortigate/device?item_id=conn-a_device'],
      // NG has no page for it: null, never a guess
      ['7d1453c6', null],
    ]);
    expect(Object.keys(answer.data[0]).slice(-1)).toEqual(['ui_path']);
    expect(mockDisplayFor).toHaveBeenCalledTimes(1);
    expect(mockDisplayFor.mock.calls[0][0]).toEqual([
      { item_id: 'conn-a_device', hw_type: 'fortigate', subsystem: 'device' },
      { item_id: '7d1453c6', hw_type: 'commvault', subsystem: 'device' },
    ]);
  });
});
