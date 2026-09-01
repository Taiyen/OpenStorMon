/**
 * Performance Manager for IBM TS4500 Tape Library
 * Manages performance metrics generation for all TS4500 components
 */

import {
  BasePerformanceManager,
  BaseManager,
  TapeLibraryData,
  TapeLibraryConfig,
  TapeComponentType,
  TapeComponentHandler
} from '../../tape-core';

// Import component handlers
import { TS4500DeviceHandler } from './handlers/TS4500DeviceHandler';
import { TS4500DriveHandler } from './handlers/TS4500DriveHandler';
import { TS4500DataCartridgeHandler } from './handlers/TS4500DataCartridgeHandler';
import { TS4500CleaningCartridgeHandler } from './handlers/TS4500CleaningCartridgeHandler';
import { TS4500DiagnosticCartridgeHandler } from './handlers/TS4500DiagnosticCartridgeHandler';
import { TS4500LogicalLibraryHandler } from './handlers/TS4500LogicalLibraryHandler';
import { TS4500AccessorHandler } from './handlers/TS4500AccessorHandler';
import { TS4500FrameHandler } from './handlers/TS4500FrameHandler';

export class TS4500PerformanceManager extends BasePerformanceManager {

  constructor(config: TapeLibraryConfig, additionalData?: any, lifetimeMetrics?: any) {
    super(config);
    this.additionalData = additionalData || {};
    this.lifetimeMetrics = lifetimeMetrics || {};
  }


  /**
   * Initialize all TS4500 component handlers
   */
  protected initializeHandlers(): void {
    // Register handlers that support performance generation
    this.registerHandler(new TS4500DeviceHandler(this.additionalData, this.lifetimeMetrics));
    this.registerHandler(new TS4500DriveHandler(this.additionalData));
    //this.registerHandler(new TS4500DataCartridgeHandler(this.additionalData, this.lifetimeMetrics));
    //this.registerHandler(new TS4500CleaningCartridgeHandler(this.additionalData));
    //this.registerHandler(new TS4500DiagnosticCartridgeHandler(this.additionalData, this.lifetimeMetrics));
    this.registerHandler(new TS4500LogicalLibraryHandler(this.additionalData, this.lifetimeMetrics));
    //this.registerHandler(new TS4500AccessorHandler(this.additionalData));
    //this.registerHandler(new TS4500FrameHandler(this.additionalData));
  }

  /**
   * Initialize the result structure for TS4500
   */
  protected initializeResultStructure(): Record<string, any> {
    return {
      ibmts4500: {}
    };
  }

  /**
   * Get the main result key for TS4500
   */
  protected getResultKey(): string {
    return 'ibmts4500';
  }

  /**
   * Map component type to section name for TS4500
   */
  protected getSectionName(componentType: TapeComponentType): string {
    const mapping: Record<TapeComponentType, string> = {
      'library': 'device',
      'frames': 'frames',
      'drives': 'drive',
      'logicallibrary': 'logicallibrary',
      'logicallibraries': 'logicallibrary',
      'data_cartridges': 'cartridges_data',
      'cleaning_cartridges': 'cartridges_cleaning',
      'diagnostic_cartridges': 'cartridges_diagnostic',
      'robotic_accessors': 'accessors',
      'ports': 'ports',
      'ethernetports': 'ethernetports',
      'powersupplies': 'powersupplies',
      'fcports': 'fcports',
      'sasports': 'sasports',
      'scsiports': 'scsiports',
      'iostations': 'iostations',
      'slots': 'slots',
      'blades': 'blades',
      'towers': 'towers',
      'magazines': 'magazines',
      'partitions': 'partitions',
      'events': 'events',
      'data_cartridges_unassigned': 'cartridges_unassigned',
      'unassigned_cartridges': 'cartridges_unassigned',
      'ie_stations': 'ie_stations',
      'ras_tickets': 'ras_tickets'
    };

    return mapping[componentType] || componentType;
  }
}