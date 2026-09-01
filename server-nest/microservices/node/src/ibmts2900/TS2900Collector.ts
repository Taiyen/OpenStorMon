/**
 * IBM TS2900 Tape Library Collector
 * Collects data via SNMP protocol
 */

import * as snmp from 'net-snmp';
import { BaseCollector } from '../tape-core/base/BaseCollector';
import { ServiceLogger } from '../ts-modules/ServiceLogger';
import { ServiceClient } from '../ts-modules/ServiceClient';
import { SNMPClient } from '../ts-modules/SNMPClient';
import {
  TapeTaskInfo,
  TapeLibraryData,
  LibraryInfo,
  DriveInfo,
  EventInfo
} from '../tape-core/interfaces/TapeTypes';
import { TapeArchitecture } from '../tape-core/models/TapeModels';
import { TS2900ArchitectureBuilder } from './TS2900ArchitectureBuilder';
import { TS2900ConfigurationManager } from './TS2900ConfigurationManager';
import { TS2900PerformanceManager } from './TS2900PerformanceManager';
import { TS2900StatusMapper } from './TS2900StatusMapper';
import { TS2900OIDs } from './TS2900OIDs';

/**
 * TS2900 Collector implementation
 */
export class TS2900Collector extends BaseCollector {
  private snmpClient: SNMPClient;
  private architectureBuilder: TS2900ArchitectureBuilder;
  private configurationManager: TS2900ConfigurationManager;
  private performanceManager: TS2900PerformanceManager;
  private statusMapper: TS2900StatusMapper;

  constructor(taskInfo: TapeTaskInfo, serviceClient: ServiceClient, logger: ServiceLogger) {
    super(taskInfo, serviceClient, logger);

    // Initialize SNMP client (using SNMP fields from config)
    this.snmpClient = new SNMPClient(
      {
        host: this.config.snmpHost || this.config.host,
        port: this.config.snmpPort || 161,
        community: this.config.snmpCommunity || 'public',
        version: snmp.Version2c,
        timeout: this.config.timeout || 10000,
        retries: 3
      },
      this.logger
    );

    // Initialize managers
    this.architectureBuilder = new TS2900ArchitectureBuilder(this.config);
    this.configurationManager = new TS2900ConfigurationManager(this.config);
    this.performanceManager = new TS2900PerformanceManager(this.config);
    this.statusMapper = new TS2900StatusMapper();
  }

  /**
   * Build API URL (not used for SNMP, but required by base class)
   */
  protected buildApiUrl(): string {
    const host = this.config.snmpHost || this.config.host;
    const port = this.config.snmpPort || 161;
    return `snmp://${host}:${port}`;
  }

  /**
   * Test connection to SNMP device
   * Override BaseCollector's TCP test with UDP test for SNMP
   */
  async testConnection(): Promise<boolean> {
    try {
      const snmpHost = this.config.snmpHost || this.config.host;
      const snmpPort = this.config.snmpPort || 161;
      const udpResult = await this.serviceClient.connTestUDP(snmpHost, snmpPort);

      if (!udpResult || udpResult.statusCode !== 200) {
        this.logger.error(`UDP connection test failed to ${snmpHost}:${snmpPort}`);
        return false;
      }

      return true;
    } catch (error) {
      this.logger.error(`Connection test failed: ${error.message}`);
      return false;
    }
  }

  /**
   * Authenticate with the tape library (SNMP uses community string, no separate auth)
   */
  async authenticate(): Promise<void> {
    this.logger.info('Testing SNMP connection...');

    const isConnected = await this.snmpClient.testConnection();
    if (!isConnected) {
      throw new Error('SNMP connection test failed');
    }

    this.logger.info('SNMP connection successful');
  }

  /**
   * Collect all data from TS2900 via SNMP
   */
  async collectData(): Promise<TapeLibraryData> {
    this.logger.info('Starting TS2900 data collection via SNMP');

    try {
      // Collect library info
      const library = await this.collectLibraryInfo();

      // Collect drive info
      const drives = await this.collectDriveInfo();

      // Collect slot info (for media/cartridges)
      const media = await this.collectSlotInfo();

      // Events - TS2900 doesn't have event API via SNMP
      const events: EventInfo[] = [];

      const data: TapeLibraryData = {
        library,
        drives,
        media,
        events,
        collectionTimestamp: new Date().toISOString(),
        timestamp: Date.now()
      };

      this.logger.info(`Data collection completed: ${drives.length} drives, ${media.length} slots`);

      return data;
    } catch (error) {
      this.logger.error(`Data collection failed: ${error.message}`);
      throw error;
    }
  }

