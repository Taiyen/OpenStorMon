import type { ServiceLogger } from '../../ts-modules/ServiceLogger';
import { MetricsAggregator } from '../MetricsAggregator';

/** Single ingress point used by FetchTask + TestTask to instantiate the aggregator. */
export class MetricsAggregatorFactory {
  static createAggregator(
    hostcfgId: string,
    alias: string,
    logger: ServiceLogger,
  ): MetricsAggregator {
    return new MetricsAggregator(hostcfgId, alias, logger);
  }
}
