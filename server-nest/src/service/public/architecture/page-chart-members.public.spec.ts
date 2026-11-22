// The page is NG's own code (mocked here); these tests check which children a chart drawn from them is said to count
jest.mock('@xormon/config/dataSource', () => ({ getDataSource: jest.fn() }));
jest.mock('@entity/objectItem.entity', () => ({ ObjectItem: class {} }));
jest.mock('@xormon/service/acl/ACLCheck', () => ({ ACLCheck: { filterItems: jest.fn() } }));
jest.mock('../../menu/MenuHandler', () => ({ MenuHandler: jest.fn() }));
jest.mock('../../menu/menu/URL', () => ({ URL: { pageOf: jest.fn() } }));
jest.mock('../common/public-item.resolver', () => ({ PublicItemResolver: jest.fn() }));

import { getDataSource } from '@xormon/config/dataSource';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import { MenuHandler } from '../../menu/MenuHandler';
import { URL } from '../../menu/menu/URL';
import { PublicItemResolver } from '../common/public-item.resolver';
import { ChartMembersDeps, chartMembersOf, graphsOf, withChartMembers } from './page-chart-members.public';

const WAN = {
  title: 'WAN Data [b]', within: null, place: 'overview' as const, children: true, total: true,
  metrics: [{ metric: 'bits_data_in', subsystem: 'physical' }],
};
const CPU = { title: 'CPU %', within: null, place: 'overview' as const, children: false, total: false, metrics: [{ metric: 'cpu_usage', subsystem: 'device' }] };
const PORTS = { ...WAN, title: 'Ports', place: 'table' as const, total: false };

function child(id: string) {
  return { item_id: id, label: id.replace('fgt-', ''), hw_type: 'fortigate', subsystem: 'physical' };
}

// shaped like FortigateDevicesummaryPage: a summary tab whose SyncGraphBox holds the graphs
function page(graphs: { graphLabel: string; uuids: string[] }[], lazy = false) {
  return {
    tabs: [
      { label: 'Summary', content: [{ type: 'SummaryBox', sections: [], content: [{ type: 'SyncGraphBox', graphs }] }] },
      ...(lazy ? [{ label: 'Later', lazyContent: '/api/menu/v1/page/fortigate/devicesummary/later?item_id=fgt-1' }] : []),
    ],
  };
}

function deps(built: unknown, known: string[], seen: string[]): ChartMembersDeps {
  return {
    page: jest.fn(async () => built as never),
    items: jest.fn(async (ids: string[]) => ids.filter((id) => known.includes(id)).map(child)),
    visible: jest.fn(async (ids: string[]) => ids.filter((id) => seen.includes(id))),
  };
}

describe('the children a chart drawn from them counts', () => {
  it('are the ones the page draws under that title, minus the object itself, deleted items and unseen items', async () => {
    const built = page([{ graphLabel: 'CPU %', uuids: ['fgt-1'] },
      { graphLabel: 'WAN Data [b]', uuids: ['fgt-wan1', 'fgt-wan2', 'fgt-modem', 'fgt-1', 'fgt-gone', 'fgt-hidden'] }]);
    const all = ['fgt-wan1', 'fgt-wan2', 'fgt-modem', 'fgt-hidden'];
    const rows = await withChartMembers([CPU, WAN], 'fgt-1', deps(built, all, ['fgt-wan1', 'fgt-wan2', 'fgt-modem', 'fgt-gone']));

    expect(rows[0]).toEqual(CPU);
    expect(rows[1].members).toEqual([child('fgt-wan1'), child('fgt-wan2'), child('fgt-modem')]);
  });

  it('keep the page\'s own narrowing: a second object whose page draws other children gets those', async () => {
    const built = page([{ graphLabel: 'WAN Data [b]', uuids: ['fgt-wan1'] }]);
    const rows = await withChartMembers([WAN], 'fgt-2', deps(built, ['fgt-wan1'], ['fgt-wan1']));
    expect(rows[0].members).toEqual([child('fgt-wan1')]);
  });

  it('counterexample: a title the page does not draw, or only in a lazy tab, has members null', async () => {
    const built = page([{ graphLabel: 'WAN Data [b]', uuids: ['fgt-wan1'] }], true);
    const rows = await withChartMembers([WAN, PORTS], 'fgt-1', deps(built, ['fgt-wan1'], ['fgt-wan1']));
    expect(rows.map((row) => row.members)).toEqual([[child('fgt-wan1')], null]);
  });

  it('counterexample: a page that fails to build gives members null, never an error', async () => {
    const failing: ChartMembersDeps = { ...deps(null, [], []), page: jest.fn(async () => { throw new Error('boom'); }) };
    const rows = await withChartMembers([CPU, WAN], 'fgt-1', failing);
    expect(rows).toEqual([CPU, { ...WAN, members: null }]);
  });

  it('counterexample: rows with no chart drawn from children never open the page', async () => {
    const held = deps(page([]), [], []);
    expect(await withChartMembers([CPU], 'fgt-1', held)).toEqual([CPU]);
    expect(held.page).not.toHaveBeenCalled();
  });

  it('graphs are read wherever the page nests them, each id once', () => {
    const graphs = graphsOf([{ content: [{ graphs: [{ graphLabel: 'A', uuids: ['x', 'y'] }] }] }, { graphLabel: 'A', uuids: ['y', 'z'] }]);
    expect([...graphs.entries()]).toEqual([['A', ['x', 'y', 'z']]]);
  });
});

describe('asked for one object', () => {
  const requireVisibleByIds = jest.fn();
  const getPage = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    (PublicItemResolver as unknown as jest.Mock).mockImplementation(() => ({ requireVisibleByIds }));
    (MenuHandler as unknown as jest.Mock).mockImplementation(() => ({ getPage }));
    (URL.pageOf as jest.Mock).mockReturnValue({ hw_type: 'fortigate', page: 'devicesummary', item_id: 'fgt-1' });
    (ACLCheck.filterItems as jest.Mock).mockImplementation(async (_groups: number[], ids: string[]) => ids);
    (getDataSource as jest.Mock).mockReturnValue({ getRepository: () => ({ find: async () => [child('fgt-wan1')] }) });
  });

  it('opens the object\'s own page as the UI does and checks the caller', async () => {
    requireVisibleByIds.mockResolvedValue([{ item_id: 'fgt-1', hw_type: 'fortigate', subsystem: 'device' }]);
    getPage.mockResolvedValue(page([{ graphLabel: 'WAN Data [b]', uuids: ['fgt-wan1'] }]));
    const caller = { user_id: 7, group_ids: [3] };

    const rows = await chartMembersOf([WAN], caller, 'fgt-1', 'fortigate', 'device', {} as never);
    expect(rows[0].members).toEqual([child('fgt-wan1')]);
    expect(requireVisibleByIds).toHaveBeenCalledWith(caller, ['fgt-1']);
    expect(getPage).toHaveBeenCalledWith('devicesummary', 'fgt-1');
    expect(ACLCheck.filterItems).toHaveBeenCalledWith([3], ['fgt-wan1']);
  });

  it('counterexample: an object of another kind is refused, and no page is opened', async () => {
    requireVisibleByIds.mockResolvedValue([{ item_id: 'fgt-p1', hw_type: 'fortigate', subsystem: 'physical' }]);
    await expect(chartMembersOf([WAN], { user_id: 7, group_ids: [3] }, 'fgt-p1', 'fortigate', 'device', {} as never))
      .rejects.toThrow('item_id is not a fortigate device');
    expect(getPage).not.toHaveBeenCalled();
  });
});
