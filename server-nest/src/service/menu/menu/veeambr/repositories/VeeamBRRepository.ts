import { Repository } from 'typeorm';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { getDataSource } from '@xormon/config/dataSource';
import { ItemProperty } from '@xormon/entity/itemProperty.entity';
import { HealthStatus, StatusType, Status } from '@xormon/entity/healthStatus.entity';
import { In } from 'typeorm';

const HW_TYPE = 'veeambr';

// Re-export health status types for convenience
export { Status, StatusType } from '@xormon/entity/healthStatus.entity';

/**
 * Extended health status with item details (name, label)
 */
export interface HealthStatusWithDetails {
  item_id: string;
  status: string;
  data: string;
  updatedAt: Date | null;
  name: string;
  label: string;
  subsystem: string;
}

/**
 * Generic Repository for VeeamBR subsystems
 * Provides type-safe access to object_items, item_properties, and health_status
 */
export class VeeamBRRepository {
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
   * Find items by subsystem
   * @param subsystem - Subsystem name (lowercase)
   * @param parentId - Parent device ID (hostcfgId)
   * @returns Array of ObjectItem
   */
  async findBySubsystem(subsystem: string, parentId: string): Promise<ObjectItem[]> {
    try {
      if (parentId) {
        return await this.objectItemsRepository.find({
          where: [
            {
              hw_type: HW_TYPE,
              subsystem,
              parents: { parent: parentId }
            },
            {
              hw_type: HW_TYPE,
              subsystem,
              parents: { parent: `${parentId}_repositories_id` }
            }
          ],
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
      console.error(`[VeeamBRRepository.findBySubsystem] Error finding ${subsystem} items:`, error);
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
      console.error(`[VeeamBRRepository.findArchitectureChildren] Error for ${parentItemId}:`, error);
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
      console.error(`[VeeamBRRepository.getPropertiesForItem] Error getting properties for ${itemId}:`, error);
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
      console.error(`[VeeamBRRepository.getSpecificPropertiesForItem] Error getting properties for ${itemId}:`, error);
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
      console.error(`[VeeamBRRepository.getPropertiesForItems] Error getting properties:`, error);
      return {};
    }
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
      console.error(`[VeeamBRRepository.getItemWithProperties] Error getting item ${itemId}:`, error);
      return null;
    }
  }

  /**
   * Get device information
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
      console.error(`[VeeamBRRepository.getDeviceInfo] Error getting device info for ${deviceId}:`, error);
      return null;
    }
  }

  // ============================================================================
  // SPECIALIZED QUERIES
  // ============================================================================

  /**
   * Get Jobs for device
   * @param deviceId - Device ID
   * @returns Array of Job data
   */
  async getJobs(deviceId: string): Promise<any[]> {
    // Get jobs from multiple job subsystems (must match collector subsystems)
    const jobSubsystems = [
      'vmbackup', 'agentbackup', 'backupcopy', 'cloudbackup',
      'vmreplica', 'filebackup', 'surebackup', 'entraidbackup'
    ];

    const allJobs: any[] = [];

    for (const subsystem of jobSubsystems) {
      const items = await this.findBySubsystem(subsystem, deviceId);
      if (items.length > 0) {
        const itemIds = items.map(i => i.item_id);
        const propertiesMap = await this.getPropertiesForItems(itemIds);

        items.forEach(item => {
          allJobs.push({
            item_id: item.item_id,
            label: item.label,
            subsystem: item.subsystem,
            ...propertiesMap[item.item_id] || {}
          });
        });
      }
    }

    return allJobs;
  }

  /**
   * Get jobs for a specific subsystem type with all properties
   * @param deviceId - Device ID
   * @param subsystem - Job subsystem name (e.g. 'vmbackup', 'backupcopy')
   * @returns Array of Job data with all properties
   */
  async getJobsForSubsystem(deviceId: string, subsystem: string): Promise<any[]> {
    const items = await this.findBySubsystem(subsystem, deviceId);
    if (items.length === 0) return [];

    const itemIds = items.map(i => i.item_id);
    const propertiesMap = await this.getPropertiesForItems(itemIds);

    return items.map(item => ({
      item_id: item.item_id,
      label: item.label,
      subsystem: item.subsystem,
      ...propertiesMap[item.item_id] || {}
    }));
  }

  /**
   * Get Repositories for device
   * @param deviceId - Device ID
   * @returns Array of Repository data
   */
  async getRepositories(deviceId: string): Promise<any[]> {
    const items = await this.findBySubsystem('repository', deviceId);
    console.log('VeeamBRRepository.getRepositories: items', JSON.stringify(items, null, 2));
    const items2 = await this.findBySubsystem('repositories_id', deviceId);
    console.log('VeeamBRRepository.getRepositories: items2', JSON.stringify(items2, null, 2));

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
   * Get Repositories filtered by type property
   * @param deviceId - Device ID
   * @param types - Array of repository types to include (e.g. ['WinLocal', 'LinuxLocal'])
   * @returns Array of Repository data filtered by type
   */
  async getRepositoriesByTypes(deviceId: string, types: string[]): Promise<any[]> {
    const allRepos = await this.getRepositories(deviceId);
    if (allRepos.length === 0 || types.length === 0) return allRepos;

    return allRepos.filter(repo => {
      const repoType = repo.type || '';
      return types.includes(repoType);
    });
  }

  /**
   * Get Repositories filtered by type property (exclude mode)
   * @param deviceId - Device ID
   * @param excludeTypes - Array of repository types to exclude
   * @returns Array of Repository data excluding specified types
   */
  async getRepositoriesExcludeTypes(deviceId: string, excludeTypes: string[]): Promise<any[]> {
    const allRepos = await this.getRepositories(deviceId);
    if (allRepos.length === 0 || excludeTypes.length === 0) return allRepos;

    return allRepos.filter(repo => {
      const repoType = repo.type || '';
      return !excludeTypes.includes(repoType);
    });
  }

  /**
   * Get Proxies for device
   * @param deviceId - Device ID
   * @returns Array of Proxy data
   */
  async getProxies(deviceId: string): Promise<any[]> {
    const items = await this.findBySubsystem('proxy', deviceId);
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
   * Get Managed Servers for device
   * @param deviceId - Device ID
   * @returns Array of Managed Server data
   */
  async getManagedServers(deviceId: string): Promise<any[]> {
    const items = await this.findBySubsystem('managedserver', deviceId);
    if (items.length === 0) return [];

    const itemIds = items.map(i => i.item_id);
    const propertiesMap = await this.getPropertiesForItems(itemIds);

    return items.map(item => ({
      item_id: item.item_id,
      label: item.label,
      ...propertiesMap[item.item_id] || {}
    }));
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
      console.error(`[VeeamBRRepository.getHealthStatus] Error getting health status for ${itemId}:`, error);
      return null;
    }
  }

  /**
   * Get health status for multiple items (batch operation)
   * @param itemIds - Array of item IDs
   * @param type - Status type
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
      console.error(`[VeeamBRRepository.getHealthStatusForItems] Error getting health statuses:`, error);
      return {};
    }
  }

  /**
   * Get all health status for device and its children
   * @param deviceId - Device ID
   * @returns Array of HealthStatus
   */
  async getDeviceHealthStatuses(deviceId: string): Promise<HealthStatus[]> {
    try {
      // Get device health status
      const deviceHealth = await this.healthStatusRepository.find({
        where: { item_id: deviceId }
      });

      // Get child items
      const childItems = await this.objectItemsRepository.find({
        where: {
          hw_type: HW_TYPE,
          parents: { parent: deviceId }
        },
        relations: ['parents']
      });

      if (childItems.length === 0) {
        return deviceHealth;
      }

      // Get health status for all children
      const childIds = childItems.map(i => i.item_id);
      const childHealth = await this.healthStatusRepository.find({
        where: { item_id: In(childIds) }
      });

      return [...deviceHealth, ...childHealth];
    } catch (error) {
      console.error(`[VeeamBRRepository.getDeviceHealthStatuses] Error:`, error);
      return [];
    }
  }

  /**
   * Get all health status for device and its children with item details
   * Health status data is stored with item_id format: deviceId_type_uuid
   * This method queries health_status table directly and parses component type from item_id
   * @param deviceId - Device ID
   * @returns Array of HealthStatusWithDetails
   */
  async getDeviceHealthStatusesWithDetails(deviceId: string): Promise<HealthStatusWithDetails[]> {
    try {
      const results: HealthStatusWithDetails[] = [];

      // Get all health records for this device and its children.
      // We explicitly require either exact deviceId or deviceId_<child>,
      // so we do not accidentally match another id that only shares prefix.
      const allHealthStatuses = await this.healthStatusRepository.query(
        `SELECT item_id, type, status, data, updated_at as "updatedAt"
         FROM health_status
         WHERE type = $1
           AND (item_id = $2 OR item_id LIKE $3)`,
        [StatusType.HEALTH, deviceId, `${deviceId}_%`]
      );

      for (const hs of allHealthStatuses) {
        const subsystem = this.parseSubsystemFromItemId(hs.item_id, deviceId);
        const name = hs.data ? this.parseNameFromData(hs.data) : hs.item_id;

        results.push({
          item_id: hs.item_id,
          status: hs.status || 'unknown',
          data: hs.data || '',
          updatedAt: hs.updatedAt || null,
          name: name,
          label: name,
          subsystem: subsystem
        });
      }

      return results;
    } catch (error) {
      console.error(`[VeeamBRRepository.getDeviceHealthStatusesWithDetails] Error:`, error);
      return [];
    }
  }

  /**
   * Parse subsystem type from item_id
   * item_id format: deviceId_type_uuid (e.g. "094ecd3b..._proxy_61aa9318...")
   * @param itemId - Full item ID
   * @param deviceId - Device ID to strip from beginning
   * @returns Subsystem type (device, proxy, repository, objectstorage, scaleoutrepository, job, backup, managedserver)
   */
  private parseSubsystemFromItemId(itemId: string, deviceId: string): string {
    // If item_id equals deviceId, it's device-level health
    if (itemId === deviceId) {
      return 'device';
    }

    // Parse type from item_id format: deviceId_type_uuid
    const suffix = itemId.substring(deviceId.length);

    if (suffix.startsWith('_proxy_')) return 'proxy';
    if (suffix.startsWith('_repository_')) return 'repository';
    if (suffix.startsWith('_objectstorage_')) return 'objectstorage';
    if (suffix.startsWith('_scaleoutrepository_')) return 'scaleoutrepository';
    if (suffix.startsWith('_job_')) return 'job';
    if (suffix.startsWith('_backup_')) return 'backup';
    if (suffix.startsWith('_managedserver_')) return 'managedserver';

    // Unknown child type should not be treated as device-level status.
    return 'unknown';
  }

  /**
   * Parse component name from health status data field
   * Data format: "Name: details..." or just the name
   * @param data - Data string from health status
   * @returns Parsed name
   */
  private parseNameFromData(data: string): string {
    if (!data) return 'Unknown';

    // Try to extract name before colon (e.g. "Backup Proxy 01: Online (6/7 tasks)")
    const colonIndex = data.indexOf(':');
    if (colonIndex > 0) {
      return data.substring(0, colonIndex).trim();
    }

    return data;
  }
}
