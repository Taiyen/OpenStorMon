import { Repository } from 'typeorm';
import { ObjectItem } from '@entity/objectItem.entity';
import { getDataSource } from '@xormon/config/dataSource';
import { ItemProperty } from '@entity/itemProperty.entity';
import { HealthStatus, StatusType, Status } from '@entity/healthStatus.entity';
import { In } from 'typeorm';

const HW_TYPE = 'commvault';

// Re-export health status types for convenience
export { Status, StatusType } from '@entity/healthStatus.entity';

/**
 * Generic Repository for Commvault subsystems
 * Provides type-safe access to object_items, item_properties, and health_status
 */
export class CommvaultRepository {
  private objectItemsRepository: Repository<ObjectItem>;
  private itemPropertiesRepository: Repository<ItemProperty>;
  private healthStatusRepository: Repository<HealthStatus>;

  constructor(
    objectItemsRepository?: Repository<ObjectItem>,
    itemPropertiesRepository?: Repository<ItemProperty>,
    healthStatusRepository?: Repository<HealthStatus>
  ) {
    this.objectItemsRepository = objectItemsRepository || getDataSource().getRepository(ObjectItem);
    this.itemPropertiesRepository = itemPropertiesRepository || getDataSource().getRepository(ItemProperty);
    this.healthStatusRepository = healthStatusRepository || getDataSource().getRepository(HealthStatus);
  }

  // ============================================================================
  // BASIC QUERIES
  // ============================================================================

  /**
   * Find items by subsystem (e.g., 'alert', 'event', 'mediaagent')
   * @param subsystem - Subsystem name (lowercase)
   * @param parentId - Parent device ID (hostcfgId)
   * @returns Array of ObjectItem
   */
  async findBySubsystem(subsystem: string, parentId: string): Promise<ObjectItem[]> {
    try {
      if (parentId) {
        return await this.objectItemsRepository.find({
          where: {
            hw_type: HW_TYPE,
            subsystem,
            parents: {
              parent: parentId
            }
          },
          relations: ['parents']
        });
      } else {
        return await this.objectItemsRepository.find({
          where: {
            hw_type: HW_TYPE,
            subsystem
          }
        });
      }
    } catch (error) {
      console.error(`[CommvaultRepository.findBySubsystem] Error finding ${subsystem} items:`, error);
      return [];
    }
  }

  /**
   * Find items across multiple subsystems in one query.
   */
  async findBySubsystems(subsystems: string[], parentId: string): Promise<ObjectItem[]> {
    if (!subsystems.length) {
      return [];
    }

    try {
      if (parentId) {
        return await this.objectItemsRepository.find({
          where: {
            hw_type: HW_TYPE,
            subsystem: In(subsystems),
            parents: {
              parent: parentId
            }
          }
        });
      }

      return await this.objectItemsRepository.find({
        where: {
          hw_type: HW_TYPE,
          subsystem: In(subsystems)
        }
      });
    } catch (error) {
      console.error(`[CommvaultRepository.findBySubsystems] Error finding items:`, error);
      return [];
    }
  }

  /** Direct architecture folder children from microservice (virtual menu folder nodes). */
  async findArchitectureChildren(parentItemId: string): Promise<ObjectItem[]> {
    try {
      return await this.objectItemsRepository.find({
        where: {
          hw_type: HW_TYPE,
          parents: { parent: parentItemId }
        },
        relations: ['parents']
      });
    } catch (error) {
      console.error(`[CommvaultRepository.findArchitectureChildren] Error for ${parentItemId}:`, error);
      return [];
    }
  }

  /**
   * Get all properties for item as key-value pairs
   * @param itemId - Item ID from object_items
   * @returns Record<propertyName, propertyValue>
   */
  async getPropertiesForItem(itemId: string): Promise<Record<string, string>> {
    try {
      const properties = await this.itemPropertiesRepository.find({
        where: { item_id: itemId }
      });

      return properties.reduce((acc, prop) => {
        acc[prop.property_name] = prop.property_value || '';
        return acc;
      }, {} as Record<string, string>);
    } catch (error) {
      console.error(`[CommvaultRepository.getPropertiesForItem] Error getting properties for ${itemId}:`, error);
      return {};
    }
  }

