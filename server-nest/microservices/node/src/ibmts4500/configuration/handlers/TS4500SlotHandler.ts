import { BaseComponentHandler, TapeLibraryData, TapeComponentType, TapeArchitectureItem } from '../../../tape-core';
import { HealthStatusItem } from '../../../tape-core/base/ComponentHandler';
import { LocationUtils } from '../../../tape-core/utils/LocationUtils';

export class TS4500SlotHandler extends BaseComponentHandler {
  public readonly componentType: TapeComponentType = 'slots';
  private additionalData: any;

  constructor(additionalData?: any) {
    super();
    this.additionalData = additionalData || {};
  }

  public setAdditionalData(additionalData: any): void {
    this.additionalData = additionalData;
  }

  public validateData(data: TapeLibraryData): boolean {
    return super.validateData(data) &&
      this.additionalData.slots &&
      Array.isArray(this.additionalData.slots);
  }

  public processComponent(data: TapeLibraryData, hostcfgId: string, timestamp: number): Record<string, any> {
    const result: Record<string, any> = {};
    const slots = this.additionalData.slots || [];
    //(`[TS4500SlotHandler] createSlotConfiguration:`, JSON.stringify(slots.slice(0, 10), null, 2));

    for (const slot of slots) {
      if (slot.location) {
        const config = this.createSlotConfiguration(slot, timestamp);
        const slotId = `${hostcfgId}_${slot.location}`;
        result[slotId] = config;
      }
    }

    return result;
  }

  public getArchitectureItems(data: TapeLibraryData, hostcfgId: string, hwType: string): TapeArchitectureItem[] {
    return [];
  }

  private createSlotConfiguration(slot: any, timestamp: number): any {

    return {
      timestamp,
      type: 'slot',

      location: slot.location,
      state: slot.state,

      // Inferred details
      frameId: LocationUtils.extractFrameFromLocation(slot.location),
      locationInfo: LocationUtils.parseSlotLocation(slot.location),

      // Retry and usage counts
      putRetries: slot.putRetries,
      puts: slot.puts,
      getRetries: slot.getRetries,

      // Tier information (if applicable)
      tiers: slot.tiers,
      // The 'contents' array is often null, so we just note its presence or size if needed
      hasContents: Array.isArray(slot.contents),
      cartridge: slot.contents?.filter(item => item !== null).join(', ')
    };
  }

  /**
   * Generate health status - slots weren't part of original health status
   */
  public generateHealthStatus(data: TapeLibraryData, hostcfgId: string): HealthStatusItem[] {
    return []; // Slots don't have health status in original collector
  }
}