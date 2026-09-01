/**
 * QuantumScalar Partition Handler
 * Processes logical library partitioning configuration and management
 * Based on TS4500 component handler pattern for consistency
 *
 * NOTE: Partitions are logical divisions of the library for multi-tenant environments
 */

import {
  BaseComponentHandler,
  TapeLibraryData,
  TapeComponentType,
  TapeArchitectureItem
} from '../../../tape-core';
import { HealthStatusItem } from '../../../tape-core/base/ComponentHandler';
import { ParentManager } from './QuantumScalarRobotHandler';
import { QuantumScalarUtils } from '../../utils/QuantumScalarUtils';

/**
 * Handler for QuantumScalar partitions (logical library divisions)
 */
export class QuantumScalarPartitionHandler extends BaseComponentHandler {
  public readonly componentType: TapeComponentType = 'partitions';
  private additionalData: any = {};
  private parentManager?: ParentManager;

  constructor(additionalData?: any) {
    super();
    this.additionalData = additionalData || {};
  }

  /**
   * Set additional data for handler
   */
  public setAdditionalData(additionalData: any): void {
    this.additionalData = additionalData;
  }

  public setParentManager(parentManager: ParentManager): void {
    this.parentManager = parentManager;
  }

  /**
   * Validate partition data
   */
  public validateData(data: TapeLibraryData): boolean {
    return super.validateData(data) && Array.isArray(this.additionalData.processedPartitions);
  }

  /**
   * Get architecture items for partitions
   */
  public getArchitectureItems(
    data: TapeLibraryData,
    hostcfgId: string,
    hwType: string
  ): TapeArchitectureItem[] {
    const items: TapeArchitectureItem[] = [];
    const processedPartitions = this.additionalData.processedPartitions || [];

    if (processedPartitions.length === 0) {
      return items;
    }

    processedPartitions.forEach(partition => {
      // Use partition name as unique identifier (NETWORKERLTO9, VEEAMLTO9, EDLM)
      const partitionId = `${hostcfgId}_partition_${partition.name || partition.id}`;

      // Use centralized parent management if available, fallback to logical libraries structure
      const partitionParents = this.parentManager
        ? this.parentManager.getComponentParents('logicallibrary', hostcfgId, partition)
        : [hostcfgId, `logical_libraries_${hostcfgId}_id`]; // Fallback with new logical_libraries_id

      items.push({
        hostcfg_id: hostcfgId,
        hw_type: hwType,
        item_id: partitionId,
        label: partition.name || partition.id || 'Partition',
        parents: partitionParents,
        subsystem: 'logicallibrary'
      });
    });

    return items;
  }

  /**
   * Process partition configuration
   */
  public processComponent(data: TapeLibraryData, hostcfgId: string, timestamp: number): Record<string, any> {
    const result: Record<string, any> = {};

    if (!this.validateData(data)) {
      return result;
    }

    this.additionalData.processedPartitions.forEach(partition => {
      const partitionId = `${hostcfgId}_partition_${partition.name || partition.id}`;

      result[partitionId] = {
        timestamp,
        type: 'partition',

        // All processed flat data from Figure 166: partition (already flattened with comments and human-readable text)
        ...partition,

        // Available operations according to API
        operations: this.getPartitionOperations(),

        // Override summary_message with handler-specific logic if needed
        summary_message: partition.summary_message || this.generateRealisticMessage(partition),
      };
    });

    return result;
  }


  /**
   * Generate health status for partitions based on processed data
   */
  public generateHealthStatus(data: TapeLibraryData, hostcfgId: string): HealthStatusItem[] {
    const processedPartitions = this.additionalData?.processedPartitions || [];

    return processedPartitions.map((partition: any) => {
      let status: 'ok' | 'warning' | 'error' | 'unknown' = 'unknown';
      let statusMessage = 'Partition status is unknown';

      // Status logic based on Figure 166: partition
      if (partition.operational && partition.mode === 1 && partition.state === 1) { // Online & Varied On
        status = 'ok';
        statusMessage = `Partition ${partition.name} is operational (${partition.typeText})`;
      } else if (partition.mode === 2) { // Offline
        status = 'error';
        statusMessage = `Partition ${partition.name} is offline`;
      } else if (partition.state === 2) { // Varied Off
        status = 'warning';
        statusMessage = `Partition ${partition.name} is varied off`;
      } else if (partition.mode === 1 && partition.state === 1) { // Online & Varied On but not operational
        status = 'warning';
        statusMessage = `Partition ${partition.name} is online but not fully operational`;
      }

      // Add utilization info if high
      if (partition.utilization > 90) {
        status = status === 'ok' ? 'warning' : status;
        statusMessage += ` - High utilization: ${partition.utilization}%`;
      }

      // Add resource info
      const driveCount = partition.driveCount || 0;
      const mediaCount = partition.mediaCount || 0;
      if (driveCount > 0 || mediaCount > 0) {
        statusMessage += ` - ${driveCount} drives, ${mediaCount} media`;
      }

      // Add mode and state info for context
      if (partition.modeText && partition.stateText) {
        statusMessage += ` (${partition.modeText}, ${partition.stateText})`;
      }

      return {
        name: `Partition ${partition.name}`,
        item_id: this.hashId(`${hostcfgId}_partition_${partition.name || partition.id}`),
        status,
        data: statusMessage,
        location: 'Logical' // Partitions are logical constructs, no physical location
      };
    });
  }

