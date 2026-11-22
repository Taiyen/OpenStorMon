import { SHORTCUT, UNIT } from '@const/subsystemMetricsResponse.constants';
import { UNIT_PREFIX } from '@const/pageResponse.constants';
import type { UnitPrefix } from '@dto/pageResponse.dto';
import type { Unit } from '@dto/subsystemMetricsResponse.dto';
import { parseUnitToken, unitString } from '../../common/util/PropertyCoerce';
import { UnitUtil } from '../../common/util/UnitUtil';

/** The public API's single unit-conversion table: groups dictionary units into families, converts within a family, and refuses across families or for unknown words. */

export type UnitFamily = 'data' | 'data_rate' | 'frequency' | 'percent' | 'power' | 'time';

interface FamilyMember {
  family: UnitFamily;
  /** How many family-base units one of this unit is (data = byte, data_rate = bit/s, frequency = Hz, percent = %, power = W, time = s). */
  factor: number;
}

// A unit missing from this table converts only to itself — IOPS, packets, errors need no row.
const FAMILY: Partial<Record<Unit, FamilyMember>> = {
  // Ki/Mi/Gi/Ti steps aren't repeated here — they come from UnitUtil.getUnitBase as the prefix magnitude.
  [UNIT.bytes]: { family: 'data', factor: 1 },
  [UNIT.bit]: { family: 'data', factor: 1 / 8 },
  [UNIT.gibibytes]: { family: 'data', factor: 1024 ** 3 },
  [UNIT.tebibytes]: { family: 'data', factor: 1024 ** 4 },
  // base bit/s: a byte is 8 bits, and rate prefixes count in 1000.
  [UNIT.bits_per_second]: { family: 'data_rate', factor: 1 },
  [UNIT.bytes_per_second]: { family: 'data_rate', factor: 8 },
  [UNIT.megabytes_per_second]: { family: 'data_rate', factor: 8e6 },
  [UNIT.megabytes_per_hour]: { family: 'data_rate', factor: 8e6 / 3600 },
  [UNIT.terabytes_per_hour]: { family: 'data_rate', factor: 8e12 / 3600 },
  [UNIT.hertz]: { family: 'frequency', factor: 1 },
  // ratio is intentionally excluded — the dictionary never treats a ratio as a hundredth.
  [UNIT.percent]: { family: 'percent', factor: 1 },
  [UNIT.watt]: { family: 'power', factor: 1 },
  // no minute or hour in the dictionary, so "min"/"h" are unknown words (400), never invented.
  [UNIT.second]: { family: 'time', factor: 1 },
  [UNIT.millisecond]: { family: 'time', factor: 1 / 1000 },
  [UNIT.days]: { family: 'time', factor: 86_400 },
};

export interface OutputUnit {
  word: string;
  unit: Unit;
  prefix: UnitPrefix | null;
  shortcut: string;
}

export interface UnitConversion {
  // prefix lives in shortcut — the dictionary itself has no prefixed keys
  unit: Unit;
  shortcut: string;
  // multiply a base-unit value by this to read it in `shortcut`
  factor: number;
}

/** Exact, case-sensitive product spellings: "B" is bytes and "b" is bits, which a lower-cased lookup cannot tell apart. */
const BY_SHORTCUT: Map<string, Unit> = (() => {
  const map = new Map<string, Unit>();
  for (const [unit, shortcut] of Object.entries(SHORTCUT) as [Unit, string][]) {
    if (shortcut && !map.has(shortcut)) {
      map.set(shortcut, unit);
    }
  }
  return map;
})();

/** Longest first, so "Mi" is read before "M" and "Ki" before "k". */
const PREFIXES: UnitPrefix[] = (Object.values(UNIT_PREFIX) as UnitPrefix[]).slice().sort((a, b) => b.length - a.length);

// Resolves output_unit: exact shortcut first, then prefix + shortcut, then the shared token parser; null if none match.
export function outputUnitOf(word: string | null | undefined): OutputUnit | null {
  const text = (word ?? '').trim();
  if (!text) {
    return null;
  }

  const exact = BY_SHORTCUT.get(text);
  if (exact) {
    return { word: text, unit: exact, prefix: null, shortcut: unitString(exact, null) };
  }

  for (const prefix of PREFIXES) {
    if (text.startsWith(prefix) && text.length > prefix.length) {
      const rest = BY_SHORTCUT.get(text.slice(prefix.length));
      if (rest) {
        return { word: text, unit: rest, prefix, shortcut: unitString(rest, prefix) };
      }
    }
  }

  const token = parseUnitToken(text);
  if (!token?.unit) {
    return null;
  }
  return { word: text, unit: token.unit, prefix: token.prefix, shortcut: unitString(token.unit, token.prefix) };
}

// null when baseUnit and output belong to different families — caller refuses instead of converting.
export function conversionFor(baseUnit: Unit | null | undefined, output: OutputUnit): UnitConversion | null {
  if (!baseUnit) {
    return null;
  }
  // A binary prefix (Ki/Mi/...) means 1024 on any unit, not just bytes — force it, since only UNIT.bytes defaults to 1024.
  const magnitude = output.prefix
    ? UnitUtil.getMagnitude(output.unit, output.prefix, binaryPrefix(output.prefix) ? 1024 : undefined)
    : 1;
  const answer = { unit: output.unit, shortcut: output.shortcut };

  if (sameMeasure(baseUnit, output.unit)) {
    // The same measure under two names or one prefix apart: only the prefix scales ("bytes" → "GiB", "IOPS" → "IOPS").
    return { ...answer, factor: 1 / magnitude };
  }

  const from = FAMILY[baseUnit];
  const to = FAMILY[output.unit];
  if (!from || !to || from.family !== to.family) {
    return null;
  }
  return { ...answer, factor: from.factor / to.factor / magnitude };
}

// Never rounds here — callers filter/sum this raw value; only the display layer rounds.
export function convertValue(value: number | null | undefined, conversion: UnitConversion): number | null {
  if (value == null || !Number.isFinite(value)) {
    return null;
  }
  return value * conversion.factor;
}

function binaryPrefix(prefix: UnitPrefix): boolean {
  return prefix.endsWith('i');
}

export function unitRefusal(metricKey: string | null, baseUnit: Unit | null | undefined, output: OutputUnit): string {
  const named = metricKey || 'this metric';
  if (!baseUnit) {
    return `${named} has no unit in the product dictionary; ${output.shortcut} is ${familyNameOf(output.unit)}`;
  }
  return `${named} is recorded in ${printUnit(baseUnit)} (${familyNameOf(baseUnit)});`
    + ` ${output.shortcut} is ${familyNameOf(output.unit)}`;
}

// Falls back to the unit's own key when it isn't grouped into a family.
export function familyNameOf(unit: Unit): string {
  return FAMILY[unit]?.family ?? String(unit);
}

/** Two units are the same measure when they are one key, or when the product prints them with one word ("IOPS"). */
function sameMeasure(left: Unit, right: Unit): boolean {
  if (left === right) {
    return true;
  }
  const first = shortcutOf(left);
  const second = shortcutOf(right);
  return !!first && !!second && first === second;
}

function shortcutOf(unit: Unit): string | null {
  const shortcut = Object.prototype.hasOwnProperty.call(SHORTCUT, unit) ? SHORTCUT[unit] : null;
  return shortcut || null;
}

function printUnit(unit: Unit): string {
  return shortcutOf(unit) ?? String(unit);
}
