/**
 * QuantumScalar Configuration Manager
 * Manages the generation of configuration data for QuantumScalar tape libraries
 * Based on TS4500ConfigurationManager pattern for consistency
 */

import {
  TapeLibraryData,
  TapeComponentType,
  TapeConfigurationManager,
  TapeLibraryConfig
} from '../../tape-core';
import { QuantumScalarDeviceHandler } from './handlers/QuantumScalarDeviceHandler';
import { QuantumScalarDriveHandler } from './handlers/QuantumScalarDriveHandler';
import { QuantumScalarDataCartridgeHandler } from './handlers/QuantumScalarDataCartridgeHandler';
import { QuantumScalarRobotHandler } from './handlers/QuantumScalarRobotHandler';
import { QuantumScalarEventHandler } from './handlers/QuantumScalarEventHandler';
import { QuantumScalarEthernetPortHandler } from './handlers/QuantumScalarEthernetPortHandler';
import { QuantumScalarBladeHandler } from './handlers/QuantumScalarBladeHandler';
import { QuantumScalarTowerHandler } from './handlers/QuantumScalarTowerHandler';
import { QuantumScalarCleaningCartridgeHandler } from './handlers/QuantumScalarCleaningCartridgeHandler';
import { QuantumScalarDiagnosticCartridgeHandler } from './handlers/QuantumScalarDiagnosticCartridgeHandler';
import { QuantumScalarUnassignedCartridgeHandler } from './handlers/QuantumScalarUnassignedCartridgeHandler';
import { QuantumScalarMagazineHandler } from './handlers/QuantumScalarMagazineHandler';
import { QuantumScalarPartitionHandler } from './handlers/QuantumScalarPartitionHandler';
import { QuantumScalarIEStationHandler } from './handlers/QuantumScalarIEStationHandler';
import { QuantumScalarRasTicketHandler } from './handlers/QuantumScalarRasTicketHandler';
import { QuantumScalarPortHandler } from './handlers/QuantumScalarPortHandler';
import { QuantumScalarPhysicalLibraryHandler } from './handlers/QuantumScalarPhysicalLibraryHandler';
import { QuantumScalarSystemHandler } from './handlers/QuantumScalarSystemHandler';

/**
 * QuantumScalar Configuration Manager
 * Generates configuration data for all QuantumScalar components
 */
export class QuantumScalarConfigurationManager implements TapeConfigurationManager {
  private handlers: Map<TapeComponentType, any> = new Map();
  private additionalData: any = {};
  private config: TapeLibraryConfig;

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

    // Data cartridge handler
    const dataCartridgeHandler = new QuantumScalarDataCartridgeHandler(this.additionalData);
    this.handlers.set('data_cartridges', dataCartridgeHandler);

    // Robot/accessor handler
    const robotHandler = new QuantumScalarRobotHandler(this.additionalData);
    this.handlers.set('robotic_accessors', robotHandler);

    // Event handler
    const eventHandler = new QuantumScalarEventHandler(this.additionalData);
    this.handlers.set('events', eventHandler);

    // Ethernet port handler
    const ethernetPortHandler = new QuantumScalarEthernetPortHandler(this.additionalData);
    this.handlers.set('ethernetports', ethernetPortHandler);

    // Blade handler
    const bladeHandler = new QuantumScalarBladeHandler(this.additionalData);
    this.handlers.set('blades', bladeHandler);

    // Tower handler
    const towerHandler = new QuantumScalarTowerHandler(this.additionalData);
    this.handlers.set('towers', towerHandler);

    // Cleaning cartridge handler
    const cleaningCartridgeHandler = new QuantumScalarCleaningCartridgeHandler(this.additionalData);
    this.handlers.set('cleaning_cartridges', cleaningCartridgeHandler);

    // Diagnostic cartridge handler
    const diagnosticCartridgeHandler = new QuantumScalarDiagnosticCartridgeHandler(this.additionalData);
    this.handlers.set('diagnostic_cartridges', diagnosticCartridgeHandler);

    // Unassigned cartridge handler
    const unassignedCartridgeHandler = new QuantumScalarUnassignedCartridgeHandler(this.additionalData);
    this.handlers.set('unassigned_cartridges', unassignedCartridgeHandler);

    // Magazine handler (i3/i6/i6H models only)
    const magazineHandler = new QuantumScalarMagazineHandler(this.additionalData);
    this.handlers.set('magazines', magazineHandler);

    // Partition handler
    const partitionHandler = new QuantumScalarPartitionHandler(this.additionalData);
    this.handlers.set('partitions', partitionHandler);

    // IE Station handler (i6000 models only)
    const ieStationHandler = new QuantumScalarIEStationHandler(this.additionalData);
    this.handlers.set('ie_stations', ieStationHandler);

    // // RAS Ticket handler
    // const rasTicketHandler = new QuantumScalarRasTicketHandler(this.additionalData);
    // this.handlers.set('ras_tickets', rasTicketHandler);

    // Port handler (SCSI, Fibre Channel, SAS) - registered under multiple types
    const portHandler = new QuantumScalarPortHandler(this.additionalData);
    this.handlers.set('fcports', portHandler);    // Fibre Channel ports
    this.handlers.set('sasports', portHandler);   // SAS and SCSI ports (same handler, different registration)

    // Physical Library handler
    const physicalLibraryHandler = new QuantumScalarPhysicalLibraryHandler(this.additionalData);
    // Note: Physical library uses 'library' type which is already registered by deviceHandler
    // We'll handle this separately in generateConfiguration method

    // System handler (licenses, datetime, enum)
    const systemHandler = new QuantumScalarSystemHandler(this.additionalData);
    // Note: System also uses 'library' type, handled separately in generateConfiguration method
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
  }

  /**
   * Generate configuration for all components
   */
  public generateConfiguration(data: TapeLibraryData): Record<string, any> {
    //const timestamp = new Date().toISOString();
    const timestamp = Math.floor(Date.now() / 1000);
    const hostcfgId = this.extractHostcfgId(data);

    const configuration: Record<string, any> = {};

    // Generate configuration for each component type
    for (const [componentType, handler] of this.handlers) {
      if (handler.validateData && handler.validateData(data)) {

        const componentConfig = handler.processComponent(data, hostcfgId, timestamp);
        Object.assign(configuration, componentConfig);
      }
    }

    // Add overall library configuration summary
    //configuration[`${hostcfgId}_summary`] = this.generateLibrarySummary(data, hostcfgId, timestamp);

    return configuration;
  }

  /**
   * Generate configuration for specific component type
   */
  public generateComponentConfiguration(
    type: TapeComponentType,
    data: TapeLibraryData,
    timestamp: number
  ): Record<string, any> {
    const handler = this.handlers.get(type);
    if (!handler || !handler.validateData || !handler.validateData(data)) {
      return {};
    }

    const hostcfgId = this.extractHostcfgId(data);
    return handler.processComponent(data, hostcfgId, timestamp);
  }

  /**
   * Get supported component types
   */
  public getSupportedComponents(): readonly TapeComponentType[] {
    return Array.from(this.handlers.keys());
  }


  /**
   * Extract hostcfg_id from data
   */
  private extractHostcfgId(data: TapeLibraryData): string {
    // Prefer hostcfg_id from task configuration; fallback kept for safety
    return this.config?.hostcfg_id || 'quantumscalar_default';
  }
}