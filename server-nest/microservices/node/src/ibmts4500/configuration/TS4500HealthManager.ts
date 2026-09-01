/**
 * Health Manager for IBM TS4500 Tape Library
 * Manages health status generation for all TS4500 components
 */

import { TapeLibraryData, TapeLibraryConfig, EventInfo } from '../../tape-core';
import { HealthStatusItem } from '../../tape-core/base/ComponentHandler';

// Import existing handlers
import { TS4500DeviceHandler } from './handlers/TS4500DeviceHandler';
import { TS4500DriveHandler } from './handlers/TS4500DriveHandler';
import { TS4500AccessorHandler } from './handlers/TS4500AccessorHandler';
import { TS4500FCPortHandler } from './handlers/TS4500FCPortHandler';
import { TS4500SASPortHandler } from './handlers/TS4500SASPortHandler';
import { TS4500IOStationHandler } from './handlers/TS4500IOStationHandler';
import { TS4500PowerSupplyHandler } from './handlers/TS4500PowerSupplyHandler';

/**
 * TS4500-specific health manager
 */
export class TS4500HealthManager {
  private config: TapeLibraryConfig;
  private additionalData: any = {};
  //private logger: any;

  // Component handlers that can generate health status
  private deviceHandler: TS4500DeviceHandler;
  private driveHandler: TS4500DriveHandler;
  private accessorHandler: TS4500AccessorHandler;
  private fcPortHandler: TS4500FCPortHandler;
  private sasPortHandler: TS4500SASPortHandler;
  private ioStationHandler: TS4500IOStationHandler;
  private powerSupplyHandler: TS4500PowerSupplyHandler;

  constructor(config: TapeLibraryConfig, additionalData?: any) {
    this.config = config;
    this.additionalData = additionalData || {};
    //this.logger = (config as any).logger || console;

    this.initializeHandlers();
  }

  /**
   * Initialize all TS4500 component handlers
   */
  private initializeHandlers(): void {
    this.deviceHandler = new TS4500DeviceHandler(this.additionalData);
    this.driveHandler = new TS4500DriveHandler(this.additionalData);
    this.accessorHandler = new TS4500AccessorHandler(this.additionalData);
    this.fcPortHandler = new TS4500FCPortHandler(this.additionalData);
    this.sasPortHandler = new TS4500SASPortHandler(this.additionalData);
    this.ioStationHandler = new TS4500IOStationHandler(this.additionalData);
    this.powerSupplyHandler = new TS4500PowerSupplyHandler(this.additionalData);
  }

  /**
 * Set additional data and update all handlers
 */
  public setAdditionalData(additionalData: any): void {
    this.additionalData = additionalData;

    // Update all handlers with new data
    this.deviceHandler.setAdditionalData(additionalData);
    this.driveHandler.setAdditionalData(additionalData);
    this.accessorHandler.setAdditionalData(additionalData);
    this.fcPortHandler.setAdditionalData(additionalData);
    this.sasPortHandler.setAdditionalData(additionalData);
    this.ioStationHandler.setAdditionalData(additionalData);
    this.powerSupplyHandler.setAdditionalData(additionalData);
  }

