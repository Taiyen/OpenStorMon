import { Repository } from 'typeorm';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { getDataSource } from '@xormon/config/dataSource';
import { ITapeLibraryRepository } from './ITapeLibraryRepository';
import {
  TapeLibraryInfo,
  TapeLibraryFrameInfo,
  TapeLibraryComponentInfo,
  TapeLibraryLogicalInfo,
  TapeLibraryDriveInfo,
  TapeLibraryCartridgeInfo
} from '../constants/types';
import { ItemProperty } from '@xormon/entity/itemProperty.entity';
import { In } from 'typeorm';

export class TapeLibraryRepository implements ITapeLibraryRepository {
  protected objectItemsRepository: Repository<ObjectItem>;
  protected itemPropertiesRepository: Repository<ItemProperty>;

  constructor(objectItemsRepository?: Repository<ObjectItem>) {
    this.objectItemsRepository = objectItemsRepository || getDataSource().getRepository(ObjectItem);
    this.itemPropertiesRepository = getDataSource().getRepository(ItemProperty);
  }

  async findBySubsystem(subsystem: string, parentId: string, hwType?: string): Promise<any[]> {
    try {
      // Use the specific hw_type if provided, otherwise default to generic tape library search
      const searchHwType = hwType;

      if (parentId) {
        return await this.objectItemsRepository.find({
          where: {
            hw_type: searchHwType,
            subsystem,
            parents: {
              parent: parentId
            }
          }
        });
      } else {
        return await this.objectItemsRepository.find({
          where: {
            hw_type: searchHwType,
            subsystem
          }
        });
      }
    } catch (error) {
      // console.error(`[TapeLibraryRepository.findBySubsystem] Error finding ${subsystem} items:`, error);
      return [];
    }
  }

  async getLibraryInfo(libraryId: string): Promise<TapeLibraryInfo> {
    try {
      const result = await this.objectItemsRepository.findOneBy({ item_id: libraryId });
      if (!result) {
        throw new Error(`Library with ID ${libraryId} not found`);
      }
      return {
        libraryId: result.item_id,
        libraryName: result.label,
        model: 'Unknown', // Will be populated from properties if needed
        vendor: 'Unknown', // Will be populated from properties if needed
        frameCount: 0, // Will be calculated based on actual frames
        totalSlots: 0, // Will be calculated based on actual slots
        status: 'offline' // Will be determined from actual status
      };
    } catch (error) {
      // console.error(`[TapeLibraryRepository.getLibraryInfo] Error getting library info for ${libraryId}:`, error);
      throw error;
    }
  }

  async getFrames(libraryId: string): Promise<TapeLibraryFrameInfo[]> {
    try {
      const frames = await this.findBySubsystem('frame', libraryId);
      return frames.map(frame => ({
        frameId: frame.item_id,
        frameName: frame.label,
        libraryId: libraryId,
        position: frame.label.split('_').pop() || '', // Extract position from label if available
        slotCount: 0, // Will be calculated from actual slots
        status: 'offline' // Will be determined from actual status
      }));
    } catch (error) {
      // console.error(`[TapeLibraryRepository.getFrames] Error getting frames for library ${libraryId}:`, error);
      return [];
    }
  }

  async getFrameComponents(frameId: string, componentType?: string): Promise<TapeLibraryComponentInfo[]> {
    try {
      const subsystem = componentType || 'component';
      const components = await this.findBySubsystem(subsystem, frameId);
      return components.map(component => ({
        componentId: component.item_id,
        componentName: component.label,
        frameId: frameId,
        type: 'slot' as const, // Will be determined from subsystem
        position: component.label.split('_').pop() || '', // Extract position from label
        status: 'unknown' // Will be determined from actual status
      }));
    } catch (error) {
      // console.error(`[TapeLibraryRepository.getFrameComponents] Error getting components for frame ${frameId}:`, error);
      return [];
    }
  }

  async getLogicalLibraries(libraryId: string): Promise<TapeLibraryLogicalInfo[]> {
    try {
      const logicalLibs = await this.findBySubsystem('logicallibrary', libraryId);
      return logicalLibs.map(lib => ({
        logicalLibraryId: lib.item_id,
        logicalLibraryName: lib.label,
        parentLibraryId: libraryId
      }));
    } catch (error) {
      // console.error(`[TapeLibraryRepository.getLogicalLibraries] Error getting logical libraries for ${libraryId}:`, error);
      return [];
    }
  }

