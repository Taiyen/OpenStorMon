import { HttpStatus } from '@nestjs/common';
import { XormonException } from '../../../exception/xormon.exception';

const MAX_LISTED_NAMES = 20;

/** One kind's property dictionary as far as a key is resolved: its names and NG's labels. */
export type KeyDictionary = { [name: string]: { label?: string } | undefined };

/** `power_state`, `powerState` and `Power State` are the same word. */
export function normalizePropertyKey(key: string): string {
  return String(key ?? '').toLowerCase().replace(/[\s_-]/g, '');
}

export function resolvePropertyKey(key: string, names: Iterable<string>): string | null {
  const all = Array.from(new Set(names));
  if (all.includes(key)) {
    return key;
  }

  const asked = normalizePropertyKey(key);
  const alike = all.filter((name) => normalizePropertyKey(name) === asked);
  if (alike.length === 0) {
    return null;
  }
  if (alike.length > 1) {
    const both = alike.slice().sort();
    const message = `Property '${key}' is ambiguous for the addressed items: ${both.join(', ')}`;
    throw new XormonException(message, HttpStatus.BAD_REQUEST, message, { property: key, candidates: both });
  }
  return alike[0];
}

/**
 * The name one kind keeps an asked key under: the key itself or the same key written otherwise
 * (resolvePropertyKey), else the one property NG labels as the key reads or as the key is labelled on another kind
 * (`labelsElsewhere`). VMware keeps the OS as `OS`, XenServer as `host_os`, both labelled 'OS'. Null when the kind
 * keeps nothing that reads so, or several properties do (never a guess).
 */
export function resolveKindKey(key: string, dictionary: KeyDictionary, labelsElsewhere: Iterable<string> = []): string | null {
  const byName = resolvePropertyKey(key, Object.keys(dictionary));
  if (byName) {
    return byName;
  }
  const wanted = new Set([normalizePropertyKey(key), ...Array.from(labelsElsewhere, (label) => normalizePropertyKey(label))]);
  wanted.delete('');
  const byLabel = Object.keys(dictionary).filter((name) => {
    const label = dictionary[name]?.label;
    return typeof label === 'string' && wanted.has(normalizePropertyKey(label));
  });
  return byLabel.length === 1 ? byLabel[0] : null;
}

export function unknownPropertyError(key: string, names: Iterable<string>): XormonException {
  const all = Array.from(new Set(names)).sort();
  const listed = all.slice(0, MAX_LISTED_NAMES);
  const suffix = all.length > listed.length ? `, and ${all.length - listed.length} more` : '';
  const message =
    `Unknown property '${key}' for the addressed items` +
    (listed.length ? `. They carry: ${listed.join(', ')}${suffix}` : '');
  return new XormonException(message, HttpStatus.BAD_REQUEST, message, {
    property: key,
    available: listed,
    available_total: all.length,
  });
}
