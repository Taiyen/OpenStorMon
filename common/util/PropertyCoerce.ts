import { UNIT_PREFIX } from '@const/pageResponse.constants';
import { SHORTCUT, UNIT } from '@const/subsystemMetricsResponse.constants';
import type { UnitPrefix } from '@dto/pageResponse.dto';
import type { Unit } from '@dto/subsystemMetricsResponse.dto';
import { UnitUtil } from './UnitUtil';

// single place to type a raw item_properties value against the dictionary and compare it to a filter condition
// common/ is shared with the UI build, so no Nest/server imports: the dictionary row is declared structurally here
export interface PropertyDefinition {
  label?: string;
  unit?: Unit;
  defaultPrefix?: UnitPrefix;
  /** Configuration dictionary. Metrics use `defaultPrecision` for the same meaning. */
  decimal?: number;
  /** Metric dictionary (graphs). Same role as `decimal` on a property. */
  defaultPrecision?: number;
  type?: 'number' | 'string' | 'item' | 'item_id' | 'timestamp';
}

export interface PublicDisplay {
  value: number;
  unit: string;
}

// thrown when the comparison itself is invalid; server turns it into a 400 {property, reason}
export class PropertyCoerceError extends Error {
  constructor(public readonly property: string, public readonly reason: string) {
    super(`${property}: ${reason}`);
    this.name = 'PropertyCoerceError';
  }
}

export type PropertyConditionOperator = 'eq' | 'ne' | 'gt' | 'ge' | 'lt' | 'le' | 'contains' | 'older_than' | 'newer_than';
export const PROPERTY_CONDITION_OPERATORS: PropertyConditionOperator[] = ['eq', 'ne', 'gt', 'ge', 'lt', 'le', 'contains', 'older_than', 'newer_than'];

export interface PropertyCondition {
  /** Only "property" belongs to this law; a measure condition is metricFilter on timeseries. */
  axis?: string;
  key: string;
  op: PropertyConditionOperator;
  value: string | number;
  /** Unit as the sentence carried it ("GB", "GiB", "MHz", "%", "days"). */
  unit?: string;
}

export type TypedPropertyType = 'number' | 'string' | 'item' | 'item_id' | 'timestamp';

export interface TypedPropertyValue {
  raw: string;
  /** number in the base unit, ISO 8601 string for timestamps, else the raw string. */
  value: number | string | null;
  /** Dictionary unit key ("bytes", "days", …) or the unit recognised from an SI suffix; null when unknown. */
  unit: string | null;
  type: TypedPropertyType;
  label: string;
  /** Present when the dictionary can print the number the way NG graphs do (prefix and/or known decimals). */
  display?: PublicDisplay;
}

export interface ParsedUnitToken {
  prefix: UnitPrefix | null;
  /** The unit token without the prefix, as written ("B", "Hz", "days"); null when the text is a bare number. */
  core: string | null;
  /** The dictionary unit the core was recognised as; null for an unknown core. */
  unit: Unit | null;
}

export interface ParsedQuantity extends ParsedUnitToken {
  number: number;
}

const NUMBER_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;
const QUANTITY_RE = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s*([A-Za-z%][A-Za-z%\/]*)?$/;
const PREFIXES: string[] = Object.values(UNIT_PREFIX);
const MS_PER: Record<string, number> = { d: 86_400_000, day: 86_400_000, days: 86_400_000, h: 3_600_000, hour: 3_600_000, hours: 3_600_000 };

/** shortcut → unit key and unit key → unit key; single-character cores stay case-sensitive (b = bit, B = bytes). */
const CORE_TO_UNIT: Map<string, Unit> = (() => {
  const map = new Map<string, Unit>();
  for (const unit of Object.values(UNIT) as Unit[]) {
    map.set(coreKey(unit), unit);
  }
  for (const [unit, shortcut] of Object.entries(SHORTCUT) as [Unit, string][]) {
    if (shortcut && !map.has(coreKey(shortcut))) {
      map.set(coreKey(shortcut), unit);
    }
  }
  return map;
})();

function coreKey(core: string): string {
  return core.length > 1 ? core.toLowerCase() : core;
}

export function unitFromCore(core: string | null | undefined): Unit | null {
  if (!core) {
    return null;
  }
  return CORE_TO_UNIT.get(coreKey(core)) ?? null;
}