  async getDrives(itemId: string, hwType?: string): Promise<TapeLibraryDriveInfo[]> {
    try {
      const drives = await this.findBySubsystem('drive', itemId, hwType);
      return drives.map(drive => ({
        driveId: drive.item_id,
        driveName: drive.label,
        frameId: itemId,
        logicalLibraryId: itemId,
        position: drive.label.split('_').pop() || '', // Extract position from label
        serialNumber: '', // Will be populated from properties if needed
        status: 'offline' // Will be determined from actual status
      }));
    } catch (error) {
      // console.error(`[TapeLibraryRepository.getDrives] Error getting drives for logical library or frame ${itemId}:`, error);
      return [];
    }
  }

  async getCartridges(logicalLibraryId?: string): Promise<TapeLibraryCartridgeInfo[]> {
    try {
      const cartridges = await this.findBySubsystem('cartridge', logicalLibraryId || '');
      return cartridges.map(cartridge => ({
        cartridgeId: cartridge.item_id,
        barcode: cartridge.label,
        logicalLibraryId: logicalLibraryId,
        type: 'data' as const, // Will be determined from subsystem
        status: 'available' // Will be determined from actual status
      }));
    } catch (error) {
      // console.error(`[TapeLibraryRepository.getCartridges] Error getting cartridges:`, error);
      return [];
    }
  }

  async getFCPorts(logicalLibraryId?: string): Promise<any[]> {
    try {
      const fcPorts = await this.findBySubsystem('fcport', logicalLibraryId || '');
      return fcPorts.map(port => ({
        portId: port.item_id,
        portName: port.label,
        logicalLibraryId: logicalLibraryId,
        type: 'FC',
        status: 'online', // Will be determined from actual status
        speed: '16Gbps', // Will be determined from properties
        wwpn: '', // Will be populated from properties
        connectedDrive: '', // Will be determined from properties
        frame: '', // Will be determined from properties
        portNumber: 0, // Will be determined from properties
        linkStatus: 'up', // Will be determined from properties
        protocol: 'FC' // Will be determined from properties
      }));
    } catch (error) {
      // console.error(`[TapeLibraryRepository.getFCPorts] Error getting FC ports:`, error);
      return [];
    }
  }

  async getSASPorts(logicalLibraryId?: string): Promise<any[]> {
    try {
      const sasPorts = await this.findBySubsystem('sasport', logicalLibraryId || '');
      return sasPorts.map(port => ({
        portId: port.item_id,
        portName: port.label,
        logicalLibraryId: logicalLibraryId,
        type: 'SAS',
        status: 'online', // Will be determined from actual status
        speed: '12Gbps', // Will be determined from properties
        sasAddress: '', // Will be populated from properties
        connectedDrive: '', // Will be determined from properties
        frame: '', // Will be determined from properties
        portNumber: 0, // Will be determined from properties
        linkStatus: 'up', // Will be determined from properties
        protocol: 'SAS' // Will be determined from properties
      }));
    } catch (error) {
      // console.error(`[TapeLibraryRepository.getSASPorts] Error getting SAS ports:`, error);
      return [];
    }
  }

  /**
   * Calculate drive utilization percentage for a logical library
   */
  async getDriveUtilization(logicalLibraryId: string, hwType?: string): Promise<any> {
    try {
      const drives = await this.getDrives(logicalLibraryId, hwType);

      if (drives.length === 0) {
        return {
          totalDrives: 0,
          onlineDrives: 0,
          occupiedDrives: 0,
          utilizationPercentage: 0,
          efficiency: 'low'
        };
      }

      // Get configuration data to determine drive status and occupation
      const configData = await this.getConfiguration(logicalLibraryId, 'drives');

      let onlineDrives = 0;
      let occupiedDrives = 0;

      if (configData && typeof configData === 'object') {
        Object.values(configData).forEach((drive: any) => {
          if (drive && typeof drive === 'object') {
            // Check if drive is online
            if (drive.status === 'online' || drive.powerStatus === true) {
              onlineDrives++;
            }

            // Check if drive has cartridge loaded
            if (drive.cartridgeLoaded === true || drive.volser) {
              occupiedDrives++;
            }
          }
        });
      }

      const utilizationPercentage = onlineDrives > 0 ? Math.round((occupiedDrives / onlineDrives) * 100) : 0;

      let efficiency: string;
      if (utilizationPercentage >= 60) {
        efficiency = 'good';
      } else if (utilizationPercentage >= 30) {
        efficiency = 'moderate';
      } else {
        efficiency = 'low';
      }

      return {
        totalDrives: drives.length,
        onlineDrives,
        occupiedDrives,
        utilizationPercentage,
        efficiency,
        timestamp: new Date().toISOString()
      };
    } catch (error) {
      // console.error(`[TapeLibraryRepository.getDriveUtilization] Error calculating drive utilization for ${logicalLibraryId}:`, error);
      return {
        totalDrives: 0,
        onlineDrives: 0,
        occupiedDrives: 0,
        utilizationPercentage: 0,
        efficiency: 'low',
        error: error.message
      };
    }
  }

