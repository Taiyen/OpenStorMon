/**
 * Base Configuration Manager for Tape Libraries
 * Provides common configuration generation functionality
 */

import {
  TapeLibraryData,
  TapeConfigurationManager,
  TapeComponentType,
  TapeComponentHandler,
  TapeLibraryConfig
} from '../interfaces/TapeTypes';

/**
 * Abstract base class for tape library configuration management
 */
export abstract class BaseConfigurationManager implements TapeConfigurationManager {
  protected config: TapeLibraryConfig;
  protected componentHandlers: Map<TapeComponentType, TapeComponentHandler> = new Map();
  protected additionalData: any = {};
  protected lifetimeMetrics: any = {};

  constructor(config: TapeLibraryConfig) {
    this.config = config;
    this.initializeHandlers();
  }

  /**
   * Initialize component handlers - to be implemented by concrete classes
   */
  protected abstract initializeHandlers(): void;

  /**
   * Register a component handler
   */
  protected registerHandler(handler: TapeComponentHandler): void {
    this.componentHandlers.set(handler.componentType, handler);
  }

  /**
   * Generate configuration for all components
   */
  public generateConfiguration(data: TapeLibraryData): Record<string, any> {
    //const timestamp = new Date().toISOString();
    const timestamp = Math.floor(Date.now() / 1000);
    const result: Record<string, any> = {};

    // Generate library-level configuration
    const libraryConfig = this.generateLibraryConfiguration(data, timestamp);
    if (libraryConfig && Object.keys(libraryConfig).length > 0) {
      // Main hostcfg_id with flattened configuration (no wrapper)
      result[this.config.hostcfg_id] = libraryConfig[this.config.hostcfg_id];

      // // Add library_id group with device configuration (consistent structure)
      // result[`library_${this.config.hostcfg_id}_id`] = {
      //   data: {
      //     [this.config.hostcfg_id]: libraryConfig[this.config.hostcfg_id]
      //   }
      // };
    }

    // Define all possible component types for consistent structure
    const allComponentTypes: TapeComponentType[] = [
      'frames',
      'drives',
      'logicallibraries',
      'robotic_accessors',
      'cleaning_cartridges',
      'diagnostic_cartridges',
      'data_cartridges',
      'data_cartridges_unassigned',
      'events',
      'ethernetports',
      'powersupplies',
      'fcports',
      'sasports',
      'iostations',
      'slots'
    ];

    // Components that should have group objects (cartridges and slots)
    const groupComponentTypes = new Set<TapeComponentType>([
      'cleaning_cartridges',
      'diagnostic_cartridges',
      'data_cartridges',
      'data_cartridges_unassigned',
      'slots'
    ]);

    // Generate component configurations
    for (const componentType of allComponentTypes) {
      const handler = this.componentHandlers.get(componentType);

      try {
        if (handler && handler.validateData(data)) {
          const componentConfig = handler.processComponent(data, this.config.hostcfg_id, timestamp);

          if (groupComponentTypes.has(componentType)) {
            // Create group object for cartridges and slots
            const itemId = this.generateComponentItemId(componentType);
            result[itemId] = { data: componentConfig || {} };
          } else {
            // For other components, add flattened data directly to result
            // Handlers already return data in format: { "hostcfg_itemId": config, ... }
            Object.assign(result, componentConfig || {});
          }
        } else if (groupComponentTypes.has(componentType)) {
          // Create empty group object only for cartridges and slots when no handler exists or validation fails
          const itemId = this.generateComponentItemId(componentType);
          result[itemId] = { data: {} };
        }
      } catch (error) {
        // console.error(`Error processing component ${componentType}:`, error);
        // Create empty group object on error only for cartridges and slots
        if (groupComponentTypes.has(componentType)) {
          const itemId = this.generateComponentItemId(componentType);
          result[itemId] = { data: {} };
        }
      }
    }

    return result;
  }

  /**
   * Generate configuration for specific component type
   */
  public generateComponentConfiguration(
    type: TapeComponentType,
    data: TapeLibraryData,
    timestamp: number
  ): Record<string, any> {
    const handler = this.componentHandlers.get(type);
    if (!handler) {
      throw new Error(`No handler registered for component type: ${type}`);
    }

    if (!handler.validateData(data)) {
      throw new Error(`Invalid data for component type: ${type}`);
    }

    return handler.processComponent(data, this.config.hostcfg_id, timestamp);
  }

  /**
   * Get supported component types
   */
  public getSupportedComponents(): readonly TapeComponentType[] {
    return Array.from(this.componentHandlers.keys());
  }

  /**
   * Generate library-level configuration (capacity, performance, etc.)
   */
  protected abstract generateLibraryConfiguration(data: TapeLibraryData, timestamp: number): Record<string, any>;

  /**
   * Generate unique item ID for component type with hostcfg_id
   */
  protected generateComponentItemId(componentType: TapeComponentType): string {
    // Special case: rename logicallibrary to logicallibraries for consistent naming
    const normalizedType = componentType === 'logicallibrary' ? 'logicallibraries' : componentType;
    return `${normalizedType}_${this.config.hostcfg_id}_id`;
  }

  /**
   * Get handler for specific component type
   */
  protected getHandler(componentType: TapeComponentType): TapeComponentHandler | undefined {
    return this.componentHandlers.get(componentType);
  }

  /**
   * Set additional data for handlers
   */
  public setAdditionalData(additionalData: any): void {
    this.additionalData = additionalData;
    this.componentHandlers.forEach(handler => {
      if ('setAdditionalData' in handler && typeof handler.setAdditionalData === 'function') {
        (handler as any).setAdditionalData(additionalData);
      }
    });
  }

  /**
   * Set lifetime metrics for handlers
   */
  public setLifetimeMetrics(lifetimeMetrics: any): void {
    this.lifetimeMetrics = lifetimeMetrics;
    this.componentHandlers.forEach(handler => {
      if ('setLifetimeMetrics' in handler && typeof handler.setLifetimeMetrics === 'function') {
        (handler as any).setLifetimeMetrics(lifetimeMetrics);
      }
    });
  }
}