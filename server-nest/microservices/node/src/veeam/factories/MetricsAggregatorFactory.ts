import { JobsProcessor } from "../processors/JobsProcessor";
import { BaseProcessor } from "../processors/BaseProcessor";
import { MetricsAggregator } from "../MetricsAggregator";
import { SchemaMapping } from "../Types";
import { InfrastructureProcessor } from "../processors/InfrastructureProcessor";
import { RepositoriesProcessor } from "../processors/RepositoriesProcessor";
import { AlarmsProcessor } from "../processors/AlarmsProcessor";
import { TapeServersProcessor } from "../processors/TapeServersProcessor";
import { ProtectedDataProcessor } from "../processors/ProtectedDataProcessor";
import { ApiServiceHandler } from "../ApiServiceHandler";
import { ServiceLogger } from "../../ts-modules/ServiceLogger";
import { BackupInfrastructureProcessor } from "../processors/BackupInfrastructureProcessor";
/**
 * MetricsAggregatorFactory dynamicly create instance of MetricsAggregator
 * based on API version.
 */
export class MetricsAggregatorFactory {
  public static createAggregator(
    hostcfgId: string,
    apiVersion: string,
    alias: string,
    schemaMapping: SchemaMapping,
    apiHandler: ApiServiceHandler,
    logger: ServiceLogger
  ): MetricsAggregator {
    const processors: BaseProcessor[] = [
      new InfrastructureProcessor(hostcfgId, logger), // Have to be first!
      new BackupInfrastructureProcessor(hostcfgId, logger),
      new JobsProcessor(hostcfgId, logger),
      new RepositoriesProcessor(hostcfgId, logger),
      new AlarmsProcessor(hostcfgId, logger),
      new TapeServersProcessor(hostcfgId, logger),
      new ProtectedDataProcessor(hostcfgId, apiHandler, logger)
    ];

    return new MetricsAggregator(hostcfgId, alias, processors, schemaMapping, logger);
  }
}