  /**
   * Collect library information
   */
  protected async collectLibraryInfo(): Promise<LibraryInfo> {
    this.logger.debug('Collecting library info...', 1);

    try {
      // Get device info using correct IBM 3572-TL OIDs
      const serialResult = await this.snmpClient.get(TS2900OIDs.DEVICE_SERIAL);
      const firmwareResult = await this.snmpClient.get(TS2900OIDs.DEVICE_FIRMWARE);
      const unitNameResult = await this.snmpClient.get(TS2900OIDs.DEVICE_UNIT_NAME);

      // Get detailed controller component statuses
      const controllerComponents = await this.collectControllerStatuses();

      // Get capacity info
      const totalSlotsResult = await this.snmpClient.get(TS2900OIDs.SLOT_MAX_USER_SLOTS);

      // TS2900 typically has 1 drive (drive 0)
      // We'll count actual drives from collectDriveInfo later
      const totalDrives = 1;

      // Get model from sysDescr
      let model = 'IBM 3572-TL';
      try {
        const sysDescrResult = await this.snmpClient.get(TS2900OIDs.SYSTEM_DESCRIPTION);
        this.logger.debug(`SysDescr: ${JSON.stringify(sysDescrResult)}`, 1);
        const sysDescr = this.snmpClient.parseBufferValue(sysDescrResult.value);
        if (sysDescr && sysDescr.includes('3572')) {
          model = sysDescr.split('\n')[0].substring(0, 50); // First line, max 50 chars
        }
      } catch (error) {
        this.logger.debug(`Could not get sysDescr: ${error.message}`, 2);
      }

      // Use CONTROLLER_STATE as primary library status (it's the overall device status)
      // contState: 1=unknown, 2=ok, 3=warning, 4=failed
      let libraryStatus = 'unknown';
      if (controllerComponents.controllerState !== undefined) {
        const statusMap: Record<number, string> = {
          1: 'unknown',
          2: 'ok',
          3: 'warning',
          4: 'error'  // failed -> error
        };
        libraryStatus = statusMap[controllerComponents.controllerState] || 'unknown';
        this.logger.debug(`Controller state: ${controllerComponents.controllerState} → ${libraryStatus}`, 2);
      } else {
        // Fallback: calculate from components if controllerState not available
        libraryStatus = this.calculateLibraryStatus(controllerComponents);
        this.logger.debug(`Library status calculated from components: ${libraryStatus}`, 2);
      }

      const library: LibraryInfo = {
        serialNumber: this.snmpClient.parseBufferValue(serialResult.value),
        model,
        firmwareVersion: this.snmpClient.parseBufferValue(firmwareResult.value),
        status: libraryStatus,
        totalSlots: this.snmpClient.parseIntValue(totalSlotsResult.value),
        totalDrives,
        usedSlots: 0, // Will be calculated from media
        lastUpdateTime: new Date().toISOString(),
        controllerComponents // Store for health status
      };

      this.logger.debug(`Library: ${library.model} (${library.serialNumber}), Status: ${libraryStatus}`, 1);
      this.logger.debug(`Library: ${JSON.stringify(library)}`, 1);

      return library;
    } catch (error) {
      this.logger.error(`Failed to collect library info: ${error.message}`);
      throw error;
    }
  }

