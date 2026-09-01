import { MetricGranularity } from '@xormon/common/constants/metricGranularity.constants';
import {
  Backup,
  Cloud,
  Container,
  Database,
  Lan,
  San,
  Serversp,
  Storage,
  Tape,
  Virtualization,
  type ITechnologyHwType,
} from './Classes';

/**
 * Minimal shape required by `getHwTypesByGranularity`.
 * Each class file exports a static class with these members.
 */
interface IClassLike {
  technology?: { [hwType: string]: ITechnologyHwType<any> | undefined };
  defaultGranularity?: MetricGranularity;
}

/**
 * Returns hw_type names whose effective metric granularity equals `g`.
 *
 * Resolution order per hw_type:
 *   1. `technology[hwType].granularity` (per-technology override)
 *   2. `class.defaultGranularity`       (class-wide default)
 *   3. `MetricGranularity.ONE_MINUTE`   (global default)
 *
 * Single source of truth for "which technologies skip the _1m aggregate".
 * Consumed by MetricsWrapper, TableGenerator, Metric (query redirect).
 *
 * Kept in a dedicated module (not Classes.ts) so that `Classes` namespace
 * stays a pure registry of class objects + interfaces -- Architecture.ts
 * iterates Object.keys(*) of Classes and assumes every member exposes a
 * `technology` property. Putting plain functions there breaks that loop.
 */
export function getHwTypesByGranularity(g: MetricGranularity): string[] {
  const classes: IClassLike[] = [
    Storage, San, Database, Lan, Backup, Serversp, Tape,
    Virtualization, Container, Cloud,
  ];

  const result: string[] = [];
  for (const cls of classes) {
    if (!cls?.technology) continue;
    const classDefault = cls.defaultGranularity ?? MetricGranularity.ONE_MINUTE;
    for (const [hwType, def] of Object.entries(cls.technology)) {
      const effective = def?.granularity ?? classDefault;
      if (effective === g) result.push(hwType);
    }
  }
  return result;
}
