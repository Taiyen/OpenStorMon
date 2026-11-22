import { HttpStatus } from '@nestjs/common';
import type { Item } from '@dto/architecture.dto';
import { XormonException } from '../../../exception/xormon.exception';
import { dedupeItems, pickUniqueVisibleByName, sortItemsLikeUi, toPublicItemCandidate } from './item.public.resolve';

const DATASTORE: Item = { item_id: 'ds', label: 'SAN-lenovo-ds01', hw_type: 'vmware', subsystem: 'datastore', class: 'virtualization', root_parent: { item_id: 'vc', label: 'Merit_OL' } };
const VOLUME: Item = { item_id: 'vol', label: 'SAN-lenovo-ds01', hw_type: 'eseries', subsystem: 'volume', class: 'storage', root_parent: { item_id: 'de', label: 'Lenovo DE2000' } };

function thrown(fn: () => unknown): XormonException {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(XormonException);
    return error as XormonException;
  }
  throw new Error('expected an exception');
}

describe('pickUniqueVisibleByName', () => {
  it('0 visible → 404, 1 → the item, 2+ → 409 with candidates (identity, kind, root parent)', () => {
    expect(thrown(() => pickUniqueVisibleByName([], 'nope')).getStatus()).toBe(HttpStatus.NOT_FOUND);
    expect(pickUniqueVisibleByName([DATASTORE], 'SAN-lenovo-ds01')).toBe(DATASTORE);

    const conflict = thrown(() => pickUniqueVisibleByName([DATASTORE, VOLUME], 'SAN-lenovo-ds01'));
    expect(conflict.getStatus()).toBe(HttpStatus.CONFLICT);
    expect((conflict.getResponse() as { data: unknown }).data).toEqual([
      { item_id: 'ds', label: 'SAN-lenovo-ds01', class: 'virtualization', hw_type: 'vmware', subsystem: 'datastore', parent: 'Merit_OL' },
      { item_id: 'vol', label: 'SAN-lenovo-ds01', class: 'storage', hw_type: 'eseries', subsystem: 'volume', parent: 'Lenovo DE2000' },
    ]);
  });

  it('candidate of an item without a root parent carries parent null', () => {
    expect(toPublicItemCandidate({ item_id: 'x', label: 'X', hw_type: 'vspg', subsystem: 'device' }).parent).toBeNull();
  });
});

describe('dedupeItems / sortItemsLikeUi', () => {
  it('drops repeated ids and sorts labels numerically without regard to case', () => {
    expect(dedupeItems([DATASTORE, VOLUME, DATASTORE]).map((i) => i.item_id)).toEqual(['ds', 'vol']);
    const labels = sortItemsLikeUi([{ label: 'esxi10' }, { label: 'Esxi2' }, { label: 'brocade01' }]).map((i) => i.label);
    expect(labels).toEqual(['brocade01', 'Esxi2', 'esxi10']);
  });
});
