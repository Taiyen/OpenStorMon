/**
 * Base Component Handler for Tape Library Components
 * Provides common functionality for processing different component types
 */

import {
  TapeLibraryData,
  TapeComponentHandler,
  TapeComponentType,
  TapeArchitectureItem,
  TapeComponentConfiguration
} from '../interfaces/TapeTypes';

export interface HealthStatusItem {
  name: string;
  item_id: string;
  status: 'ok' | 'warning' | 'error' | 'unknown';
  data: string;
  location?: string;
}

/**
 * Abstract base class for component handlers
 */
export abstract class BaseComponentHandler<T = any> implements TapeComponentHandler<T> {
  public abstract readonly componentType: TapeComponentType;

  /**
   * Process component data and generate configuration
   */
  public abstract processComponent(data: TapeLibraryData, hostcfgId: string, timestamp: number): Record<string, T>;

  /**
   * Validate component data - default implementation
   */
  public validateData(data: TapeLibraryData): boolean {
    return data !== null && data !== undefined;
  }

  /**
   * Get component-specific architecture items
   */
  public abstract getArchitectureItems(
    data: TapeLibraryData,
    hostcfgId: string,
    hwType: string
  ): TapeArchitectureItem[];

  /**
   * Generate health status items for this component type
   */
  public abstract generateHealthStatus(data: TapeLibraryData, hostcfgId: string): HealthStatusItem[];

  /**
   * Extract location information from component data
   */
  protected extractLocation(locationString: string): {
    frameId?: string;
    componentId: string;
    displayName: string;
  } {
    // Parse location strings like "ethernetPort_F1Pa", "powerSupply_F2PSa", etc.
    const parts = locationString.split('_');
    if (parts.length >= 2) {
      const frameMatch = parts[1].match(/^F(\d+)/);
      const frameId = frameMatch ? `frame_F${frameMatch[1]}` : undefined;

      return {
        frameId,
        componentId: locationString,
        displayName: this.formatDisplayName(locationString)
      };
    }

    return {
      componentId: locationString,
      displayName: locationString
    };
  }

  /**
   * Format display name for UI
   */
  protected formatDisplayName(location: string): string {
    // Convert "ethernetPort_F1Pa" to "Ethernet Port F1Pa"
    return location
      .replace(/([A-Z])/g, ' $1')
      .replace(/^./, (str) => str.toUpperCase())
      .replace(/_/g, ' ')
      .trim();
  }


  /**
   * Generate realistic message for component summary
   * Provides consistent messaging patterns across all component types
   */
  protected generateRealisticMessage(
    component: any,
    options: {
      componentType: string;
      identifier: string | number;
      location?: string;
      status?: string;
      operational?: boolean;
      loaded?: boolean;
      mediaName?: string;
      additionalInfo?: string;
    }
  ): string {
    const { componentType, identifier, location, status, operational, loaded, mediaName, additionalInfo } = options;

    const locationText = location ? ` at ${location}` : '';
    const componentName = `${componentType} ${identifier}`;

    // Handle non-operational states first
    if (operational === false) {
      if (status) {
        return `${componentName}${locationText} is ${status.toLowerCase()}`;
      }
      return `${componentName}${locationText} is not operational`;
    }

    // Handle loaded/media states
    if (loaded !== undefined) {
      if (loaded && mediaName) {
        return `${componentName}${locationText} loaded with ${mediaName}`;
      } else if (loaded) {
        return `${componentName}${locationText} is loaded`;
      } else {
        return `${componentName}${locationText} is ready and empty`;
      }
    }

    // Handle additional info
    if (additionalInfo) {
      return `${componentName}${locationText} - ${additionalInfo}`;
    }

    // Default operational message
    if (operational === true) {
      return `${componentName}${locationText} is operational`;
    }

    // Fallback with status
    if (status) {
      return `${componentName}${locationText} status: ${status}`;
    }

    return `${componentName}${locationText} is ready`;
  }

  /**
   * Generate consistent component identifier
   */
  protected generateComponentId(hostcfgId: string, componentType: string, identifier: string): string {
    return `${hostcfgId}_${componentType}_${identifier}`;
  }

  /**
   * Build consistent parent hierarchy for components
   */
  protected buildComponentParents(
    hostcfgId: string,
    componentType: string,
    location?: any,
    additionalParents?: string[]
  ): string[] {
    const parents = [
      hostcfgId,
      `library_${hostcfgId}_id`,
      `${componentType}s_${hostcfgId}_id`
    ];

    // Add location-based parents if available
    if (location) {
      if (location.frame) {
        parents.push(`frame_${location.frame}`);

        if (location.rack) {
          parents.push(`rack_F${location.frame}R${location.rack}`);

          // Add detailed coordinate hierarchy if available (Figure 29)
          if (location.section !== undefined) {
            parents.push(`section_F${location.frame}R${location.rack}S${location.section}`);

            if (location.column !== undefined) {
              parents.push(`column_F${location.frame}R${location.rack}S${location.section}C${location.column}`);
            }
          }
        }
      }
    }

    // Add any additional parents
    if (additionalParents) {
      parents.push(...additionalParents);
    }

    return parents;
  }

  /**
   * Extract component metadata for architecture
   */
  protected extractComponentMetadata(component: any, componentType: string): Record<string, any> {
    const metadata: Record<string, any> = {
      componentType,
      timestamp: new Date().toISOString()
    };

    // Add common metadata
    if (component.serialNumber) metadata.serialNumber = component.serialNumber;
    if (component.model) metadata.model = component.model;
    if (component.firmwareVersion) metadata.firmwareVersion = component.firmwareVersion;
    if (component.type) metadata.type = component.type;

    return metadata;
  }

  /**
   * Create architecture item for component - RESTORED ORIGINAL METHOD
   */
  protected createArchitectureItem(
    hostcfgId: string,
    hwType: string,
    itemId: string,
    label: string,
    parents: string[],
    subsystem: string = this.componentType
  ): TapeArchitectureItem {
    return {
      hostcfg_id: hostcfgId,
      hw_type: hwType,
      item_id: itemId,
      label,
      parents,
      subsystem
    };
  }

  /**
   * Normalize status to standard health values
   */
  protected normalizeHealthStatus(status: string): 'ok' | 'warning' | 'error' | 'unknown' {
    const statusMap: Record<string, 'ok' | 'warning' | 'error' | 'unknown'> = {
      'online': 'ok',
      'normal': 'ok',
      'ready': 'ok',
      'warning': 'warning',
      'error': 'error',
      'failed': 'error',
      'offline': 'error',
      'unknown': 'unknown'
    };
    return statusMap[status?.toLowerCase()] || 'unknown';
  }

  /**
   * Create hash identifier - using same logic as collector
   */
  protected hashId(identifier: string): string {
    if (!identifier || typeof identifier !== 'string') {
      return 'unknown_id';
    }
    return identifier.replace(/[^a-zA-Z0-9]/g, '_');
  }
}