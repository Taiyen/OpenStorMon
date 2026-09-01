/**
 * QuantumScalar Architecture Manager
 * Manages the generation of architecture data for QuantumScalar tape libraries
 * Based on TS4500ArchitectureManager pattern for consistency
 */

import {
  TapeLibraryData,
  TapeLibraryConfig,
  TapeArchitecture,
  TapeArchitectureItem,
  TapeComponentType,
  TapeArchitectureBuilder
} from '../../tape-core';
import { QuantumScalarDeviceHandler } from './handlers/QuantumScalarDeviceHandler';
import { QuantumScalarDriveHandler } from './handlers/QuantumScalarDriveHandler';
import { QuantumScalarDataCartridgeHandler } from './handlers/QuantumScalarDataCartridgeHandler';
import { QuantumScalarCleaningCartridgeHandler } from './handlers/QuantumScalarCleaningCartridgeHandler';
import { QuantumScalarDiagnosticCartridgeHandler } from './handlers/QuantumScalarDiagnosticCartridgeHandler';
import { QuantumScalarRobotHandler } from './handlers/QuantumScalarRobotHandler';
import { QuantumScalarEventHandler } from './handlers/QuantumScalarEventHandler';
import { QuantumScalarEthernetPortHandler } from './handlers/QuantumScalarEthernetPortHandler';
import { QuantumScalarBladeHandler } from './handlers/QuantumScalarBladeHandler';
import { QuantumScalarTowerHandler } from './handlers/QuantumScalarTowerHandler';
import { QuantumScalarMagazineHandler } from './handlers/QuantumScalarMagazineHandler';
import { QuantumScalarPartitionHandler } from './handlers/QuantumScalarPartitionHandler';
import { QuantumScalarIEStationHandler } from './handlers/QuantumScalarIEStationHandler';
import { QuantumScalarRasTicketHandler } from './handlers/QuantumScalarRasTicketHandler';
import { QuantumScalarPortHandler } from './handlers/QuantumScalarPortHandler';
import { QuantumScalarPhysicalLibraryHandler } from './handlers/QuantumScalarPhysicalLibraryHandler';
import { QuantumScalarSystemHandler } from './handlers/QuantumScalarSystemHandler';
import { ParentManager } from './handlers/QuantumScalarRobotHandler';

/**
 * QuantumScalar Architecture Manager
 * Builds hierarchical architecture representation of QuantumScalar library
 */
export class QuantumScalarArchitectureManager implements TapeArchitectureBuilder, ParentManager {
  private handlers: Map<TapeComponentType, any> = new Map();
  private additionalData: any = {};
  private config: TapeLibraryConfig;
  private physicalLibraryHandler: any;
  private systemHandler: any;

  constructor(config: TapeLibraryConfig, additionalData?: any) {
    this.config = config;
    this.additionalData = additionalData || {};
    this.initializeHandlers();
  }

