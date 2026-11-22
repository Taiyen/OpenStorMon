import { topologyRowsForItem } from './topology-row-scope';
it('row identity beats labels, row counts, map names and column order', () => {
  const rows = [{ Host: 'same', 'Host ID': 'h1', VM: 'x' }, { Host: 'same', 'Host ID': 'h2', VM: 'y' },
    { Host: 'h1', 'Host ID': 'h3' }, { 'VM ID': 'v4', 'Server ID': 'h1' }];
  expect(topologyRowsForItem(rows, 'h1')).toEqual([rows[0], rows[3]]);
  expect(topologyRowsForItem([...rows].reverse(), 'h1')).toEqual([rows[3], rows[0]]);
  expect(topologyRowsForItem(rows, 'missing')).toEqual([]);
  expect(rows).toHaveLength(4);
});
