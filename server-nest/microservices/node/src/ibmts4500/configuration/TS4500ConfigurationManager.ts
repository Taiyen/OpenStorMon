/**
 * Configuration Manager for IBM TS4500 Tape Library
 * Manages configuration generation for all TS4500 components
 */

import {
  BaseConfigurationManager,
  BaseManager,
  TapeLibraryData,
  TapeLibraryConfig,
  TapeComponentType,
  TapeComponentHandler
} from '../../tape-core';

// Import component handlers
import { TS4500DeviceHandler } from './handlers/TS4500DeviceHandler';
import { TS4500Utils } from '../utils/TS4500Utils';
import { TS4500FrameHandler } from './handlers/TS4500FrameHandler';
import { TS4500EthernetPortHandler } from './handlers/TS4500EthernetPortHandler';
import { TS4500PowerSupplyHandler } from './handlers/TS4500PowerSupplyHandler';
import { TS4500DriveHandler } from './handlers/TS4500DriveHandler';
import { TS4500DataCartridgeHandler } from './handlers/TS4500DataCartridgeHandler';
import { TS4500CleaningCartridgeHandler } from './handlers/TS4500CleaningCartridgeHandler';
import { TS4500DiagnosticCartridgeHandler } from './handlers/TS4500DiagnosticCartridgeHandler';
import { TS4500UnassignedDataCartridgeHandler } from './handlers/TS4500UnassignedDataCartridgeHandler';
import { TS4500LogicalLibraryHandler } from './handlers/TS4500LogicalLibraryHandler';
import { TS4500AccessorHandler } from './handlers/TS4500AccessorHandler';
import { TS4500EventHandler } from './handlers/TS4500EventHandler';
import { TS4500IOStationHandler } from './handlers/TS4500IOStationHandler';
import { TS4500FCPortHandler } from './handlers/TS4500FCPortHandler';
import { TS4500SASPortHandler } from './handlers/TS4500SASPortHandler';
import { TS4500SlotHandler } from './handlers/TS4500SlotHandler';

/**
 * TS4500-specific configuration manager
 */
export class TS4500ConfigurationManager extends BaseConfigurationManager {

  constructor(config: TapeLibraryConfig, additionalData?: any, lifetimeMetrics?: any) {
    super(config);
    this.additionalData = additionalData || {};
    this.lifetimeMetrics = lifetimeMetrics || {};
  }

  /**
   * Initialize all TS4500 component handlers
   */
  protected initializeHandlers(): void {
    // Register all component handlers
    this.registerHandler(new TS4500DeviceHandler(this.additionalData, this.lifetimeMetrics));
    this.registerHandler(new TS4500FrameHandler(this.additionalData));
    this.registerHandler(new TS4500EthernetPortHandler(this.additionalData));
    this.registerHandler(new TS4500PowerSupplyHandler(this.additionalData));
    this.registerHandler(new TS4500DriveHandler(this.additionalData));

    // Register specialized cartridge handlers
    this.registerHandler(new TS4500DataCartridgeHandler(this.additionalData, this.lifetimeMetrics));
    this.registerHandler(new TS4500CleaningCartridgeHandler(this.additionalData));
    this.registerHandler(new TS4500DiagnosticCartridgeHandler(this.additionalData, this.lifetimeMetrics));
    this.registerHandler(new TS4500UnassignedDataCartridgeHandler(this.additionalData, this.lifetimeMetrics));

    this.registerHandler(new TS4500LogicalLibraryHandler(this.additionalData));
    this.registerHandler(new TS4500AccessorHandler(this.additionalData));
    this.registerHandler(new TS4500EventHandler(this.additionalData));
    this.registerHandler(new TS4500IOStationHandler(this.additionalData));
    this.registerHandler(new TS4500FCPortHandler(this.additionalData));
    this.registerHandler(new TS4500SASPortHandler(this.additionalData));
    this.registerHandler(new TS4500SlotHandler(this.additionalData));
  }

  /**
   * Generate library-level configuration - delegated to TS4500DeviceHandler
   */
    protected generateLibraryConfiguration(data: TapeLibraryData, timestamp: number): Record<string, any> {
    const deviceHandler = this.componentHandlers.get('library');
    if (deviceHandler && deviceHandler.validateData(data)) {
      return deviceHandler.processComponent(data, this.config.hostcfg_id, timestamp);
    }
    return {};
  }
}