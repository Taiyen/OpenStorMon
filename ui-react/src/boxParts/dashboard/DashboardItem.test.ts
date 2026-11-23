import { GRAPH_INTERVAL } from '@const/pageResponse.constants';
import { DashboardItem } from '@dto/dashboard.dto';
import { describe, expect, it } from 'vitest';

function item(over: Partial<DashboardItem>): DashboardItem {
  return { dashboard_item_id: 'a', width: 3, height: 2, x: 0, y: 0, type: 'graph', url: '/storage/teapot', tab: 'Steam', interval: GRAPH_INTERVAL.day, ...over };
}

describe('DashboardItem.equals', () => {
  it('matches the same page graph saved under two ids', () => {
    expect(DashboardItem.equals(item({}), item({ dashboard_item_id: 'b' }))).toBe(true);
  });

  it('tells apart page graphs of the same tab by subtab and tabId', () => {
    expect(DashboardItem.equals(item({ subtab: 'Kettle' }), item({ subtab: 'Spout' }))).toBe(false);
    expect(DashboardItem.equals(item({ tabId: 'whistle' }), item({ tabId: 'lid' }))).toBe(false);
  });

  it('ignores tabId when an item predates tab ids', () => {
    expect(DashboardItem.equals(item({ tabId: 'whistle' }), item({}))).toBe(true);
  });

  it('never mistakes one summary custom graph for its sibling', () => {
    const cpu = item({ type: 'custom_graph', tab: undefined });
    const io = item({ type: 'custom_graph', tab: undefined, dashboard_item_id: 'b' });
    expect(DashboardItem.equals(cpu, io)).toBe(false);
    expect(DashboardItem.equals(cpu, { ...cpu })).toBe(true);
  });
});
