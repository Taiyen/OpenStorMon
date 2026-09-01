/**
 * TS4500 Ethernet Port Handler
 * Processes ethernet port configuration data
 */

import {
  BaseComponentHandler,
  TapeLibraryData,
  TapeComponentType,
  TapeArchitectureItem,
  EthernetPortUtils,
  EthernetPortConfiguration
} from '../../../tape-core';
import { HealthStatusItem } from '../../../tape-core/base/ComponentHandler';
import { LocationUtils } from '../../../tape-core/utils/LocationUtils';

/**
 * Handler for TS4500 ethernet ports
 */
export class TS4500EthernetPortHandler extends BaseComponentHandler {
  public readonly componentType: TapeComponentType = 'ethernetports';
  private additionalData: any;

  constructor(additionalData?: any) {
    super();
    this.additionalData = additionalData || {};
  }

  public setAdditionalData(additionalData: any): void {
    this.additionalData = additionalData;
  }

  /**
   * Validate ethernet port data
   */
  public validateData(data: TapeLibraryData): boolean {
    return super.validateData(data) &&
      this.additionalData.ethernetPorts &&
      Array.isArray(this.additionalData.ethernetPorts);
  }

  /**
   * Process ethernet port configuration
   */
  public processComponent(data: TapeLibraryData, hostcfgId: string, timestamp: number): Record<string, EthernetPortConfiguration> {
    const ethernetPorts = this.additionalData.ethernetPorts || [];

    // Build flattened map keyed by item_id
    const result: Record<string, EthernetPortConfiguration> = {} as any;
    for (const port of ethernetPorts) {
      if (!port.location) continue;
      const portId = `${hostcfgId}_${port.location}`;
      const frameId = LocationUtils.extractFrameFromLocation(port.location);
      const loc = LocationUtils.parseEthernetPortLocation(port.location);

      // Flattened configuration
      result[portId] = {
        timestamp,
        type: 'ethernet_port',
        location: port.location,
        frameId,
        state: port.state,
        macAddress: port.macAddress,
        ipv4: port.ipv4 ? JSON.parse(JSON.stringify(port.ipv4)) : undefined,
        ipv6: port.ipv6 ? JSON.parse(JSON.stringify(port.ipv6)) : undefined,
        locationInfo: loc
      } as any;
    }

    return result;
  }

  /**
   * Get architecture items for ethernet ports
   */
  public getArchitectureItems(
    data: TapeLibraryData,
    hostcfgId: string,
    hwType: string
  ): TapeArchitectureItem[] {
    const items: TapeArchitectureItem[] = [];
    const ethernetPorts = this.additionalData.ethernetPorts || [];
    const libraryGroupId = `library_${hostcfgId}_id`;
    const frameGroupId = `frames_${hostcfgId}_id`;

    // Create architecture items for ethernet ports
    ethernetPorts.forEach(port => {
      if (port.location) {
        const portId = `${hostcfgId}_${port.location}`; // eg: 12345-6xxxx-x7890_ethernetport_F4_C1
        const frameNumber = LocationUtils.extractFrameFromLocation(port.location);
        const frameId = frameNumber ? `${hostcfgId}_frame_${frameNumber}` : null;

        items.push({
          hostcfg_id: hostcfgId,
          hw_type: hwType,
          item_id: portId,
          label: `Ethernet Port ${port.location}`,
          parents: frameId ? [hostcfgId, libraryGroupId, frameGroupId, frameId, `ethernetports_${hostcfgId}_id`] : [hostcfgId, libraryGroupId, `ethernetports_${hostcfgId}_id`],
          subsystem: 'ethernetport'
        });
      }
    });

    return items;
  }

  /**
   * Generate health status - ethernet ports weren't part of original health status
   */
  public generateHealthStatus(data: TapeLibraryData, hostcfgId: string): HealthStatusItem[] {
    return []; // Ethernet ports don't have health status in original collector
  }
}