  async getHealthStatus(itemId: string, itemType: string): Promise<any[]> {
    try {
      // Implementation would depend on how health status data is stored

      // todo  getDataFromRepository<T>(dataType: DataType, serverId: string): Promise<T | null> {
      // const data = await this.getDataFromRepository<VeeamDataResponse<RepositoryData>>(DataType.Accessors, serverId);
      // This is a placeholder implementation - would need to be implemented based on actual data structure
      // console.log(`[TapeLibraryRepository.getHealthStatus] Health status requested for ${itemId} of type ${itemType}`);
      return [];
    } catch (error) {
      // console.error(`[TapeLibraryRepository.getHealthStatus] Error getting health status for ${itemId}:`, error);
      return [];
    }
  }

  async getConfiguration(itemId: string, itemType: string): Promise<any> {
    try {
      // console.log(`[TapeLibraryRepository.getConfiguration] Configuration requested for ${itemId} of type ${itemType}`);

      // Resolve device that owns the configuration
      const deviceInfo = await this.getDeviceInfo(itemId);
      if (!deviceInfo?.device_id) {
        // console.warn(`[TapeLibraryRepository.getConfiguration] No device info found for ${itemId}`);
        return null;
      }

      const deviceId = deviceInfo.device_id;
      const configKey = `${itemType}_${deviceId}_id`;
      // console.log(`[TapeLibraryRepository.getConfiguration] Looking for config key: ${configKey} on device ${deviceId}`);

      const configRaw = await this.getPropertyValue(deviceId, configKey);
      if (!configRaw) {
        // console.warn(`[TapeLibraryRepository.getConfiguration] No configuration data found for key: ${configKey}`);
        return null;
      }

      try {
        const parsedData = typeof configRaw === 'string' ? JSON.parse(configRaw) : configRaw;
        return parsedData;
      } catch (parseError) {
        // console.error(`[TapeLibraryRepository.getConfiguration] Error parsing config data:`, parseError);
        return null;
      }
    } catch (error) {
      // console.error(`[TapeLibraryRepository.getConfiguration] Error getting configuration for ${itemId}:`, error);
      return null;
    }
  }

  /**
   * Gets all properties for a given item ID
   * @param itemId Item ID to get properties for
   * @returns Promise with properties as key-value pairs
   */
  public async getPropertiesForItem(itemId: string): Promise<Record<string, string>> {
    const properties = await this.itemPropertiesRepository.find({
      where: { item_id: itemId }
    });

    return properties.reduce((acc, prop) => {
      acc[prop.property_name] = prop.property_value;
      return acc;
    }, {} as Record<string, string>);
  }

  /**
   * Gets specific properties for a given item ID
   * @param itemId Item ID to get properties for
   * @param propertyNames Array of property names to get
   * @returns Promise with properties as key-value pairs
   */
  public async getSpecificPropertiesForItem(itemId: string, propertyNames: string[]): Promise<Record<string, string>> {
    const properties = await this.itemPropertiesRepository.find({
      where: {
        item_id: itemId,
        property_name: In(propertyNames)
      }
    });

    return properties.reduce((acc, prop) => {
      acc[prop.property_name] = prop.property_value;
      return acc;
    }, {} as Record<string, string>);
  }

  public async getPropertyValue(itemId: string, propertyName: string): Promise<string | null> {
    const result = await this.getSpecificPropertiesForItem(itemId, [propertyName]);
    return result[propertyName] || null;
  }

