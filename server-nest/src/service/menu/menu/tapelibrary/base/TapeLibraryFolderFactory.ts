import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { TapeLibraryLogicalLibrariesFolder, TapeLibraryLogicalLibraryFolder, TapeLibraryDrivesFolder, TapeLibraryDriveItemsFolder } from '../folders/library/logical/TapeLibraryLogicalLibrariesFolder';
import { TapeLibraryRoboticAccessorsFolder } from '../folders/robotics/TapeLibraryRoboticAccessorsFolder';
import { TapeLibraryCartridgesFolder } from '../folders/cartridges/TapeLibraryCartridgesFolder';
import { TapeLibraryEventsFolder } from '../folders/events/TapeLibraryEventsFolder';
import { TapeLibrarySlotsFolder } from '../folders/slots/TapeLibrarySlotsFolder';
import { Request } from 'express';

/**
 * Configuration interface for hardware-specific folder classes
 * Uses concrete class constructors instead of abstract classes
 */
export interface HwTypeFolderConfig {
  logicalLibrariesClass: new (itemId?: string, parentId?: string, hwType?: HwTypeKey) => TapeLibraryLogicalLibrariesFolder;
  logicalLibraryClass: new (itemId?: string, request?: Request, groupId?: string, hwType?: HwTypeKey) => TapeLibraryLogicalLibraryFolder;
  drivesClass: new (itemId?: string, parentId?: string, hwType?: HwTypeKey) => TapeLibraryDrivesFolder;
  driveItemsClass: new (itemId?: string, parentId?: string, hwType?: HwTypeKey) => TapeLibraryDriveItemsFolder;
  roboticAccessorsClass: new (itemId?: string, hwType?: HwTypeKey) => TapeLibraryRoboticAccessorsFolder;
  cartridgesClass: new (itemId?: string, hwType?: HwTypeKey) => TapeLibraryCartridgesFolder;
  eventsClass: new (itemId?: string, hwType?: HwTypeKey) => TapeLibraryEventsFolder;
  slotsClass: new (itemId?: string, hwType?: HwTypeKey) => TapeLibrarySlotsFolder;
}

/**
 * Factory class for creating hardware-specific tape library folder instances
 * Provides unified interface for folder creation while maintaining type safety
 * and hardware-specific implementations
 */
export class TapeLibraryFolderFactory {
  private static hwTypeConfigs: Map<HwTypeKey, HwTypeFolderConfig> = new Map();

  /**
   * Register hardware-specific folder configuration
   * @param hwType Hardware type key
   * @param config Folder class configuration
   */
  static registerHwTypeConfig(hwType: HwTypeKey, config: HwTypeFolderConfig): void {
    this.hwTypeConfigs.set(hwType, config);
    // console.log(`[TapeLibraryFolderFactory] Registered configuration for ${hwType}`);
  }

  /**
   * Get hardware-specific folder configuration
   * @param hwType Hardware type key
   * @returns Folder configuration or null if not found
   */
  static getHwTypeConfig(hwType: HwTypeKey): HwTypeFolderConfig | null {
    const config = this.hwTypeConfigs.get(hwType);
    if (!config) {
      // console.warn(`[TapeLibraryFolderFactory] No configuration found for ${hwType}`);
    }
    return config || null;
  }

  /**
   * Create logical libraries folder for specific hardware type
   * @param hwType Hardware type key
   * @param itemId Item identifier
   * @param parentId Parent item identifier
   * @returns Logical libraries folder instance
   */
  static createLogicalLibrariesFolder(hwType: HwTypeKey, itemId?: string, parentId?: string): TapeLibraryLogicalLibrariesFolder | null {
    const config = this.getHwTypeConfig(hwType);
    if (!config) {
      // console.error(`[TapeLibraryFolderFactory] Cannot create LogicalLibrariesFolder for unknown hwType: ${hwType}`);
      return null;
    }

    try {
      return new config.logicalLibrariesClass(itemId, parentId, hwType);
    } catch (error) {
      // console.error(`[TapeLibraryFolderFactory] Error creating LogicalLibrariesFolder for ${hwType}:`, error);
      return null;
    }
  }

  /**
   * Create logical library folder for specific hardware type
   * @param hwType Hardware type key
   * @param itemId Item identifier
   * @param request Request object
   * @param groupId Group identifier
   * @returns Logical library folder instance
   */
  static createLogicalLibraryFolder(hwType: HwTypeKey, itemId?: string, request?: Request, groupId?: string): TapeLibraryLogicalLibraryFolder | null {
    const config = this.getHwTypeConfig(hwType);
    if (!config) {
      // console.error(`[TapeLibraryFolderFactory] Cannot create LogicalLibraryFolder for unknown hwType: ${hwType}`);
      return null;
    }

    try {
      return new config.logicalLibraryClass(itemId, request, groupId, hwType);
    } catch (error) {
      // console.error(`[TapeLibraryFolderFactory] Error creating LogicalLibraryFolder for ${hwType}:`, error);
      return null;
    }
  }

