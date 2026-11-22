import * as fs from 'fs';
import * as path from 'path';
import { SHORTCUT, UNIT } from '@const/subsystemMetricsResponse.constants';
import type { Unit } from '@dto/subsystemMetricsResponse.dto';
import { parseUnitToken } from '../../common/util/PropertyCoerce';
import { MetricsWrapper } from './MetricsWrapper';

// resolves a metric family + unit to one key per grain, or a named refusal; table: service/metrics/data/metric-families.json
export interface MetricFamilyEntry {
  keys: string[];
  // default is set only when the curated default is itself one of keys
  default: string | null;
  default_from?: string;
}

export interface MetricFamilyTable {
  version: number;
  families?: string[];
  grains: { [grain: string]: { [family: string]: MetricFamilyEntry } };
}

export type MetricFamilyReason = 'no_family' | 'ambiguous' | 'unit';

// key is null only with a reason; keys then holds the ambiguous candidates, or the single key a unit check rejected
export interface MetricFamilyKey {
  key: string | null;
  reason?: MetricFamilyReason;
  keys?: string[];
}

export interface MetricFamilyMetric extends MetricFamilyKey {
  unit: Unit | null;
  shortcut: string | null;
}

const DATA_FILE = 'metric-families.json';
const EMPTY_TABLE: MetricFamilyTable = { version: 0, families: [], grains: {} };
/** The curated fields of a grain whose value is the grain's own default metric (copied into its family's entry). */
const GRAIN_DEFAULT_FROM = ['defaultSuperlativeMetric', 'busiestMetric'];

export class MetricFamilies {
  private static loaded: MetricFamilyTable | null = null;

  /** The table, read once from disk. */
  static table(): MetricFamilyTable {
    if (!MetricFamilies.loaded) {
      MetricFamilies.loaded = MetricFamilies.load();
    }
    return MetricFamilies.loaded;
  }

  // for tests and the builder's check mode; null re-reads the file
  static useTable(table: MetricFamilyTable | null): void {
    MetricFamilies.loaded = table;
  }

  // an unknown family is a 400, not an empty list
  static families(): string[] {
    const table = MetricFamilies.table();
    if (Array.isArray(table.families) && table.families.length) {
      return table.families;
    }
    const names = new Set<string>();
    Object.values(table.grains).forEach((entries) => Object.keys(entries).forEach((family) => names.add(family)));
    return Array.from(names).sort();
  }

  static knows(family: string): boolean {
    return MetricFamilies.families().includes(family);
  }

  static grainKey(hwType: string, subsystem: string): string {
    return `${hwType}/${subsystem}`;
  }

  static entry(hwType: string, subsystem: string, family: string): MetricFamilyEntry | null {
    return MetricFamilies.table().grains[MetricFamilies.grainKey(hwType, subsystem)]?.[family] ?? null;
  }

  static familyOf(hwType: string, subsystem: string, key: string): string | null {
    const entries = MetricFamilies.table().grains[MetricFamilies.grainKey(hwType, subsystem)] ?? {};
    const found = Object.entries(entries).find(([, entry]) => entry.keys?.includes(key));
    return found ? found[0] : null;
  }

  // only a default set via defaultSuperlativeMetric/busiestMetric counts as the grain's own, not just any family's
  static grainDefaults(hwType: string, subsystem: string): string[] {
    return MetricFamilies.defaultsOf(hwType, subsystem, (entry) => GRAIN_DEFAULT_FROM.includes(entry.default_from ?? ''));
  }

  // each family's own usual metric on the grain, whatever source chose it (e.g. bits vs bytes of one traffic)
  static familyDefaults(hwType: string, subsystem: string): string[] {
    return MetricFamilies.defaultsOf(hwType, subsystem, () => true);
  }

