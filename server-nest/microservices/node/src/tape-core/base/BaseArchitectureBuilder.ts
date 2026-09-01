/**
 * Base Architecture Builder for Tape Libraries
 * Abstract base class for building tape library architectures
 */

import {
  TapeLibraryData,
  TapeArchitectureBuilder,
  TapeArchitectureItem,
  TapeComponentType,
  TapeComponentHandler,
  TapeLibraryConfig
} from '../interfaces/TapeTypes';
import { TapeArchitecture } from '../models/TapeModels';

/**
 * Base architecture builder implementation
 * Provides common functionality for building tape library architectures
 */
export abstract class BaseArchitectureBuilder implements TapeArchitectureBuilder {
  protected config: TapeLibraryConfig;
  protected componentHandlers: Map<TapeComponentType, TapeComponentHandler> = new Map();
  protected additionalData: any = {};
  protected lifetimeMetrics: any = {};

  // Frame-dependent components that need frame parent references
  private readonly frameDependentComponents: TapeComponentType[] = [
    'ethernetports',
    'powersupplies',
    'fcports',
    'sasports',
    'iostations',
    'slots'
  ];

  constructor(config: TapeLibraryConfig) {
    this.config = config;
  }

  /**
   * Register component handler
   */
  public registerHandler(handler: TapeComponentHandler): void {
    this.componentHandlers.set(handler.componentType, handler);
  }

  /**
   * Build complete architecture from tape library data
   */
  public buildArchitecture(data: TapeLibraryData): TapeArchitecture {
    const items: TapeArchitectureItem[] = [];

    // Add main library item
    items.push(this.createLibraryItem());

    // Add component architecture items
    for (const [componentType, handler] of this.componentHandlers) {
      try {
        if (handler.validateData(data)) {
          const componentItems = handler.getArchitectureItems(
            data,
            this.config.hostcfg_id,
            this.config.libraryType
          );
          items.push(...componentItems);
        }
      } catch (error) {
        console.error(`Error building architecture for component ${componentType}:`, error);
      }
    }

    // TapeArchitecture is defined as TapeArchitectureItem[], so return just the items array
    return items;
  }

  /**
   * Add component to architecture
   */
  public addComponent(
    componentType: TapeComponentType,
    data: TapeLibraryData,
    hostcfgId: string,
    hwType: string
  ): TapeArchitectureItem[] {
    const handler = this.componentHandlers.get(componentType);
    if (!handler) {
      console.warn(`No handler registered for component type: ${componentType}`);
      return [];
    }

    if (!handler.validateData(data)) {
      console.warn(`Invalid data for component type: ${componentType}`);
      return [];
    }

    return handler.getArchitectureItems(data, hostcfgId, hwType);
  }

  /**
   * Get frame-dependent components
   */
  public getFrameDependentComponents(): readonly TapeComponentType[] {
    return [...this.frameDependentComponents];
  }

  /**
   * Create main library architecture item
   */
  protected createLibraryItem(): TapeArchitectureItem {
    return {
      hostcfg_id: this.config.hostcfg_id,
      hw_type: this.config.libraryType,
      item_id: this.config.hostcfg_id,
      label: this.config.hostalias || `${this.config.libraryType.toUpperCase()} Library`,
      parents: [],
      subsystem: 'device'
    };
  }

  /**
   * Create standard component architecture item
   */
  public createComponentArchitectureItem(
    componentType: TapeComponentType,
    hostcfgId: string,
    hwType: string,
    parents: string[] = [],
    customLabel?: string
  ): TapeArchitectureItem {
    const itemId = `${componentType}_id`;
    const label = customLabel || this.getComponentLabel(componentType);
    const defaultParents = parents.length > 0 ? parents : [hostcfgId];

    return {
      hostcfg_id: hostcfgId,
      hw_type: hwType,
      item_id: itemId,
      label,
      parents: defaultParents,
      subsystem: componentType
    };
  }

  /**
   * Get display label for component type
   */
  protected getComponentLabel(componentType: TapeComponentType): string {
    const labels: Record<TapeComponentType, string> = {
      'library': 'Library',
      'frames': 'Frames',
      'drives': 'Drives',
      'logicallibrary': 'Logical Library',
      'logicallibraries': 'Logical Libraries',
      'robotic_accessors': 'Robotic Accessors',
      'cleaning_cartridges': 'Cleaning Cartridges',
      'diagnostic_cartridges': 'Diagnostic Cartridges',
      'data_cartridges': 'Data Cartridges',
      'data_cartridges_unassigned': 'Unassigned Data Cartridges',
      'unassigned_cartridges': 'Unassigned Cartridges',
      'events': 'Events',
      'ports': 'Ports',
      'ethernetports': 'Ethernet Ports',
      'powersupplies': 'Power Supplies',
      'fcports': 'FC Ports',
      'sasports': 'SAS Ports',
      'scsiports': 'SCSI Ports',
      'iostations': 'I/O Stations',
      'slots': 'Slots',
      'blades': 'Blades',
      'towers': 'Towers',
      'magazines': 'Magazines',
      'partitions': 'Partitions',
      'ie_stations': 'IE Stations',
      'ras_tickets': 'RAS Tickets'
    };

    return labels[componentType] || componentType;
  }

  /**
   * Extract frame IDs from data for frame-dependent components
   */
  protected getFrameIds(data: TapeLibraryData): string[] {
    // This should be overridden by specific implementations
    // to extract frame information from their data structure
    return [];
  }

  /**
   * Check if component type is frame-dependent
   */
  public isFrameDependent(componentType: TapeComponentType): boolean {
    return this.frameDependentComponents.includes(componentType);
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

// For backward compatibility - export with old name as well
export const BaseTapeArchitectureBuilder = BaseArchitectureBuilder;