  /**
   * Calculate library status from controller components
   * Uses the worst status from all components
   */
  private calculateLibraryStatus(components: any): string {
    const statuses: string[] = [];

    // Power status (1=unknown, 2=ok, 3=warning, 4=failed)
    if (components.powerStatus !== undefined) {
      const mapped = this.mapComponentStatus(components.powerStatus, 'status');
      statuses.push(mapped.status);
    }

    // Magazine state (1=unknown, 2=open, 3=close)
    if (components.magazineState !== undefined) {
      const mapped = this.mapComponentStatus(components.magazineState, 'state');
      statuses.push(mapped.status);
    }

    // Magazine status (1=unknown, 2=ok, 3=warning, 4=failed)
    if (components.magazineStatus !== undefined) {
      const mapped = this.mapComponentStatus(components.magazineStatus, 'status');
      statuses.push(mapped.status);
    }

    // IE state (1=unknown, 2=open, 3=close)
    if (components.ieState !== undefined) {
      const mapped = this.mapComponentStatus(components.ieState, 'state');
      statuses.push(mapped.status);
    }

    // Robot status (1=unknown, 2=ok, 3=warning, 4=failed)
    if (components.robotStatus !== undefined) {
      const mapped = this.mapComponentStatus(components.robotStatus, 'status');
      statuses.push(mapped.status);
    }

    // Controller state (1=unknown, 2=ok, 3=warning, 4=failed)
    if (components.controllerState !== undefined) {
      const mapped = this.mapComponentStatus(components.controllerState, 'status');
      statuses.push(mapped.status);
    }

    // Controller status (1=unknown, 2=online, 3=offline)
    if (components.controllerStatus !== undefined) {
      const statusMap: Record<number, string> = {
        1: 'unknown',
        2: 'ok',      // online
        3: 'offline'
      };
      const status = statusMap[components.controllerStatus] || 'unknown';
      statuses.push(status);
    }

    // Return worst status
    return this.determineOverallStatus(statuses);
  }

  /**
   * Collect controller component statuses
   * Includes power, magazine, IE, robot, and controller states
   */
  private async collectControllerStatuses(): Promise<any> {
    this.logger.debug('Collecting controller component statuses...', 2);

    const components: any = {};

    try {
      // Power status
      const powerStatusResult = await this.snmpClient.get(TS2900OIDs.CONTROLLER_POWER_STATUS);
      components.powerStatus = this.snmpClient.parseIntValue(powerStatusResult.value);
      this.logger.debug(`Power status: ${components.powerStatus}`, 2);
    } catch (error) {
      this.logger.debug(`Could not get power status: ${error.message}`, 3);
    }

    try {
      // Magazine state
      const magazineStateResult = await this.snmpClient.get(TS2900OIDs.CONTROLLER_MAGAZINE_STATE);
      components.magazineState = this.snmpClient.parseIntValue(magazineStateResult.value);
      this.logger.debug(`Magazine state: ${components.magazineState}`, 2);
    } catch (error) {
      this.logger.debug(`Could not get magazine state: ${error.message}`, 3);
    }

    try {
      // Magazine status
      const magazineStatusResult = await this.snmpClient.get(TS2900OIDs.CONTROLLER_MAGAZINE_STATUS);
      components.magazineStatus = this.snmpClient.parseIntValue(magazineStatusResult.value);
      this.logger.debug(`Magazine status: ${components.magazineStatus}`, 2);
    } catch (error) {
      this.logger.debug(`Could not get magazine status: ${error.message}`, 3);
    }

    try {
      // IE (Import/Export) state
      const ieStateResult = await this.snmpClient.get(TS2900OIDs.CONTROLLER_IE_STATE);
      components.ieState = this.snmpClient.parseIntValue(ieStateResult.value);
      this.logger.debug(`IE state: ${components.ieState}`, 2);
    } catch (error) {
      this.logger.debug(`Could not get IE state: ${error.message}`, 3);
    }

    try {
      // Robot status
      const robotStatusResult = await this.snmpClient.get(TS2900OIDs.CONTROLLER_ROBOT_STATUS);
      components.robotStatus = this.snmpClient.parseIntValue(robotStatusResult.value);
      this.logger.debug(`Robot status: ${components.robotStatus}`, 2);
    } catch (error) {
      this.logger.debug(`Could not get robot status: ${error.message}`, 3);
    }

    try {
      // Controller state
      const controllerStateResult = await this.snmpClient.get(TS2900OIDs.CONTROLLER_STATE);
      components.controllerState = this.snmpClient.parseIntValue(controllerStateResult.value);
      this.logger.debug(`Controller state: ${components.controllerState}`, 2);
    } catch (error) {
      this.logger.debug(`Could not get controller state: ${error.message}`, 3);
    }

    try {
      // Controller status
      const controllerStatusResult = await this.snmpClient.get(TS2900OIDs.CONTROLLER_STATUS);
      components.controllerStatus = this.snmpClient.parseIntValue(controllerStatusResult.value);
      this.logger.debug(`Controller status: ${components.controllerStatus}`, 2);
    } catch (error) {
      this.logger.debug(`Could not get controller status: ${error.message}`, 3);
    }

    return components;
  }

