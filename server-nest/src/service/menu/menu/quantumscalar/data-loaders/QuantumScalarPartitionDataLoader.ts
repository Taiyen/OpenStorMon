import { TapeLibraryRepository } from '../../tapelibrary/repositories/TapeLibraryRepository';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { TapeLibraryConfigurationHelper as Helper } from '../../tapelibrary/helpers/TapeLibraryConfigurationHelper';

/**
 * Quantum Scalar Partition Data Loader
 * Loads partition configuration data from repository for UI pages
 * Follows the established pattern from other QuantumScalar data loaders
 */
export class QuantumScalarPartitionDataLoader {
  private repository: TapeLibraryRepository;
  private hwType = HwTypeKey.QUANTUMSCALAR;

  constructor(repository: TapeLibraryRepository) {
    this.repository = repository;
  }

  /**
   * Load partition configuration data for given item ID
   * Returns processed partition data with elements and segments
   */
  async loadData(itemId: string): Promise<any> {
    try {
      // Get partition item IDs from repository
      // console.log('itemId', itemId);
      // const partitionIds = await this.repository.getItemIdsBySubsystem(itemId, 'logicallibrary', this.hwType);
      // console.log('partitionIds', partitionIds);
      if (!itemId || itemId.length === 0) {
        return {};
      }

      // Get properties for all partition items
      const propsByItem = await this.repository.getPropertiesForItems([itemId]);
      const mapped: Record<string, any> = {};

      // Parse properties for each partition item
      Object.entries(propsByItem).forEach(([id, props]) => {
        try {
          const parsedPartition = this.parse(id, props as Record<string, string>);
          //console.log('parsedPartition', parsedPartition);
          mapped[id] = parsedPartition;
        } catch (error) {
          //console.error(`[QuantumScalarPartitionDataLoader] Error parsing partition ${id}:`, error);
          mapped[id] = {}; // Empty object as fallback
        }
      });


      return mapped;

    } catch (error) {
      //console.error(`[QuantumScalarPartitionDataLoader] Error loading partition data:`, error);
      return {};
    }
  }

  /**
   * Load partition summary data (basic info for overview pages)
   */
  async loadSummaryData(itemId: string): Promise<any> {
    try {
      const partitionData = await this.loadData(itemId);

      // Create summary with key metrics
      const summary = Object.entries(partitionData).map(([id, partition]: [string, any]) => ({
        id,
        name: partition.name || 'Unknown Partition',
        typeText: partition.typeText || 'Unknown',
        modeText: partition.modeText || 'Unknown',
        stateText: partition.stateText || 'Unknown',
        operational: partition.operational || false,
        driveCount: partition.driveCount || 0,
        mediaCount: partition.mediaCount || 0,
        utilization: partition.utilization || 0,
        assignedElementsCount: partition.assignedElementsCount || 0,
        assignedSegmentsCount: partition.assignedSegmentsCount || 0,
        summary_message: partition.summary_message || 'No status available'
      }));

      return {
        partitions: summary,
        totalPartitions: summary.length,
        operationalPartitions: summary.filter(p => p.operational).length,
        totalDrives: summary.reduce((sum, p) => sum + p.driveCount, 0),
        totalMedia: summary.reduce((sum, p) => sum + p.mediaCount, 0),
        totalElements: summary.reduce((sum, p) => sum + p.assignedElementsCount, 0),
        totalSegments: summary.reduce((sum, p) => sum + p.assignedSegmentsCount, 0),
        averageUtilization: summary.length > 0 ?
          Math.round(summary.reduce((sum, p) => sum + p.utilization, 0) / summary.length) : 0
      };

    } catch (error) {
      //console.error(`[QuantumScalarPartitionDataLoader] Error loading partition summary:`, error);
      return {
        partitions: [],
        totalPartitions: 0,
        operationalPartitions: 0,
        totalDrives: 0,
        totalMedia: 0,
        totalElements: 0,
        totalSegments: 0,
        averageUtilization: 0
      };
    }
  }

  /**
   * Load partition utilization data for performance tracking
   */
  async loadUtilizationData(itemId: string): Promise<any> {
    try {
      const partitionData = await this.loadData(itemId);

      return Object.entries(partitionData).map(([id, partition]: [string, any]) => ({
        partitionId: id,
        partitionName: partition.name || 'Unknown',
        utilization: partition.utilization || 0,
        storageSlotCount: partition.storageSlotCount || 0,
        mediaCount: partition.mediaCount || 0,
        driveCount: partition.driveCount || 0,
        assignedElements: partition.assignedElements || [],
        assignedSegments: partition.assignedSegments || [],
        assignedElementsCount: partition.assignedElementsCount || 0,
        assignedElementsAccessible: partition.assignedElementsAccessible || 0,
        assignedElementsNotAccessible: partition.assignedElementsNotAccessible || 0,
        assignedSegmentsCount: partition.assignedSegmentsCount || 0,
        operational: partition.operational || false,
        timestamp: new Date().toISOString()
      }));

    } catch (error) {
      //console.error(`[QuantumScalarPartitionDataLoader] Error loading utilization data:`, error);
      return [];
    }
  }

  /**
   * Get partition by name (helper method)
   */
  async getPartitionByName(itemId: string, partitionName: string): Promise<any> {
    try {
      const partitionData = await this.loadData(itemId);

      const partition = Object.values(partitionData).find((p: any) =>
        p.name === partitionName || p.name?.toLowerCase() === partitionName.toLowerCase()
      );

      return partition || null;

    } catch (error) {
      console.error(`[QuantumScalarPartitionDataLoader] Error finding partition ${partitionName}:`, error);
      return null;
    }
  }

