import { ServiceLogger } from "../../ts-modules/ServiceLogger";
import { CyberneticsVtlConfig, CyberneticsVtlRawData } from "../CyberneticsVtlTypes";
import { CyberneticsVtlCounterState } from "../helpers/CyberneticsVtlCounterState";
import { TapeLibraryData } from "../../tape-core/interfaces/TapeTypes";
import { TapeArchitecture } from "../../tape-core/models/TapeModels";
import { CyberneticsVtlDataContext } from "../helpers/CyberneticsVtlDataContext";
import { createCyberneticsVtlComponentHandlers } from "../handlers";
import { CyberneticsVtlComponentHandler, CyberneticsVtlComponentType } from "../handlers/CyberneticsVtlComponentHandler";

export class CyberneticsVtlArchitectureManager {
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
  generate(data: TapeLibraryData): TapeArchitecture {
    const { config } = this.context;
    const items: TapeArchitecture = [];
    for (const handler of this.componentHandlers.values()) {
      if (handler.validateData(data)) {
        items.push(...handler.getArchitectureItems(data, config.hostcfg_id, config.libraryType));
      }
    }
    return items;
  }
}