  /**
   * Initialize component handlers
   */
  private initializeHandlers(): void {
    // Main library/device handler
    const deviceHandler = new QuantumScalarDeviceHandler(this.additionalData);
    this.handlers.set('library', deviceHandler);

    // Drive handler
    const driveHandler = new QuantumScalarDriveHandler(this.additionalData);
    this.handlers.set('drives', driveHandler);

    // // Data cartridge handler
    // const dataCartridgeHandler = new QuantumScalarDataCartridgeHandler(this.additionalData);
    // this.handlers.set('data_cartridges', dataCartridgeHandler);

    // Robot/accessor handler
    const robotHandler = new QuantumScalarRobotHandler(this.additionalData);
    this.handlers.set('robotic_accessors', robotHandler);

    // Event handler
    //const eventHandler = new QuantumScalarEventHandler(this.additionalData);
    //this.handlers.set('events', eventHandler);

    // Ethernet port handler
    const ethernetPortHandler = new QuantumScalarEthernetPortHandler(this.additionalData);
    this.handlers.set('ethernetports', ethernetPortHandler);

    // Blade handler
    const bladeHandler = new QuantumScalarBladeHandler(this.additionalData);
    this.handlers.set('blades', bladeHandler);

    // Tower handler
    const towerHandler = new QuantumScalarTowerHandler(this.additionalData);
    this.handlers.set('towers', towerHandler);

    // Magazine handler (i3/i6/i6H models only)
    const magazineHandler = new QuantumScalarMagazineHandler(this.additionalData);
    this.handlers.set('magazines', magazineHandler);

    // Partition handler
    const partitionHandler = new QuantumScalarPartitionHandler(this.additionalData);
    this.handlers.set('partitions', partitionHandler);

    // IE Station handler (i6000 models only) - registered for both individual and group
    const ieStationHandler = new QuantumScalarIEStationHandler(this.additionalData);
    this.handlers.set('ie_stations', ieStationHandler);  // Both individual and group handler

    // RAS Ticket handler
    // const rasTicketHandler = new QuantumScalarRasTicketHandler(this.additionalData);
    // this.handlers.set('ras_tickets', rasTicketHandler);

    // Port handler (SCSI, Fibre Channel, SAS) - registered under multiple types
    const portHandler = new QuantumScalarPortHandler(this.additionalData);
    this.handlers.set('fcports', portHandler);    // Fibre Channel ports
    this.handlers.set('sasports', portHandler);   // SAS ports (same handler, different registration)
    this.handlers.set('scsiports', portHandler);  // SCSI ports (same handler, different registration)
    this.handlers.set('ports', portHandler);      // Ports group handler

    // Cleaning cartridge handler
    // const cleaningCartridgeHandler = new QuantumScalarCleaningCartridgeHandler(this.additionalData);
    // this.handlers.set('cleaning_cartridges', cleaningCartridgeHandler);

    // // Diagnostic cartridge handler
    // const diagnosticCartridgeHandler = new QuantumScalarDiagnosticCartridgeHandler(this.additionalData);
    // this.handlers.set('diagnostic_cartridges', diagnosticCartridgeHandler);

    // // Physical Library handler - keep as separate instance but don't register in handlers map
    // // since it doesn't match TapeComponentType, we'll call it directly
    // this.physicalLibraryHandler = new QuantumScalarPhysicalLibraryHandler(this.additionalData);

    // // System handler - keep as separate instance but don't register in handlers map
    // this.systemHandler = new QuantumScalarSystemHandler(this.additionalData);

    // Set parent manager for handlers that support it
    this.setParentManagerForHandlers();
  }

  /**
   * Set parent manager for all handlers that support it
   */
  private setParentManagerForHandlers(): void {
    this.handlers.forEach(handler => {
      if (handler.setParentManager && typeof handler.setParentManager === 'function') {
        handler.setParentManager(this);
      }
    });

    // // Set parent manager for separate handlers
    // if (this.physicalLibraryHandler?.setParentManager) {
    //   this.physicalLibraryHandler.setParentManager(this);
    // }
    // if (this.systemHandler?.setParentManager) {
    //   this.systemHandler.setParentManager(this);
    // }
  }

  /**
   * Set additional data for handlers
   */
  public setAdditionalData(additionalData: any): void {
    this.additionalData = additionalData;

    // Update all handlers with new data
    this.handlers.forEach(handler => {
      if (handler.setAdditionalData) {
        handler.setAdditionalData(additionalData);
      }
    });

    // Update separate handlers
    if (this.physicalLibraryHandler?.setAdditionalData) {
      this.physicalLibraryHandler.setAdditionalData(additionalData);
    }
    if (this.systemHandler?.setAdditionalData) {
      this.systemHandler.setAdditionalData(additionalData);
    }

    // Ensure parent managers are still set after data update
    this.setParentManagerForHandlers();
  }

  /**
   * Build complete architecture from tape library data
   */
  public buildArchitecture(data: TapeLibraryData): TapeArchitecture {
    // Extract hostcfg_id from data or use fallback
    const hostcfgId = this.extractHostcfgIdFromData(data);

    return this.buildArchitectureInternal(data, hostcfgId);
  }