  /**
   * Parse flat item_properties to a normalized Quantum Scalar partition object
   * Based on the configuration fields defined in Tape.ts and processPartitions()
   */
  private parse(itemId: string, props: Record<string, string>): any {
    const get = (k: string) => props[k];
    const toBool = (v?: string) => Helper.parseBoolean(v);
    const toNumber = (v?: string) => Helper.parseNumber(v);

    return {
      item_id: itemId,

      // Basic identification from Figure 166: partition
      id: toNumber(get('id')),
      name: get('name'),
      serialNumber: get('serialNumber'),
      type: toNumber(get('type')),
      typeText: get('typeText'),
      mode: toNumber(get('mode')),
      modeText: get('modeText'),
      state: toNumber(get('state')),
      stateText: get('stateText'),
      operational: toBool(get('operational')),

      // Capacity information from Figure 166: partition
      storageSlotCount: toNumber(get('storageSlotCount')),
      driveCount: toNumber(get('driveCount')),
      ieSlotCount: toNumber(get('ieSlotCount')),
      xieSlotCount: toNumber(get('xieSlotCount')),
      ampExtensionsCount: toNumber(get('ampExtensionsCount')),
      mediaCount: toNumber(get('mediaCount')),
      sharedIEMediaCount: toNumber(get('sharedIEMediaCount')),
      utilization: toNumber(get('utilization')),

      // Drive domain and configuration
      driveDomainType: toNumber(get('driveDomainType')),
      driveDomainTypeText: get('driveDomainTypeText'),
      barcodeReporting: toNumber(get('barcodeReporting')),
      barcodeReportingText: get('barcodeReportingText'),
      mediaTypeChecking: toNumber(get('mediaTypeChecking')),
      mediaTypeCheckingText: get('mediaTypeCheckingText'),
      vendorId: toNumber(get('vendorId')),
      vendorText: get('vendorText'),
      productId: toNumber(get('productId')),
      productText: get('productText'),
      controlPathProvider: toNumber(get('controlPathProvider')),
      controlPathProviderText: get('controlPathProviderText'),

      // Policy settings (flattened from policySettings object)
      policy_driveFirmwareLevelingEnabled: toBool(get('policy_driveFirmwareLevelingEnabled')),
      policy_driveCleaningEnabled: toBool(get('policy_driveCleaningEnabled')),
      policy_driveSpoofingEnabled: toBool(get('policy_driveSpoofingEnabled')),
      policy_encryptionEnabled: toBool(get('policy_encryptionEnabled')),
      policy_activeVaultEnabled: toBool(get('policy_activeVaultEnabled')),
      policy_autoImportEnabled: toBool(get('policy_autoImportEnabled')),
      policy_autoExportEnabled: toBool(get('policy_autoExportEnabled')),
      policy_edlmEnabled: toBool(get('policy_edlmEnabled')),

      // Assigned elements and segments based on owner property - parse JSON strings
      assignedElements: this.parseJsonArray(get('assignedElements')),
      assignedSegments: this.parseJsonArray(get('assignedSegments')),
      assignedElementsCount: toNumber(get('assignedElementsCount')),
      assignedSegmentsCount: toNumber(get('assignedSegmentsCount')),
      assignedElementsAccessible: toNumber(get('assignedElementsAccessible')),
      assignedElementsNotAccessible: toNumber(get('assignedElementsNotAccessible')),

      // Summary fields
      summary_message: get('summary_message'),

      // Timestamp
      timestamp: toNumber(get('timestamp'))
    };
  }

  /**
   * Parse JSON array from string format
   * The assignedElements and assignedSegments are stored as JSON string arrays
   */
  private parseJsonArray(jsonString?: string): any[] {
    if (!jsonString || jsonString.trim() === '') {
      //console.log('[QuantumScalarPartitionDataLoader] Empty or null JSON string');
      return [];
    }

    try {
      // The data is in format: '{"json1","json2","json3"}'
      // where each "json1" is an escaped JSON string

      // First try to parse as a regular JSON array
      if (jsonString.startsWith('[') && jsonString.endsWith(']')) {
        const parsed = JSON.parse(jsonString);
        return Array.isArray(parsed) ? parsed : [];
      }

      // Handle the format: '{"obj1","obj2","obj3"}'
      // Remove outer braces
      let cleaned = jsonString.trim();
      if (cleaned.startsWith('{') && cleaned.endsWith('}')) {
        cleaned = cleaned.slice(1, -1);
      }

      if (cleaned === '') {
        //console.log('[QuantumScalarPartitionDataLoader] Empty after cleaning braces');
        return [];
      }

      // Parse as a JSON array of strings first
      const arrayString = '[' + cleaned + ']';
      const jsonStrings = JSON.parse(arrayString);

      // Parse each JSON string
      const parsedArray: any[] = [];
      for (let i = 0; i < jsonStrings.length; i++) {
        const jsonStr = jsonStrings[i];
        if (!jsonStr) continue;

        try {
          const parsed = JSON.parse(jsonStr);
          parsedArray.push(parsed);
        } catch (parseError) {
          //console.warn(`[QuantumScalarPartitionDataLoader] Failed to parse JSON element ${i}: ${jsonStr.substring(0, 100)}...`, parseError);
          // Continue with other elements
        }
      }

      //console.log('[QuantumScalarPartitionDataLoader] Successfully parsed', parsedArray.length, 'objects');
      return parsedArray;

    } catch (error) {
      //console.error(`[QuantumScalarPartitionDataLoader] Error parsing JSON array: ${jsonString.substring(0, 200)}...`, error);
      return [];
    }
  }
}
