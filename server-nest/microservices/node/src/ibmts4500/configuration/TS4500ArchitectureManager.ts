/**
 * Architecture Manager for IBM TS4500 Tape Library
 * Manages architecture building for all TS4500 components
 */

import {
  BaseArchitectureBuilder,
  TapeLibraryData,
  TapeLibraryConfig,
  TapeArchitectureItem,
  TapeComponentType
} from '../../tape-core';
import { TapeArchitecture } from '../../tape-core/models/TapeModels';

// Import component handlers for architecture building
import { TS4500DeviceHandler } from './handlers/TS4500DeviceHandler';
import { TS4500FrameHandler } from './handlers/TS4500FrameHandler';
import { TS4500EthernetPortHandler } from './handlers/TS4500EthernetPortHandler';
import { TS4500PowerSupplyHandler } from './handlers/TS4500PowerSupplyHandler';
import { TS4500DriveHandler } from './handlers/TS4500DriveHandler';
import { TS4500DataCartridgeHandler } from './handlers/TS4500DataCartridgeHandler';
import { TS4500CleaningCartridgeHandler } from './handlers/TS4500CleaningCartridgeHandler';
import { TS4500DiagnosticCartridgeHandler } from './handlers/TS4500DiagnosticCartridgeHandler';
import { TS4500LogicalLibraryHandler } from './handlers/TS4500LogicalLibraryHandler';
import { TS4500AccessorHandler } from './handlers/TS4500AccessorHandler';
import { TS4500EventHandler } from './handlers/TS4500EventHandler';
import { TS4500IOStationHandler } from './handlers/TS4500IOStationHandler';
import { TS4500FCPortHandler } from './handlers/TS4500FCPortHandler';
import { TS4500SASPortHandler } from './handlers/TS4500SASPortHandler';
import { TS4500SlotHandler } from './handlers/TS4500SlotHandler';

/**
 * TS4500-specific architecture manager
 */
export class TS4500ArchitectureManager extends BaseArchitectureBuilder {

  constructor(config: TapeLibraryConfig, additionalData?: any, lifetimeMetrics?: any) {
    super(config);
    this.additionalData = additionalData || {};
    this.lifetimeMetrics = lifetimeMetrics || {};
    this.initializeHandlers();
  }

  /**
   * Initialize all TS4500 component handlers for architecture building
   */
  protected initializeHandlers(): void {
    // Register all component handlers
    this.registerHandler(new TS4500DeviceHandler(this.additionalData, this.lifetimeMetrics));
    this.registerHandler(new TS4500FrameHandler(this.additionalData));
    this.registerHandler(new TS4500EthernetPortHandler(this.additionalData));
    this.registerHandler(new TS4500PowerSupplyHandler(this.additionalData));
    this.registerHandler(new TS4500DriveHandler(this.additionalData));
    //this.registerHandler(new TS4500DataCartridgeHandler());
    //this.registerHandler(new TS4500CleaningCartridgeHandler());
    //this.registerHandler(new TS4500DiagnosticCartridgeHandler());
    this.registerHandler(new TS4500LogicalLibraryHandler(this.additionalData));
    this.registerHandler(new TS4500AccessorHandler(this.additionalData));
    this.registerHandler(new TS4500EventHandler(this.additionalData));
    this.registerHandler(new TS4500IOStationHandler(this.additionalData));
    this.registerHandler(new TS4500FCPortHandler(this.additionalData));
    this.registerHandler(new TS4500SASPortHandler(this.additionalData));
    this.registerHandler(new TS4500SlotHandler(this.additionalData));
  }

  /**
   * Build complete TS4500 architecture using handlers instead of own logic
   * Simplified orchestrator that delegates to component handlers
   */
  public buildArchitecture(data: TapeLibraryData): TapeArchitecture {
    const items: TapeArchitectureItem[] = [];
    const hostcfgId = this.config.hostcfg_id;
    const hwType = this.config.libraryType;

    // Add root hostcfg_id item that other components can reference as parent
    items.push({
      hostcfg_id: hostcfgId,
      hw_type: hwType,
      item_id: hostcfgId,
      label: this.config.hostalias,
      parents: [],
      subsystem: 'device'
    });

    // Add component group subsystems (frames, drives, etc.)
    this.addComponentGroupSubsystems(items, data, hostcfgId, hwType);

    // Let each handler create its architecture items (including main library item)
    for (const handler of this.componentHandlers.values()) {
      const handlerItems = handler.getArchitectureItems(data, hostcfgId, hwType);
      items.push(...handlerItems);
    }

    return items;
  }