  /**
   * Internal method that works with extended data structure
   */
  private buildArchitectureInternal(data: TapeLibraryData, hostcfgId: string): TapeArchitecture {
    const architecture: TapeArchitectureItem[] = [];
    const hwType = 'quantumscalar';

    // 1. Add root device node (hostcfg_id without parent)
    architecture.push(this.createRootDeviceNode(data, hostcfgId, hwType));

    // 2. Add root library node (child of device)
    architecture.push(this.createRootLibraryNode(data, hostcfgId, hwType));

    // 3. Add functional areas
    architecture.push(...this.createFunctionalAreas(hostcfgId, hwType));

    // 4. Add cartridge tabs (special case)
    architecture.push(...this.createCartridgeTabs(hostcfgId, hwType));

    // 4. Add individual components using handlers
    architecture.push(...this.addAllComponents(data, hostcfgId, hwType));

    return architecture;
  }

  /**
   * Create functional areas - direct children of library
   */
  private createFunctionalAreas(hostcfgId: string, hwType: string): TapeArchitectureItem[] {
    const functionalAreas = [
      // {
      //   itemId: `physical_library_${hostcfgId}_id`,
      //   label: 'Physical Library',
      //   subsystem: 'physical_library'
      // },
      {
        itemId: `logical_libraries_${hostcfgId}_id`,
        label: 'Logical Libraries',
        subsystem: 'logicallibraries'
      },
      {
        itemId: `drives_${hostcfgId}_id`,
        label: 'Drives',
        subsystem: 'drives'
      },
      {
        itemId: `io_blades_${hostcfgId}_id`,
        label: 'I/O Blades',
        subsystem: 'blades'
      },
      {
        itemId: `magazines_${hostcfgId}_id`,
        label: 'Magazines',
        subsystem: 'magazines'
      },
      {
        itemId: `robots_${hostcfgId}_id`,
        label: 'Robots',
        subsystem: 'robotic_accessors'
      },
      {
        itemId: `towers_${hostcfgId}_id`,
        label: 'Towers',
        subsystem: 'towers'
      },
      {
        itemId: `ie_stations_${hostcfgId}_id`,
        label: 'Import/Export Stations',
        subsystem: 'ie_stations'
      },
      // Port containers - groups for different port types
      {
        itemId: `fcports_${hostcfgId}_id`,
        label: 'FC Ports',
        subsystem: 'fcports'
      },
      {
        itemId: `sasports_${hostcfgId}_id`,
        label: 'SAS Ports',
        subsystem: 'sasports'
      },
      {
        itemId: `scsiports_${hostcfgId}_id`,
        label: 'SCSI Ports',
        subsystem: 'scsiports'
      },
      {
        itemId: `cartridges_${hostcfgId}_id`,
        label: 'Cartridges',
        subsystem: 'cartridges'
      },
      {
        itemId: `events_ras_${hostcfgId}_id`,
        label: 'Events & RAS',
        subsystem: 'events'
      },
      {
        itemId: `ports_${hostcfgId}_id`,
        label: 'Ports',
        subsystem: 'ports'
      } 
    ];

    return functionalAreas.map(area => this.createArchitectureItem(
      hostcfgId,
      hwType,
      area.itemId,
      area.label,
      [hostcfgId, `library_${hostcfgId}_id`], // Children of library node
      area.subsystem
    ));
  }

  /**
   * Create cartridge tabs under Cartridges functional area
   */
  private createCartridgeTabs(hostcfgId: string, hwType: string): TapeArchitectureItem[] {
    const cartridgeTabs = [
      {
        itemId: `data_cartridges_${hostcfgId}_id`,
        label: 'Data',
        subsystem: 'data_cartridges'
      },
      {
        itemId: `cleaning_cartridges_${hostcfgId}_id`,
        label: 'Cleaning',
        subsystem: 'cleaning_cartridges'
      },
      {
        itemId: `diagnostic_cartridges_${hostcfgId}_id`,
        label: 'Diagnostic',
        subsystem: 'diagnostic_cartridges'
      },
      {
        itemId: `unassigned_cartridges_${hostcfgId}_id`,
        label: 'Unassigned',
        subsystem: 'unassigned_cartridges'
      }
    ];

    return cartridgeTabs.map(tab => this.createArchitectureItem(
      hostcfgId,
      hwType,
      tab.itemId,
      tab.label,
      [hostcfgId, `library_${hostcfgId}_id`, `cartridges_${hostcfgId}_id`], // Under cartridges functional area
      tab.subsystem
    ));
  }

