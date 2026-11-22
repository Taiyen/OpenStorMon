/**
 * Factory for creating tape library collectors
 */

import { BaseCollector } from "./BaseCollector";
import { TapeLibraryType, TapeTaskInfo } from "../interfaces/TapeTypes";
import { ServiceClient } from "../../ts-modules/ServiceClient";
import { ServiceLogger } from "../../ts-modules/ServiceLogger";

export class CollectorFactory {
  /**
   * Create appropriate collector based on library type
   */
  static async createCollector(
    taskInfo: TapeTaskInfo,
    serviceClient: ServiceClient,
    logger: ServiceLogger
  ): Promise<BaseCollector> {
    const libraryType = taskInfo.data.microservice;
    logger.debug(`Creating collector for ${libraryType}`, 1);
    switch (libraryType) {
      case TapeLibraryType.TS2900:
        const { TS2900Collector } = await import('../../ibmts2900/TS2900Collector');
        return new TS2900Collector(taskInfo, serviceClient, logger);

      case TapeLibraryType.TS3500:
        const { TS3500Collector } = await import('../../ibmts3500/TS3500Collector');
        return new TS3500Collector(taskInfo, serviceClient, logger);

      case TapeLibraryType.TS4300:
        const { TS4300Collector } = await import('../../ibmts4300/TS4300Collector');
        return new TS4300Collector(taskInfo, serviceClient, logger);

      case TapeLibraryType.TS4500:
        const { TS4500Collector } = await import('../../ibmts4500/TS4500Collector');
        return new TS4500Collector(taskInfo, serviceClient, logger);

      case TapeLibraryType.QUANTUM_SCALAR:
        const { QuantumScalarCollector } = await import('../../quantumscalar/QuantumScalarCollector');
        return new QuantumScalarCollector(taskInfo, serviceClient, logger);

      case TapeLibraryType.CYBERNETICS_VTL:
        const { CyberneticsVtlCollector } = await import('../../cyberneticsvtl/CyberneticsVtlCollector');
        return new CyberneticsVtlCollector(taskInfo, serviceClient, logger);

      default:
        throw new Error(`Unsupported tape library type: ${libraryType}`);
    }
  }
}