  /**
   * Collect drive information
   * IBM 3572-TL (TS2900) typically has 1 drive with index 0
   * Barcode is obtained from slot table where slot type = 4 (drive at slot 10)
   */
  private async collectDriveInfo(): Promise<DriveInfo[]> {
    this.logger.debug('Collecting drive info...', 1);

    try {
      const drives: DriveInfo[] = [];

      // IBM 3572-TL has 1 drive at index 0
      // Try to get drive 0 info
      const driveIndex = 0;

      try {
        // Get drive state and status
        const stateResult = await this.snmpClient.get(TS2900OIDs.getDriveStateOID(driveIndex));
        const statusResult = await this.snmpClient.get(TS2900OIDs.getDriveStatusOID(driveIndex));

        const driveState = this.snmpClient.parseIntValue(stateResult.value);
        const driveStatus = this.snmpClient.parseIntValue(statusResult.value);

        // Get barcode from slot table
        // Drive 0 is at slot index 10
        const driveSlotIndex = 10;
        let barcode: string | null = null;
        try {
          const barcodeResult = await this.snmpClient.get(TS2900OIDs.getSlotBarcodeOID(driveSlotIndex));
          barcode = this.snmpClient.parseBufferValue(barcodeResult.value);
          if (barcode && barcode.trim() === '') {
            barcode = null; // Empty string means no tape loaded
          }
        } catch (error) {
          this.logger.debug(`No barcode found for drive at slot ${driveSlotIndex}: ${error.message}`, 2);
        }

        // Use driveStatus for health monitoring (ok/warning/error)
        // driveState provides activity info (empty/reading/writing/etc)
        const drive: DriveInfo = {
          id: `drive_${driveIndex}`,
          serialNumber: `Drive-${driveIndex}`,
          model: 'LTO-8 Ultrium',
          status: this.mapDriveStatus(driveStatus),  // Use status, not state
          type: 'LTO',
          location: `Drive ${driveIndex}`,
          barcode: barcode,
          volser: barcode,
          elementAddress: driveSlotIndex,
          state: this.mapDriveState(driveState)  // Store state separately for info
        };

        drives.push(drive);
        this.logger.debug(`Drive ${driveIndex}: ${drive.model} - State: ${this.mapDriveState(driveState)}, Status: ${this.mapDriveStatus(driveStatus)}, Barcode: ${barcode || 'empty'}`, 2);
      } catch (error) {
        this.logger.debug(`No drive found or error accessing drive: ${error.message}`, 1);
        // No drive available - this is OK for TS2900
      }

      this.logger.info(`Collected ${drives.length} drive(s)`);
      return drives;
    } catch (error) {
      this.logger.error(`Failed to collect drive info: ${error.message}`);
      return []; // Return empty array to allow partial data collection
    }
  }

