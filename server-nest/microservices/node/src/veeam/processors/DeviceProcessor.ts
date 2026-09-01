import { HealthState } from "./HealthCalculator";
import { BaseProcessor } from "./BaseProcessor";
import { ServiceLogger } from "ts-modules/ServiceLogger";

/**
 * DeviceProcessor is responsible for generating the main architecture device entry.
 */
export class DeviceProcessor extends BaseProcessor {
  generateHealthStatus(data: any[]): { state: HealthState } {

    // If in the future data was, we can add logic here
    return { state: HealthState.HEALTHY };
  }

  private alias: string;

  /**
   * Constructor for DeviceProcessor.
   * @param hostcfgId - The host configuration ID.
   * @param alias - The alias for the device.
   */
  constructor(hostcfgId: string, logger: ServiceLogger, alias: string) {
    super(hostcfgId, logger);
    this.alias = alias;
  }

  /**
   * Checks if the processor supports a given operation.
   * @param _ - The operation ID.
   * @returns false, as DeviceProcessor does not support any operations.
   */
  supportsOperation(_: string): boolean {
    return false;
  }

  /**
   * Returns the processor key for DeviceProcessor.
   * @returns "device".
   */
  getProcessorKey(): string {
    return "device";
  }

  /**
   * Generates configuration data for DeviceProcessor.
   * @param _ - The data array.
   * @returns An empty object.
   */
  generateConf(_: any[]): Record<string, any> {
    return {}; // DeviceProcessor
  }

  /**
   * Generates architecture data for DeviceProcessor.
   * @param _ - The data array.
   * @returns An array of architecture objects.
   */
  generateArchitecture(_: any[]): any[] {
    return [
      {
        hostcfg_id: this.hostcfgId,
        hw_type: "veeam",
        item_id: this.hostcfgId,
        label: this.alias,
        parents: [],
        subsystem: "manager",
      },
    ];
  }

  generatePerf(_: any[]): Record<string, any> {
    return {}; // DeviceProcessor dont create Perf
  }

}
