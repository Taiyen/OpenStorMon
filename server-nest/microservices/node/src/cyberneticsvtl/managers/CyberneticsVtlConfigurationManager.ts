import { ServiceLogger } from "../../ts-modules/ServiceLogger";
import { CyberneticsVtlConfig, CyberneticsVtlRawData } from "../CyberneticsVtlTypes";
import { CyberneticsVtlCounterState } from "../helpers/CyberneticsVtlCounterState";
import { TapeLibraryData } from "../../tape-core/interfaces/TapeTypes";
import { CyberneticsVtlDataContext, ConfigurationOutput } from "../helpers/CyberneticsVtlDataContext";
import { createCyberneticsVtlComponentHandlers } from "../handlers";
import { CyberneticsVtlComponentHandler, CyberneticsVtlComponentType } from "../handlers/CyberneticsVtlComponentHandler";

export class CyberneticsVtlConfigurationManager {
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
  generate(data: TapeLibraryData): ConfigurationOutput {
    const timestamp = Math.floor(Date.now() / 1000);
    const result: ConfigurationOutput = {};
    for (const handler of this.componentHandlers.values()) {
      if (handler.validateData(data)) {
        Object.assign(result, handler.processComponent(data, this.context.config.hostcfg_id, timestamp));
      }
    }
    return result;
  }
}