  /**
   * Collect slot/media information
   * Uses slot type table first to identify existing slots, then reads barcodes
   * Slot type: 1=user slot, 4=drive slot
   * Drive slots are skipped (handled in collectDriveInfo)
   */
  private async collectSlotInfo(): Promise<any[]> {
    this.logger.debug('Collecting slot info...', 1);

    try {
      // Use Map to deduplicate slots by index
      const slotsMap = new Map<number, any>();

      // Walk BARCODE table directly - it only returns occupied slots (much more efficient)
      // This avoids 254 queries to non-existent slots
      const barcodeResults = await this.snmpClient.walk(TS2900OIDs.SLOT_BARCODE);
      this.logger.debug(`SNMP walk on barcode table returned ${barcodeResults.length} entries`, 2);

      for (const barcodeResult of barcodeResults) {
        const slotIndex = barcodeResult.oid.split('.').pop() || '0';
        const slotIndexNum = parseInt(slotIndex, 10);

        // Skip if already processed (deduplicate)
        if (slotsMap.has(slotIndexNum)) {
          this.logger.debug(`Skipping duplicate slot ${slotIndex}`, 3);
          continue;
        }

        // Skip slot 0 and invalid indexes (they don't exist in TS2900)
        if (slotIndexNum === 0 || slotIndexNum > 20) {
          this.logger.debug(`Skipping invalid slot index ${slotIndex}`, 3);
          continue;
        }

        const barcode = this.snmpClient.parseBufferValue(barcodeResult.value);

        // Skip empty slots
        if (!barcode || barcode.trim() === '') {
          this.logger.debug(`Skipping empty slot ${slotIndex}`, 3);
          continue;
        }

        // Get slot type to check if it's a drive slot
        try {
          const typeResult = await this.snmpClient.get(TS2900OIDs.getSlotTypeOID(slotIndexNum));
          const slotType = this.snmpClient.parseIntValue(typeResult.value);

          // Skip drive slots (type 4) - they are handled in collectDriveInfo
          if (slotType === 4) {
            this.logger.debug(`Skipping slot ${slotIndex} (type=4, drive slot)`, 3);
            continue;
          }
        } catch (error) {
          this.logger.debug(`Could not get slot type for ${slotIndex}, assuming user slot`, 3);
          // If we can't get type, assume it's a user slot (not a drive)
        }

        // Determine tape type based on barcode pattern
        let tapeType = 'data';
        if (barcode.toUpperCase().includes('CLN') || barcode.toUpperCase().includes('CLNU')) {
          tapeType = 'cleaning';
        }

        const slot = {
          volser: barcode,
          barcode: barcode,
          type: tapeType,
          status: 'occupied',
          location: `Slot ${slotIndexNum}`,
          elementAddress: slotIndexNum
        };

        slotsMap.set(slotIndexNum, slot);
        this.logger.debug(`Slot ${slotIndex}: ${barcode} (type=${tapeType})`, 2);
      }

      const slots = Array.from(slotsMap.values());
      this.logger.info(`Collected ${slots.length} cartridge(s) from ${barcodeResults.length} barcode entries (deduplicated)`);
      return slots;
    } catch (error) {
      this.logger.error(`Failed to collect slot info: ${error.message}`);
      return []; // Return empty array to allow partial data collection
    }
  }

  /**
   * Generate architecture data
   */
  generateArchitecture(data: TapeLibraryData): TapeArchitecture {
    this.logger.debug('Generating architecture...', 1);
    return this.architectureBuilder.buildArchitecture(data);
  }

  /**
   * Generate configuration data
   */
  generateConfiguration(data: TapeLibraryData): any {
    this.logger.debug('Generating configuration...', 1);
    return this.configurationManager.generateConfiguration(data);
  }

  /**
   * Generate performance metrics
   */
  generatePerformance(data: TapeLibraryData): any {
    this.logger.debug('Generating performance...', 1);
    return this.performanceManager.generatePerformance(data);
  }