  /**
   * Add all individual components using handlers
   */
  private addAllComponents(data: TapeLibraryData, hostcfgId: string, hwType: string): TapeArchitectureItem[] {
    const components: TapeArchitectureItem[] = [];

    // // Add physical library items
    // if (this.physicalLibraryHandler) {
    //   const physicalLibraryItems = this.physicalLibraryHandler.getArchitectureItems(data, hostcfgId, hwType);
    //   components.push(...physicalLibraryItems);
    // }

    // Add drives
    if (data.drives && data.drives.length > 0) {
      const driveHandler = this.handlers.get('drives');
      if (driveHandler) {
        const driveItems = driveHandler.getArchitectureItems(data, hostcfgId, hwType);
        components.push(...driveItems);
      }
    }

    // // Add data cartridges
    // const dataCartridges = data.media ? data.media.filter(m => m.subType === '0') : [];
    // if (dataCartridges.length > 0) {
    //   const cartridgeHandler = this.handlers.get('data_cartridges');
    //   if (cartridgeHandler) {
    //     const cartridgeItems = cartridgeHandler.getArchitectureItems(data, hostcfgId, hwType);
    //     components.push(...cartridgeItems);
    //   }
    // }

    // // Add cleaning cartridges - using proper handler now
    // const cleaningHandler = this.handlers.get('cleaning_cartridges');
    // if (cleaningHandler) {
    //   const cleaningItems = cleaningHandler.getArchitectureItems(data, hostcfgId, hwType);
    //   components.push(...cleaningItems);
    // }

    // // Add diagnostic cartridges - using proper handler now
    // const diagnosticHandler = this.handlers.get('diagnostic_cartridges');
    // if (diagnosticHandler) {
    //   const diagnosticItems = diagnosticHandler.getArchitectureItems(data, hostcfgId, hwType);
    //   components.push(...diagnosticItems);
    // }

    // // Add unassigned cartridges
    // const unassignedCartridges = data.media ? data.media.filter(m => !m.logicalLibrary || m.logicalLibrary === 'Unassigned') : [];
    // if (unassignedCartridges.length > 0) {
    //   const unassignedHandler = this.handlers.get('data_cartridges_unassigned');
    //   if (unassignedHandler) {
    //     const unassignedItems = unassignedHandler.getArchitectureItems(data, hostcfgId, hwType);
    //     components.push(...unassignedItems);
    //   }
    // }

    // Add robotic accessors
    const robotHandler = this.handlers.get('robotic_accessors');
    if (robotHandler) {
      const robotItems = robotHandler.getArchitectureItems(data, hostcfgId, hwType);
      components.push(...robotItems);
    }

    // Add blades
    const bladeHandler = this.handlers.get('blades');
    if (bladeHandler) {
      const bladeItems = bladeHandler.getArchitectureItems(data, hostcfgId, hwType);
      components.push(...bladeItems);
    }

    // Add towers
    const towerHandler = this.handlers.get('towers');
    if (towerHandler) {
      const towerItems = towerHandler.getArchitectureItems(data, hostcfgId, hwType);
      components.push(...towerItems);
    }

    // Add magazines
    const magazineHandler = this.handlers.get('magazines');
    if (magazineHandler) {
      const magazineItems = magazineHandler.getArchitectureItems(data, hostcfgId, hwType);
      components.push(...magazineItems);
    }

    // Add partitions
    const partitionHandler = this.handlers.get('partitions');
    if (partitionHandler) {
      const partitionItems = partitionHandler.getArchitectureItems(data, hostcfgId, hwType);
      components.push(...partitionItems);
    }

    // Add IE stations
    const ieStationHandler = this.handlers.get('ie_stations');
    if (ieStationHandler) {
      const ieStationItems = ieStationHandler.getArchitectureItems(data, hostcfgId, hwType);
      components.push(...ieStationItems);
    }

    // Add ethernet ports
    const ethernetHandler = this.handlers.get('ethernetports');
    if (ethernetHandler) {
      const ethernetItems = ethernetHandler.getArchitectureItems(data, hostcfgId, hwType);
      components.push(...ethernetItems);
    }

    // // Add events
    // const eventHandler = this.handlers.get('events');
    // if (eventHandler) {
    //   const eventItems = eventHandler.getArchitectureItems(data, hostcfgId, hwType);
    //   components.push(...eventItems);
    // }

    // // Add RAS tickets
    // const rasTicketHandler = this.handlers.get('ras_tickets');
    // if (rasTicketHandler) {
    //   const rasTicketItems = rasTicketHandler.getArchitectureItems(data, hostcfgId, hwType);
    //   components.push(...rasTicketItems);
    // }

    // Add ports (SCSI, FC, SAS) - handler processes all port types internally
    const portHandler = this.handlers.get('fcports'); // Using fcports as primary registration
    if (portHandler && portHandler.validateData(data)) {
      const portItems = portHandler.getArchitectureItems(data, hostcfgId, hwType);
      components.push(...portItems);
    }

    return components;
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
    const handler = this.handlers.get(componentType);
    if (!handler) {
      return [];
    }

    return handler.getArchitectureItems(data, hostcfgId, hwType);
  }