  /**
   * Get specific properties for item
   * @param itemId - Item ID
   * @param propertyNames - Array of property names to retrieve
   * @returns Record<propertyName, propertyValue>
   */
  async getSpecificPropertiesForItem(
    itemId: string,
    propertyNames: string[]
  ): Promise<Record<string, string>> {
    try {
      const properties = await this.itemPropertiesRepository.find({
        where: {
          item_id: itemId,
          property_name: In(propertyNames)
        }
      });

      return properties.reduce((acc, prop) => {
        acc[prop.property_name] = prop.property_value || '';
        return acc;
      }, {} as Record<string, string>);
    } catch (error) {
      console.error(`[CommvaultRepository.getSpecificPropertiesForItem] Error getting properties for ${itemId}:`, error);
      return {};
    }
  }

  /**
   * Get properties for multiple items (batch operation)
   * @param itemIds - Array of item IDs
   * @returns Record<itemId, Record<propertyName, propertyValue>>
   */
  async getPropertiesForItems(
    itemIds: string[]
  ): Promise<Record<string, Record<string, string>>> {
    if (!itemIds || itemIds.length === 0) return {};

    try {
      const properties = await this.itemPropertiesRepository.find({
        where: { item_id: In(itemIds) }
      });

      return properties.reduce((acc, prop) => {
        if (!acc[prop.item_id]) {
          acc[prop.item_id] = {} as Record<string, string>;
        }
        acc[prop.item_id][prop.property_name] = prop.property_value || '';
        return acc;
      }, {} as Record<string, Record<string, string>>);
    } catch (error) {
      console.error(`[CommvaultRepository.getPropertiesForItems] Error getting properties:`, error);
      return {};
    }
  }

  /**
   * Get a single property value for an item
   * @param itemId - Item ID
   * @param propertyName - Property name
   * @returns Property value or null
   */
  async getPropertyValue(itemId: string, propertyName: string): Promise<string | null> {
    const result = await this.getSpecificPropertiesForItem(itemId, [propertyName]);
    return result[propertyName] || null;
  }

  /**
   * Returns item_ids for given subsystem under a parent device
   * @param parentId - Parent device ID
   * @param subsystem - Subsystem name
   * @returns Array of item IDs
   */
  async getItemIdsBySubsystem(parentId: string, subsystem: string): Promise<string[]> {
    const items = await this.findBySubsystem(subsystem, parentId);
    return items.map(i => i.item_id);
  }

  // ============================================================================
  // SPECIALIZED QUERIES
  // ============================================================================

  /**
   * Get all Alerts for device
   * @param deviceId - Device ID (hostcfgId)
   * @returns Array of Alert data (ObjectItem + properties)
   */
  async getAlerts(deviceId: string): Promise<any[]> {
    const items = await this.findBySubsystem('alert', deviceId);
    if (items.length === 0) return [];

    const itemIds = items.map(i => i.item_id);
    const propertiesMap = await this.getPropertiesForItems(itemIds);

    return items.map(item => ({
      item_id: item.item_id,
      label: item.label,
      ...propertiesMap[item.item_id] || {}
    }));
  }

  /**
   * Get all Events for device
   * @param deviceId - Device ID (hostcfgId)
   * @returns Array of Event data (ObjectItem + properties)
   */
  async getEvents(deviceId: string): Promise<any[]> {
    const items = await this.findBySubsystem('event', deviceId);
    if (items.length === 0) return [];

    const itemIds = items.map(i => i.item_id);
    const propertiesMap = await this.getPropertiesForItems(itemIds);

    return items.map(item => ({
      item_id: item.item_id,
      label: item.label,
      ...propertiesMap[item.item_id] || {}
    }));
  }

  /**
   * Get MediaAgents for device
   * @param deviceId - Device ID (hostcfgId)
   * @returns Array of MediaAgent data
   */
  async getMediaAgents(deviceId: string): Promise<any[]> {
    const items = await this.findBySubsystem('mediaagent', deviceId);
    if (items.length === 0) return [];

    const itemIds = items.map(i => i.item_id);
    const propertiesMap = await this.getPropertiesForItems(itemIds);

    return items.map(item => ({
      item_id: item.item_id,
      label: item.label,
      ...propertiesMap[item.item_id] || {}
    }));
  }