  /**
   * Gets properties for multiple items at once and groups them by item_id
   */
  public async getPropertiesForItems(itemIds: string[]): Promise<Record<string, Record<string, string>>> {
    if (!itemIds || itemIds.length === 0) return {};
    const properties = await this.itemPropertiesRepository.find({
      where: { item_id: In(itemIds) }
    });
    return properties.reduce((acc, prop) => {
      if (!acc[prop.item_id]) acc[prop.item_id] = {} as Record<string, string>;
      acc[prop.item_id][prop.property_name] = prop.property_value;
      return acc;
    }, {} as Record<string, Record<string, string>>);
  }

  /**
   * Returns item_ids for given subsystem under a parent device
   */
  public async getItemIdsBySubsystem(parentId: string, subsystem: string, hwType?: string): Promise<string[]> {
    const items = await this.findBySubsystem(subsystem, parentId, hwType);
    // console.log(`[TapeLibraryRepository] getItemIdsBySubsystem - Found ${items.length} items for ${subsystem} under ${parentId}`);
    return items.map(i => i.item_id);
  }

  /**
   * Get item information by ID
   * @param itemId Item ID to get information for
   * @returns Promise with item information
   */
  public async getItemInfo(itemId: string): Promise<any> {
    try {
      const item = await this.objectItemsRepository.findOneBy({ item_id: itemId });
      if (!item) {
        return null;
      }

      // Get parent information
      const parent = await this.objectItemsRepository.findOne({
        where: { item_id: itemId },
        relations: ['parents']
      });

      return {
        item_id: item.item_id,
        label: item.label,
        hw_type: item.hw_type,
        subsystem: item.subsystem,
        parent_id: parent?.parents?.[0]?.parent || null
      };
    } catch (error) {
      // console.error(`[TapeLibraryRepository.getItemInfo] Error getting item info for ${itemId}:`, error);
      return null;
    }
  }

  /**
   * Get device information by ID
   * @param itemId Item ID to get device info for
   * @returns Promise with device information
   */
  public async getDeviceInfo(itemId: string): Promise<any> {
    try {
      const item = await this.objectItemsRepository.findOneBy({ item_id: itemId });
      if (!item) {
        return null;
      }

      // If this is already a device, return it
      if (item.subsystem === 'device') {
        return {
          device_id: item.item_id,
          device_name: item.label,
          hw_type: item.hw_type
        };
      }

      // Otherwise, find the parent device
      const parent = await this.objectItemsRepository.findOne({
        where: { item_id: itemId },
        relations: ['parents']
      });

      if (parent?.parents?.[0]?.parent) {
        const deviceItem = await this.objectItemsRepository.findOneBy({
          item_id: parent.parents[0].parent
        });

        if (deviceItem && deviceItem.subsystem === 'device') {
          return {
            device_id: deviceItem.item_id,
            device_name: deviceItem.label,
            hw_type: deviceItem.hw_type
          };
        }
      }

      return null;
    } catch (error) {
      // console.error(`[TapeLibraryRepository.getDeviceInfo] Error getting device info for ${itemId}:`, error);
      return null;
    }
  }

  /**
   * Get all parent IDs for a given item ID
   */
  public async getParents(itemId: string): Promise<string[]> {
    try {
      // Search for all parents in item_relations
      const relations = await this.objectItemsRepository.manager.query(
        `SELECT parent FROM item_relations WHERE child = $1`, [itemId]
      );
      // Return array of parent IDs
      return relations.map((row: any) => row.parent);
    } catch (error) {
      // console.error(`[TapeLibraryRepository.getParents] Error getting parents for ${itemId}:`, error);
      return [];
    }
  }

  /**
   * Get logical library name by item ID
   * Returns the human-readable name of a logical library
   */
  public async getLogicalLibraryName(itemId: string): Promise<string> {
    try {
      const itemInfo = await this.getItemInfo(itemId);
      if (itemInfo && itemInfo.label) {
        return itemInfo.label;
      }

      // Fallback to itemId if no label found
      // console.warn(`[TapeLibraryRepository] No label found for itemId ${itemId}, using itemId as fallback`);
      return itemId;
    } catch (error) {
      // console.error(`[TapeLibraryRepository] Error getting logical library name:`, error);
      return itemId;
    }
  }