  /**
   * Add component group subsystems (frames, drives, logicallibraries, etc.)
   * These are the group containers that organize individual components
   */
  private addComponentGroupSubsystems(items: TapeArchitectureItem[], data: TapeLibraryData, hostcfgId: string, hwType: string): void {
    // Get actual data from additionalData
    const cleaningCartridges = this.additionalData?.cleaningCartridges || [];
    const diagnosticCartridges = this.additionalData?.diagnosticCartridges || [];
    const dataCartridges = this.additionalData?.dataCartridges || [];

    //console.log('=== DEBUG: Available data ===');
    //console.log('Frames:', (this.additionalData?.frames?.length || 0));
    //console.log('Logical Libraries:', (this.additionalData?.logicalLibraries?.length || 0));
    //console.log('Drives:', (data.drives?.length || 0));
    //console.log('Accessors:', (this.additionalData?.accessors?.length || 0));
    //console.log('Cleaning Cartridges:', cleaningCartridges.length);
    //console.log('Diagnostic Cartridges:', diagnosticCartridges.length);
    //console.log('Data Cartridges:', dataCartridges.length);
    //console.log('Ethernet Ports:', (this.additionalData?.ethernetPorts?.length || 0));
    //console.log('Power Supplies:', (this.additionalData?.powerSupplies?.length || 0));
    //console.log('FC Ports:', (this.additionalData?.fcPorts?.length || 0));
    //    console.log('SAS Ports:', (this.additionalData?.sasPorts?.length || 0));
    //console.log('I/O Stations:', (this.additionalData?.ioStations?.length || 0));
    //console.log('Slots:', (this.additionalData?.slots?.length || 0));
    //console.log('Events:', (data.events?.length || 0));

    // Define component groups to create (always create for consistency with configuration)
    const componentGroups = [
      { type: 'library', label: 'Library' }, // Always create library group
      { type: 'frames', label: 'Frames' },
      { type: 'logicallibraries', label: 'Logical Libraries' },
      { type: 'drives', label: 'Drives' },
      { type: 'robotic_accessors', label: 'Robotic Accessors' },
      { type: 'cleaning_cartridges', label: 'Cleaning Cartridges' },
      { type: 'diagnostic_cartridges', label: 'Diagnostic Cartridges' },
      { type: 'data_cartridges', label: 'Data Cartridges' },
      { type: 'data_cartridges_unassigned', label: 'Unassigned Data Cartridges' },
      { type: 'ethernetports', label: 'Ethernet Ports' },
      { type: 'powersupplies', label: 'Power Supplies' },
      { type: 'fcports', label: 'FC Ports' },
      { type: 'sasports', label: 'SAS Ports' },
      { type: 'iostations', label: 'I/O Stations' },
      { type: 'slots', label: 'Slots' },
      { type: 'events', label: 'Events' }
    ];

    //console.log('=== DEBUG: Groups to create ===');
    componentGroups.forEach(group => {
      //console.log(`${group.type}: ALWAYS`);
    });

    // Add ALL group subsystems for consistency with configuration (even if empty)
    componentGroups.forEach(group => {
      const groupId = `${group.type}_${hostcfgId}_id`;
      //console.log(`Creating group: ${group.type} with ID: ${groupId}`);
      items.push({
        hostcfg_id: hostcfgId,
        hw_type: hwType,
        item_id: groupId,
        label: group.label,
        parents: [hostcfgId],
        subsystem: group.type
      });
    });

    //  console.log(`=== DEBUG: Total groups created: ${componentGroups.length} ===`);
  }



  /**
   * Get TS4500-specific component labels
   */
  protected getComponentLabel(componentType: TapeComponentType): string {
    const ts4500Labels: Partial<Record<TapeComponentType, string>> = {
      'library': 'TS4500 Library',
      'frames': 'Frames',
      'drives': 'Drives',
      'logicallibrary': 'Logical Library',
      'logicallibraries': 'Logical Libraries',
      'robotic_accessors': 'Robotic Accessors',
      'cleaning_cartridges': 'Cleaning Cartridges',
      'diagnostic_cartridges': 'Diagnostic Cartridges',
      'data_cartridges': 'Data Cartridges',
      'data_cartridges_unassigned': 'Unassigned Data Cartridges',
      'events': 'Events',
      'ethernetports': 'Ethernet Ports',
      'powersupplies': 'Power Supplies',
      'fcports': 'FC Ports',
      'sasports': 'SAS Ports',
      'iostations': 'I/O Stations',
      'slots': 'Slots'
    };

    return ts4500Labels[componentType] || super.getComponentLabel(componentType);
  }
}