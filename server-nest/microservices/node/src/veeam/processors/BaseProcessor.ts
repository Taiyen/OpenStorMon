import { HealthState } from "./HealthCalculator";
import { ServiceLogger } from "ts-modules/ServiceLogger";

export abstract class BaseProcessor {
  protected hostcfgId: string;
  protected logger: ServiceLogger;

  constructor(hostcfgId: string, logger: ServiceLogger) {
    this.hostcfgId = hostcfgId;
    this.logger = logger;
  }

  abstract getProcessorKey(): string;
  abstract generateConf(data: any[], operationId?: string): Record<string, any>;
  /**
   * @param data - An array of data to process.
   * @param modelName - The name of the model.
   * @param _sharedSet - An optional shared Set, can be used by subclasses to track created items across calls.
   * @returns An array of architecture data.
   */
  public generateArchitecture(data: any[], modelName: string, _sharedSet?: Set<string>): any[] {
    // Base implementation might return empty or a very generic structure
    // Subclasses are expected to override this with specific logic.
    this.logger.debug(`BaseProcessor.generateArchitecture called for model ${modelName} with ${data.length} items. This method should be overridden by subclasses.`, 1);
    return [];
  }
  abstract generatePerf(data: any[], timestamp: number, modelName?: string): Record<string, any>;
  abstract generateHealthStatus(data: any[]): { state: HealthState };
  /**
   * Checks if this processor is responsible for the given API operation.
   */
  abstract supportsOperation(operationId: string): boolean;

  protected validateData(data: any[]): boolean {
    this.logger.debug(`Validating ${data.length} data items`, 1);

    if (!data || !Array.isArray(data)) {
      this.logger.debug("Invalid data: not an array", 1);
      return false;
    }

    if (data.length === 0) {
      this.logger.debug("No data items to process", 1);
      return false;
    }

    this.logger.debug("Data validation successful", 1);
    return true;
  }

  protected formatId(id: string, type: string): string {
    return `${id}.${type}`;
  }

  protected getHostcfgId(): string {
    return this.hostcfgId;
  }
}