  /**
   * Generate enhanced health status with detailed customer-focused analyses
   */
  public generateHealthStatus(data: TapeLibraryData): any {
    const timestamp = Date.now() / 1000;//new Date().toISOString();
    const hostcfgId = this.config.hostcfg_id;

    //this.logger.debug(`=== GENERATING TS4500 HEALTH STATUS USING MANAGER ===`, 1);

    // Get recent critical events (last 15 minutes)
    const recentCriticalEvents = this.getRecentCriticalEvents(data.events, 15);

    // Generate component health statuses using handlers
    const libraryHealth = this.deviceHandler.generateHealthStatus(data, hostcfgId);
    const drivesHealth = this.driveHandler.generateHealthStatus(data, hostcfgId);
    const accessorsHealth = this.accessorHandler.validateData(data) ?
      this.accessorHandler.generateHealthStatus(data, hostcfgId) : [];
    const fcPortsHealth = this.fcPortHandler.validateData(data) ?
      this.fcPortHandler.generateHealthStatus(data, hostcfgId) : [];
    const sasPortsHealth = this.sasPortHandler.validateData(data) ?
      this.sasPortHandler.generateHealthStatus(data, hostcfgId) : [];
    const ioStationsHealth = this.ioStationHandler.validateData(data) ?
      this.ioStationHandler.generateHealthStatus(data, hostcfgId) : [];
    const powerSuppliesHealth = this.powerSupplyHandler.validateData(data) ?
      this.powerSupplyHandler.generateHealthStatus(data, hostcfgId) : [];

    // Collect all component statuses for overall health determination
    // const allStatuses = [
    //   ...libraryHealth.map(h => h.status),
    //   ...drivesHealth.map(h => h.status),
    //   ...accessorsHealth.map(h => h.status),
    //   ...fcPortsHealth.map(h => h.status),
    //   ...sasPortsHealth.map(h => h.status),
    //   ...ioStationsHealth.map(h => h.status),
    //   ...powerSuppliesHealth.map(h => h.status)
    // ];

    // Determine overall status
    //const overallStatus = this.determineOverallHealthStatus(allStatuses, recentCriticalEvents.length > 0);

    const overallStatus = this.determineOverallHealthStatus(libraryHealth.map(h => h.status), recentCriticalEvents.length > 0);

    // Create table format - combine all health items
    const tableData = [{
      library: {
        label: 'Library',
        data: libraryHealth
      },
      accessors: {
        label: 'Accessors',
        data: accessorsHealth
      },
      drives: {
        label: 'Drives',
        data: drivesHealth
      },
      sasPorts: {
        label: 'SAS Ports',
        data: sasPortsHealth
      },
      fcPorts: {
        label: 'FC Ports',
        data: fcPortsHealth
      },
      ioStations: {
        label: 'IO Stations',
        data: ioStationsHealth
      },
      powerSupplies: {
        label: 'Power Supplies',
        data: powerSuppliesHealth
      }
    }];

    // Create overview structure
    const overview = this.createHealthOverview(
      libraryHealth,
      accessorsHealth,
      drivesHealth,
      fcPortsHealth,
      sasPortsHealth,
      ioStationsHealth,
      powerSuppliesHealth
    );

    // Create the main structure matching TS4300
    const healthStatusData = {
      [hostcfgId]: {
        health_status_data: {
          overview,
          tableData,
          timestamp,
          overallStatus,
          recentCriticalEvents: recentCriticalEvents.length
        }
      }
    };

   // this.logger.debug(`=== TS4500 HEALTH STATUS GENERATED USING MANAGER ===`, 1);
    //this.logger.debug(`Health components: Library, Drives(${drivesHealth.length}), Accessors(${accessorsHealth.length}), FC Ports(${fcPortsHealth.length}), SAS Ports(${sasPortsHealth.length}), IO Stations(${ioStationsHealth.length}), Power Supplies(${powerSuppliesHealth.length})`, 1);

    return {
      // Expected by TapeFetchTask.saveStatus() - flattened array
      statuses: [
        ...libraryHealth,
        ...accessorsHealth,
        ...drivesHealth,
        ...fcPortsHealth,
        ...sasPortsHealth,
        ...ioStationsHealth,
        ...powerSuppliesHealth
      ],

      // Expected by TapeFetchTask.saveConfJSON() with FileType.HS
      data: healthStatusData
    };
  }

