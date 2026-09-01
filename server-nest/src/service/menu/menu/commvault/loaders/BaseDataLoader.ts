import { CommvaultRepository } from '../repositories/CommvaultRepository';

export interface DataLoaderConfig<T> {
  /**
   * Configuration schema from Backup.ts
   * e.g., Backup.technology.commvault.subsystems.alert.configuration
   */
  configSchema: Record<string, any>;

  /**
   * Optional: Custom transform function
   * If not provided, uses default transformation based on configSchema
   */
  transform?: (itemId: string, props: Record<string, string>) => T;
}

/**
 * Universal data loader with generic type for all subsystems
 */
export class BaseDataLoader<T = any> {
  private repository: CommvaultRepository;
  private config: DataLoaderConfig<T>;

  constructor(repository: CommvaultRepository, config: DataLoaderConfig<T>) {
    this.repository = repository;
    this.config = config;
  }

  /**
   * Load one item by ID
   * @param itemId - Item ID from object_items
   * @returns Transformed data object
   */
  async loadOne(itemId: string): Promise<T> {
    const props = await this.repository.getPropertiesForItem(itemId);
    //console.log('[BaseDataLoader] props', props);
    return this.parse(itemId, props);
  }

  /**
   * Load multiple items by IDs
   * @param itemIds - Array of item IDs
   * @returns Array of transformed data objects
   */
  async loadMany(itemIds: string[]): Promise<T[]> {
    if (!itemIds || itemIds.length === 0) return [];
    const propsMap = await this.repository.getPropertiesForItems(itemIds);
    //console.log('[BaseDataLoader] propsMap', propsMap);
    return itemIds.map(id => this.parse(id, propsMap[id] || {}));
  }

  /**
   * Load items by subsystem
   * @param subsystem - Subsystem name (e.g., 'alert', 'event')
   * @param parentId - Parent device ID
   * @returns Array of transformed data objects
   */
  async loadBySubsystem(subsystem: string, parentId: string): Promise<T[]> {
    const items = await this.repository.findBySubsystem(subsystem, parentId);
    if (items.length === 0) return [];
    const itemIds = items.map(i => i.item_id);
    return this.loadMany(itemIds);
  }

  /**
   * Parse raw properties into typed object
   * Uses configSchema to determine types and transformations
   */
  private parse(itemId: string, props: Record<string, string>): T {
    // If custom transform is provided, use it
    if (this.config.transform) {
      return this.config.transform(itemId, props);
    }

    // Otherwise, use default transformation based on configSchema
    return this.defaultTransform(itemId, props);
  }

  /**
   * Default transformation based on configSchema
   */
  private defaultTransform(itemId: string, props: Record<string, string>): T {
    const result: any = { item_id: itemId };

    // Transform each property based on configSchema
    Object.entries(this.config.configSchema || {}).forEach(([key, config]: [string, any]) => {
      const value = props[key];

      if (value === undefined || value === null) {
        result[key] = null;
        return;
      }

      // Apply transformations based on config
      if (config.number) {
        result[key] = this.parseNumber(value);
      } else if (config.trim) {
        result[key] = value.trim();
      } else if (config.unit === 'timestamp' || config.unit === 'bytes') {
        // Keep as string for now, can be parsed later if needed
        result[key] = value;
      } else {
        result[key] = value;
      }
    });

    return result as T;
  }

  /**
   * Parse string to number, return 0 if invalid
   */
  private parseNumber(value: string): number {
    const parsed = parseFloat(value);
    return isNaN(parsed) ? 0 : parsed;
  }
}