  /**
   * Generate health status
   * Returns format compatible with TS4500: { statuses: [], data: {} }
   */
  generateHealthStatus(data: TapeLibraryData): any {
    this.logger.debug('Generating health status...', 1);

    const timestamp = Math.floor(Date.now() / 1000);
    const hostcfgId = this.config.hostcfg_id;

    // Library health
    this.logger.debug(`Mapping device status: ${data.library.status}`, 2);
    const deviceStatus = this.statusMapper.mapLibraryStatus(data.library.status);
    const libraryHealth = [{
      name: this.config.hostalias,
      item_id: hostcfgId,
      status: deviceStatus.normalizedStatus,
      data: deviceStatus.description
    }];
    this.logger.debug(`Device health status: ${JSON.stringify(libraryHealth[0])}`, 2);

    // Controller components health
    const componentsHealth: any[] = [];
    if (data.library.controllerComponents) {
      const components = data.library.controllerComponents;

      // Power status (1=unknown, 2=ok, 3=warning, 4=failed)
      if (components.powerStatus !== undefined) {
        const status = this.mapComponentStatus(components.powerStatus, 'status');
        componentsHealth.push({
          name: 'Power',
          item_id: `${hostcfgId}_power`,
          status: status.status,
          data: status.description
        });
      }

      // Magazine state (1=unknown, 2=open, 3=close) and status (1=unknown, 2=ok, 3=warning, 4=failed)
      if (components.magazineState !== undefined || components.magazineStatus !== undefined) {
        // Prefer state (close=ok) over status for magazine
        const magazineState = components.magazineState !== undefined
          ? this.mapComponentStatus(components.magazineState, 'state')
          : null;
        const magazineStatus = components.magazineStatus !== undefined
          ? this.mapComponentStatus(components.magazineStatus, 'status')
          : null;

        // Use worse status of the two if both available
        let finalStatus = magazineState || magazineStatus;
        if (magazineState && magazineStatus) {
          if (magazineStatus.status === 'error' || magazineState.status === 'error') {
            finalStatus = { status: 'error', description: `${magazineState.description} / ${magazineStatus.description}` };
          } else if (magazineStatus.status === 'warning' || magazineState.status === 'warning') {
            finalStatus = { status: 'warning', description: `${magazineState.description} / ${magazineStatus.description}` };
          } else {
            finalStatus = { status: 'ok', description: `${magazineState.description} / ${magazineStatus.description}` };
          }
        }

        if (finalStatus) {
          componentsHealth.push({
            name: 'Magazine',
            item_id: `${hostcfgId}_magazine`,
            status: finalStatus.status,
            data: finalStatus.description
          });
        }
      }

      // IE (Import/Export) state (1=unknown, 2=open, 3=close)
      if (components.ieState !== undefined) {
        const status = this.mapComponentStatus(components.ieState, 'state');
        componentsHealth.push({
          name: 'Import/Export',
          item_id: `${hostcfgId}_ie`,
          status: status.status,
          data: status.description
        });
      }

      // Robot status (1=unknown, 2=ok, 3=warning, 4=failed)
      if (components.robotStatus !== undefined) {
        const status = this.mapComponentStatus(components.robotStatus, 'status');
        componentsHealth.push({
          name: 'Robot',
          item_id: `${hostcfgId}_robot`,
          status: status.status,
          data: status.description
        });
      }
    }

    // Drives health
    const drivesHealth: any[] = [];
    for (const drive of data.drives) {
      this.logger.debug(`Mapping drive ${drive.elementAddress} status: ${drive.status}`, 2);
      const driveStatus = this.statusMapper.mapDriveStatus(drive.status as string);
      const driveItemId = `${hostcfgId}_drive_${drive.elementAddress}`;

      const driveHealthItem = {
        name: `Drive ${drive.elementAddress}`,
        item_id: driveItemId,
        status: driveStatus.normalizedStatus,
        data: `${drive.model} - ${driveStatus.description}`
      };
      this.logger.debug(`Drive health status: ${JSON.stringify(driveHealthItem)}`, 2);
      drivesHealth.push(driveHealthItem);
    }

    // Determine overall status
    const allStatuses = [
      ...libraryHealth.map(h => h.status),
      ...componentsHealth.map(h => h.status),
      ...drivesHealth.map(h => h.status)
    ];
    const overallStatus = this.determineOverallStatus(allStatuses);

    // Create table data format (like TS4500)
    const tableData = [{
      library: {
        label: 'Library',
        data: libraryHealth
      },
      components: {
        label: 'Components',
        data: componentsHealth
      },
      drives: {
        label: 'Drives',
        data: drivesHealth
      }
    }];

    // Create overview
    const totalComponents = libraryHealth.length + componentsHealth.length + drivesHealth.length;
    const overview = {
      totalComponents,
      okCount: allStatuses.filter(s => s === 'ok').length,
      warningCount: allStatuses.filter(s => s === 'warning').length,
      errorCount: allStatuses.filter(s => s === 'error').length,
      unknownCount: allStatuses.filter(s => s === 'unknown').length
    };

    // Create health status data structure (matching TS4500 format)
    const healthStatusData = {
      [hostcfgId]: {
        health_status_data: {
          overview,
          tableData,
          timestamp,
          overallStatus,
          recentCriticalEvents: 0
        }
      }
    };

    this.logger.info(`Generated health status for ${totalComponents} items (1 library + ${componentsHealth.length} components + ${drivesHealth.length} drives)`);

    // Return format expected by TapeFetchTask
    return {
      statuses: [...libraryHealth, ...componentsHealth, ...drivesHealth],  // For saveStatus()
      data: healthStatusData  // For saveConfJSON(..., FileType.HS)
    };
  }

