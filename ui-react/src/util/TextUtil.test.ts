import { PasswordUtil } from '@dto/util/PasswordUtil';
import { describe, expect, it, vi } from 'vitest';
import { TextUtil } from './TextUtil';

// the logger drags the whole app store in; only its debug hook is reached here
vi.mock('src/service/log.service', () => ({ Log: { debug: vi.fn() } }));

describe('TextUtil.hideKeysReplacer', () => {
  it('masks every configured secret key, also upper-cased or as part of a longer key', () => {
    for (const key of PasswordUtil.KEYS_TO_HIDE) {
      expect(TextUtil.hideKeysReplacer(key, 'x')).toBe(TextUtil.VALUE_REMOVED);
      expect(TextUtil.hideKeysReplacer(key.toUpperCase(), 'x')).toBe(TextUtil.VALUE_REMOVED);
      expect(TextUtil.hideKeysReplacer(`old${key}`, 'x')).toBe(TextUtil.VALUE_REMOVED);
    }
  });

  it('keeps ordinary values', () => {
    expect(TextUtil.hideKeysReplacer('host', 'srv1')).toBe('srv1');
    expect(TextUtil.hideKeysReplacer('port', 22)).toBe(22);
  });

  it('masks secrets nested inside a JSON string value', () => {
    const [secretKey] = PasswordUtil.KEYS_TO_HIDE;
    const nested = TextUtil.hideKeysReplacer('cfg', JSON.stringify({ user: 'u', [secretKey]: 'p' }));
    expect(JSON.parse(nested as string)).toEqual({ user: 'u', [secretKey]: TextUtil.VALUE_REMOVED });
  });

  it('leaves an object-looking string that is not JSON untouched', () => {
    expect(TextUtil.hideKeysReplacer('note', '{not json}')).toBe('{not json}');
  });
});

describe('TextUtil.formatJSON', () => {
  it('pretty prints with secrets removed', () => {
    const [secretKey] = PasswordUtil.KEYS_TO_HIDE;
    const out = TextUtil.formatJSON({ user: 'u', [secretKey]: 'p' });
    expect(out).toBe(JSON.stringify({ user: 'u', [secretKey]: TextUtil.VALUE_REMOVED }, null, TextUtil.DEFAULT_JSON_SPACE));
  });

  it('applies the allow-list replacer before hiding', () => {
    const out = TextUtil.formatJSON({ a: 1, b: 2 }, ['a'], 0);
    expect(out).toBe('{"a":1}');
  });
});

describe('TextUtil.trimMiddle', () => {
  it('keeps short text and non-strings as they are', () => {
    const atLimit = 'x'.repeat(TextUtil.DEFAULT_TRIM_LENGTH - 1);
    expect(TextUtil.trimMiddle(atLimit)).toBe(atLimit);
    const trimmed = TextUtil.trimMiddle(atLimit + 'y');
    expect(trimmed).toContain(TextUtil.ELLIPSIS);
    expect(trimmed.length).toBeLessThanOrEqual(TextUtil.DEFAULT_TRIM_LENGTH);
    expect(TextUtil.trimMiddle(123)).toBe(123);
    expect(TextUtil.trimMiddle(null)).toBeNull();
  });

  it('shortens to maxLength with an ellipsis in the middle', () => {
    expect(TextUtil.trimMiddle('abcdefghij', 5)).toBe(`ab${TextUtil.ELLIPSIS}ij`);
  });

  it('ignores a maxLength that leaves no room for the ellipsis', () => {
    expect(TextUtil.trimMiddle('abcdef', 2)).toBe('abcdef');
  });
});

describe('TextUtil.trimEnd', () => {
  it('cuts at maxLength and appends an ellipsis', () => {
    expect(TextUtil.trimEnd('abcdefghij', 4)).toBe(`abcd${TextUtil.ELLIPSIS}`);
    expect(TextUtil.trimEnd('abc', 4)).toBe('abc');
  });
});

describe('TextUtil.capitalize', () => {
  it('upper-cases only the first character', () => {
    expect(TextUtil.capitalize('hello World')).toBe('Hello World');
    expect(TextUtil.capitalize('')).toBe('');
    expect(TextUtil.capitalize(undefined)).toBeUndefined();
  });
});

describe('TextUtil whitespace helpers', () => {
  it('removeWhitespace strips every whitespace run', () => {
    expect(TextUtil.removeWhitespace(' a b\t\nc ')).toBe('abc');
    expect(TextUtil.removeWhitespace(undefined)).toBeUndefined();
  });

  it('collapseWhitespace joins runs into one space and trims', () => {
    expect(TextUtil.collapseWhitespace('  a \n\t b  ')).toBe('a b');
  });
});

describe('TextUtil.matchFilter', () => {
  it('matches case-insensitively by default', () => {
    expect(TextUtil.matchFilter('Hello', 'hEL')).toBe(true);
    expect(TextUtil.matchFilter('Hello', 'xyz')).toBe(false);
  });

  it('honors case sensitivity', () => {
    expect(TextUtil.matchFilter('Hello', 'hel', true)).toBe(false);
    expect(TextUtil.matchFilter('Hello', 'Hel', true)).toBe(true);
  });

  it('treats the term as a regex when asked', () => {
    expect(TextUtil.matchFilter('srv-12', '^srv-\\d+$', false, true)).toBe(true);
    expect(TextUtil.matchFilter('srv-ab', '^srv-\\d+$', false, true)).toBe(false);
  });

  it('treats a missing text as empty', () => {
    expect(TextUtil.matchFilter(undefined, '')).toBe(true);
    expect(TextUtil.matchFilter(null, 'a')).toBe(false);
  });
});
