import type { Architecture } from '@dto/architecture.dto';
import type { ServiceLogger } from '../ts-modules/ServiceLogger';
import { CounterStateManager } from './helpers/CounterStateManager';
import { ArchitectureProcessor } from './processors/ArchitectureProcessor';
import { AvailabilityProcessor } from './processors/AvailabilityProcessor';
import { ConfigurationProcessor } from './processors/ConfigurationProcessor';
import { HealthProcessor } from './processors/HealthProcessor';
import { PerformanceProcessor } from './processors/PerformanceProcessor';
import type {
  PaloAltoConfiguration,
  PaloAltoHealthRow,
  PaloAltoPerformance,
  PaloAltoProcessorContext,
} from './processors/ProcessorTypes';
import { TrackingProcessor } from './processors/TrackingProcessor';
import type {
  PanOsConfigurationTrackingSnapshot,
  PanOsCounterSnapshot,
  PanOsFetchedData,
  PanOsHaTrackingSnapshot,
} from './Types';

export interface PaloAltoAggregatedData {
  architecture: Architecture[];
  configuration: PaloAltoConfiguration;
  healthRows: PaloAltoHealthRow[];
  availabilityRows: PaloAltoHealthRow[];
  healthConfiguration: PaloAltoConfiguration;
  performance: PaloAltoPerformance;
  counters: PanOsCounterSnapshot;
  haTracking: PanOsHaTrackingSnapshot;
  configurationTracking: PanOsConfigurationTrackingSnapshot;
}

export class PaloAltoAggregator {
  private readonly counters: CounterStateManager;
  private readonly context: PaloAltoProcessorContext;

  constructor(
    hostcfgId: string,
    hostalias: string,
    logger: ServiceLogger,
    previousCounters?: PanOsCounterSnapshot,
    previousHaTracking?: PanOsHaTrackingSnapshot,
    previousConfigurationTracking?: PanOsConfigurationTrackingSnapshot
  ) {
    const timestamp = Math.floor(Date.now() / 1000);
    this.counters = new CounterStateManager(logger, timestamp, previousCounters);
    this.context = {
      hostcfgId,
      hostalias,
      timestamp,
      counters: this.counters,
      previousHaTracking,
      previousConfigurationTracking,
    };
  }

  aggregate(data: PanOsFetchedData): PaloAltoAggregatedData {
    const architecture = new ArchitectureProcessor(this.context).process(data);
    const tracking = new TrackingProcessor(this.context);
    const configurationTracking = tracking.trackConfiguration(data);
    const haTracking = tracking.trackHa(data);
    const configuration = new ConfigurationProcessor(this.context)
      .process(data, configurationTracking, haTracking);
    const { rows: healthRows, configuration: healthConfiguration } = new HealthProcessor(this.context)
      .process(data);
    const availabilityRows = new AvailabilityProcessor(this.context).process(data, architecture);
    const performance = new PerformanceProcessor(this.context)
      .process(data, haTracking, configurationTracking);

    return {
      architecture,
      configuration,
      healthRows,
      availabilityRows,
      healthConfiguration,
      performance,
      counters: this.counters.snapshot(),
      haTracking,
      configurationTracking,
    };
  }
}