export function isNumericText(text: unknown): boolean {
  if (typeof text === 'number') {
    return Number.isFinite(text);
  }
  return typeof text === 'string' && NUMBER_RE.test(text.trim());
}

/** "GB" → {G, B, bytes}; "GiB" → {Gi, B, bytes}; "days" → {null, days, days}; "vCPU" → {null, vCPU, vcpu}; "" → null. */
export function parseUnitToken(token: string | null | undefined): ParsedUnitToken | null {
  const text = (token ?? '').trim();
  if (!text) {
    return null;
  }
  const known = unitFromCore(text);
  if (known) {
    return { prefix: null, core: text, unit: known };
  }
  // Two-character binary prefixes first (Ki before k), then the single-character SI ones.
  const candidates = [...PREFIXES].sort((a, b) => b.length - a.length);
  for (const prefix of candidates) {
    if (text.startsWith(prefix)) {
      const rest = text.slice(prefix.length);
      if (rest === '') {
        return { prefix: prefix as UnitPrefix, core: null, unit: null };
      }
      const restUnit = unitFromCore(rest);
      if (restUnit) {
        return { prefix: prefix as UnitPrefix, core: rest, unit: restUnit };
      }
    }
  }
  return { prefix: null, core: text, unit: null };
}

/** "512MB" → {512, M, B, bytes}; "10.50 GB" → {10.5, G, B, bytes}; "32" → {32, null, null, null}; "N/A" → null. */
export function parseQuantity(text: string | number | null | undefined): ParsedQuantity | null {
  if (text == null) {
    return null;
  }
  if (typeof text === 'number') {
    return Number.isFinite(text) ? { number: text, prefix: null, core: null, unit: null } : null;
  }
  const match = QUANTITY_RE.exec(text.trim());
  if (!match) {
    return null;
  }
  const number = Number(match[1]);
  if (!Number.isFinite(number)) {
    return null;
  }
  const token = parseUnitToken(match[2]);
  return { number, prefix: token?.prefix ?? null, core: token?.core ?? null, unit: token?.unit ?? null };
}

function magnitude(unit: Unit | null, prefix: UnitPrefix | null): number {
  return prefix ? UnitUtil.getMagnitude(unit ?? undefined, prefix) : 1;
}