  /**
   * Create drives folder for specific hardware type
   * @param hwType Hardware type key
   * @param itemId Item identifier
   * @param parentId Parent item identifier
   * @returns Drives folder instance
   */
  static createDrivesFolder(hwType: HwTypeKey, itemId?: string, parentId?: string): TapeLibraryDrivesFolder | null {
    const config = this.getHwTypeConfig(hwType);
    if (!config) {
      // console.error(`[TapeLibraryFolderFactory] Cannot create DrivesFolder for unknown hwType: ${hwType}`);
      return null;
    }

    try {
      return new config.drivesClass(itemId, parentId, hwType);
    } catch (error) {
      // console.error(`[TapeLibraryFolderFactory] Error creating DrivesFolder for ${hwType}:`, error);
      return null;
    }
  }

  /**
   * Create drive items folder for specific hardware type
   * @param hwType Hardware type key
   * @param itemId Item identifier
   * @param parentId Parent item identifier
   * @returns Drive items folder instance
   */
  static createDriveItemsFolder(hwType: HwTypeKey, itemId?: string, parentId?: string): TapeLibraryDriveItemsFolder | null {
    const config = this.getHwTypeConfig(hwType);
    if (!config) {
      console.error(`[TapeLibraryFolderFactory] Cannot create DriveItemsFolder for unknown hwType: ${hwType}`);
      return null;
    }

    try {
      return new config.driveItemsClass(itemId, parentId, hwType);
    } catch (error) {
      console.error(`[TapeLibraryFolderFactory] Error creating DriveItemsFolder for ${hwType}:`, error);
      return null;
    }
  }

  /**
   * Create robotic accessors folder for specific hardware type
   * @param hwType Hardware type key
   * @param itemId Item identifier
   * @returns Robotic accessors folder instance
   */
  static createRoboticAccessorsFolder(hwType: HwTypeKey, itemId?: string): TapeLibraryRoboticAccessorsFolder | null {
    const config = this.getHwTypeConfig(hwType);
    if (!config) {
      console.error(`[TapeLibraryFolderFactory] Cannot create RoboticAccessorsFolder for unknown hwType: ${hwType}`);
      return null;
    }

    try {
      return new config.roboticAccessorsClass(itemId, hwType);
    } catch (error) {
      console.error(`[TapeLibraryFolderFactory] Error creating RoboticAccessorsFolder for ${hwType}:`, error);
      return null;
    }
  }

  /**
   * Create cartridges folder for specific hardware type
   * @param hwType Hardware type key
   * @param itemId Item identifier
   * @param parentId Parent item identifier
   * @returns Cartridges folder instance
   */
  static createCartridgesFolder(hwType: HwTypeKey, itemId?: string, parentId?: string): TapeLibraryCartridgesFolder | null {
    const config = this.getHwTypeConfig(hwType);
    if (!config) {
      console.error(`[TapeLibraryFolderFactory] Cannot create CartridgesFolder for unknown hwType: ${hwType}`);
      return null;
    }

    try {
      return new config.cartridgesClass(itemId, hwType);
    } catch (error) {
      console.error(`[TapeLibraryFolderFactory] Error creating CartridgesFolder for ${hwType}:`, error);
      return null;
    }
  }

  /**
   * Create events folder for specific hardware type
   * @param hwType Hardware type key
   * @param itemId Item identifier
   * @returns Events folder instance
   */
  static createEventsFolder(hwType: HwTypeKey, itemId?: string): TapeLibraryEventsFolder | null {
    const config = this.getHwTypeConfig(hwType);
    if (!config) {
      console.error(`[TapeLibraryFolderFactory] Cannot create EventsFolder for unknown hwType: ${hwType}`);
      return null;
    }

    try {
      return new config.eventsClass(itemId, hwType);
    } catch (error) {
      console.error(`[TapeLibraryFolderFactory] Error creating EventsFolder for ${hwType}:`, error);
      return null;
    }
  }

  /**
   * Create slots folder for specific hardware type
   * @param hwType Hardware type key
   * @param itemId Item identifier
   * @returns Slots folder instance
   */
  static createSlotsFolder(hwType: HwTypeKey, itemId?: string): TapeLibrarySlotsFolder | null {
    const config = this.getHwTypeConfig(hwType);
    if (!config) {
      console.error(`[TapeLibraryFolderFactory] Cannot create SlotsFolder for unknown hwType: ${hwType}`);
      return null;
    }

    try {
      return new config.slotsClass(itemId, hwType);
    } catch (error) {
      console.error(`[TapeLibraryFolderFactory] Error creating SlotsFolder for ${hwType}:`, error);
      return null;
    }
  }

  /**
   * Get list of registered hardware types
   * @returns Array of registered hardware type keys
   */
  static getRegisteredHwTypes(): HwTypeKey[] {
    return Array.from(this.hwTypeConfigs.keys());
  }

  /**
   * Check if hardware type is registered
   * @param hwType Hardware type key
   * @returns True if registered, false otherwise
   */
  static isHwTypeRegistered(hwType: HwTypeKey): boolean {
    return this.hwTypeConfigs.has(hwType);
  }

  /**
   * Clear all registered configurations (mainly for testing)
   */
  static clearConfigurations(): void {
    this.hwTypeConfigs.clear();
   // console.log(`[TapeLibraryFolderFactory] Cleared all configurations`);
  }
}
