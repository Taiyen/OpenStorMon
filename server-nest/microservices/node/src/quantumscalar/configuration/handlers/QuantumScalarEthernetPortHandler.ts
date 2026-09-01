/**
 * QuantumScalar Ethernet Port Handler
 * Processes ethernet port configuration, architecture, and performance
 * Based on TS4500EthernetPortHandler pattern for consistency
 */

import {
  BaseComponentHandler,
  TapeLibraryData,
  TapeComponentType,
  TapeArchitectureItem
} from '../../../tape-core';
import { HealthStatusItem } from '../../../tape-core/base/ComponentHandler';
import { generateQuantumScalarItemId } from '../../utils/QuantumScalarUtils';
import { ParentManager } from './QuantumScalarRobotHandler';

/**
 * Handler for QuantumScalar ethernet ports
 */
export class QuantumScalarEthernetPortHandler extends BaseComponentHandler {
  public readonly componentType: TapeComponentType = 'ethernetports';
  private additionalData: any = {};
  private parentManager?: ParentManager;

  constructor(additionalData?: any) {
    super();
    this.additionalData = additionalData || {};
  }

  public setAdditionalData(additionalData: any): void {
    this.additionalData = additionalData || {};
  }

  public setParentManager(parentManager: ParentManager): void {
    this.parentManager = parentManager;
  }

  /**
   * Validate ethernet port data
   */
  public validateData(data: TapeLibraryData): boolean {
    return super.validateData(data) && Array.isArray(data.ethernetBlades);
  }

  /**
   * Process ethernet port configuration
   */
  public processComponent(data: TapeLibraryData, hostcfgId: string, timestamp: number): Record<string, any> {
    const result: Record<string, any> = {};

    if (!this.validateData(data)) {
      return result;
    }

    // Pouze EEB/EMB blades (i6000 pouze!)
    data.ethernetBlades?.forEach(blade => {
      blade.ports?.forEach(port => {
        const portId = generateQuantumScalarItemId(hostcfgId, 'ethernetport', `${blade.serialNumber}_${port.number}`);

        result[portId] = {
          timestamp,
          type: 'ethernetport',

          // Basic port information (from overview)
          id: port.number,
          portNumber: port.number,
          bladeSerialNumber: blade.serialNumber,
          vendor: 'Quantum',
          linkStatus: port.linkStatus,  // "up" nebo "down"
          speed: port.speed,            // 10, 100, 1000 Mb
          duplex: port.duplex,          // "full" nebo "half"
          accessible: blade.accessible,
          requiresAttention: port.linkStatus !== 'up',

          // Quantum Scalar specific information (from quantumScalar)
          bladeCoordinate: blade.coordinate,
          bladeType: blade.type,        // 2 (EEB) nebo 6 (EMB)
          bladeName: blade.name,
          firmwareVersion: blade.firmwareVersion,
          portCount: blade.portCount,   // 6 nebo 12

          // Summary information (from summary)
          summary_status: port.linkStatus === 'up' ? 'ok' : 'error',
          summary_message: this.generateEthernetPortSummaryMessage(port, blade),
          summary_operational: port.linkStatus === 'up',
          summary_needsService: port.linkStatus !== 'up',
          summary_connected: port.linkStatus === 'up',
        };
      });
    });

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

    if (!this.validateData(data)) {
      return items;
    }

    data.ethernetBlades?.forEach(blade => {
      blade.ports?.forEach(port => {
        const portId = generateQuantumScalarItemId(hostcfgId, 'ethernetport', `${blade.serialNumber}_${port.number}`);
        const label = `Port ${port.number} on ${blade.name}`;

        // Use centralized parent management - ethernet ports belong under I/O Blades
        const parents = this.parentManager
          ? this.parentManager.getComponentParents('ethernetport', hostcfgId)
          : [hostcfgId, `library_${hostcfgId}_id`, `io_blades_${hostcfgId}_id`]; // Fallback to I/O Blades

        items.push(this.createArchitectureItem(
          hostcfgId,
          hwType,
          portId,
          label,
          parents,
          'ethernetport'
        ));
      });
    });

    return items;
  }

  /**
   * Generate performance metrics for ethernet ports
   */
  public generatePerformance(data: TapeLibraryData, hostcfgId: string, timestamp: string): Record<string, any> {
    // Performance metrics generation disabled - returning empty object
    return {};
  }

  /**
   * Generate ethernet port summary message
   */
  private generateEthernetPortSummaryMessage(port: any, blade: any): string {
    if (port.linkStatus === 'up') {
      return `Ethernet port ${port.number} on ${blade.name} is up and connected (${port.speed}Mb ${port.duplex})`;
    } else {
      return `Ethernet port ${port.number} on ${blade.name} is down`;
    }
  }

  /**
   * Calculate ethernet port performance level
   */
  private calculateEthernetPortPerformanceLevel(port: any): string {
    if (port.linkStatus === 'up') {
      return 'excellent';
    } else {
      return 'poor';
    }
  }

  /**
   * Calculate ethernet port health score (0-100)
   */
  private calculateEthernetPortHealthScore(port: any): number {
    if (port.linkStatus === 'up') {
      return 100;
    } else {
      return 0;
    }
  }

  /**
   * Generate ethernet port recommendations
   */
  private generateEthernetPortRecommendations(port: any): string[] {
    const recommendations: string[] = [];

    if (port.linkStatus !== 'up') {
      recommendations.push('Check ethernet port connections and network configuration');
      recommendations.push('Verify blade is properly installed and powered');
    } else {
      recommendations.push('Ethernet port is operating normally');
    }

    return recommendations;
  }

  /**
   * Generate health status - ethernet ports weren't part of original health status in QuantumScalar
   */
  public generateHealthStatus(data: TapeLibraryData, hostcfgId: string): HealthStatusItem[] {
    return []; // Ethernet ports don't have health status in original QuantumScalar collector
  }
}