  /**
   * Get frame ID by item ID
   * Returns the frame ID (e.g., "F1", "F2") for frame-related items
   */
  public async getFrameId(itemId: string): Promise<string> {
    try {
      const itemInfo = await this.getItemInfo(itemId);
      // console.log(`[TapeLibraryRepository] getFrameId - itemInfo for ${itemId}:`, itemInfo);

      if (itemInfo && itemInfo.label) {
        // 1. Původní pokus (Frame F4)
        const frameMatch = itemInfo.label.match(/Frame\s+([A-Z]\d+)/i);
        if (frameMatch) {
          // console.log(`[TapeLibraryRepository] getFrameId - Found frame ID from label: ${frameMatch[1]}`);
          return frameMatch[1];
        }
        // 2. Nový pokus (Frame frame_F4)
        const altMatch = itemInfo.label.match(/frame_([A-Z]\d+)/i);
        if (altMatch) {
          // console.log(`[TapeLibraryRepository] getFrameId - Found frame ID from alt label: ${altMatch[1]}`);
          return altMatch[1];
        }
        // 3. Přímý label (F4)
        const directFrameMatch = itemInfo.label.match(/^([A-Z]\d+)$/);
        if (directFrameMatch) {
          // console.log(`[TapeLibraryRepository] getFrameId - Found frame ID from direct label: ${directFrameMatch[1]}`);
          return directFrameMatch[1];
        }
      }

      // 4. Zkusit z item_id
      const idMatch = itemId.match(/frame_([A-Z]\d+)/i);
      if (idMatch) {
        // console.log(`[TapeLibraryRepository] getFrameId - Found frame ID from itemId: ${idMatch[1]}`);
        return idMatch[1];
      }

      // Hierarchie parentů
      // console.log(`[TapeLibraryRepository] Searching for frame parent in hierarchy for ${itemId}`);
      const frameParent = await this.findFrameParent(itemId);
      if (frameParent) {
        // console.log(`[TapeLibraryRepository] Found frame parent: ${frameParent.item_id} with label: ${frameParent.label}`);
        // Extract frame ID from frame parent label
        const frameMatch = frameParent.label.match(/Frame\s+([A-Z]\d+)/i);
        if (frameMatch) {
          // console.log(`[TapeLibraryRepository] getFrameId - Found frame ID from parent label: ${frameMatch[1]}`);
          return frameMatch[1];
        }
        // Try alt label
        const altMatch = frameParent.label.match(/frame_([A-Z]\d+)/i);
        if (altMatch) {
          // console.log(`[TapeLibraryRepository] getFrameId - Found frame ID from parent alt label: ${altMatch[1]}`);
          return altMatch[1];
        }
        // Try direct frame ID
        const directFrameMatch = frameParent.label.match(/^([A-Z]\d+)$/);
        if (directFrameMatch) {
          // console.log(`[TapeLibraryRepository] getFrameId - Found frame ID from parent direct label: ${directFrameMatch[1]}`);
          return directFrameMatch[1];
        }
      }

      // Fallback to itemId if no frame ID found
      // console.warn(`[TapeLibraryRepository] Could not extract frame ID from repository for ${itemId}, using itemId as fallback`);
      return itemId;
    } catch (error) {
      // console.error(`[TapeLibraryRepository] Error getting frame ID:`, error);
      return itemId;
    }
  }

  /**
   * Find frame parent in item hierarchy
   * Searches up the parent chain to find a frame item
   */
  private async findFrameParent(itemId: string): Promise<any> {
    try {
      // Get all parents for this item
      const parents = await this.getParents(itemId);
      // console.log(`[TapeLibraryRepository] findFrameParent - Found ${parents.length} parents for ${itemId}:`, parents);

      for (const parentId of parents) {
        // Get parent item info
        const parentInfo = await this.getItemInfo(parentId);
        // console.log(`[TapeLibraryRepository] findFrameParent - Parent ${parentId}:`, parentInfo);

        if (parentInfo && parentInfo.subsystem === 'frame') {
          // console.log(`[TapeLibraryRepository] findFrameParent - Found frame parent: ${parentId}`);
          return parentInfo;
        }

        // Recursively search in parent's parents
        const grandParent = await this.findFrameParent(parentId);
        if (grandParent) {
          return grandParent;
        }
      }

      // console.log(`[TapeLibraryRepository] findFrameParent - No frame parent found for ${itemId}`);
      return null;
    } catch (error) {
      // console.error(`[TapeLibraryRepository] Error finding frame parent for ${itemId}:`, error);
      return null;
    }
  }
}