/**
 * Base Entity Handler
 * Provides common functionality for all entity handlers
 */

import { IEntityHandler, Entity, ArchitectureMetadata } from './ArchitectureInterfaces';
import { PathBuilder } from '../builders/PathBuilder';
import { ItemIdBuilderImpl } from '../builders/ItemIdBuilder';

/**
 * Abstract base class for entity handlers
 * Provides utility methods and enforces interface
 */
export abstract class BaseEntityHandler<T extends Entity = Entity> implements IEntityHandler<T> {
  abstract readonly entityType: string;

  // Shared ItemIdBuilder instance for consistency
  protected itemIdBuilder: ItemIdBuilderImpl = new ItemIdBuilderImpl();

  abstract extractEntities(apiData: any): T[];
  abstract buildParents(entity: T, pathBuilder: PathBuilder): string[];
  abstract buildLabel(entity: T): string;
  abstract buildMetadata(entity: T): ArchitectureMetadata;

  /**
   * Default implementation - can be overridden
   */
  canHandle(apiData: any): boolean {
    const entities = this.extractEntities(apiData);
    return entities && entities.length > 0;
  }

  /**
   * Utility: Capitalize first letter
   */
  protected capitalize(str: string): string {
    return str.charAt(0).toUpperCase() + str.slice(1);
  }

  /**
   * Utility: Convert camelCase or snake_case to Title Case
   */
  protected toTitleCase(str: string): string {
    return str
      .replace(/([A-Z])/g, ' $1')
      .replace(/_/g, ' ')
      .split(' ')
      .map(word => this.capitalize(word.toLowerCase()))
      .join(' ')
      .trim();
  }

  /**
   * Utility: Deduplicate array
   */
  protected deduplicate<U>(arr: U[]): U[] {
    return [...new Set(arr)];
  }

  /**
   * Utility: Format timestamp to readable string
   */
  protected formatTimestamp(timestamp: number): string {
    const date = new Date(timestamp * 1000);
    return date.toISOString();
  }

  /**
   * Utility: Get safe value (with fallback)
   */
  protected getSafe<U>(obj: any, path: string, defaultValue: U): U {
    const keys = path.split('.');
    let current = obj;

    for (const key of keys) {
      if (current === null || current === undefined) {
        return defaultValue;
      }
      current = current[key];
    }

    return current !== undefined ? current : defaultValue;
  }

  /**
   * Build item_id for entity
   * Format: {hostcfg_id}_{entityType}_{guid_or_id}
   * Can be overridden by handlers for custom ID formats (e.g., AgentHandlerNew)
   */
  buildItemId(entity: T, hostcfgId: string): string {
    // Use ItemIdBuilder for consistency with architecture
    return this.itemIdBuilder.buildItemId(entity, this.entityType, hostcfgId);
  }
}

