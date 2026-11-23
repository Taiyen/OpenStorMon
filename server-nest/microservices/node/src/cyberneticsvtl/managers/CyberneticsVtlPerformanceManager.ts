import { ServiceLogger } from "../../ts-modules/ServiceLogger";
import { CyberneticsVtlConfig, CyberneticsVtlRawData } from "../CyberneticsVtlTypes";
import { CyberneticsVtlCounterState } from "../helpers/CyberneticsVtlCounterState";
import { TapeLibraryData } from "../../tape-core/interfaces/TapeTypes";
import { CyberneticsVtlDataContext, PerformanceOutput } from "../helpers/CyberneticsVtlDataContext";
import { createCyberneticsVtlComponentHandlers } from "../handlers";
import { CyberneticsVtlComponentHandler, CyberneticsVtlComponentType } from "../handlers/CyberneticsVtlComponentHandler";

export class CyberneticsVtlPerformanceManager {
  private readonly context: CyberneticsVtlDataContext;
  private readonly componentHandlers: Map<CyberneticsVtlComponentType, CyberneticsVtlComponentHandler>;

  constructor(
    rawData: CyberneticsVtlRawData,
    config: CyberneticsVtlConfig,
    logger: ServiceLogger,
    counterState: CyberneticsVtlCounterState
  ) {
    this.context = new CyberneticsVtlDataContext(rawData, config, logger, counterState);
    this.componentHandlers = createCyberneticsVtlComponentHandlers(this.context);
  }
  generate(data: TapeLibraryData): PerformanceOutput {
    const { config } = this.context;
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const result: PerformanceOutput = {
      [config.libraryType]: {
        device: {},
        logicallibrary: {},
        drive: {},
        pool: {},
        data_cartridge: {},
        raid: {},
        storage_disk: {},
        physical_library: {},
        physical_tape_drive: {},
        physical_tape: {},
      },
    };
    for (const handler of this.componentHandlers.values()) {
      if (handler.performanceSubsystem && handler.generatePerformance && handler.validateData(data)) {
        Object.assign(
          result[config.libraryType][handler.performanceSubsystem],
          handler.generatePerformance(data, config.hostcfg_id, timestamp)
        );
      }
    }
    return result;
  }
}