  /**
   * Map component status code to normalized status
   * Based on IBM 3572-TL MIB definitions:
   * - Power/Magazine/Robot status: 1=unknown, 2=ok, 3=warning, 4=failed
   * - Magazine/IE state: 1=unknown, 2=open, 3=close (close is normal)
   */
  private mapComponentStatus(statusCode: number, componentType: 'status' | 'state' = 'status'): { status: string; description: string; } {
    if (componentType === 'state') {
      // For magState and ieState: 1=unknown, 2=open, 3=close
      const stateMap: Record<number, { status: string; description: string; }> = {
        1: { status: 'unknown', description: 'Unknown' },
        2: { status: 'warning', description: 'Open' },
        3: { status: 'ok', description: 'Closed' }
      };
      return stateMap[statusCode] || { status: 'unknown', description: `Unknown (code: ${statusCode})` };
    } else {
      // For power/magazine/robot status: 1=unknown, 2=ok, 3=warning, 4=failed
      const statusMap: Record<number, { status: string; description: string; }> = {
        1: { status: 'unknown', description: 'Unknown' },
        2: { status: 'ok', description: 'OK' },
        3: { status: 'warning', description: 'Warning' },
        4: { status: 'error', description: 'Failed' }
      };
      return statusMap[statusCode] || { status: 'unknown', description: `Unknown (code: ${statusCode})` };
    }
  }

  /**
   * Determine overall health status from component statuses
   */
  private determineOverallStatus(statuses: string[]): string {
    if (statuses.some(s => s === 'error' || s === 'critical')) {
      return 'error';
    }
    if (statuses.some(s => s === 'warning')) {
      return 'warning';
    }
    if (statuses.some(s => s === 'unknown')) {
      return 'unknown';
    }
    return 'ok';
  }

  /**
   * Map drive state code to string
   * Based on IBM 3572-TL MIB drive state values:
   * 1=unknown, 2=empty, 3=cartridgeIn, 4=writing, 5=reading, 6=rewinding, 7=locating, 8=cleaning
   */
  private mapDriveState(stateCode: number): string {
    const stateMap: Record<number, string> = {
      1: 'unknown',
      2: 'empty',
      3: 'loaded',      // cartridgeIn
      4: 'writing',
      5: 'reading',
      6: 'rewinding',
      7: 'locating',
      8: 'cleaning'
    };
    return stateMap[stateCode] || 'unknown';
  }

  /**
   * Map drive status code to string
   * Based on IBM 3572-TL MIB drive status values:
   * 1=unknown, 2=ok, 3=needClean, 4=warning, 5=failed
   */
  private mapDriveStatus(statusCode: number): string {
    const statusMap: Record<number, string> = {
      1: 'unknown',
      2: 'ok',
      3: 'warning',    // needClean
      4: 'warning',
      5: 'error'       // failed
    };
    return statusMap[statusCode] || 'unknown';
  }
 

  /**
   * Generate snmpwalk command for debugging
   * Similar to SNMP_lib.pm build_snmpwalk_cmd()
   */
  getSNMPDebugCommand(): string {
    const host = this.config.snmpHost || this.config.host;
    const port = this.config.snmpPort || 161;
    const community = this.config.snmpCommunity || 'public';
    const version = this.config.snmpVersion || '2c';

    // Build base command
    let cmd = `snmpwalk -v ${version}`;

    // Add version-specific parameters
    if (version === '1' || version === '2c') {
      cmd += ` -c '${community}'`;
    } else if (version === '3') {
      // SNMPv3 support
      if (this.config.snmpSecUser) {
        cmd += ` -u '${this.config.snmpSecUser}'`;
      }
      if (this.config.snmpSecLevel) {
        cmd += ` -l ${this.config.snmpSecLevel}`;

        // Add auth parameters
        if (this.config.snmpSecLevel === 'authNoPriv' || this.config.snmpSecLevel === 'authPriv') {
          if (this.config.snmpAuthProtocol) {
            cmd += ` -a ${this.config.snmpAuthProtocol}`;
          }
          if (this.config.snmpAuthPassword) {
            cmd += ` -A '<auth_password>'`;
          }
        }

        // Add privacy parameters
        if (this.config.snmpSecLevel === 'authPriv') {
          if (this.config.snmpPrivProtocol) {
            cmd += ` -x ${this.config.snmpPrivProtocol}`;
          }
          if (this.config.snmpPrivPassword) {
            cmd += ` -X '<priv_password>'`;
          }
        }
      }
    }

    // Add host and port
    if (port !== 161) {
      cmd += ` ${host}:${port}`;
    } else {
      cmd += ` ${host}`;
    }

    // Add test OID (sysDescr)
    cmd += ` ${TS2900OIDs.SYSTEM_DESCRIPTION}`;

    return cmd;
  }

  /**
   * Cleanup SNMP session
   */
  async cleanup(): Promise<void> {
    this.logger.debug('Cleaning up SNMP session...', 1);
    this.snmpClient.close();
  }
}