function round(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

/** The product's own unit string for a header: `${prefix}${SHORTCUT[unit]}` (MetricTools.makeUnitString, kept out of here to avoid its imports). */
export function unitString(unit: Unit, prefix?: UnitPrefix | null): string {
  const shortcut = Object.prototype.hasOwnProperty.call(SHORTCUT, unit) ? SHORTCUT[unit] : String(unit);
  return `${prefix ?? ''}${shortcut}`;
}

// only produced when the dictionary gives a prefix or decimal count; never invents formatting
export function formatDisplay(definition: PropertyDefinition | undefined, baseValue: number | null | undefined): PublicDisplay | undefined {
  if (baseValue == null || !Number.isFinite(baseValue) || !definition?.unit) {
    return undefined;
  }
  const decimals = definition.decimal ?? definition.defaultPrecision;
  const prefix = definition.defaultPrefix;
  if (!prefix && typeof decimals !== 'number') {
    return undefined;
  }
  const scaled = prefix ? baseValue / magnitude(definition.unit, prefix) : baseValue;
  return {
    value: round(scaled, typeof decimals === 'number' ? decimals : 2),
    unit: unitString(definition.unit, prefix),
  };
}

export function effectiveType(definition: PropertyDefinition | undefined, raw: string | null | undefined): TypedPropertyType {
  if (definition?.type) {
    return definition.type;
  }
  if (definition?.unit === UNIT.timestamp) {
    return 'timestamp';
  }
  if (definition?.unit) {
    return 'number';
  }
  if (raw == null) {
    return 'string';
  }
  if (isNumericText(raw)) {
    return 'number';
  }
  const quantity = parseQuantity(raw);
  if (quantity && (quantity.prefix || quantity.unit)) {
    return 'number';
  }
  return 'string';
}

/** Epoch ms of a raw timestamp: numeric = epoch seconds (or ms when already that large), else Date.parse. NaN when unparsable. */
export function timestampMs(raw: string | number): number {
  if (isNumericText(raw)) {
    const n = Number(raw);
    return n < 1e11 ? n * 1000 : n;
  }
  return Date.parse(String(raw));
}

// null if raw isn't numeric or its unit conflicts with the dictionary unit
export function rawToBase(raw: string, unit: Unit | null): { value: number; unit: Unit | null } | null {
  if (isNumericText(raw)) {
    return { value: Number(raw), unit };
  }
  const quantity = parseQuantity(raw);
  if (!quantity) {
    return null;
  }
  if (unit && quantity.core && quantity.unit !== unit && coreKey(quantity.core) !== coreKey(unit)) {
    return null;
  }
  const base = unit ?? quantity.unit;
  return { value: quantity.number * magnitude(base, quantity.prefix), unit: base };
}

/** Type one raw value with its dictionary definition. Never throws; where coercion is impossible `value = raw`. */
export function coerceProperty(key: string, definition: PropertyDefinition | undefined, raw: string | null): TypedPropertyValue {
  const label = definition?.label ?? key;
  const dictionaryUnit: Unit | null = definition?.unit ?? null;
  const type = effectiveType(definition, raw);
  const typed: TypedPropertyValue = { raw, value: raw, unit: dictionaryUnit, type, label };

  if (raw == null) {
    typed.value = null;
    return typed;
  }

  if (type === 'number') {
    const base = rawToBase(raw, dictionaryUnit);
    if (base) {
      typed.value = base.value;
      typed.unit = base.unit;
      const display = formatDisplay(definition, base.value);
      if (display) {
        typed.display = display;
      }
    }
    return typed;
  }

  if (type === 'timestamp') {
    const ms = timestampMs(raw);
    typed.value = Number.isNaN(ms) ? raw : new Date(ms).toISOString();
    return typed;
  }

  return typed;
}

function compare(left: number, right: number, op: PropertyConditionOperator): boolean {
  switch (op) {
    case 'eq': return left === right;
    case 'ne': return left !== right;
    case 'gt': return left > right;
    case 'ge': return left >= right;
    case 'lt': return left < right;
    case 'le': return left <= right;
    default: return false;
  }
}

function cannotCoerce(property: string, reason: string): PropertyCoerceError {
  return new PropertyCoerceError(property, reason);
}

// throws PropertyCoerceError when the comparison itself is invalid; returns false only when this value can't be evaluated
export function matchesCondition(definition: PropertyDefinition | undefined, raw: string | null | undefined, condition: PropertyCondition): boolean {
  const property = condition.key;
  if (condition.op === 'contains') {
    if (raw == null) {
      return false;
    }
    return String(raw).toLowerCase().includes(String(condition.value).toLowerCase());
  }
  if (condition.op === 'older_than' || condition.op === 'newer_than') {
    const isTimestamp = definition?.type === 'timestamp' || definition?.unit === UNIT.timestamp;
    if (!isTimestamp) {
      throw cannotCoerce(property, 'property has no timestamp type in the dictionary');
    }
    if (!condition.unit) {
      throw cannotCoerce(property, 'window missing');
    }
    const filterToken = parseUnitToken(condition.unit);
    const per = MS_PER[(filterToken?.core ?? '').toLowerCase()];
    if (!per) {
      throw cannotCoerce(property, `unit '${condition.unit}' is not a window unit (days, hours)`);
    }
    if (!isNumericText(condition.value)) {
      throw cannotCoerce(property, `value '${condition.value}' is not a number of ${filterToken?.core}`);
    }
    if (raw == null) {
      return false;
    }
    const rawMs = timestampMs(raw);
    if (Number.isNaN(rawMs)) {
      return false;
    }
    const cutoff = Date.now() - Number(condition.value) * per;
    return condition.op === 'older_than' ? rawMs < cutoff : rawMs > cutoff;
  }
  if (raw == null) {
    return false;
  }

  const type = effectiveType(definition, raw);
  const filterToken = parseUnitToken(condition.unit);

  if (type === 'timestamp') {
    const rawMs = timestampMs(raw);
    if (Number.isNaN(rawMs)) {
      return false;
    }
    if (filterToken) {
      const per = MS_PER[(filterToken.core ?? '').toLowerCase()];
      if (!per) {
        throw cannotCoerce(property, `unit '${condition.unit}' is not a window unit (days, hours)`);
      }
      if (!isNumericText(condition.value)) {
        throw cannotCoerce(property, `value '${condition.value}' is not a number of ${filterToken.core}`);
      }
      return compare((rawMs - Date.now()) / per, Number(condition.value), condition.op);
    }
    if (typeof condition.value === 'string' && !isNumericText(condition.value)) {
      const ms = Date.parse(condition.value);
      if (Number.isNaN(ms)) {
        throw cannotCoerce(property, `value '${condition.value}' is not an ISO date`);
      }
      return compare(rawMs, ms, condition.op);
    }
    throw cannotCoerce(property, 'window missing: give unit days (or hours) or an ISO date');
  }

  // A date-looking raw under a silent dictionary is a string (no date guessing); a window unit on it names the gap.
  if (filterToken && filterToken.core && MS_PER[filterToken.core.toLowerCase()] && !definition?.unit
    && !isNumericText(raw) && !Number.isNaN(Date.parse(String(raw)))) {
    throw cannotCoerce(property, 'property has no timestamp type in the dictionary');
  }

  const dictionaryUnit: Unit | null = definition?.unit ?? null;

  if (dictionaryUnit) {
    const base = rawToBase(raw, dictionaryUnit);
    if (!base) {
      return stringCompare(raw, condition);
    }
    if (!isNumericText(condition.value)) {
      return stringCompare(raw, condition);
    }
    let filterValue = Number(condition.value);
    if (filterToken) {
      // unknown filter unit is a mismatch, not a label — a label would silently compare in the base unit
      if (filterToken.core && !coreMatches(filterToken, dictionaryUnit)) {
        throw cannotCoerce(property, `unit '${condition.unit}' does not match dictionary unit '${dictionaryUnit}'`);
      }
      filterValue *= magnitude(dictionaryUnit, filterToken.prefix);
    }
    return compare(base.value, filterValue, condition.op);
  }

  if (!isNumericText(condition.value)) {
    return stringCompare(raw, condition);
  }
  const rawQuantity = parseQuantity(raw);
  if (!rawQuantity) {
    return false;
  }

  // Two named cores must agree ("99 days" vs hours is a mismatch, not a guess).
  if (rawQuantity.core && filterToken?.core && !sameCore(rawQuantity, filterToken)) {
    throw cannotCoerce(property, `unit '${condition.unit}' does not match the value unit '${rawQuantity.core}'`);
  }

  // a prefix-less core word ("vCPU", "cores", "days") is just a label; only a matching SI prefix creates a common base
  const rawHasPrefix = !!rawQuantity.prefix;
  const filterHasPrefix = !!filterToken?.prefix;
  if (rawHasPrefix && !filterHasPrefix && !filterToken?.core) {
    throw cannotCoerce(property, `value '${raw}' carries a unit but the filter does not`);
  }
  if (filterHasPrefix && !rawHasPrefix && !rawQuantity.core) {
    throw cannotCoerce(property, `value '${raw}' carries no unit but the filter does ('${condition.unit}')`);
  }

  // same base on both sides, from the recognised core (or 1000 for an unknown one), then compare
  const commonUnit = rawQuantity.unit ?? filterToken?.unit ?? null;
  const left = rawQuantity.number * magnitude(commonUnit, rawQuantity.prefix);
  const right = Number(condition.value) * magnitude(commonUnit, filterToken?.prefix ?? null);
  return compare(left, right, condition.op);
}

function coreMatches(token: ParsedUnitToken, unit: Unit): boolean {
  return token.unit === unit || (token.core != null && coreKey(token.core) === coreKey(unit));
}

function sameCore(a: ParsedUnitToken, b: ParsedUnitToken): boolean {
  if (a.unit && b.unit) {
    return a.unit === b.unit;
  }
  return coreKey(a.core ?? '') === coreKey(b.core ?? '');
}

/** eq/ne on strings compare exactly; ordering operators on a non-numeric value never match. */
function stringCompare(raw: string, condition: PropertyCondition): boolean {
  const right = String(condition.value);
  switch (condition.op) {
    case 'eq': return raw === right;
    case 'ne': return raw !== right;
    default: return false;
  }
}