  /**
   * Get frame-dependent components
   */
  public getFrameDependentComponents(): readonly TapeComponentType[] {
    return ['drives', 'data_cartridges', 'cleaning_cartridges', 'diagnostic_cartridges'];
  }

  /**
   * Create root device node (hostcfg_id without parent)
   */
  private createRootDeviceNode(data: TapeLibraryData, hostcfgId: string, hwType: string): TapeArchitectureItem {
    // Use hostalias from config or fallback to serial number
    const label = this.config?.hostalias || `QuantumScalar${data.library.serialNumber || 'Unknown'}`;

    return this.createArchitectureItem(
      hostcfgId,
      hwType,
      hostcfgId,
      label,
      [],
      'device'
    );
  }

  /**
   * Create root library node (child of device)
   */
  private createRootLibraryNode(data: TapeLibraryData, hostcfgId: string, hwType: string): TapeArchitectureItem {
    const serialNumber = data.library.serialNumber || 'Unknown';
    const model = data.library.model || 'Scalar i6';
    const label = `Scalar i6 (${serialNumber})`;

    return this.createArchitectureItem(
      hostcfgId,
      hwType,
      `library_${hostcfgId}_id`,
      label,
      [hostcfgId], // Device as parent
      'library'
    );
  }

  /**
   * Create architecture item
   */
  private createArchitectureItem(
    hostcfgId: string,
    hwType: string,
    itemId: string,
    label: string,
    parents: string[],
    subsystem: string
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
   * Extract hostcfg_id from data
   */
  private extractHostcfgIdFromData(data: TapeLibraryData): string {
    return this.config.hostcfg_id;
  }

  /**
   * Get all supported component types
   */
  public getSupportedComponents(): TapeComponentType[] {
    return Array.from(this.handlers.keys());
  }

  /**
   * Centralized parent hierarchy management - new functional area structure
   * Returns correct parent chain for any component type
   */
  public getComponentParents(
    componentType: TapeComponentType | string,
    hostcfgId: string,
    location?: any,
    additionalParams?: any
  ): string[] {
    const baseParents = [hostcfgId, `library_${hostcfgId}_id`];

    switch (componentType) {
      // Root components
      // case 'library':
      //   return baseParents; // Library has only hostcfg_id as parent

      // Functional area containers (direct children of library)
      case 'logicallibraries':
        return [...baseParents];
      case 'drives':
        return [...baseParents];
      case 'robotic_accessors':
        return [...baseParents];
      case 'blades':
        return [...baseParents];
      case 'magazines':
        return [...baseParents];
      case 'towers':
        return [...baseParents];
      case 'ie_stations':
        return [...baseParents];
      case 'events':
        return [...baseParents];
      case 'cartridges':
        return [...baseParents];
      case 'physical_library':
        return [...baseParents];
      // Port containers (direct children of library)
      case 'fcports':
        return [...baseParents];
      case 'sasports':
        return [...baseParents];
      case 'scsiports':
        return [...baseParents];

      // Cartridge tabs (under cartridges functional area)
      case 'data_cartridges':
      case 'cleaning_cartridges':
      case 'diagnostic_cartridges':
      case 'unassigned_cartridges':
        return [...baseParents, `cartridges_${hostcfgId}_id`];

      // Individual components - now use functional areas as parents
      case 'drive':
        return [...baseParents, `drives_${hostcfgId}_id`, `logical_libraries_${hostcfgId}_id`];

      case 'blade':
        return [...baseParents, `io_blades_${hostcfgId}_id`];

      case 'robot':
        return [...baseParents, `robots_${hostcfgId}_id`];

      case 'logicallibrary':
        return [...baseParents, `logical_libraries_${hostcfgId}_id`];

      case 'magazine':
        return [...baseParents, `magazines_${hostcfgId}_id`];

      case 'tower':
        return [...baseParents, `towers_${hostcfgId}_id`];

      case 'ie_station':
        return [...baseParents, `ie_stations_${hostcfgId}_id`];

      case 'event':
      case 'ras_ticket':
        return [...baseParents, `events_ras_${hostcfgId}_id`];

      // Cartridge items under cartridge tabs
      case 'data_cartridge':
        return [...baseParents, `cartridges_${hostcfgId}_id`, `data_cartridges_${hostcfgId}_id`];

      case 'cleaning_cartridge':
        return [...baseParents, `cartridges_${hostcfgId}_id`, `cleaning_cartridges_${hostcfgId}_id`];

      case 'diagnostic_cartridge':
        return [...baseParents, `cartridges_${hostcfgId}_id`, `diagnostic_cartridges_${hostcfgId}_id`];

      // Ethernet ports belong under I/O Blades
      case 'ethernetport':
        return [...baseParents, `io_blades_${hostcfgId}_id`];

      // Individual port types - belong under their respective port containers
      case 'fcport':
        return [...baseParents, `fcports_${hostcfgId}_id`];
      case 'sasport':
        return [...baseParents, `sasports_${hostcfgId}_id`];
      case 'scsiport':
        return [...baseParents, `scsiports_${hostcfgId}_id`];
      case 'port':
        // Generic port - determine type from additionalParams if available
        if (additionalParams?.type) {
          switch (additionalParams.type) {
            case 1: return [...baseParents, `scsiports_${hostcfgId}_id`];
            case 2: return [...baseParents, `fcports_${hostcfgId}_id`];
            case 3: return [...baseParents, `sasports_${hostcfgId}_id`];
            default: return [...baseParents, `fcports_${hostcfgId}_id`]; // Default fallback
          }
        }
        return [...baseParents, `fcports_${hostcfgId}_id`]; // Default fallback

      default:
        // Fallback to basic library structure
        return [...baseParents];
    }
  }



  /**
   * Convenience method for getting container parent hierarchy
   */
  public getContainerParents(containerType: TapeComponentType, hostcfgId: string): string[] {
    return this.getComponentParents(containerType, hostcfgId);
  }

  /**
   * Validate architecture data
   */
  public validateArchitecture(architecture: TapeArchitecture): boolean {
    if (!Array.isArray(architecture)) {
      return false;
    }

    // Check for required root node
    const rootNode = architecture.find(item => item.parents.length === 0);
    if (!rootNode) {
      return false;
    }

    // Check for valid parent references
    const itemIds = new Set(architecture.map(item => item.item_id));
    for (const item of architecture) {
      for (const parentId of item.parents) {
        if (!itemIds.has(parentId)) {
          return false;
        }
      }
    }

    return true;
  }
}