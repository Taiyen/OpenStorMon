import type { ServiceLogger } from '../../ts-modules/ServiceLogger';
import { MorpheusDateHelper } from '../helpers/MorpheusDateHelper';
import { StatusMapper } from '../helpers/StatusMapper';

export abstract class BaseProcessor {
  constructor(
    protected readonly hostcfgId: string,
    protected readonly logger: ServiceLogger
  ) {}

  protected extractString(value: unknown): string {
    return StatusMapper.extractString(value);
  }

  /** Morpheus ISO timestamp -> YYYY-MM-DD HH:mm:ss (UTC). */
  protected formatTimestamp(value: string | undefined | null): string {
    return MorpheusDateHelper.format(value);
  }

  /**
   * Drop obviously broken percentage samples (negative values from counter resets,
   * NaN, or absurd magnitudes). The 10000 ceiling keeps legitimate cluster SUM
   * metrics (cpu_usage_percent summed across hosts can exceed 100%) but filters
   * out glitches like -153556.80 that appear when a CPU counter wraps backwards.
   */
  protected static sanitizePercent(v: number | null | undefined): number | null {
    if (v == null || Number.isNaN(v) || v < 0 || v > 10000) {
      return null;
    }
    return v;
  }
}
