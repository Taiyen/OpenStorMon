import {
  TapeLibraryInfo,
  TapeLibraryFrameInfo,
  TapeLibraryComponentInfo,
  TapeLibraryLogicalInfo,
  TapeLibraryDriveInfo,
  TapeLibraryCartridgeInfo
} from '../constants/types';

export interface ITapeLibraryRepository {
  /**
   * Find items by subsystem and parent ID
   */
  findBySubsystem(subsystem: string, parentId: string, hwType?: string): Promise<any[]>;

  /**
   * Get library information by ID
   */
  getLibraryInfo(libraryId: string): Promise<TapeLibraryInfo>;

  /**
   * Get frames for a specific library
   */
  getFrames(libraryId: string): Promise<TapeLibraryFrameInfo[]>;

  /**
   * Get components for a specific frame
   */
  getFrameComponents(frameId: string, componentType?: string): Promise<TapeLibraryComponentInfo[]>;

  /**
   * Get logical libraries for a physical library
   */
  getLogicalLibraries(libraryId: string): Promise<TapeLibraryLogicalInfo[]>;

  /**
   * Get drives for a logical library
   */
  getDrives(logicalLibraryId: string, hwType?: string): Promise<TapeLibraryDriveInfo[]>;

  /**
   * Get cartridges for a logical library
   */
  getCartridges(logicalLibraryId?: string): Promise<TapeLibraryCartridgeInfo[]>;

  /**
   * Get FC ports for a logical library
   */
  getFCPorts(logicalLibraryId?: string): Promise<any[]>;

  /**
   * Get SAS ports for a logical library
   */
  getSASPorts(logicalLibraryId?: string): Promise<any[]>;

  /**
   * Calculate drive utilization percentage for a logical library
   */
  getDriveUtilization(logicalLibraryId: string, hwType?: string): Promise<any>;

  /**
   * Get health status data for a component
   */
  getHealthStatus(itemId: string, itemType: string): Promise<any[]>;

  /**
   * Get configuration data for a component
   */
  getConfiguration(itemId: string, itemType: string): Promise<any[]>;

  /**
   * Get item information by ID
   */
  getItemInfo(itemId: string): Promise<any>;

  /**
   * Get device information by ID
   */
  getDeviceInfo(itemId: string): Promise<any>;

  /**
   * Gets all properties for a given item ID
   */
  getPropertiesForItem(itemId: string): Promise<Record<string, string>>;

  /**
   * Gets specific properties for a given item ID
   */
  getSpecificPropertiesForItem(itemId: string, propertyNames: string[]): Promise<Record<string, string>>;

  /**
   * Gets a single property value for a given item ID
   */
  getPropertyValue(itemId: string, propertyName: string): Promise<string | null>;

  /**
   * Get logical library name by item ID
   * Returns the human-readable name of a logical library
   */
  getLogicalLibraryName(itemId: string): Promise<string>;

  /**
   * Get frame ID by item ID
   * Returns the frame ID (e.g., "F1", "F2") for frame-related items
   */
  getFrameId(itemId: string): Promise<string>;
}