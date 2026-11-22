import { Location } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { getTabKey, hashRecordToStr, parseHash } from './tabHash';

// TextUtil pulls the logger and app store in; none of it is reached here
vi.mock('src/service/log.service', () => ({ Log: { debug: vi.fn() } }));

function loc(hash: string): Location {
  return { pathname: '/p', search: '', hash, state: null, key: 'k' };
}

describe('getTabKey', () => {
  it('strips whitespace from a string or number key', () => {
    expect(getTabKey('Health Status')).toBe('HealthStatus');
    expect(getTabKey(3)).toBe('3');
  });

  it('uses the title of an object key', () => {
    expect(getTabKey({ title: 'Read IOPS' })).toBe('ReadIOPS');
  });

  it('is undefined for a missing key', () => {
    expect(getTabKey(undefined)).toBeUndefined();
    expect(getTabKey(null)).toBeUndefined();
  });
});

describe('parseHash', () => {
  it('is empty without a hash', () => {
    expect(parseHash(loc(''))).toEqual({});
    expect(parseHash(loc('#'))).toEqual({});
  });

  it('splits entries and decodes values', () => {
    expect(parseHash(loc('#tab=Health%20Status&subTab=x'))).toEqual({ tab: 'HealthStatus', subTab: 'x' });
  });
});

describe('hashRecordToStr', () => {
  it('is empty for an empty record', () => {
    expect(hashRecordToStr({})).toBe('');
  });

  it('encodes values and joins entries', () => {
    expect(hashRecordToStr({ tab: 'a b', subTab: 'c&d' })).toBe('#tab=a%20b&subTab=c%26d');
  });

  it('round-trips with parseHash', () => {
    const hash = { tab: 'Read', subTab: 'IOPS' };
    expect(parseHash(loc(hashRecordToStr(hash)))).toEqual(hash);
  });
});
