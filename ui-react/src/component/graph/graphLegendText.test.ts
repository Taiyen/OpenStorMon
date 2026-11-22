import { describe, expect, it } from 'vitest';
import { legendText } from './graphLegendText';

describe('legendText', () => {
  it('names a metric trace by its long label alone', () => {
    expect(legendText({ name: 'Usage', longLabel: 'CPU Hz', metricTrace: true })).toEqual({ name: 'CPU Hz' });
  });

  it('keeps the item name and puts the long label in the detail', () => {
    expect(legendText({ name: 'vm-grumpy-toaster', longLabel: 'CPU Hz', metricTrace: false }))
      .toEqual({ name: 'vm-grumpy-toaster', detail: 'CPU Hz' });
  });

  it('falls back to the trace name without meta', () => {
    expect(legendText(undefined, 'lonely-trace')).toEqual({ name: 'lonely-trace' });
  });
});