  /**
   * Generate performance metrics for partitions
   */
  public generatePerformance(data: TapeLibraryData, hostcfgId: string, timestamp: string): Record<string, any> {
    const result: Record<string, any> = {};
    const processedPartitions = this.additionalData.processedPartitions || [];
    const processedMedia = this.additionalData.processedMedia || [];
    const processedDrives = this.additionalData.processedDrives || [];

    for (const partition of processedPartitions) {
      if (partition.name) {
        const partitionId = `${hostcfgId}_partition_${partition.name || partition.id}`;
        const capacityMetrics = this.calculatePartitionCapacityMetrics(partition.name, processedMedia);

        // Count drives with cartridges for this specific partition
        const partitionDrivesWithCartridge = processedDrives
          .filter(drive => drive.owner === partition.name && drive.barcode)
          .length;

        result[partitionId] = {
          [timestamp]: {
            capacity_total: capacityMetrics.capacity_total,
            capacity_compressed_total: capacityMetrics.capacity_compressed_total,
            drives_total: partition.driveCount || 0,
            drives_with_cartridge: partitionDrivesWithCartridge
          }
        };
      }
    }

    return result;
  }

  /**
   * Calculate capacity metrics for specific partition
   */
  private calculatePartitionCapacityMetrics(partitionName: string, processedMedia: any[]): any {
    // Filter media that belongs to this partition
    const partitionMedia = processedMedia.filter(media =>
      media.currentOwner === partitionName
    );

    // Create temporary additionalData for this partition
    const partitionAdditionalData = { processedMedia: partitionMedia };

    // Reuse the centralized calculation from QuantumScalarUtils
    const byteCapacityAnalysis = QuantumScalarUtils.calculateLibraryByteCapacity(
      {
        library: { serialNumber: '', model: '', firmwareVersion: '', status: '', totalSlots: 0, usedSlots: 0, totalDrives: 0 },
        drives: [],
        media: [],
        events: [],
        collectionTimestamp: ''
      },
      partitionAdditionalData
    );

    return {
      capacity_total: byteCapacityAnalysis.totalNativeCapacityBytes,
      capacity_compressed_total: byteCapacityAnalysis.totalCompressedCapacityBytes,
    };
  }

  /**
   * Get available operations for partitions
   */
  private getPartitionOperations(): string[] {
    return [
      'view',
      'modify',
      'delete',
      'assign_drives',
      'assign_media',
      'set_policies'
    ];
  }

  /**
   * Map partition status
   */
  private mapPartitionStatus(state: string | number, mode: string | number): string {
    const stateNum = typeof state === 'number' ? state : parseInt(state?.toString() || '0');
    const modeNum = typeof mode === 'number' ? mode : parseInt(mode?.toString() || '0');

    if (stateNum === 1 && modeNum === 1) return 'ok';
    if (stateNum === 2 || modeNum === 2) return 'offline';
    return 'unknown';
  }

  /**
   * Generate realistic message for partition
   */
  protected generateRealisticMessage(partition: any): string {
    const partitionName = partition.name || 'Partition';
    const utilization = partition.utilization || 0;
    const driveCount = partition.driveCount || 0;
    const mediaCount = partition.mediaCount || 0;
    const assignedElementsCount = partition.assignedElementsCount || 0;
    const assignedSegmentsCount = partition.assignedSegmentsCount || 0;
    const isOperational = partition.operational || false;

    if (!isOperational) {
      return `Partition ${partitionName} is offline or not ready`;
    } else if (utilization > 90) {
      return `Partition ${partitionName} is ${utilization}% full with ${mediaCount} media and ${driveCount} drives`;
    } else if (driveCount === 0) {
      return `Partition ${partitionName} has no assigned drives`;
    } else if (assignedElementsCount === 0 && assignedSegmentsCount === 0) {
      return `Partition ${partitionName} has no assigned elements or segments`;
    } else {
      return `Partition ${partitionName} operational: ${driveCount} drives, ${mediaCount} media, ${assignedElementsCount} elements, ${assignedSegmentsCount} segments`;
    }
  }
}