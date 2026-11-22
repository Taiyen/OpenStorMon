import { SELFTEST_LIMITS, SERVER_TIMING_METRIC } from '@dto/selftest.dto';
import { describe, expect, it } from 'vitest';
import { BUFFERED_GAP_RATIO, gapsBetween, isBuffered, median, toResourceSample } from './connectionCheck.util';

const INTERVAL = SELFTEST_LIMITS.STREAM_CHUNK_INTERVAL_MS;

describe('median', () => {
  it('handles odd, even and empty input', () => {
    expect(median([5, 1, 3])).toBe(3);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(median([])).toBeNaN();
  });
});

describe('isBuffered', () => {
  it('is false for chunks arriving one per interval', () => {
    expect(isBuffered(gapsBetween([0, INTERVAL, 2 * INTERVAL, 3 * INTERVAL]), INTERVAL)).toBe(false);
  });

  it('is true when the proxy releases everything in one burst', () => {
    const squeezed = INTERVAL * BUFFERED_GAP_RATIO / 2;
    expect(isBuffered(gapsBetween([0, squeezed, 2 * squeezed, 3 * squeezed]), INTERVAL)).toBe(true);
  });

  it('needs more than one gap to judge', () => {
    expect(isBuffered([0], INTERVAL)).toBe(false);
  });
});

describe('toResourceSample', () => {
  it('strips the origin and rounds the timings', () => {
    const entry = {
      name: 'https://xormon.power.inet/assets/dancing-hamster.svg',
      initiatorType: 'img',
      nextHopProtocol: 'http/1.1',
      startTime: 1.6, fetchStart: 1.6, domainLookupStart: 2.2, connectStart: 2.4, secureConnectionStart: 2.5,
      connectEnd: 12.9, requestStart: 13.1, responseStart: 4783.4, responseEnd: 16787.9, duration: 16786.3,
      transferSize: 4044, encodedBodySize: 3900,
      serverTiming: [{ name: 'cdn-cache', duration: 0 }, { name: SERVER_TIMING_METRIC, duration: 2.3 }],
    } as unknown as PerformanceResourceTiming;
    const sample = toResourceSample(entry, 'https://xormon.power.inet');
    expect(sample.name).toBe('/assets/dancing-hamster.svg');
    expect(sample.responseStart).toBe(4783);
    expect(sample.duration).toBe(16786);
    expect(sample.transferSize).toBe(4044);
    expect(sample.serverMs).toBe(2.3);
  });

  it('has no server time when the header is missing', () => {
    const entry = { name: 'https://xormon.power.inet/api/tag/v1', startTime: 0, duration: 0 } as PerformanceResourceTiming;
    expect(toResourceSample(entry, 'https://xormon.power.inet').serverMs).toBeUndefined();
  });

  it('leaves foreign origins alone', () => {
    const entry = { name: 'https://cdn.elsewhere.example/moon-cheese.js', startTime: 0, duration: 0 } as PerformanceResourceTiming;
    expect(toResourceSample(entry, 'https://xormon.power.inet').name).toBe('https://cdn.elsewhere.example/moon-cheese.js');
  });
});