  /**
   * Get item by ID with its properties
   * @param itemId - Item ID
   * @returns ObjectItem with properties merged
   */
  async getItemWithProperties<T = any>(itemId: string): Promise<T | null> {
    try {
      const item = await this.objectItemsRepository.findOneBy({ item_id: itemId });
      if (!item) return null;

      const properties = await this.getPropertiesForItem(itemId);

      return {
        item_id: item.item_id,
        label: item.label,
        alias: item.alias,
        hw_type: item.hw_type,
        subsystem: item.subsystem,
        ...properties
      } as T;
    } catch (error) {
      console.error(`[CommvaultRepository.getItemWithProperties] Error getting item ${itemId}:`, error);
      return null;
    }
  }

  /**
   * Get device information (CommCell info)
   * @param deviceId - Device ID (hostcfgId)
   * @returns Device information
   */
  async getDeviceInfo(deviceId: string): Promise<any | null> {
    try {
      const item = await this.objectItemsRepository.findOne({
        where: {
          item_id: deviceId,
          hw_type: HW_TYPE,
          subsystem: 'device'
        }
      });

      if (!item) return null;

      const properties = await this.getPropertiesForItem(deviceId);

      return {
        item_id: item.item_id,
        label: item.label,
        alias: item.alias,
        ...properties
      };
    } catch (error) {
      console.error(`[CommvaultRepository.getDeviceInfo] Error getting device info for ${deviceId}:`, error);
      return null;
    }
  }

  // ============================================================================
  // HEALTH STATUS QUERIES
  // ============================================================================

  /**
   * Get health status for a specific item
   * @param itemId - Item ID
   * @param type - Status type (health, data, connection, ping)
   * @returns HealthStatus record or null
   */
  async getHealthStatus(itemId: string, type: StatusType = StatusType.HEALTH): Promise<HealthStatus | null> {
    try {
      return await this.healthStatusRepository.findOne({
        where: {
          item_id: itemId,
          type: type
        }
      });
    } catch (error) {
      console.error(`[CommvaultRepository.getHealthStatus] Error getting health status for ${itemId}:`, error);
      return null;
    }
  }

  /**
   * Get all health status records for an item (all types)
   * @param itemId - Item ID
   * @returns Array of HealthStatus records
   */
  async getAllHealthStatusForItem(itemId: string): Promise<HealthStatus[]> {
    try {
      return await this.healthStatusRepository.find({
        where: {
          item_id: itemId
        }
      });
    } catch (error) {
      console.error(`[CommvaultRepository.getAllHealthStatusForItem] Error getting health statuses for ${itemId}:`, error);
      return [];
    }
  }

  /**
   * Get health status for multiple items (batch operation)
   * @param itemIds - Array of item IDs
   * @param type - Status type (health, data, connection, ping)
   * @returns Record<itemId, HealthStatus>
   */
  async getHealthStatusForItems(
    itemIds: string[],
    type: StatusType = StatusType.HEALTH
  ): Promise<Record<string, HealthStatus>> {
    if (!itemIds || itemIds.length === 0) return {};

    try {
      const healthStatuses = await this.healthStatusRepository.find({
        where: {
          item_id: In(itemIds),
          type: type
        }
      });

      return healthStatuses.reduce((acc, hs) => {
        acc[hs.item_id] = hs;
        return acc;
      }, {} as Record<string, HealthStatus>);
    } catch (error) {
      console.error(`[CommvaultRepository.getHealthStatusForItems] Error getting health statuses:`, error);
      return {};
    }
  }

  /**
   * Get all health status types for multiple items
   * @param itemIds - Array of item IDs
   * @returns Record<itemId, Record<type, HealthStatus>>
   */
  async getAllHealthStatusForItems(
    itemIds: string[]
  ): Promise<Record<string, Record<string, HealthStatus>>> {
    if (!itemIds || itemIds.length === 0) return {};

    try {
      const healthStatuses = await this.healthStatusRepository.find({
        where: {
          item_id: In(itemIds)
        }
      });

      return healthStatuses.reduce((acc, hs) => {
        if (!acc[hs.item_id]) {
          acc[hs.item_id] = {};
        }
        acc[hs.item_id][hs.type] = hs;
        return acc;
      }, {} as Record<string, Record<string, HealthStatus>>);
    } catch (error) {
      console.error(`[CommvaultRepository.getAllHealthStatusForItems] Error getting health statuses:`, error);
      return {};
    }
  }
}