  /**
   * Create health overview structure
   */
  private createHealthOverview(
    libraryHealth: HealthStatusItem[],
    accessorsHealth: HealthStatusItem[],
    drivesHealth: HealthStatusItem[],
    fcPortsHealth: HealthStatusItem[],
    sasPortsHealth: HealthStatusItem[],
    ioStationsHealth: HealthStatusItem[],
    powerSuppliesHealth: HealthStatusItem[]
  ): any {
    const overview: any = {};

    // Library - with safety check for undefined elements
    if (libraryHealth.length > 0 && libraryHealth[0]) {
      overview["Library"] = {
        name: libraryHealth[0].name || 'Unknown',
        status: libraryHealth[0].status || 'unknown'
      };
    }

    // Robotics Accessors - with safety check for undefined elements
    if (accessorsHealth.length === 1 && accessorsHealth[0]) {
      overview["Robotics Accessors"] = {
        name: accessorsHealth[0].name || 'Unknown',
        status: accessorsHealth[0].status || 'unknown'
      };
    } else if (accessorsHealth.length > 1) {
      overview["Robotics Accessors"] = accessorsHealth.map(accessor => ({
        name: accessor.name,
        status: accessor.status
      }));
    }

    // Drives
    if (drivesHealth.length > 0) {
      overview["Drives"] = drivesHealth.map(drive => ({
        name: drive.name,
        status: drive.status
      }));
    }

    // FC Ports
    if (fcPortsHealth.length > 0) {
      overview["FC Ports"] = fcPortsHealth.map(port => ({
        name: port.name,
        status: port.status
      }));
    } else {
      overview["FC Ports"] = [{
        name: "No FC Ports",
        status: "ok"
      }];
    }

    // SAS Ports
    if (sasPortsHealth.length > 0) {
      overview["SAS Ports"] = sasPortsHealth.map(port => ({
        name: port.name,
        status: port.status
      }));
    } else {
      overview["SAS Ports"] = [{
        name: "No SAS Ports",
        status: "ok"
      }];
    }

    // IO Stations
    if (ioStationsHealth.length > 0) {
      overview["IO Stations"] = ioStationsHealth.map(station => ({
        name: station.name,
        status: station.status
      }));
    } else {
      overview["IO Stations"] = [{
        name: "No IO Stations",
        status: "ok"
      }];
    }

    // Power Supplies
    if (powerSuppliesHealth.length > 0) {
      overview["Power Supplies"] = powerSuppliesHealth.map(supply => ({
        name: supply.name,
        status: supply.status
      }));
    } else {
      overview["Power Supplies"] = [{
        name: "No Power Supplies",
        status: "ok"
      }];
    }

    return overview;
  }

  /**
   * Get recent critical events (last N minutes)
   */
  private getRecentCriticalEvents(events: EventInfo[], minutesBack: number): EventInfo[] {
    if (!events || events.length === 0) return [];

    const cutoffTime = new Date(Date.now() - minutesBack * 60 * 1000);

    return events.filter(event => {
      const eventAny = event as any;
      if (!event.timestamp && !eventAny.time) return false;

      // Use 'time' field if available, otherwise fall back to 'timestamp'
      const eventTime = eventAny.time || event.timestamp;
      const eventDate = new Date(eventTime);

      return eventDate > cutoffTime && this.normalizeStatus(event.severity) === 'error';
    });
  }

  /**
   * Determine overall health status
   */
  private determineOverallHealthStatus(componentStatuses: string[], hasRecentCriticalEvents: boolean): string {
    // If there are recent critical events, the overall status is error
    if (hasRecentCriticalEvents) {
      return 'error';
    }

    // Check for any error status
    if (componentStatuses.some(status => status === 'error')) {
      return 'error';
    }

    // Check for any warning status
    if (componentStatuses.some(status => status === 'warning')) {
      return 'warning';
    }

    // Check for any unknown status
    if (componentStatuses.some(status => status === 'unknown')) {
      return 'unknown';
    }

    // All components are OK
    return 'ok';
  }

  /**
   * Normalize status to standard values
   */
  private normalizeStatus(status: string): string {
    // Normalize via tape-core first, then map to desired severity classes for TS4500 Health
    const { TapeUtils } = require('../../tape-core/utils/TapeUtils');
    const normalized = TapeUtils.normalizeStatus(status);
    if (normalized === 'error' || normalized === 'failed' || normalized === 'offline') return 'error';
    if (normalized === 'warning') return 'warning';
    if (normalized === 'ok' || normalized === 'ready' || normalized === 'online' || normalized === 'normal') return 'ok';
    return 'unknown';
  }
}