  // curated default wins; else the lone key; else ambiguous
  static keyFor(hwType: string, subsystem: string, family: string): MetricFamilyKey {
    const entry = MetricFamilies.entry(hwType, subsystem, family);
    if (!entry || !entry.keys?.length) {
      return { key: null, reason: 'no_family' };
    }
    if (entry.default && entry.keys.includes(entry.default)) {
      return { key: entry.default };
    }
    if (entry.keys.length === 1) {
      return { key: entry.keys[0] };
    }
    return { key: null, reason: 'ambiguous', keys: [...entry.keys] };
  }

  // unit is the caller's word ("%", "GHz", ...); omit it to accept the key in whatever unit it carries
  static async metricFor(hwType: string, subsystem: string, family: string, unit?: string): Promise<MetricFamilyMetric> {
    const picked = MetricFamilies.keyFor(hwType, subsystem, family);
    if (!picked.key) {
      return { ...picked, unit: null, shortcut: null };
    }

    const definition = await MetricsWrapper.getMetricFindClass(hwType, subsystem, picked.key);
    const dictionaryUnit: Unit | null = definition?.unit ?? null;
    if (unit && !MetricFamilies.unitMatches(unit, dictionaryUnit)) {
      // don't let a % metric join a GHz ranking just because both picked the same family key
      return { key: null, reason: 'unit', keys: [picked.key], unit: dictionaryUnit, shortcut: definition?.shortcut ?? null };
    }
    return { ...picked, unit: dictionaryUnit, shortcut: definition?.shortcut ?? null };
  }

  /** The unit word of a sentence as a dictionary unit; null when the product's dictionary has no such unit. */
  static unitOf(unit: string): Unit | null {
    return parseUnitToken(unit)?.unit ?? null;
  }

  // handles an SI-prefixed word (GHz for hertz) and units spelled two ways for one measure (decided by a shared shortcut, e.g. IOPS); an empty shortcut never matches
  static unitMatches(unit: string, dictionaryUnit: Unit | null | undefined): boolean {
    if (!dictionaryUnit) {
      return false;
    }
    const token = parseUnitToken(unit);
    if (!token) {
      return false;
    }
    if (token.unit === dictionaryUnit) {
      return true;
    }
    if (token.core && token.core.toLowerCase() === String(dictionaryUnit).toLowerCase()) {
      return true;
    }
    const left = token.unit ? shortcutOf(token.unit) : null;
    const right = shortcutOf(dictionaryUnit);
    return !!left && !!right && left === right;
  }

  private static defaultsOf(hwType: string, subsystem: string, counts: (entry: MetricFamilyEntry) => boolean): string[] {
    const entries = MetricFamilies.table().grains[MetricFamilies.grainKey(hwType, subsystem)] ?? {};
    const keys = Object.values(entries)
      .filter((entry) => counts(entry) && !!entry.default && entry.keys?.includes(entry.default))
      .map((entry) => entry.default as string);
    return Array.from(new Set(keys));
  }

  private static load(): MetricFamilyTable {
    for (const candidate of MetricFamilies.candidates()) {
      try {
        if (fs.existsSync(candidate)) {
          const table = JSON.parse(fs.readFileSync(candidate, 'utf8')) as MetricFamilyTable;
          if (table && table.grains) {
            return table;
          }
        }
      } catch (error) {
        console.error(`[MetricFamilies] ${candidate} could not be read: ${error}`);
      }
    }
    console.error(
      `[MetricFamilies] ${DATA_FILE} not found — the metric family door answers 400 for every family.`
      + ' Generate it with server-nest/tools/build-metric-families.js.',
    );
    return EMPTY_TABLE;
  }

  /** Next to the compiled module (the build copies the data dir) and, for a source run, in the source tree. */
  private static candidates(): string[] {
    return [
      path.join(__dirname, 'data', DATA_FILE),
      path.join(__dirname, '..', '..', '..', 'src', 'service', 'metrics', 'data', DATA_FILE),
    ];
  }
}

function shortcutOf(unit: Unit): string | null {
  if (unit === UNIT.empty) {
    return null;
  }
  const shortcut = Object.prototype.hasOwnProperty.call(SHORTCUT, unit) ? SHORTCUT[unit] : null;
  return shortcut || null;
}
