/**
 * Quantum Scalar Tape Library Collector
 *
 * Comprehensive collector for Quantum Scalar tape libraries
 * with full API integration, status mapping, and robust error handling
 */

import { BaseCollector, TapeLibraryData, LibraryInfo, DriveInfo, MediaInfo, EventInfo, TapeArchitecture, TapeAnalysisResult, TapeCustomerSummary, TapeTaskInfo, TapeUtils } from '../tape-core';
import { STATUS } from '@const/healthStatus.constants';
import { ServiceClient } from '../ts-modules/ServiceClient';
import { ServiceLogger } from '../ts-modules/ServiceLogger';
import { QuantumScalarConfigurationManager } from './configuration/QuantumScalarConfigurationManager';
import { QuantumScalarArchitectureManager } from './configuration/QuantumScalarArchitectureManager';
import { QuantumScalarPerformanceManager } from './configuration/QuantumScalarPerformanceManager';
import { QuantumScalarHealthManager } from './configuration/QuantumScalarHealthManager';
import { QuantumScalarDataParser } from './utils/QuantumScalarDataParser';
import * as https from 'https';

/**
 * Quantum Scalar API Types
 */
interface QuantumScalarPing {
  firmwareVersion: string;
  productName: string;
  serialNumber: string;
  vendor: string;
  logicalSerialNumber: string;
}

interface QuantumScalarPhysicalLibrary {
  // From Figure 170: physicalLibrary
  name?: string;
  serialNumber?: string;
  logicalSerialNumber?: string;
  vendorId?: string;
  productId?: string;
  mode?: string | number;
  state?: string | number;
  mediaInStorageCount?: string | number;
  mediaInDriveCount?: string | number;
  mediaInIeCount?: string | number;
  storageSlotCount?: string | number;
  assignedStorageSlotCount?: string | number;
  ieSlotCount?: string | number;
  assignedIeSlotCount?: string | number;
  driveCount?: string | number;
  assignedDriveCount?: string | number;
  ieAreaCount?: string | number;
  moduleCount?: string | number;
  towerCount?: string | number;
  parkingModules?: string | boolean;
  cleaningSlotCount?: string | number;
  cleaningMediaCount?: string | number;
  systemMediaCount?: string | number;
  libraryController?: string;
  roboticController?: string;
  firmwareVersion?: string;
  roboticsGeneration?: string | number;
  libraryUpTime?: string;
  cleaningMediaCountForConfigRecord?: string;
}

interface QuantumScalarPhysicalLibraryStatus {
  // From Figure 127: libraryStatus
  state?: string | number;
  mode?: string | number;
  ras?: {
    status?: {
      group?: string | number;
      status?: string | number;
    };
    openedTickets?: string | number;
  };
  partition?: Array<{
    name?: string;
    mode?: string | number;
    type?: string | number;
  }>;
  drive?: Array<{
    logicalSerialNumber?: string;
    mode?: string | number;
    state?: string | number;
  }>;
  robot?: Array<{
    serialNumber?: string;
    location?: string;
    status?: string | number;
    state?: string | number;
  }>;
  tower?: Array<{
    frameNumber?: string;
    status?: string | number;
    state?: string | number;
    mode?: string | number;
  }>;
  systemStatus?: string | number;
  saveConfigurationRequired?: string | boolean;
  time?: string;
  timeZoneOffset?: string | number;
  timeSinceEPOC?: string | number;
  snmpStarted?: string | boolean;
}

interface QuantumScalarElement {
  coordinate: {
    frame: string;
    rack: string;
    section: string;
    column: string;
    row: string;
    type: string;
    relations: any;
  };
  address: string;
  status: string;
  barcode: any;
  owner: string;
  configuredType: string;
  shared: string;
  ieStatus: string;
}

interface QuantumScalarPartition {
  id: string;
  name: string;
  serialNumber: string;
  type: string;
  driveDomainType: string;
  mode: string;
  state: string;
  storageSlotCount: string;
  driveCount: string;
  ieSlotCount: string;
  xieSlotCount: string;
  ampExtensionsCount: string;
  mediaCount: string;
  sharedIEMediaCount: string;
  barcodeReporting: string;
  mediaTypeChecking: string;
  vendorId: string;
  productId: string;
  controlPathProvider: string;
  policySettings: {
    driveFirmwareLevelingEnabled: string;
    driveCleaningEnabled: string;
    driveSpoofingEnabled: string;
    encryptionEnabled: string;
    activeVaultEnabled: string;
    autoImportEnabled: string;
    autoExportEnabled: string;
    edlmEnabled: string;
  };
}

interface QuantumScalarDrive {
  physicalSerialNumber: string;
  logicalSerialNumber: string;
  address: string;
  coordinate: any;
  elementAddress: string;
  firmwareVersion: string;
  type: {
    domainType: number;
    vendor: string;
    productId: string;
    sledType: number;
    interface: number;
    formFactor: string;
  };
  mode: number;
  state: number;
  status: number;
  cleaningStatus: boolean;
  owner: string;
  settings: {
    controlPath: {
      primary: string;
      type: string;
      subType: string;
    };
    dataPath: string;
    encryption: {
      method: string;
      fips: string;
    };
    ipAddress: string;
    bladeCoordinate: any;
    bladeAttachedType: string;
    license: string;
  };
  barcode: string;
  mediaHomeCoordinate: string;
  sledSerialNumber: string;
  sledBootFirmwareVersion: string;
  sledAppFirmwareVersion: string;
  portCount: string;
  fipsCapable: string;
  driveNumber: string;
}

interface QuantumScalarMedia {
  barcode: string;
  mediaType: string;
  cartridgeType: string;
  currentOwner: string;
  previousOwner: string;
  encryption: string;
  coordinate: any;
  shared: string;
  ieStatus: string;
  elementAddress: string;
  accessible: string;
  isWorm: string;
  accessStatus: string;
}

interface QuantumScalarBlade {
  coordinate: any;
  name: string;
  type: string;
  firmwareVersion: string;
  serialNumber: string;
}

interface QuantumScalarMagazine {
  // Fields from API response based on actual data
  id?: number;
  name?: string;
  type?: string;
  capacity?: number | string;
  usedSlots?: number | string;
  state?: number | string;
  status?: number | string;
  location?: {
    frame?: number;
    rack?: number;
    column?: number;
  };
  coordinate?: {
    frame?: number;
    rack?: number;
    section?: number;
    column?: number;
    row?: number;
    type?: number;
  };
  // Fields from Figure 136: magazine
  storageSlotCount?: number | string;
  ieSlotCount?: number | string;
  mediaInStorageCount?: number | string;
  mediaInIECount?: number | string;
  enabledRelease?: boolean | string;
  removable?: boolean | string;
  airgapEligible?: number | string;
  useType?: number | string;
}

interface QuantumScalarRobot {
  // Fields from API response based on actual data from log
  id?: number;
  name?: string;
  type?: string;
  state?: number | string;
  status?: number | string;
  firmwareVersion?: string;
  serialNumber?: string;
  location?: {
    frame?: number;
    rack?: number;
    position?: string;
  };
  coordinate?: {
    frame?: number;
    rack?: number;
    section?: number;
    column?: number;
    row?: number;
    type?: number;
  };
  capabilities?: {
    canMove?: boolean;
    canPick?: boolean;
    canPlace?: boolean;
  };
  // Fields from Figure 196: robot
  parked?: boolean | string;
  present?: boolean | string;
  generation?: string;
}

interface QuantumScalarSystemLicense {
  // From Figure 129: license
  feature?: string; // The name of the feature
  quantity?: string | number; // Some licenses are controlled by a number, for instance COD, the rest will be 1 (installed) or 0 if not installed
  description?: string; // License description
  expiration?: string; // "Active", "Permanent", "Expired", "N/A" or "Month Day, Year" (example, Jan 12, 2015)
  daysRemaining?: string | number; // The number of days before the license will expire. Added in 770(i6000) and 200(i3/i6/i6H)
  installed?: string | boolean; // Is the license installed
  type?: string | number; // License type: 2(Advanced Reporting), 3(Active Vault), 4(Capacity On Demand), 6(Extended Data Lifecycle Management), 7(Encryption Key Management), 8(Partition), 9(Partition Utilization), 11(Path Failover/Native Storage Networking (SNW)), 13(Service Level (i3/i6/i6H Only)), 15(Path Failover (i3/i6/i6H Only)), 16(Advanced Path Failover (i3/i6/i6H Only)), 17(Scalar Key Manager SKM (i3/i6/i6H Only))
  usedQuantity?: string | number; // This element only applies to the following license type: Capacity on Demand, Partition, Encryption Key Management and Path Failover/Native Storage Networking

  // Legacy fields (for backward compatibility)
  name?: string;
  status?: string;
  expirationDate?: string;
  features?: string[];
}

interface QuantumScalarSystemDateTime {
  date: string;
  time: string;
  datetime?: string;
  timezone: string;
  timezoneOffset: string;
  ntpEnabled: string;
  ntpServers: string[];
  itime?: string; // time in seconds since EPOCH
}

/**
 * API Endpoints
 */
const QUANTUM_SCALAR_API_ENDPOINTS = {
  // Health and basic info
  HEALTH: '/health',
  PING: '/aml',

  // Authentication
  LOGIN: '/aml/users/login',
  LOGOUT: '/aml/users/login',

  // Library information
  PHYSICAL_LIBRARY: '/aml/physicalLibrary',
  PHYSICAL_LIBRARY_STATUS: '/aml/physicalLibrary/status',
  PHYSICAL_LIBRARY_ELEMENTS: '/aml/physicalLibrary/elements',
  PHYSICAL_LIBRARY_SEGMENTS: '/aml/physicalLibrary/segments',
  // Note: Reports are generated only by day
  // Partitions
  PARTITIONS: '/aml/partitions',
  //PARTITIONS_UTILIZATION: '/aml/partitions/reports/utilization',

  // Drives
  DRIVES: '/aml/drives',
  DRIVES_PORTS: '/aml/drives/ports',
  DRIVES_ACTIVITY: '/aml/drives/reports/activity',
  DRIVES_ACTIVITY_DETAILS: '/aml/drives/reports/activity/details',

  //DRIVES_CLEANING: '/aml/drives/reports/cleaning',
  //DRIVES_UTILIZATION: '/aml/drives/reports/utilization',

  // Media
  MEDIA: '/aml/media?start=0&length=-1', // Retrieve all media in one call
  //MEDIA_USAGE: '/aml/media/reports/usage',

  // Devices
  BLADES: '/aml/devices/blades',
  MAGAZINES: '/aml/devices/magazines',
  ROBOTS: '/aml/devices/robots',
  IE_STATIONS: '/aml/devices/ieStations',

  // System
  SYSTEM_LICENSES: '/aml/system/licenses',
  SYSTEM_DATETIME: '/aml/system/dateTime',
  SYSTEM_RAS: '/aml/system/ras',
  SYSTEM_RAS_TICKETS: '/aml/system/ras/tickets',
  SYSTEM_RAS_TICKETS_CRITICAL_OPEN: '/aml/system/ras/tickets?status=4&state=4', // Critical (Failed) and Open tickets only

  // Towers (i6000 only)
  TOWERS: '/aml/devices/towers',
};

export class QuantumScalarCollector extends BaseCollector {
  private cookies: string[] = [];
  private configurationManager: QuantumScalarConfigurationManager;
  private architectureManager: QuantumScalarArchitectureManager;
  private performanceManager: QuantumScalarPerformanceManager;
  private healthManager?: QuantumScalarHealthManager;
  private dataParser: QuantumScalarDataParser;

  private collectedData: {
    health?: any;
    ping?: QuantumScalarPing;
    physicalLibrary?: QuantumScalarPhysicalLibrary;
    physicalLibraryStatus?: QuantumScalarPhysicalLibraryStatus;
    elements?: QuantumScalarElement[];
    segments?: any[];
    partitions?: QuantumScalarPartition[];
    drives?: QuantumScalarDrive[];
    drivePorts?: any[]; // Port data from /aml/drives/ports
    ieStations?: any[]; // IE Station data from /aml/devices/ieStations
    media?: QuantumScalarMedia[];
    blades?: QuantumScalarBlade[];
    magazines?: QuantumScalarMagazine[];
    robots?: QuantumScalarRobot[];
    towers?: any[]; // Tower data from /aml/devices/towers
    systemLicenses?: QuantumScalarSystemLicense[];
    systemDateTime?: QuantumScalarSystemDateTime;
    systemRas?: any; // RAS system status from /aml/system/ras
    systemRasTickets?: any[]; // RAS tickets from /aml/system/ras/tickets
    enum?: any;
    // Activity reports for performance metrics (similar to TS4500 reports)
    libraryActivity?: any[]; // Library-wide activity from DRIVES_ACTIVITY
    driveActivityDetails?: any[]; // Individual drive activity from DRIVES_ACTIVITY_DETAILS
    activityDataStatus?: any; // Status of activity data (hasNewLibraryActivity, hasNewDriveActivity)
    // Processed flat objects for handlers
    processedBlades?: any[];
    processedMagazines?: any[];
    processedRobots?: any[];
    processedDrives?: any[];
    processedPorts?: any[];
    processedIEStations?: any[];
    processedTowers?: any[];
    processedLicenses?: any[];
    processedEvents?: any[];
    processedMedia?: any[];
    processedPhysicalLibrary?: any;
    processedElements?: any[];
    processedSegments?: any[];
    processedPartitions?: any[];
  } = {};

  constructor(taskInfo: TapeTaskInfo, serviceClient: ServiceClient, logger: ServiceLogger) {
    super(taskInfo, serviceClient, logger);

    // Initialize managers with collected data
    this.configurationManager = new QuantumScalarConfigurationManager(this.config, this.collectedData);
    this.architectureManager = new QuantumScalarArchitectureManager(this.config, this.collectedData);
    this.performanceManager = new QuantumScalarPerformanceManager(this.config, this.collectedData);

    // Initialize smart data parser
    this.dataParser = new QuantumScalarDataParser({
      validateOutput: true,
      applyQuantumScalarTransforms: true,
      collectMetadata: (this.config as any).debug || false
    });

    // Initialize arrays to prevent map errors
    this.collectedData.drives = [];
    this.collectedData.drivePorts = [];
    this.collectedData.ieStations = [];
    this.collectedData.media = [];
    this.collectedData.elements = [];
    this.collectedData.segments = [];
    this.collectedData.partitions = [];
    this.collectedData.blades = [];
    this.collectedData.magazines = [];
    this.collectedData.robots = [];
    this.collectedData.towers = [];
    this.collectedData.systemLicenses = [];
    this.collectedData.systemRasTickets = [];
  }

  /**
   * Build API URL for Quantum Scalar
   */
  protected buildApiUrl(): string {
    // Quantum Scalar uses port 443 by default (HTTPS)
    const port = this.config.apiPort || 443;
    return `https://${this.config.host}:${port}`;
  }

  /**
   * Make authenticated request with cookies and retry logic
   * Includes parsing for automatic XML/JSON detection and conversion
   */
  protected async makeRequestWithCookies(endpoint: string, method: string = 'GET', body?: any): Promise<any> {
    const url = this.apiUrl + endpoint;
    this.logger.debug(`Making ${method} request to ${url}`, 1);

    const options: https.RequestOptions = {
      method,
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        ...(this.cookies.length > 0 && { 'Cookie': this.cookies.join('; ') })
      },
      rejectUnauthorized: false, // Allow self-signed certificates
      timeout: (this.config as any).timeout || 30000
    };

    const data = body ? JSON.stringify(body) : undefined;
    if (data) {
      options.headers['Content-Length'] = Buffer.byteLength(data).toString();
    }

    return new Promise((resolve, reject) => {
      const req = https.request(url, options, (res) => {
        let responseData = '';

        // Extract cookies from response
        if (res.headers['set-cookie']) {
          res.headers['set-cookie'].forEach(cookie => {
            const sessionCookie = cookie.split(';')[0];
            if (!this.cookies.includes(sessionCookie)) {
              this.cookies.push(sessionCookie);
            }
          });
        }

        res.on('data', chunk => responseData += chunk);
        res.on('end', () => {
          try {
            if (res.statusCode === 302) {
              // Login successful with redirect
              resolve({ success: true });
            } else if (res.statusCode >= 200 && res.statusCode < 300) {
              // Smart parsing: handle both XML and JSON responses
              const parsedResult = this.processResponseWithSmartParsing(responseData, endpoint);
              resolve(parsedResult);
            } else {
              reject(new Error(`HTTP ${res.statusCode}: ${responseData}`));
            }
          } catch (error) {
            this.logger.error(`Failed to parse response from ${endpoint}: ${error.message}`);
            reject(error);
          }
        });
      });

      req.on('error', reject);
      req.on('timeout', () => {
        req.destroy();
        reject(new Error(`Request timeout for ${endpoint}`));
      });

      if (data) req.write(data);
      req.end();
    });
  }

  /**
   * Process API response with smart parsing (XML/JSON auto-detection)
   */
  private processResponseWithSmartParsing(responseData: string, endpoint: string): any {
    // Skip smart parsing if disabled via environment variable
    if (process.env.DISABLE_QUANTUM_PARSER === 'true') {
      return responseData ? JSON.parse(responseData) : {};
    }

    // Empty response handling
    if (!responseData || responseData.trim() === '') {
      return {};
    }

    try {
      // Use smart parser for automatic format detection and conversion
      const parseResult = this.dataParser.parse(responseData);

      if (parseResult.success) {
        if ((this.config as any).debug) {
          this.logger.debug(
            `Smart parsing successful for ${endpoint}: ${parseResult.originalFormat} -> ${parseResult.outputFormat}` +
            (parseResult.metadata ? ` (${parseResult.metadata.processingTime}ms)` : ''), 1
          );
        }
        return parseResult.data;
      } else {
        // Fallback to original JSON parsing
        this.logger.info(`Smart parsing failed for ${endpoint}, using fallback: ${parseResult.error}`);
        return JSON.parse(responseData);
      }
    } catch (error) {
      this.logger.error(`Both smart parsing and fallback failed for ${endpoint}: ${error.message}`);
      throw error;
    }
  }

  /**
   * Fetch data with retry mechanism
   */
  private async fetchWithRetry(endpoint: string, retries: number = 3): Promise<any> {
    for (let i = 0; i < retries; i++) {
      try {
        const result = await this.makeRequestWithCookies(endpoint);
        this.logger.debug(`Successfully fetched ${endpoint}: ${JSON.stringify(result, null, 2)}`, 1);
        return result;
      } catch (error) {
        this.logger.debug(`Attempt ${i + 1} failed for ${endpoint}: ${error.message}`, 1);

        // Re-authenticate if session expired
        if (error.message.includes('401') && i < retries - 1) {
          this.logger.info('Re-authenticating due to session expiration');
          await this.authenticate();
        }

        if (i === retries - 1) throw error;
        await this.sleep(1000 * (i + 1)); // Exponential backoff
      }
    }
  }

  /**
   * Sleep utility for retry mechanism
   */
  private async sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Get current hour from device system time
   */
  private getDeviceCurrentHour(): number {
    // const systemDateTime = this.collectedData.systemDateTime;
    // if (systemDateTime?.time) {
    //   // Parse time format "21:34:02"
    //   const timeParts = systemDateTime.time.split(':');
    //   return parseInt(timeParts[0], 10); // Hour 0-23
    // }

    // // Fallback to itime (EPOCH time)
    // if (systemDateTime?.itime) {
    //   const deviceDate = new Date(parseInt(systemDateTime.itime.toString()));
    //   return deviceDate.getHours();
    // }

    // Last fallback to local time
    return new Date().getHours();
  }

  /**
   * Get current hour data from 24-hour activity reports
   */
  private getCurrentHourData(activityReports: any[]): any | null {
    const currentHour = this.getDeviceCurrentHour();

    // Find object with hourOfDay = current hour
    const currentHourData = activityReports.find(
      report => report.hourOfDay === currentHour
    );

    return currentHourData || null;
  }

  /**
   * Get saved activity data from previous collection cycle (similar to TS4500 getSavedReportsData)
   */
  private async getSavedActivityData(): Promise<any> {
    try {
      const savedData = await this.serviceClient.getData();
      return savedData?.activity || { lastProcessedHour: undefined, libraryActivity: [], driveActivityDetails: [] };
    } catch (error) {
      this.logger.debug('Failed to get saved activity data: ' + error.message, 1);
      return { lastProcessedHour: undefined, libraryActivity: [], driveActivityDetails: [] };
    }
  }

  /**
   * Check if activity data is new based on current hour comparison (similar to TS4500 hasNewReportData)
   * Activity reports are generated hourly, so we check if current hour is different from last processed hour
   */
  private hasNewActivityData(currentReports: any[], savedData: any): boolean {
    const currentHour = this.getDeviceCurrentHour();
    const currentHourData = this.getCurrentHourData(currentReports);

    if (!currentHourData) {
      this.logger.debug(`No activity data for current hour ${currentHour}`, 1);
      return false; // No data for current hour
    }

    if (!savedData || savedData.lastProcessedHour === undefined) {
      this.logger.debug(`First time collecting activity data for hour ${currentHour}`, 1);
      return true; // First time collecting activity data
    }

    // Process only if different hour
    const hasNewData = currentHour !== savedData.lastProcessedHour;
    this.logger.debug(`Activity data check: current hour=${currentHour}, saved hour=${savedData?.lastProcessedHour || 'undefined'}, hasNew=${hasNewData}`, 1);

    return hasNewData;
  }

  /**
   * Save current activity data for next collection cycle (similar to TS4500 saveCurrentData)
   */
  private async saveCurrentActivityData(): Promise<void> {
    try {
      const currentHour = this.getDeviceCurrentHour();
      const currentHourLibraryData = this.getCurrentHourData(this.collectedData.libraryActivity || []);

      const dataToSave = {
        timestamp: Date.now(),
        lastProcessedHour: currentHour,
        deviceTime: this.collectedData.systemDateTime?.time,
        activity: {
          libraryActivity: this.collectedData.libraryActivity || [],
          driveActivityDetails: this.collectedData.driveActivityDetails || [],
          currentHourData: currentHourLibraryData
        }
      };

      await this.serviceClient.saveData(dataToSave);
      this.logger.debug(`Saved activity data for hour ${currentHour}`, 1);
    } catch (error) {
      this.logger.debug('Failed to save activity data for next cycle: ' + error.message, 1);
    }
  }

  /**
   * Ensure data is always an array - fixes forEach errors in handlers
   */
  private ensureArray(data: any): any[] {
    if (!data) return [];
    if (Array.isArray(data)) return data;

    // Handle single object wrapped in array
    if (typeof data === 'object') {
      return [data];
    }

    return [];
  }

  /**
   * Authenticate with Quantum Scalar using username/password
   */
  async authenticate(): Promise<void> {
    try {
      const response = await this.makeRequestWithCookies(QUANTUM_SCALAR_API_ENDPOINTS.LOGIN, 'POST', {
        name: this.config.apiUsername,
        password: this.config.apiPassword
      });

      if (this.cookies.length === 0) {
        throw new Error('No session cookie received from Quantum Scalar');
      }

      this.logger.info('Quantum Scalar authentication successful');
    } catch (error) {
      this.logger.error(`Quantum Scalar authentication failed: ${error.message}`);
      throw error;
    }
  }

  /**
   * Collect all data from Quantum Scalar API
   */
  async collectData(): Promise<TapeLibraryData> {
    try {
      // Authenticate first
      await this.authenticate();

      // Collect all API data
      await this.collectAllApiData();

      // Process components into flat objects for handlers
      const processedBlades = this.processBlades();
      const processedMagazines = this.processMagazines();
      const processedRobots = this.processRobots();
      const processedDrives = this.processDrives();
      const processedPorts = this.processPorts();
      const processedIEStations = this.processIEStations();
      const processedTowers = this.processTowers();
      const processedLicenses = this.processLicenses();
      const processedEvents = this.processEvents();
      const processedMedia = this.processMedia();
      const processedPhysicalLibrary = this.processPhysicalLibrary();
      const processedElements = this.processElements();
      const processedSegments = this.processSegments();
      const processedPartitions = this.processPartitions();

      // Todo: process drive ports, towers, media, events and ras tickets, iestation,


      // Add processed components to collected data
      this.collectedData.processedBlades = processedBlades;
      this.collectedData.processedMagazines = processedMagazines;
      this.collectedData.processedRobots = processedRobots;
      this.collectedData.processedDrives = processedDrives;
      this.collectedData.processedPorts = processedPorts;
      this.collectedData.processedIEStations = processedIEStations;
      this.collectedData.processedTowers = processedTowers;
      this.collectedData.processedLicenses = processedLicenses;
      this.collectedData.processedEvents = processedEvents;
      this.collectedData.processedMedia = processedMedia;
      this.collectedData.processedPhysicalLibrary = processedPhysicalLibrary;
      this.collectedData.processedElements = processedElements;
      this.collectedData.processedSegments = processedSegments;
      this.collectedData.processedPartitions = processedPartitions;

      this.logger.debug(`Processed components: ${processedBlades?.length || 0} blades, ${processedMagazines?.length || 0} magazines, ${processedRobots?.length || 0} robots, ${processedDrives?.length || 0} drives, ${processedPorts?.length || 0} ports, ${processedIEStations?.length || 0} ieStations, ${processedTowers?.length || 0} towers, ${processedLicenses?.length || 0} licenses, ${processedEvents?.length || 0} events, ${processedMedia?.length || 0} media, ${processedElements?.length || 0} elements, ${processedSegments?.length || 0} segments, ${processedPartitions?.length || 0} partitions`, 1);

      // Add activity data status to collected data for handlers (similar to TS4500 reportDataStatus)
      this.collectedData.activityDataStatus = this.config['activityDataStatus'];

      // Update managers with collected data (including activity reports and status)
      this.configurationManager.setAdditionalData(this.collectedData);
      this.architectureManager.setAdditionalData(this.collectedData);
      this.performanceManager.setAdditionalData(this.collectedData);
      if (this.healthManager) {
        this.healthManager.setAdditionalData(this.collectedData);
      }

      // Process collected data into standardized format
      const processedData = this.processCollectedData();

      // Save current activity data for next collection cycle (similar to TS4500 saveCurrentData)
      await this.saveCurrentActivityData();

      this.logger.debug(`Successfully collected data for Quantum Scalar library: ${processedData.library.serialNumber}`);
      return processedData;
    } catch (error) {
      this.logger.error(`Failed to collect data: ${error}`);
      throw error;
    }
  }

  /**
   * Collect all API data
   */
  private async collectAllApiData(): Promise<void> {
    try {
      // Collect health data (no authentication required)
      try {
        this.collectedData.health = await this.fetchWithRetry(QUANTUM_SCALAR_API_ENDPOINTS.HEALTH);
      } catch (error) {
        this.logger.debug(`Failed to collect health data: ${error.message}`, 1);
      }

      // Collect ping data (no authentication required)
      try {
        this.collectedData.ping = await this.fetchWithRetry(QUANTUM_SCALAR_API_ENDPOINTS.PING);
      } catch (error) {
        this.logger.debug(`Failed to collect ping data: ${error.message}`, 1);
      }

      // Collect physical library information - critical for testing
      let libraryError: Error | null = null;
      try {
        this.collectedData.physicalLibrary = await this.fetchWithRetry(QUANTUM_SCALAR_API_ENDPOINTS.PHYSICAL_LIBRARY);
        this.collectedData.physicalLibraryStatus = await this.fetchWithRetry(QUANTUM_SCALAR_API_ENDPOINTS.PHYSICAL_LIBRARY_STATUS);
      } catch (error) {
        libraryError = error;
        this.logger.debug(`Failed to collect physical library data: ${error.message}`, 1);
      }

      // Check if critical data collection failed - library info is essential for testing
      if (!this.collectedData.physicalLibrary && !this.collectedData.ping) {
        const errorMessage = libraryError
          ? `Failed to retrieve essential library information: ${libraryError.message}`
          : 'Failed to retrieve essential library information - no ping or physical library data available';
        throw new Error(errorMessage);
      }

      // Collect elements and segments
      try {
        const elementsResponse = await this.fetchWithRetry(`${QUANTUM_SCALAR_API_ENDPOINTS.PHYSICAL_LIBRARY_ELEMENTS}?start=0&length=-1`);
        this.collectedData.elements = elementsResponse.element || elementsResponse.elements || elementsResponse || [];

        const segmentsResponse = await this.fetchWithRetry(`${QUANTUM_SCALAR_API_ENDPOINTS.PHYSICAL_LIBRARY_SEGMENTS}?start=0&length=-1`);
        this.collectedData.segments = segmentsResponse.segment || segmentsResponse.segments || segmentsResponse || [];
      } catch (error) {
        this.logger.debug(`Failed to collect elements/segments data: ${error.message}`, 1);
      }

      // Collect partitions
      try {
        const partitionsResponse = await this.fetchWithRetry(QUANTUM_SCALAR_API_ENDPOINTS.PARTITIONS);
        this.logger.debug(`=== PARTITIONS RAW API RESPONSE ===`, 1);
        this.logger.debug(`Raw partitionsResponse: ${JSON.stringify(partitionsResponse, null, 2)}`, 1);

        // Process partitions - API returns object with partition names as keys
        if (partitionsResponse.partition && typeof partitionsResponse.partition === 'object' && !Array.isArray(partitionsResponse.partition)) {
          // Convert object to array of partitions
          this.collectedData.partitions = Object.keys(partitionsResponse.partition).map(partitionName => ({
            name: partitionName,
            id: partitionsResponse.partition[partitionName].id,
            ...partitionsResponse.partition[partitionName]
          }));
        } else {
          // Fallback to regular processing
          this.collectedData.partitions = this.ensureArray(partitionsResponse.partition || partitionsResponse.partitions || partitionsResponse);
        }

        this.logger.debug(`=== PARTITIONS PROCESSED DATA ===`, 1);
        this.logger.debug(`Processed partitions (${this.collectedData.partitions?.length || 0} items): ${JSON.stringify(this.collectedData.partitions, null, 2)}`, 1);
        if (this.collectedData.partitions?.length > 0 && this.collectedData.partitions[0]) {
          this.logger.debug(`First partition keys: ${Object.keys(this.collectedData.partitions[0]).join(', ')}`, 1);
          this.logger.debug(`First partition name/id: name="${this.collectedData.partitions[0].name || 'N/A'}", id="${this.collectedData.partitions[0].id || 'N/A'}"`, 1);
        }
      } catch (error) {
        this.logger.debug(`Failed to collect partitions data: ${error.message}`, 1);
        this.collectedData.partitions = [];
      }

      // Collect drives
      try {
        const drivesResponse = await this.fetchWithRetry(QUANTUM_SCALAR_API_ENDPOINTS.DRIVES);
        this.logger.debug(`=== DRIVES RAW API RESPONSE ===`, 1);
        this.logger.debug(`Raw drivesResponse: ${JSON.stringify(drivesResponse, null, 2)}`, 1);
        this.collectedData.drives = drivesResponse.drive || drivesResponse.drives || drivesResponse || [];
        this.logger.debug(`=== DRIVES PROCESSED DATA ===`, 1);
        this.logger.debug(`Processed drives (${this.collectedData.drives?.length || 0} items): ${JSON.stringify(this.collectedData.drives, null, 2)}`, 1);
        if (this.collectedData.drives?.length > 0 && this.collectedData.drives[0]) {
          this.logger.debug(`First drive keys: ${Object.keys(this.collectedData.drives[0]).join(', ')}`, 1);
          this.logger.debug(`First drive logicalSerialNumber: "${this.collectedData.drives[0].logicalSerialNumber || 'N/A'}", driveNumber: "${this.collectedData.drives[0].driveNumber || 'N/A'}", elementAddress: "${this.collectedData.drives[0].elementAddress || 'N/A'}"`, 1);
        }
      } catch (error) {
        this.logger.debug(`Failed to collect drives data: ${error.message}`, 1);
        this.collectedData.drives = [];
      }

      // Collect media
      try {
        const mediaResponse = await this.fetchWithRetry(`${QUANTUM_SCALAR_API_ENDPOINTS.MEDIA}?start=0&length=-1`);
        this.collectedData.media = mediaResponse.media || mediaResponse.cartridge || mediaResponse || [];
        this.logger.debug(`Media data collected: ${JSON.stringify(this.collectedData.media, null, 2)}`, 1);
      } catch (error) {
        this.logger.debug(`Failed to collect media data: ${error.message}`, 1);
        this.collectedData.media = [];
      }

      // Collect drive ports
      try {
        const drivePortsResponse = await this.fetchWithRetry(QUANTUM_SCALAR_API_ENDPOINTS.DRIVES_PORTS);
        // API returns structure with drivePort array containing objects with ports.port arrays
        this.collectedData.drivePorts = drivePortsResponse.drivePort || drivePortsResponse.port || drivePortsResponse.ports || drivePortsResponse || [];
        this.logger.debug(`Drive ports data collected (${this.collectedData.drivePorts?.length || 0} drive objects): ${JSON.stringify(this.collectedData.drivePorts, null, 2)}`, 1);
      } catch (error) {
        this.logger.debug(`Failed to collect drive ports data: ${error.message}`, 1);
        this.collectedData.drivePorts = [];
      }

      // Collect IE Stations
      try {
        const ieStationsResponse = await this.fetchWithRetry(QUANTUM_SCALAR_API_ENDPOINTS.IE_STATIONS);
        // API returns structure with ieStation array or single object
        this.collectedData.ieStations = this.ensureArray(ieStationsResponse.ieStation || ieStationsResponse.ieStations || ieStationsResponse);
        this.logger.debug(`IE Stations data collected (${this.collectedData.ieStations?.length || 0} stations): ${JSON.stringify(this.collectedData.ieStations, null, 2)}`, 1);
      } catch (error) {
        this.logger.debug(`Failed to collect IE Stations data: ${error.message}`, 1);
        this.collectedData.ieStations = [];
      }

      // Collect devices
      try {
        const bladesResponse = await this.fetchWithRetry(QUANTUM_SCALAR_API_ENDPOINTS.BLADES);
        this.collectedData.blades = bladesResponse.blade || bladesResponse.blades || bladesResponse || [];

        const magazinesResponse = await this.fetchWithRetry(QUANTUM_SCALAR_API_ENDPOINTS.MAGAZINES);
        this.collectedData.magazines = magazinesResponse.magazine || magazinesResponse.magazines || magazinesResponse || [];

        const robotsResponse = await this.fetchWithRetry(QUANTUM_SCALAR_API_ENDPOINTS.ROBOTS);
        this.collectedData.robots = this.ensureArray(robotsResponse.robot || robotsResponse.robots || robotsResponse);
      } catch (error) {
        this.logger.debug(`Failed to collect devices data: ${error.message}`, 1);
      }

      // Collect towers (i6000 only)
      try {
        const towersResponse = await this.fetchWithRetry(QUANTUM_SCALAR_API_ENDPOINTS.TOWERS);
        this.logger.debug(`=== TOWERS RAW API RESPONSE ===`, 1);
        this.logger.debug(`Raw towersResponse: ${JSON.stringify(towersResponse, null, 2)}`, 1);

        // Check if response contains error message instead of actual towers
        if (towersResponse.message && towersResponse.message.includes('No towers available')) {
          this.logger.debug(`No towers available for this library model - setting empty array`, 1);
          this.collectedData.towers = [];
        } else {
          this.collectedData.towers = this.ensureArray(towersResponse.tower || towersResponse.towers || towersResponse);
        }

        this.logger.debug(`=== TOWERS PROCESSED DATA ===`, 1);
        this.logger.debug(`Processed towers (${this.collectedData.towers?.length || 0} items): ${JSON.stringify(this.collectedData.towers, null, 2)}`, 1);
        if (this.collectedData.towers?.length > 0 && this.collectedData.towers[0]) {
          this.logger.debug(`First tower keys: ${Object.keys(this.collectedData.towers[0]).join(', ')}`, 1);
          this.logger.debug(`First tower id/serialNumber: id="${this.collectedData.towers[0].id || 'N/A'}", serialNumber="${this.collectedData.towers[0].serialNumber || 'N/A'}"`, 1);
        }
      } catch (error) {
        this.logger.debug(`Failed to collect towers data: ${error.message}`, 1);
        this.collectedData.towers = [];
      }

      // Collect system information - collect systemDateTime first for time synchronization
      try {
        this.collectedData.systemDateTime = await this.fetchWithRetry(QUANTUM_SCALAR_API_ENDPOINTS.SYSTEM_DATETIME);

        const licensesResponse = await this.fetchWithRetry(QUANTUM_SCALAR_API_ENDPOINTS.SYSTEM_LICENSES);

        this.collectedData.systemLicenses = licensesResponse.license || licensesResponse.licenses || licensesResponse || [];
      } catch (error) {
        this.logger.debug(`Failed to collect system data: ${error.message}`, 1);
      }

      // Collect activity reports for performance metrics (similar to TS4500 reports)
      try {
        // Get saved activity data for comparison
        const savedActivityData = await this.getSavedActivityData();

        // Collect library-wide activity (24 hours of aggregated data)
        const libraryActivityResponse = await this.fetchWithRetry(QUANTUM_SCALAR_API_ENDPOINTS.DRIVES_ACTIVITY);
        this.collectedData.libraryActivity = this.ensureArray(libraryActivityResponse.driveActivityStatistics || libraryActivityResponse);
        this.logger.debug(`Library activity data collected: ${this.collectedData.libraryActivity?.length || 0} hourly records`, 1);

        // Collect individual drive activity details (24 hours per drive)
        const driveActivityDetailsResponse = await this.fetchWithRetry(QUANTUM_SCALAR_API_ENDPOINTS.DRIVES_ACTIVITY_DETAILS);
        // API returns { "drive": [...] } structure, not detailedDriveActivityStatistics
        this.collectedData.driveActivityDetails = this.ensureArray(driveActivityDetailsResponse.drive || driveActivityDetailsResponse.detailedDriveActivityStatistics || driveActivityDetailsResponse);
        this.logger.debug(`Drive activity details collected: ${this.collectedData.driveActivityDetails?.length || 0} drive records`, 1);

        // Check if we have new activity data based on current hour
        const hasNewLibraryActivity = this.hasNewActivityData(this.collectedData.libraryActivity, savedActivityData);
        const hasNewDriveActivity = this.hasNewActivityData(this.collectedData.libraryActivity, savedActivityData); // Use same library data for timing

        this.logger.debug(`Activity data status: library=${hasNewLibraryActivity}, drives=${hasNewDriveActivity}`, 1);

        // Store activity data availability information for performance managers (similar to TS4500 reportDataStatus)
        this.config['activityDataStatus'] = {
          hasNewLibraryActivity,
          hasNewDriveActivity
        };

        // Debug current hour information
        const currentHour = this.getDeviceCurrentHour();
        const currentHourData = this.getCurrentHourData(this.collectedData.libraryActivity);
        this.logger.debug(`Current device hour: ${currentHour}, has current hour data: ${!!currentHourData}`, 1);
        if (currentHourData) {
          this.logger.debug(`Current hour activity: mbRead=${currentHourData?.mbRead || 'N/A'}, mbWritten=${currentHourData?.mbWritten || 'N/A'}, mountCount=${currentHourData?.mountCount || 'N/A'}`, 1);
        }

      } catch (error) {
        this.logger.debug(`Failed to collect activity reports: ${error.message}`, 1);
        this.collectedData.libraryActivity = [];
        this.collectedData.driveActivityDetails = [];
        // Set no new data if collection fails
        this.config['activityDataStatus'] = {
          hasNewLibraryActivity: false,
          hasNewDriveActivity: false
        };
      }

      // Collect RAS system data
      try {
        this.collectedData.systemRas = await this.fetchWithRetry(QUANTUM_SCALAR_API_ENDPOINTS.SYSTEM_RAS);
        // Collect only critical and open tickets for processing
        const rasTicketsResponse = await this.fetchWithRetry(QUANTUM_SCALAR_API_ENDPOINTS.SYSTEM_RAS_TICKETS_CRITICAL_OPEN);
        this.collectedData.systemRasTickets = rasTicketsResponse.RASTicket || rasTicketsResponse.rasTicket || rasTicketsResponse || [];
        this.logger.debug(`RAS system data collected: ${JSON.stringify(this.collectedData.systemRas, null, 2)}`, 2);
        this.logger.debug(`RAS critical/open tickets data collected: ${JSON.stringify(this.collectedData.systemRasTickets, null, 2)}`, 2);
      } catch (error) {
        this.logger.debug(`Failed to collect RAS system data: ${error.message}`, 1);
        this.collectedData.systemRasTickets = [];
      }

      // // Collect enum data
      // try {
      //   this.collectedData.enum = await this.fetchWithRetry(QUANTUM_SCALAR_API_ENDPOINTS.ENUM);
      // } catch (error) {
      //   this.logger.debug(`Failed to collect enum data: ${error.message}`, 1);
      // }

    } catch (error) {
      this.logger.error(`Failed to collect API data: ${error.message}`);
      throw error;
    }
  }

  /**
   * Process blades data into flat objects for handlers
   * Based on Figure 15: bladeList and Figure 16: blade
   */
  private processBlades(): any[] {
    if (!this.collectedData.blades || !Array.isArray(this.collectedData.blades)) {
      return [];
    }

    return (this.collectedData.blades || []).map(blade => ({
      // Basic identification from Figure 16: blade
      name: blade.name, // Blade name
      type: blade.type, // Type: 1(FC IO Blade), 2(EEB), 3(MCB), 4(LTFS Blade), 5(Windows Blade), 6(EMB)
      firmwareVersion: blade.firmwareVersion, // Blade firmware version
      serialNumber: blade.serialNumber, // Blade serial number

      // Coordinate information (flattened from coordinate object) - Figure 29: coordinate
      coordinate: blade.coordinate,
      coordinate_frame: blade.coordinate?.frame, // Frame: I3/i6/i6H – Always 1, I6000 – 0 through number of frames/modules
      coordinate_rack: blade.coordinate?.rack, // Rack: I3/i6/i6H - Always 1, i6000: 1 back side, 2 door side
      coordinate_section: blade.coordinate?.section, // Section: I3/i6/i6H - vertical location within library module stack, i6000 – row of magazines/drives (1-10/1-2)
      coordinate_column: blade.coordinate?.column, // Column: I3/i6/i6H - magazine/bay column location, i6000 – column of magazines/drives
      coordinate_row: blade.coordinate?.row, // Row: I3/i6/i6H - magazine slot/drive location within column, i6000 – magazine slots/drive location
      coordinate_type: blade.coordinate?.type, // Type: 0(N/A), 1(Robot), 2(Storage), 3(IE), 4(Drive), 5(XIE), 6(Cleaning)

      // Additional computed fields for handler compatibility
      location: TapeUtils.formatCoordinate(blade.coordinate),
      typeDescription: this.getBladeTypeDescription(blade.type),
      operational: true, // Assume operational if present in API response

      // Raw data for debugging
      //_raw: blade
    }));
  }

  /**
   * Process magazines data into flat objects for handlers
   * Based on Figure 135: magazineList and Figure 136: magazine
   * Note: Only supported on Scalar i3, Scalar i6/i6H (not i6000)
   */
  private processMagazines(): any[] {
    if (!this.collectedData.magazines || !Array.isArray(this.collectedData.magazines)) {
      return [];
    }

    return (this.collectedData.magazines || []).map(magazine => ({
      // Basic identification - use coordinate as unique identifier since no ID field
      id: magazine.id || this.generateMagazineId(magazine),

      // Coordinate information (flattened from coordinate object) - Figure 29: coordinate
      coordinate: magazine.coordinate || magazine.location,
      coordinate_frame: (magazine.coordinate || magazine.location)?.frame, // Frame: I3/i6/i6H – Always 1, I6000 – 0 through number of frames/modules
      coordinate_rack: (magazine.coordinate || magazine.location)?.rack, // Rack: I3/i6/i6H - Always 1, i6000: 1 back side, 2 door side
      coordinate_section: magazine.coordinate?.section || (magazine.location as any)?.section, // Section: I3/i6/i6H - vertical location within library module stack, i6000 – row of magazines/drives (1-10/1-2)
      coordinate_column: (magazine.coordinate || magazine.location)?.column, // Column: I3/i6/i6H - magazine/bay column location, i6000 – column of magazines/drives
      coordinate_row: magazine.coordinate?.row || (magazine.location as any)?.row, // Row: I3/i6/i6H - magazine slot/drive location within column, i6000 – magazine slots/drive location
      coordinate_type: magazine.coordinate?.type || (magazine.location as any)?.type, // Type: 0(N/A), 1(Robot), 2(Storage), 3(IE), 4(Drive), 5(XIE), 6(Cleaning)

      // Magazine specific fields from Figure 136: magazine
      storageSlotCount: this.safeParseInt(magazine.storageSlotCount || magazine.capacity), // The number of storage slots in the magazine
      ieSlotCount: this.safeParseInt(magazine.ieSlotCount), // The number of IE slots in the magazine
      mediaInStorageCount: this.safeParseInt(magazine.mediaInStorageCount || magazine.usedSlots), // Number of media in storage slots
      mediaInIECount: this.safeParseInt(magazine.mediaInIECount), // Number of media in IE slots
      status: this.safeParseInt(magazine.status), // Status: 1(Good/Operational), 2(Ejected), 3(Sequestered), 4(Pending Insert) - Added in version 275(i3/i6/i6H)
      state: this.safeParseInt(magazine.state), // State: 1(Ready), 2(Not Ready)
      enabledRelease: magazine.enabledRelease === 'true' || magazine.enabledRelease === true, // Indicates if magazine may be released - Added in 220(i3/i6/i6H)
      removable: magazine.removable === 'true' || magazine.removable === true, // Magazine is capable of being ejected - Added in version 230(i3/i6/i6H)
      airgapEligible: this.safeParseInt(magazine.airgapEligible), // Bit mask: 0(Not compatible), 1(Airgap compatible hardware), 2(Single partition) - Added in version 275(i3/i6/i6H)
      useType: this.safeParseInt(magazine.useType), // Magazine type: 0(Unknown), 1(Standard), 2(Airgap) - Added in version 275(i3/i6/i6H)

      // Additional computed fields
      location: TapeUtils.formatCoordinate(magazine.coordinate || magazine.location),
      emptySlots: Math.max(0, this.safeParseInt(magazine.storageSlotCount || magazine.capacity) - this.safeParseInt(magazine.mediaInStorageCount || magazine.usedSlots)),
      utilization: this.calculateUtilization(magazine.storageSlotCount || magazine.capacity, magazine.mediaInStorageCount || magazine.usedSlots),
      operational: this.safeParseInt(magazine.status) === 1 && this.safeParseInt(magazine.state) === 1,
      statusText: this.mapMagazineStatusText(magazine.status),
      stateText: this.mapMagazineStateText(magazine.state),

      // Name fallback
      name: magazine.name || `Magazine ${magazine.id || this.generateMagazineId(magazine)}`,
      type: magazine.type || 'Storage',

      // Raw data for debugging
      //_raw: magazine
    }));
  }

  /**
   * Process robots data into flat objects for handlers
   * Based on Figure 195: robotList and Figure 196: robot
   */
  private processRobots(): any[] {
    if (!this.collectedData.robots || !Array.isArray(this.collectedData.robots)) {
      return [];
    }

    return (this.collectedData.robots || []).map(robot => ({
      // Basic identification from Figure 196: robot - only fields that actually exist in API
      name: robot.name, // Robot name
      status: this.safeParseInt(robot.status), // Status: 0(Unknown), 1(Active), 2(NotInstalled), 3(Initializing), 4(Failed), 5(N/A), 6(Active Media Present (770(i6000))), 7(Failed Media Present (770(i6000))), 8(Inoperable (220(i3/i6/i6H). 778(i6000)))
      state: this.safeParseInt(robot.state), // State: 0(Unknown), 1(Varied On), 2(Varied Off)
      serialNumber: robot.serialNumber, // Robot controller serial number
      firmwareVersion: robot.firmwareVersion, // Robot firmware version
      parked: robot.parked === 'true' || robot.parked === true, // Robot parked status
      present: robot.present === 'true' || robot.present === true, // Robot present status
      generation: robot.generation, // Robot generation

      // Coordinate information (flattened from coordinate object) - Figure 29: coordinate - added in versions 820(i6000), 220(i3/i6/i6H)
      coordinate: robot.coordinate,
      coordinate_frame: robot.coordinate?.frame, // Frame: I3/i6/i6H – Always 1, I6000 – 0 through number of frames/modules
      coordinate_rack: robot.coordinate?.rack, // Rack: I3/i6/i6H - Always 1, i6000: 1 back side, 2 door side
      coordinate_section: robot.coordinate?.section, // Section: I3/i6/i6H - vertical location within library module stack, i6000 – row of magazines/drives (1-10/1-2)
      coordinate_column: robot.coordinate?.column, // Column: I3/i6/i6H - magazine/bay column location, i6000 – column of magazines/drives
      coordinate_row: robot.coordinate?.row, // Row: I3/i6/i6H - magazine slot/drive location within column, i6000 – magazine slots/drive location
      coordinate_type: robot.coordinate?.type, // Type: 0(N/A), 1(Robot), 2(Storage), 3(IE), 4(Drive), 5(XIE), 6(Cleaning)

      // Additional computed fields
      operational: this.safeParseInt(robot.state) === 1 && this.safeParseInt(robot.status) === 1, // Varied On + Active
      statusText: this.mapRobotStatusText(robot.status),
      stateText: this.mapRobotStateText(robot.state),

      // Raw data for debugging
      //_raw: robot
    }));
  }

  /**
   * Process physical library data into flat object for handlers
   * Based on Figure 170: physicalLibrary and Figure 127: libraryStatus
   */
  private processPhysicalLibrary(): any {
    const physicalLibrary = this.collectedData.physicalLibrary;
    const libraryStatus = this.collectedData.physicalLibraryStatus;

    if (!physicalLibrary) {
      return null;
    }

    return {
      // Basic identification from Figure 170: physicalLibrary
      name: physicalLibrary.name, // The library host name
      serialNumber: physicalLibrary.serialNumber, // The library serial number
      logicalSerialNumber: physicalLibrary.logicalSerialNumber, // Scalar i3/i6/i6H: logical library serial number - added in version 230(i3/i6/i6H)
      vendorId: physicalLibrary.vendorId, // The library vendor name
      productId: physicalLibrary.productId, // The library type, i6000, i500 etc...
      mode: this.safeParseInt(physicalLibrary.mode), // Mode: 1(Online) or 2(Offline)
      state: this.safeParseInt(physicalLibrary.state), // State: 0(Unknown), 1(Ready) or 2(Not Ready)

      // Media counts from Figure 170
      mediaInStorageCount: this.safeParseInt(physicalLibrary.mediaInStorageCount), // The number of media in storage slots
      mediaInDriveCount: this.safeParseInt(physicalLibrary.mediaInDriveCount), // The number of media in drives
      mediaInIeCount: this.safeParseInt(physicalLibrary.mediaInIeCount), // The number of media in IE slots

      // Slot counts from Figure 170
      storageSlotCount: this.safeParseInt(physicalLibrary.storageSlotCount), // The number of storage slots
      assignedStorageSlotCount: this.safeParseInt(physicalLibrary.assignedStorageSlotCount), // The number of storage slots owned by partitions. On the i6000 this also includes cleaning slots
      ieSlotCount: this.safeParseInt(physicalLibrary.ieSlotCount), // The number of IE slots
      assignedIeSlotCount: this.safeParseInt(physicalLibrary.assignedIeSlotCount), // The number of IE slots owned by partitions

      // Drive counts from Figure 170
      driveCount: this.safeParseInt(physicalLibrary.driveCount), // The number of drives in the library
      assignedDriveCount: this.safeParseInt(physicalLibrary.assignedDriveCount), // The number of drives owned by partitions

      // Library structure from Figure 170
      ieAreaCount: this.safeParseInt(physicalLibrary.ieAreaCount), // The number of configured IE Areas, I3/i6/i6H only
      moduleCount: this.safeParseInt(physicalLibrary.moduleCount), // The number of frames/modules in the library
      towerCount: this.safeParseInt(physicalLibrary.towerCount), // The number of towers in the library
      parkingModules: this.parseBooleanValue(physicalLibrary.parkingModules), // Does the library have parking modules

      // Cleaning information from Figure 170
      cleaningSlotCount: this.safeParseInt(physicalLibrary.cleaningSlotCount), // The number of cleaning slots in the library
      cleaningMediaCount: this.safeParseInt(physicalLibrary.cleaningMediaCount), // The number of cleaning media in the library
      systemMediaCount: this.safeParseInt(physicalLibrary.systemMediaCount), // The number of media owned by the System partition. This is only supported on I3/i6/i6H

      // System information from Figure 170
      libraryController: physicalLibrary.libraryController, // Library controller type
      roboticController: physicalLibrary.roboticController, // Robotic controller type
      firmwareVersion: physicalLibrary.firmwareVersion, // The library firmware version
      roboticsGeneration: this.safeParseInt(physicalLibrary.roboticsGeneration), // The library robot type: 1(Gen1 for i6000 or Model 1 for I3/i6/i6H) or 2(Gen2 for i6000 or Model 2 for i3/i6/i6H)
      libraryUpTime: physicalLibrary.libraryUpTime, // How long has the library been powered up since last power down

      // Status information from Figure 127: libraryStatus
      ...(libraryStatus && {
        status_state: this.safeParseInt(libraryStatus.state), // State: 0(Unknown), 1(Ready), 2(Not Ready), 3(Becoming Ready)
        status_mode: this.safeParseInt(libraryStatus.mode), // Mode: 1(Online) 2(Offline)
        systemStatus: this.safeParseInt(libraryStatus.systemStatus), // SystemStatus: 0(Unknown), 1(OK), 2(Offline Devices), 3(Not Ready Devices)
        saveConfigurationRequired: this.parseBooleanValue(libraryStatus.saveConfigurationRequired), // Was there a library configuration change made that requires a new rescue image to be generated
        time: libraryStatus.time, // The current time on the library
        timeZoneOffset: libraryStatus.timeZoneOffset, // Returns the offset, measured in minutes, for the local time zone relative to UTC
        timeSinceEPOC: this.safeParseInt(libraryStatus.timeSinceEPOC), // Returns the number of milliseconds elapsed since January 1, 1970
        snmpStarted: this.parseBooleanValue(libraryStatus.snmpStarted), // This element is used on the i6000 to indicate if the SNMP daemon is running when the LMC server starts up
      }),

      // RAS information from Figure 127: libraryStatus
      ...(libraryStatus?.ras && {
        ras_group: this.safeParseInt(libraryStatus.ras.status?.group), // RAS group: 0(All), 1(Connectivity), 2(Control), 3(Media), 4(Drives), 5(Power), 6(Robotics), 7(Library)
        ras_status: this.safeParseInt(libraryStatus.ras.status?.status), // RAS status: 1(Good/Operational), 2(Failed), 3(Degraded), 4(Warning), 5(Informational), 6(Unknown), 7(Invalid), 8(Attention)
        ras_openedTickets: this.safeParseInt(libraryStatus.ras.openedTickets), // Number of opened RAS tickets
      }),

      // Computed fields with formatted text
      modeText: this.mapLibraryModeText(physicalLibrary.mode),
      stateText: this.mapLibraryStateText(physicalLibrary.state),
      systemStatusText: this.mapSystemStatusText(libraryStatus?.systemStatus),
      rasStatusText: this.mapRasStatusText(libraryStatus?.ras?.status?.status),
      operational: this.isPhysicalLibraryOperational(physicalLibrary, libraryStatus),

      // License information from Figure 129: license
      licenses: this.collectedData.systemLicenses || [],
      licensesCount: Array.isArray(this.collectedData.systemLicenses) ? this.collectedData.systemLicenses.length : 0,
      licensesInstalled: Array.isArray(this.collectedData.systemLicenses) ?
        this.collectedData.systemLicenses.filter(l => this.parseBooleanValue(l.installed)).length : 0,
      licensesExpired: Array.isArray(this.collectedData.systemLicenses) ?
        this.collectedData.systemLicenses.filter(l => l.expiration === 'Expired').length : 0,

      // Raw data for debugging
      //_rawPhysicalLibrary: physicalLibrary,
      //_rawLibraryStatus: libraryStatus
    };
  }

  /**
   * Process licenses data into flat objects for handlers
   * Based on Figure 129: license
   */
  private processLicenses(): any[] {
    if (!this.collectedData.systemLicenses || !Array.isArray(this.collectedData.systemLicenses)) {
      return [];
    }

    return (this.collectedData.systemLicenses || []).map(license => ({
      // Basic identification from Figure 129: license
      feature: license.feature, // The name of the feature - This element is used to install a new license key (POST request) and it also lists the license feature names (GET request)
      quantity: this.safeParseInt(license.quantity), // Some licenses are controlled by a number, for instance COD, the rest will be 1 (installed) or 0 if not installed
      description: license.description, // License description
      expiration: license.expiration, // Expiration: "Active", "Permanent", "Expired", "N/A" or "Month Day, Year" (example, Jan 12, 2015)
      daysRemaining: this.safeParseInt(license.daysRemaining), // The number of days before the license will expire. Added in 770(i6000) and 200(i3/i6/i6H)
      installed: this.parseBooleanValue(license.installed), // Is the license installed
      type: this.safeParseInt(license.type), // License type: 2(Advanced Reporting), 3(Active Vault), 4(Capacity On Demand), 6(Extended Data Lifecycle Management), 7(Encryption Key Management), 8(Partition), 9(Partition Utilization), 11(Path Failover/Native Storage Networking (SNW)), 13(Service Level (i3/i6/i6H Only)), 15(Path Failover (i3/i6/i6H Only)), 16(Advanced Path Failover (i3/i6/i6H Only)), 17(Scalar Key Manager SKM (i3/i6/i6H Only))
      usedQuantity: this.safeParseInt(license.usedQuantity), // This element only applies to the following license type: Capacity on Demand, Partition, Encryption Key Management and Path Failover/Native Storage Networking

      // Computed fields with formatted text
      typeText: this.mapLicenseTypeText(license.type),
      expirationStatus: this.mapLicenseExpirationStatus(license.expiration),
      utilizationPercentage: this.safeParseInt(license.quantity) > 0 ? Math.round((this.safeParseInt(license.usedQuantity) / this.safeParseInt(license.quantity)) * 100 * 10) / 10 : 0,
      isActive: this.parseBooleanValue(license.installed) && license.expiration !== 'Expired',
      isExpired: license.expiration === 'Expired',
      isPermanent: license.expiration === 'Permanent',

      // Raw data for debugging
      //_raw: license
    }));
  }

  /**
   * Process elements data into flat objects for handlers
   * Based on Figure 69: elementList and Figure 70: element
   */
  private processElements(): any[] {
    if (!this.collectedData.elements || !Array.isArray(this.collectedData.elements)) {
      return [];
    }

    return (this.collectedData.elements || []).map(element => ({
      // Basic identification from Figure 70: element
      address: this.safeParseInt(element.address), // The logical SCSI element address
      status: this.safeParseInt(element.status), // Status: 1(Not Installed), 2(Accessible), 3(Not Accessible)
      barcode: element.barcode, // Element barcode
      owner: element.owner, // Partition that owns the element
      configuredType: this.safeParseInt(element.configuredType), // This field is currently not used and should be ignored
      shared: this.parseBooleanValue(element.shared), // Deprecated, use ieStatus element instead
      ieStatus: this.safeParseInt(element.ieStatus), // IE Status: 0(None), 1(Shared), 2(System Partition) - This element is not supported on the i6000

      // Coordinate information (flattened from coordinate object) - Figure 29: coordinate
      coordinate: element.coordinate,
      coordinate_frame: element.coordinate?.frame, // Frame: I3/i6/i6H – Always 1, I6000 – 0 through number of frames/modules
      coordinate_rack: element.coordinate?.rack, // Rack: I3/i6/i6H - Always 1, i6000: 1 back side, 2 door side
      coordinate_section: element.coordinate?.section, // Section: I3/i6/i6H - vertical location within library module stack, i6000 – row of magazines/drives (1-10/1-2)
      coordinate_column: element.coordinate?.column, // Column: I3/i6/i6H - magazine/bay column location, i6000 – column of magazines/drives
      coordinate_row: element.coordinate?.row, // Row: I3/i6/i6H - magazine slot/drive location within column, i6000 – magazine slots/drive location
      coordinate_type: element.coordinate?.type, // Type: 0(N/A), 1(Robot), 2(Storage), 3(IE), 4(Drive), 5(XIE), 6(Cleaning)

      // Computed fields
      location: TapeUtils.formatCoordinate(element.coordinate),
      statusText: this.mapElementStatusText(element.status),
      ieStatusText: this.mapIeStatusText(element.ieStatus),
      coordinateTypeText: this.mapCoordinateTypeText(element.coordinate?.type),
      accessible: this.safeParseInt(element.status) === 2,

      // Raw data for debugging
      //_raw: element
    }));
  }

  /**
   * Process segments data into flat objects for handlers
   * Based on Figure 199: segmentList and Figure 200: segment
   */
  private processSegments(): any[] {
    if (!this.collectedData.segments || !Array.isArray(this.collectedData.segments)) {
      return [];
    }

    return (this.collectedData.segments || []).map(segment => ({
      // Basic identification from Figure 200: segment
      size: this.safeParseInt(segment.size), // Segment size
      owner: segment.owner, // The partition who owns the segment
      configuredType: this.safeParseInt(segment.configuredType), // Future configuration type option to allow IE to be configured as storage

      // Coordinate information (flattened from coordinate object) - Figure 29: coordinate
      coordinate: segment.coordinate,
      coordinate_frame: segment.coordinate?.frame, // Frame: I3/i6/i6H – Always 1, I6000 – 0 through number of frames/modules
      coordinate_rack: segment.coordinate?.rack, // Rack: I3/i6/i6H - Always 1, i6000: 1 back side, 2 door side
      coordinate_section: segment.coordinate?.section, // Section: I3/i6/i6H - vertical location within library module stack, i6000 – row of magazines/drives (1-10/1-2)
      coordinate_column: segment.coordinate?.column, // Column: I3/i6/i6H - magazine/bay column location, i6000 – column of magazines/drives
      coordinate_row: segment.coordinate?.row, // Row: I3/i6/i6H - magazine slot/drive location within column, i6000 – magazine slots/drive location
      coordinate_type: segment.coordinate?.type, // Type: 0(N/A), 1(Robot), 2(Storage), 3(IE), 4(Drive), 5(XIE), 6(Cleaning)

      // Computed fields
      location: TapeUtils.formatCoordinate(segment.coordinate),
      coordinateTypeText: this.mapCoordinateTypeText(segment.coordinate?.type),

      // Raw data for debugging
      //_raw: segment
    }));
  }

  /**
   * Process partitions data into flat objects for handlers
   * Based on Figure 165: partitionList and Figure 166: partition
   * Includes assigned elements and segments based on owner property
   */
  private processPartitions(): any[] {
    if (!this.collectedData.partitions || !Array.isArray(this.collectedData.partitions)) {
      return [];
    }

    // Get processed elements and segments for assignment
    const processedElements = this.collectedData.processedElements || this.processElements();
    const processedSegments = this.collectedData.processedSegments || this.processSegments();

    return (this.collectedData.partitions || []).map(partition => {
      // Find elements and segments owned by this partition
      const assignedElements = processedElements.filter(element => element.owner === partition.name);
      const assignedSegments = processedSegments.filter(segment => segment.owner === partition.name);

      return {
        // Basic identification from Figure 166: partition
        id: this.safeParseInt(partition.id), // Used internally
        name: partition.name, // The name 'System' (case-insensitive) cannot be used on I3/i6/i6H, it is a reserved word
        serialNumber: partition.serialNumber, // Partition serial number
        type: this.safeParseInt(partition.type), // Type: 1(Standard), 2(EDLM) Not supported on i3, 3(AMP) Not supported on i3/i6/i6H, 4(Active Vault), 6(Linear Tape File System (LTFS)) Only supported on i3/i6/i6H
        driveDomainType: this.safeParseInt(partition.driveDomainType), // Drive domain type: 0(Unknown), 3(LTO2), 4(LTO3), 5(LTO4), 6(LTO5), 7(LTO6), 8(LTO7), 9(LTO8), 10(LTO9), 99(None), 554(Mixed)
        mode: this.safeParseInt(partition.mode), // Mode: 1(Online), 2(Offline)
        state: this.safeParseInt(partition.state), // State: 0(Unknown), 1(Ready), 2(Not Ready), 3(Becoming Ready) - added in version 760 (i6000)

        // Capacity information from Figure 166: partition
        storageSlotCount: this.safeParseInt(partition.storageSlotCount), // Number of storage slots
        driveCount: this.safeParseInt(partition.driveCount), // Number of drives
        ieSlotCount: this.safeParseInt(partition.ieSlotCount), // Number of IE slots - Not supported on I3/i6/i6H
        xieSlotCount: this.safeParseInt(partition.xieSlotCount), // Number of XIE slots - Not supported on I3/i6/i6H
        ampExtensionsCount: this.safeParseInt(partition.ampExtensionsCount), // AMP extensions count - Not supported on I3/i6/i6H
        mediaCount: this.safeParseInt(partition.mediaCount), // Number of media
        sharedIEMediaCount: this.safeParseInt(partition.sharedIEMediaCount), // I3/i6/i6H only, media in an IE slot marked 'awaiting assignment' when the library is in automatic assignment mode

        // Configuration settings from Figure 166: partition
        barcodeReporting: this.safeParseInt(partition.barcodeReporting), // Barcode reporting: 1(Prefix / Media ID first), 2(Suffix / Media ID last), 3(Disabled / Standard), 4(Pass Through / Extended), 5(Standard 6; i3/i6/i6H only), 6(Plus 6; i3/i6/i6H only)
        mediaTypeChecking: this.safeParseInt(partition.mediaTypeChecking), // Media type checking: 1(Not Required), 2(Disabled), 3(Required) - Added in version 785(i6000)
        vendorId: this.safeParseInt(partition.vendorId), // Vendor ID: 0(ADIC), 1(Quantum)
        productId: this.safeParseInt(partition.productId), // Product ID: 1((ADIC) Scalar 24), 2((ADIC) Scalar 100), 3((ADIC) Scalar 1000), 4((ADIC) Scalar 10k), 5((ADIC/Quantum) Scalar i500), 6((ADIC/Quantum) Scalar i2000), 7((ADIC/Quantum) Scalar i6000), 8((ADIC/Quantum) Scalar i40-i80), 9((Quantum) Scalar i3-i6)
        controlPathProvider: this.safeParseInt(partition.controlPathProvider), // Control path provider: 0(None), 1(Drive), 2(Management Control Blade)

        // Policy settings (flattened from policySettings object) from Figure 166: partition
        policy_driveFirmwareLevelingEnabled: this.parseBooleanValue(partition.policySettings?.driveFirmwareLevelingEnabled), // Drive firmware leveling enabled
        policy_driveCleaningEnabled: this.parseBooleanValue(partition.policySettings?.driveCleaningEnabled), // Drive cleaning enabled
        policy_driveSpoofingEnabled: this.parseBooleanValue(partition.policySettings?.driveSpoofingEnabled), // Drive spoofing enabled
        policy_encryptionEnabled: this.parseBooleanValue(partition.policySettings?.encryptionEnabled), // Encryption enabled
        policy_activeVaultEnabled: this.parseBooleanValue(partition.policySettings?.activeVaultEnabled), // Active Vault enabled
        policy_autoImportEnabled: this.parseBooleanValue(partition.policySettings?.autoImportEnabled), // Auto import enabled
        policy_autoExportEnabled: this.parseBooleanValue(partition.policySettings?.autoExportEnabled), // Auto export enabled
        policy_edlmEnabled: this.parseBooleanValue(partition.policySettings?.edlmEnabled), // EDLM enabled

        // Computed fields with formatted text
        typeText: this.mapPartitionTypeText(partition.type),
        driveDomainTypeText: this.mapDriveDomainTypeText(partition.driveDomainType),
        modeText: this.mapPartitionModeText(partition.mode),
        stateText: this.mapPartitionStateText(partition.state),
        barcodeReportingText: this.mapBarcodeReportingText(partition.barcodeReporting),
        mediaTypeCheckingText: this.mapMediaTypeCheckingText(partition.mediaTypeChecking),
        vendorText: this.mapVendorText(partition.vendorId),
        productText: this.mapProductText(partition.productId),
        controlPathProviderText: this.mapControlPathProviderText(partition.controlPathProvider),

        // Operational status
        operational: this.safeParseInt(partition.mode) === 1 && this.safeParseInt(partition.state) === 1, // Online + Ready
        utilization: this.safeParseInt(partition.storageSlotCount) > 0 ?
          Math.round((this.safeParseInt(partition.mediaCount) / this.safeParseInt(partition.storageSlotCount)) * 100) : 0,

        // Location (partitions are logical, no physical coordinate)
        location: 'Logical',

        // Assigned elements and segments based on owner property
        assignedElements: assignedElements,
        assignedSegments: assignedSegments,
        assignedElementsCount: assignedElements.length,
        assignedSegmentsCount: assignedSegments.length,
        assignedElementsAccessible: assignedElements.filter(e => e.accessible).length,
        assignedElementsNotAccessible: assignedElements.filter(e => !e.accessible).length,

        // Summary fields
        summary_message: this.generatePartitionSummaryMessage(partition, assignedElements, assignedSegments),

        // Raw data for debugging
        //_raw: partition,
        //_rawPolicySettings: partition.policySettings
      };
    });
  }

  /**
   * Process collected data into TapeLibraryData format
   */
  private processCollectedData(): TapeLibraryData {
    this.logger.debug('=== PROCESSING COLLECTED DATA INTO TAPELIBRARYDATA FORMAT ===', 1);

    // Debug raw collected data before processing
    this.logger.debug(`=== RAW COLLECTED DATA SUMMARY ===`, 1);
    this.logger.debug(`Drives count: ${this.collectedData.drives?.length || 0}`, 1);
    this.logger.debug(`Partitions count: ${this.collectedData.partitions?.length || 0}`, 1);
    this.logger.debug(`Towers count: ${this.collectedData.towers?.length || 0}`, 1);
    this.logger.debug(`Media count: ${this.collectedData.media?.length || 0}`, 1);
    this.logger.debug(`Magazines count: ${this.collectedData.magazines?.length || 0}`, 1);


    const library = this.processLibraryInfo();
    const drives = this.processDrives();
    const media = this.processMedia();
    const events = this.processEvents();

    this.logger.debug(`=== PROCESSED DATA SUMMARY ===`, 1);
    this.logger.debug(`Processed: library=${!!library}, drives=${drives.length}, media=${media.length}, events=${events.length}`, 1);

    const data: TapeLibraryData = {
      library,
      drives,
      media,
      events,
      collectionTimestamp: new Date().toISOString()
    };

    return data;
  }

  /**
   * Process library information
   */
  private processLibraryInfo(): LibraryInfo {
    const health = this.collectedData.health;
    const ping = this.collectedData.ping;
    const physicalLibrary = this.collectedData.physicalLibrary;
    const status = this.collectedData.physicalLibraryStatus;

    return {
      name: physicalLibrary?.name || ping?.productName || 'Unknown',
      serialNumber: physicalLibrary?.serialNumber || ping?.serialNumber || 'Unknown',
      model: physicalLibrary?.productId || ping?.productName || 'Unknown',
      firmwareVersion: physicalLibrary?.firmwareVersion || ping?.firmwareVersion || 'Unknown',
      status: this.mapStatus(status?.state || physicalLibrary?.state || '0'),
      totalSlots: this.safeParseInt(physicalLibrary?.storageSlotCount),
      usedSlots: this.safeParseInt(physicalLibrary?.mediaInStorageCount),
      totalDrives: this.safeParseInt(physicalLibrary?.driveCount),
      totalCapacity: this.safeParseInt(physicalLibrary?.storageSlotCount),
      licensedCapacity: this.safeParseInt(physicalLibrary?.assignedStorageSlotCount),
      assignedCartridges: this.safeParseInt(physicalLibrary?.mediaInStorageCount),
      secureCommunications: 'Unknown',
      lastUpdateTime: status?.time || health?.timestamp || new Date().toISOString()
    };
  }

  /**
   * Process drives into flat objects for handlers
   * Based on Figure 36: drive documentation
   */
  private processDrives(): any[] {
    this.logger.debug('Processing drives data...', 1);

    if (!this.collectedData.drives || !Array.isArray(this.collectedData.drives)) {
      this.logger.debug('No drives data available', 1);
      return [];
    }

    this.logger.debug(`Found ${this.collectedData.drives?.length || 0} drives to process`, 1);

    return (this.collectedData.drives || []).map((drive, index) => {
      this.logger.debug(`Processing drive ${index + 1}/${this.collectedData.drives?.length || 0}`, 1);

      return {
        // Basic identification from Figure 36
        physicalSerialNumber: drive.physicalSerialNumber,
        logicalSerialNumber: drive.logicalSerialNumber,
        address: drive.address, // WWPN
        elementAddress: this.safeParseInt(drive.elementAddress),
        firmwareVersion: drive.firmwareVersion,
        driveNumber: this.safeParseInt(drive.driveNumber),

        // Coordinate information (flattened from coordinate object)
        coordinate_frame: drive.coordinate?.frame,
        coordinate_rack: drive.coordinate?.rack,
        coordinate_section: drive.coordinate?.section,
        coordinate_column: drive.coordinate?.column,
        coordinate_row: drive.coordinate?.row,
        coordinate_type: drive.coordinate?.type,
        location: TapeUtils.formatCoordinate(drive.coordinate),

        // Type information (flattened from type object) - Figure 36
        type_domainType: this.safeParseInt(drive.type?.domainType),
        type_domainTypeText: this.mapDriveDomainTypeText(drive.type?.domainType),
        type_vendor: drive.type?.vendor,
        type_productId: drive.type?.productId,
        type_sledType: this.safeParseInt(drive.type?.sledType),
        type_sledTypeText: this.mapSledTypeText(drive.type?.sledType),
        type_interface: this.safeParseInt(drive.type?.interface),
        type_interfaceText: this.mapDriveInterfaceText(drive.type?.interface),
        type_formFactor: drive.type?.formFactor,

        // Status and mode from Figure 36
        mode: this.safeParseInt(drive.mode),
        modeText: this.mapDriveModeText(drive.mode),
        state: this.safeParseInt(drive.state),
        stateText: this.mapDriveStateText(drive.state),
        status: this.safeParseInt(drive.status),
        statusText: this.mapDriveStatusText(drive.status),
        cleaningStatus: this.safeParseInt(drive.cleaningStatus as any),
        cleaningStatusText: this.mapCleaningStatusText(drive.cleaningStatus as any),

        // Ownership and media from Figure 36
        owner: drive.owner,
        barcode: drive.barcode,

        // Media home coordinate (flattened)
        mediaHomeCoordinate_frame: (drive.mediaHomeCoordinate as any)?.frame,
        mediaHomeCoordinate_rack: (drive.mediaHomeCoordinate as any)?.rack,
        mediaHomeCoordinate_section: (drive.mediaHomeCoordinate as any)?.section,
        mediaHomeCoordinate_column: (drive.mediaHomeCoordinate as any)?.column,
        mediaHomeCoordinate_row: (drive.mediaHomeCoordinate as any)?.row,
        mediaHomeCoordinate_type: (drive.mediaHomeCoordinate as any)?.type,
        mediaHomeFormatted: drive.mediaHomeCoordinate ? this.formatCoordinate(drive.mediaHomeCoordinate as any) : null,

        // Sled information from Figure 36
        sledSerialNumber: drive.sledSerialNumber,
        sledBootFirmwareVersion: drive.sledBootFirmwareVersion,
        sledAppFirmwareVersion: drive.sledAppFirmwareVersion,
        portCount: this.safeParseInt(drive.portCount),
        fipsCapable: this.parseBooleanValue(drive.fipsCapable),

        // Settings information (flattened from settings object) - Figure 36
        settings_controlPath_primary: this.parseBooleanValue(drive.settings?.controlPath?.primary),
        settings_controlPath_type: this.safeParseInt(drive.settings?.controlPath?.type),
        settings_controlPath_typeText: this.mapControlPathTypeText(drive.settings?.controlPath?.type),
        settings_controlPath_subType: this.safeParseInt(drive.settings?.controlPath?.subType),
        settings_controlPath_subTypeText: this.mapControlPathSubTypeText(drive.settings?.controlPath?.subType),
        settings_dataPath: this.safeParseInt(drive.settings?.dataPath),
        settings_dataPathText: this.mapDataPathText(drive.settings?.dataPath),
        settings_encryption_method: this.safeParseInt(drive.settings?.encryption?.method),
        settings_encryption_methodText: this.mapEncryptionMethodText(drive.settings?.encryption?.method),
        settings_encryption_fips: this.parseBooleanValue(drive.settings?.encryption?.fips),
        settings_ipAddress: drive.settings?.ipAddress,
        settings_bladeAttachedType: this.safeParseInt(drive.settings?.bladeAttachedType),
        settings_bladeAttachedTypeText: this.mapBladeAttachedTypeText(drive.settings?.bladeAttachedType),
        settings_license: this.safeParseInt(drive.settings?.license),
        settings_licenseText: this.mapDriveLicenseText(drive.settings?.license),

        // Computed fields for UI and compatibility
        operational: this.isDriveOperational(drive),
        loaded: Boolean(drive.barcode),
        encrypted: Boolean(drive.settings?.encryption?.method && this.safeParseInt(drive.settings.encryption.method) > 0),
        generation: this.extractLTOGeneration(drive.type?.domainType),

        // Legacy compatibility fields
        id: drive.elementAddress,
        serialNumber: drive.physicalSerialNumber,
        model: drive.type?.productId || 'Unknown',
        type: 'drive' as const,
        driveType: drive.type?.domainType || 'Unknown',
        logicalLibrary: drive.owner || 'Unassigned',
        interface: this.mapInterface(drive.type?.interface),
        operation: drive.mode === 1 ? 'ready' : 'offline',
        accessible: drive.mode === 1 ? 'normal' : 'offline',
        encryption: drive.settings?.encryption?.method || 'disabled',
        wwnn: drive.address,
        module: drive.coordinate?.frame || 'Unknown',
        row: drive.coordinate?.row || 'Unknown',
        position: drive.coordinate?.column || 'Unknown',
        powerStatus: drive.mode === 1,
        presenceStatus: drive.status === 1,
        errorState: drive.status === 2,
        cartridgeLoaded: !!drive.barcode,
        partition: drive.owner,

        // Original objects for complex processing
        coordinate: drive.coordinate,
        mediaHomeCoordinate: drive.mediaHomeCoordinate,
        typeObject: drive.type,
        settings: drive.settings
      };
    });
  }

  /**
   * Process drive ports into flat objects for handlers
   * Based on Figure 45: drivePortList, Figure 46: drivePorts, Figure 176: port
   */
  private processPorts(): any[] {
    this.logger.debug('Processing drive ports data...', 1);

    if (!this.collectedData.drivePorts || !Array.isArray(this.collectedData.drivePorts)) {
      this.logger.debug('No drive ports data available', 1);
      return [];
    }

    this.logger.debug(`Found ${this.collectedData.drivePorts?.length || 0} drive port objects to process`, 1);

    const ports: any[] = [];

    // Process each drivePorts object (Figure 46)
    (this.collectedData.drivePorts || []).forEach((drivePort: any, index: number) => {
      this.logger.debug(`Processing drivePorts ${index + 1}/${this.collectedData.drivePorts?.length || 0}`, 1);
      this.logger.debug(`DrivePort structure: ${JSON.stringify(drivePort, null, 2)}`, 1);

      // Check if ports are nested in ports.port array (API structure)
      let portsArray = [];
      if (drivePort.ports && drivePort.ports.port && Array.isArray(drivePort.ports.port)) {
        portsArray = drivePort.ports.port;
        this.logger.debug(`Found ${portsArray.length} ports in drivePort.ports.port array`, 1);
      } else if (drivePort.ports && Array.isArray(drivePort.ports)) {
        portsArray = drivePort.ports;
        this.logger.debug(`Found ${portsArray.length} ports in drivePort.ports array`, 1);
      } else if (Array.isArray(drivePort.port)) {
        portsArray = drivePort.port;
        this.logger.debug(`Found ${portsArray.length} ports in drivePort.port array`, 1);
      } else {
        this.logger.debug(`No ports found in drivePorts ${index} - structure: ${Object.keys(drivePort).join(', ')}`, 1);
        return;
      }

      // Process each port in the drivePorts (Figure 176)
      portsArray.forEach((port: any, portIndex: number) => {
        this.logger.debug(`Processing port ${portIndex + 1}/${portsArray.length} for drive ${drivePort?.serialNumber || 'Unknown'}`, 1);

        const processedPort = {
          // Basic identification from Figure 176
          id: port.id, // "Port 1, Port A, Left, Right ..."
          type: this.safeParseInt(port.type), // 1(SCSI), 2(Fibre), 3(SAS)
          typeText: this.mapPortTypeText(port.type),
          address: port.address, // WWPN
          addressFormatted: this.formatPortAddress(port),
          status: this.safeParseInt(port.status), // 0(N/A), 1(Down), 2(Active), 4(Passive)
          statusText: this.mapPortStatusText(port.status),

          // Parent drive information from Figure 46
          driveSerialNumber: drivePort?.serialNumber || 'Unknown',
          drivePhysicalSerialNumber: drivePort?.physicalSerialNumber || 'Unknown',

          // Topology information (flattened) - Figure 176
          topology_actual: this.safeParseInt(port.topology?.actual),
          topology_actualText: this.mapTopologyText(port.topology?.actual),
          topology_requested: this.safeParseInt(port.topology?.requested),
          topology_requestedText: this.mapTopologyText(port.topology?.requested),
          topology_match: port.topology ? (port.topology.actual === port.topology.requested) : true,

          // Speed information (flattened) - Figure 176
          speed_actual: this.safeParseInt(port.speed?.actual),
          speed_actualText: this.mapSpeedText(port.speed?.actual, port.type),
          speed_requested: this.safeParseInt(port.speed?.requested),
          speed_requestedText: this.mapSpeedText(port.speed?.requested, port.type),
          speed_match: port.speed ? (port.speed.actual === port.speed.requested) : true,
          speed_unit: this.getSpeedUnit(port.type),

          // Loop information (flattened) - Figure 176
          loopId: this.safeParseInt(port.loopId),
          loop_actual: this.safeParseInt(port.loop?.actual),
          loop_actualText: this.mapLoopIdText(port.loop?.actual),
          loop_requested: this.safeParseInt(port.loop?.requested),
          loop_requestedText: this.mapLoopIdText(port.loop?.requested),
          loop_match: port.loop ? (port.loop.actual === port.loop.requested) : true,

          // Computed fields for UI and compatibility
          operational: this.isPortOperational(port),
          active: this.safeParseInt(port.status) === 2,
          down: this.safeParseInt(port.status) === 1,
          passive: this.safeParseInt(port.status) === 4,
          configurationMatch: this.isPortConfigurationMatch(port),
          portTypeCategory: this.getPortTypeCategory(port.type),

          // Legacy compatibility fields
          portNumber: port.portNumber || portIndex + 1,
          driveNumber: this.findDriveNumber(drivePort?.serialNumber),
          parentDrive: this.findDriveBySerial(drivePort?.serialNumber),

          // Location (ports are on drives)
          location: `Drive ${drivePort?.serialNumber || 'Unknown'}`,

          // Original objects for complex processing
          topology: port.topology,
          speed: port.speed,
          loop: port.loop
        };

        ports.push(processedPort);
      });
    });

    this.logger.debug(`Processed ${ports.length} ports total`, 1);
    return ports;
  }

  /**
   * Process IE Stations into flat objects for handlers
   * Based on Figure 110: ieStationList, Figure 111: ieStation
   */
  private processIEStations(): any[] {
    this.logger.debug('Processing IE Stations data...', 1);

    if (!this.collectedData.ieStations || !Array.isArray(this.collectedData.ieStations)) {
      this.logger.debug('No IE Stations data available', 1);
      return [];
    }

    this.logger.debug(`Found ${this.collectedData.ieStations?.length || 0} IE Station objects to process`, 1);

    const ieStations: any[] = [];

    // Process each IE Station (Figure 111)
    (this.collectedData.ieStations || []).forEach((ieStation: any, index: number) => {
      this.logger.debug(`Processing IE Station ${index + 1}/${this.collectedData.ieStations?.length || 0}`, 1);
      this.logger.debug(`IE Station structure: ${JSON.stringify(ieStation, null, 2)}`, 1);

      const processedIEStation = {
        // Basic identification from Figure 111
        number: this.safeParseInt(ieStation.number),
        slotCount: this.safeParseInt(ieStation.slotCount),
        opened: this.parseBooleanValue(ieStation.opened),
        status: this.safeParseInt(ieStation.status), // 1(locked), 2(unlocked)
        statusText: this.mapIEStationStatusText(ieStation.status),
        mode: this.safeParseInt(ieStation.mode), // 1(Online), 2(Offline)
        modeText: this.mapIEStationModeText(ieStation.mode),
        state: this.safeParseInt(ieStation.state), // 1(Varied On), 2(Varied Off)
        stateText: this.mapIEStationStateText(ieStation.state),

        // Coordinate information (flattened) - Figure 29
        coordinate_frame: this.safeParseInt(ieStation.coordinate?.frame),
        coordinate_rack: this.safeParseInt(ieStation.coordinate?.rack),
        coordinate_section: this.safeParseInt(ieStation.coordinate?.section),
        coordinate_column: this.safeParseInt(ieStation.coordinate?.column),
        coordinate_row: this.safeParseInt(ieStation.coordinate?.row),
        coordinate_type: this.safeParseInt(ieStation.coordinate?.type),
        location: TapeUtils.formatCoordinate(ieStation.coordinate),

        // Computed fields for UI and compatibility
        operational: this.isIEStationOperational(ieStation),
        online: this.safeParseInt(ieStation.mode) === 1,
        offline: this.safeParseInt(ieStation.mode) === 2,
        locked: this.safeParseInt(ieStation.status) === 1,
        unlocked: this.safeParseInt(ieStation.status) === 2,
        variedOn: this.safeParseInt(ieStation.state) === 1,
        variedOff: this.safeParseInt(ieStation.state) === 2,

        // Legacy compatibility fields
        id: `iestation_${ieStation.number}`,
        name: `IE Station ${ieStation.number}`,
        stationNumber: this.safeParseInt(ieStation.number),
        totalSlots: this.safeParseInt(ieStation.slotCount),
        isOpened: this.parseBooleanValue(ieStation.opened),

        // Original objects for complex processing
        coordinate: ieStation.coordinate
      };

      ieStations.push(processedIEStation);
    });

    this.logger.debug(`Processed ${ieStations.length} IE Stations total`, 1);
    return ieStations;
  }

  /**
   * Process Towers into flat objects for handlers
   * Based on Figure 225: towerList, Figure 226: tower
   * NOTE: Towers are ONLY supported on Scalar i6000 models
   */
  private processTowers(): any[] {
    this.logger.debug('Processing Towers data...', 1);

    if (!this.collectedData.towers || !Array.isArray(this.collectedData.towers)) {
      this.logger.debug('No Towers data available', 1);
      return [];
    }

    const towers: any[] = [];

    // Process each Tower (Figure 226)
    (this.collectedData.towers || []).forEach((tower: any, index: number) => {
      this.logger.debug(`Processing Tower ${index + 1}/${this.collectedData.towers?.length || 0}`, 1);

      const processedTower = {
        // Basic identification from Figure 226
        id: this.safeParseInt(tower.id),
        serialNumber: tower.serialNumber?.toString() || '',
        firmwareVersion: tower.firmwareVersion?.toString() || '',
        scannerPresent: this.parseBooleanValue(tower.scannerPresent),
        doorOpened: this.parseBooleanValue(tower.doorOpened),
        mode: this.safeParseInt(tower.mode), // 1(Online), 2(Offline)
        modeText: this.mapTowerModeText(tower.mode),
        state: this.safeParseInt(tower.state), // 1(Varied On), 2(Varied Off)
        stateText: this.mapTowerStateText(tower.state),
        status: this.safeParseInt(tower.status), // 1(Not Present), 2(Failed), 3(Not Ready), 4(Initializing), 5(Ready/Operational)
        statusText: this.mapTowerStatusText(tower.status),

        // Coordinate information (flattened) - Figure 29
        coordinate_frame: this.safeParseInt(tower.coordinate?.frame),
        coordinate_rack: this.safeParseInt(tower.coordinate?.rack),
        coordinate_section: this.safeParseInt(tower.coordinate?.section),
        coordinate_column: this.safeParseInt(tower.coordinate?.column),
        coordinate_row: this.safeParseInt(tower.coordinate?.row),
        coordinate_type: this.safeParseInt(tower.coordinate?.type),
        location: TapeUtils.formatCoordinate(tower.coordinate),

        // Computed fields for UI and compatibility
        operational: this.isTowerOperational(tower),
        online: this.safeParseInt(tower.mode) === 1,
        offline: this.safeParseInt(tower.mode) === 2,
        variedOn: this.safeParseInt(tower.state) === 1,
        variedOff: this.safeParseInt(tower.state) === 2,
        ready: this.safeParseInt(tower.status) === 5, // Ready/Operational
        failed: this.safeParseInt(tower.status) === 2, // Failed
        notReady: this.safeParseInt(tower.status) === 3, // Not Ready
        initializing: this.safeParseInt(tower.status) === 4, // Initializing
        notPresent: this.safeParseInt(tower.status) === 1, // Not Present

        // Tower specific features
        hasScannerPresent: this.parseBooleanValue(tower.scannerPresent),
        isDoorOpened: this.parseBooleanValue(tower.doorOpened),
        doorStatus: this.parseBooleanValue(tower.doorOpened) ? 'Open' : 'Closed',
        scannerStatus: this.parseBooleanValue(tower.scannerPresent) ? 'Present' : 'Not Present',

        // Legacy compatibility fields
        towerId: this.safeParseInt(tower.id),
        towerSerial: tower.serialNumber?.toString() || '',
        name: `Tower ${tower.id}`,
        label: `HDEM Tower ${tower.id}`,

        // Health and status summary
        healthStatus: this.getTowerHealthStatus(tower),
        summary: this.getTowerSummary(tower),

        // Original objects for complex processing
        coordinate: tower.coordinate
      };

      towers.push(processedTower);
    });

    this.logger.debug(`Processed ${towers.length} Towers total`, 1);
    return towers;
  }

  /**
   * Process RAS Events (tickets) into flat objects for handlers
   * Based on Figure 183: RASTicketList, Figure 184: RASTicket, Figure 185: RASTicketState
   * Only processes critical (status=4) and open (state=4) tickets
   */
  private processEvents(): any[] {
    this.logger.debug('Processing RAS Events data...', 1);

    if (!this.collectedData.systemRasTickets || !Array.isArray(this.collectedData.systemRasTickets)) {
      this.logger.debug('No RAS Events data available', 1);
      return [];
    }

    const events: any[] = [];

    // Process each RAS Ticket (Figure 184)
    (this.collectedData.systemRasTickets || []).forEach((ticket: any, index: number) => {
      this.logger.debug(`Processing RAS Event ${index + 1}/${this.collectedData.systemRasTickets?.length || 0}`, 1);

      const processedEvent = {
        // Basic identification from Figure 184
        ticketId: this.safeParseInt(ticket.ticketId),
        name: ticket.name?.toString() || '',
        description: ticket.description?.toString() || '',
        eventCode: this.safeParseInt(ticket.eventCode),
        serialNumber: ticket.serialNumber?.toString() || '',

        // Timestamps
        opened: ticket.opened?.toString() || '',
        closed: ticket.closed?.toString() || '',
        lastUpdate: ticket.lastUpdate?.toString() || '',

        // RAS Group Status (Figure 179) - flattened
        groupStatus_group: this.safeParseInt(ticket.groupStatus?.group),
        groupStatus_groupText: this.mapRasGroupText(ticket.groupStatus?.group),
        groupStatus_status: this.safeParseInt(ticket.groupStatus?.status),
        groupStatus_statusText: this.mapRasStatusText(ticket.groupStatus?.status),

        // RAS Ticket State (Figure 185) - flattened
        state: this.safeParseInt(ticket.RASTicketState?.state || ticket.state),
        stateText: this.mapRasTicketStateText(ticket.RASTicketState?.state || ticket.state),

        // Additional properties from Figure 184
        duplicates: this.safeParseInt(ticket.duplicates),
        powerOnHours: this.safeParseInt(ticket.powerOnHours), // i3/i6/i6H only
        moveCount: this.safeParseInt(ticket.moveCount), // i3/i6/i6H only
        temperature: this.safeParseInt(ticket.temperature), // i3/i6/i6H only, degrees Celsius
        humidity: this.safeParseInt(ticket.humidity), // i3/i6/i6H only, percentage
        repairLink: ticket.repairLink?.toString() || '',
        keyReportId: this.safeParseInt(ticket.keyReportId),
        serviceUser: this.parseBooleanValue(ticket.serviceUser),
        severity: this.safeParseInt(ticket.severity), // 1(critical), 2(degraded), 3(warning), 4(attention), 5(informational)
        severityText: this.mapRasSeverityText(ticket.severity),
        fruLocation: ticket.fruLocation?.toString() || '', // i6000 only

        // RAS Ticket Details (array of strings)
        rasTicketDetails: Array.isArray(ticket.rasTicketDetails?.rasTicketDetails)
          ? ticket.rasTicketDetails.rasTicketDetails
          : [],

        // Computed fields for UI and compatibility
        isCritical: this.safeParseInt(ticket.severity) === 1, // severity = 1 (critical)
        isDegraded: this.safeParseInt(ticket.severity) === 2, // severity = 2 (degraded)
        isOpen: this.safeParseInt(ticket.RASTicketState?.state || ticket.state) === 2, // state = 2 (Open)
        isClosed: this.safeParseInt(ticket.RASTicketState?.state || ticket.state) === 4, // state = 4 (Closed)
        isVerified: this.safeParseInt(ticket.RASTicketState?.state || ticket.state) === 5, // state = 5 (Verified)
        needsAttention: true, // All critical/open tickets need attention

        // Group type classification
        isConnectivityIssue: this.safeParseInt(ticket.groupStatus?.group) === 1, // Connectivity
        isControlIssue: this.safeParseInt(ticket.groupStatus?.group) === 2, // Control
        isMediaIssue: this.safeParseInt(ticket.groupStatus?.group) === 3, // Media
        isDriveIssue: this.safeParseInt(ticket.groupStatus?.group) === 4, // Drives
        isPowerIssue: this.safeParseInt(ticket.groupStatus?.group) === 5, // Power
        isRoboticsIssue: this.safeParseInt(ticket.groupStatus?.group) === 6, // Robotics
        isLibraryIssue: this.safeParseInt(ticket.groupStatus?.group) === 7, // Library

        // Legacy compatibility fields
        id: `ras_ticket_${ticket.ticketId}`,
        eventId: this.safeParseInt(ticket.ticketId),
        ticketNumber: this.safeParseInt(ticket.ticketId),
        title: ticket.description?.toString() || `RAS Event ${ticket.ticketId}`,

        // Summary and health
        summary: this.getRasEventSummary(ticket),
        healthImpact: this.getRasEventHealthImpact(ticket),

        // Original objects for complex processing
        groupStatus: ticket.groupStatus,
        RASTicketState: ticket.RASTicketState
      };

      events.push(processedEvent);
    });

    this.logger.debug(`Processed ${events.length} RAS Events total`, 1);
    return events;
  }

  /**
   * Process Media into flat objects for handlers
   * Based on Figure 137: mediaList, Figure 138: media
   * Supports all cartridge types: Data, Cleaning, FUP, Diagnostic
   */
  private processMedia(): any[] {
    this.logger.debug('Processing Media data...', 1);

    if (!this.collectedData.media || !Array.isArray(this.collectedData.media)) {
      this.logger.debug('No Media data available', 1);
      return [];
    }

    const media: any[] = [];

    // Process each Media (Figure 138)
    (this.collectedData.media || []).forEach((mediaItem: any, index: number) => {
      this.logger.debug(`Processing Media ${index + 1}/${this.collectedData.media?.length || 0}`, 1);

      const processedMedia = {
        // Basic identification from Figure 138
        barcode: mediaItem.barcode?.toString() || '',
        mediaType: this.safeParseInt(mediaItem.mediaType),
        mediaTypeText: this.mapMediaTypeText(mediaItem.mediaType),
        cartridgeType: this.safeParseInt(mediaItem.cartridgeType),
        cartridgeTypeText: this.mapCartridgeTypeText(mediaItem.cartridgeType),
        currentOwner: mediaItem.currentOwner?.toString() || 'N/A',
        previousOwner: mediaItem.previousOwner?.toString() || 'N/A',
        encryption: mediaItem.encryption?.toString() || 'Unknown',
        encryptionText: mediaItem.encryption?.toString() || 'Unknown',

        // Coordinate information (flattened)
        coordinate_frame: this.safeParseInt(mediaItem.coordinate?.frame),
        coordinate_rack: this.safeParseInt(mediaItem.coordinate?.rack),
        coordinate_section: this.safeParseInt(mediaItem.coordinate?.section),
        coordinate_column: this.safeParseInt(mediaItem.coordinate?.column),
        coordinate_row: this.safeParseInt(mediaItem.coordinate?.row),
        coordinate_type: this.safeParseInt(mediaItem.coordinate?.type),
        location: TapeUtils.formatCoordinate(mediaItem.coordinate),

        // Additional properties from Figure 138
        shared: this.parseBooleanValue(mediaItem.shared),
        ieStatus: this.safeParseInt(mediaItem.ieStatus),
        ieStatusText: this.mapIEStatusText(mediaItem.ieStatus),
        elementAddress: this.safeParseInt(mediaItem.elementAddress),
        accessible: this.parseBooleanValue(mediaItem.accessible),
        isWorm: this.parseBooleanValue(mediaItem.isWorm),
        accessStatus: this.safeParseInt(mediaItem.accessStatus),
        accessStatusText: this.mapAccessStatusText(mediaItem.accessStatus),

        // Computed fields
        isDataCartridge: this.safeParseInt(mediaItem.cartridgeType) === 0,
        isCleaningCartridge: this.safeParseInt(mediaItem.cartridgeType) === 1,
        isFUPCartridge: this.safeParseInt(mediaItem.cartridgeType) === 2,
        isDiagnosticCartridge: this.safeParseInt(mediaItem.cartridgeType) === 3,
        isEncrypted: mediaItem.encryption === 'Encrypted',
        isNotEncrypted: mediaItem.encryption === 'Not Encrypted',
        isShared: this.parseBooleanValue(mediaItem.shared),
        isSystemPartition: this.safeParseInt(mediaItem.ieStatus) === 2,
        isAccessible: this.parseBooleanValue(mediaItem.accessible),
        isWormMedia: this.parseBooleanValue(mediaItem.isWorm),

        // LTO generation classification
        isLTO1: this.safeParseInt(mediaItem.mediaType) === 2,
        isLTO2: this.safeParseInt(mediaItem.mediaType) === 3,
        isLTO3: this.safeParseInt(mediaItem.mediaType) === 4,
        isLTO4: this.safeParseInt(mediaItem.mediaType) === 5,
        isLTO5: this.safeParseInt(mediaItem.mediaType) === 6,
        isLTO6: this.safeParseInt(mediaItem.mediaType) === 7,
        isLTO7: this.safeParseInt(mediaItem.mediaType) === 8,
        isLTO8: this.safeParseInt(mediaItem.mediaType) === 9,
        isLTO9: this.safeParseInt(mediaItem.mediaType) === 10,
        isCleaningMedia: this.safeParseInt(mediaItem.mediaType) === 20,

        // Legacy compatibility
        id: `media_${mediaItem.barcode}`,
        mediaId: mediaItem.barcode?.toString() || '',
        type: this.mapCartridgeTypeText(mediaItem.cartridgeType),
        status: this.getMediaStatus(mediaItem),
        operational: this.isMediaOperational(mediaItem),
        summary: this.getMediaSummary(mediaItem),
        coordinate: mediaItem.coordinate
      };

      media.push(processedMedia);
    });

    this.logger.debug(`Processed ${media.length} Media total`, 1);
    return media;
  }

  /**
   * Generate architecture
   */
  generateArchitecture(data: TapeLibraryData): TapeArchitecture {
    // Use architecture manager to generate architecture data
    return this.architectureManager.buildArchitecture(data);
  }

  /**
   * Generate configuration
   */
  generateConfiguration(data: TapeLibraryData): any {
    // Use configuration manager to generate configuration data
    //console.log('QuantumScalarCollector.generateConfiguration: data:', JSON.stringify(data, null, 2));
    return this.configurationManager.generateConfiguration(data);
    //return {};
  }

  /**
   * Generate performance
   */
  generatePerformance(data: TapeLibraryData): any {
    // Use performance manager to generate performance data
    return this.performanceManager.generatePerformance(data);
  }

  /**
   * Generate health status
   */
  generateHealthStatus(data: TapeLibraryData): any {
    //this.logger.debug(`=== GENERATING QUANTUMSCALAR HEALTH STATUS USING MANAGER ===`, 1);
    try {
      if (!this.healthManager) {
        this.healthManager = new QuantumScalarHealthManager(
          this.config,
          this.collectedData
        );
      }
      this.healthManager.setAdditionalData(this.collectedData);
      const healthStatus = this.healthManager.generateHealthStatus(data);
      //this.logger.debug(`=== QUANTUMSCALAR HEALTH STATUS GENERATED USING MANAGER ===`, 1);
      this.logger.debug(`Health status generated successfully`, 1);
      return healthStatus;
    } catch (error) {
      //this.logger.error(`Error generating QuantumScalar health status: ${error.message}`);
      throw error;
    }
  }


  /**
   * Helper function to safely convert values to numbers (handles both strings and numbers from smart parsing)
   */
  private safeParseInt(value: string | number | undefined, fallback: number = 0): number {
    if (value === undefined || value === null) return fallback;
    if (typeof value === 'number') return Math.floor(value);
    if (typeof value === 'string') {
      const parsed = parseInt(value);
      return isNaN(parsed) ? fallback : parsed;
    }
    return fallback;
  }

  /**
   * Helper function to safely convert values to booleans (handles both strings and booleans from smart parsing)
   */
  private parseBooleanValue(value: string | boolean | undefined, fallback: boolean = false): boolean {
    if (value === undefined || value === null) return fallback;
    if (typeof value === 'boolean') return value;
    if (typeof value === 'string') {
      return value.toLowerCase() === 'true';
    }
    return fallback;
  }

  /**
   * Status mapping functions
   */
  private mapStatus(status: string | number | undefined): string {
    if (!status) return STATUS.UNKNOWN;

    // Convert to string for consistent comparison (smart parsing may convert XML numbers)
    const statusStr = status.toString();

    switch (statusStr) {
      case '0': return STATUS.UNKNOWN;
      case '1': return STATUS.OK;
      case '2': return STATUS.CRITICAL;
      case '3': return STATUS.WARNING;
      default: return STATUS.UNKNOWN;
    }
  }

  private mapMode(mode: string | number | undefined): string {
    if (!mode) return 'Unknown';

    // Convert to string for consistent comparison (smart parsing may convert XML numbers)
    const modeStr = mode.toString();

    switch (modeStr) {
      case '1': return 'Online';
      case '2': return 'Offline';
      default: return 'Unknown';
    }
  }

  private mapDriveMode(mode: number | undefined): string {
    if (mode === undefined || mode === null) return 'Unknown';

    switch (mode) {
      case 1: return 'Online';
      case 2: return 'Offline';
      default: return 'Unknown';
    }
  }

  private mapDriveState(state: number | undefined): string {
    if (state === undefined || state === null) return 'Unknown';

    switch (state) {
      case 1: return 'Varied On';
      case 2: return 'Varied Off';
      case 3: return 'Pending Status Change';
      default: return 'Unknown';
    }
  }

  private mapDriveStatus(status: number | undefined): string {
    if (status === undefined || status === null) return 'Unknown';

    switch (status) {
      case 0: return 'Unknown';
      case 1: return 'Good/Operational';
      case 2: return 'Failed';
      case 3: return 'Degraded';
      case 4: return 'Not Installed';
      case 5: return 'Initializing';
      case 6: return 'Not Ready';
      case 7: return 'Firmware Updating';
      default: return 'Unknown';
    }
  }

  private mapSystemStatus(status: string | number | undefined): string {
    if (!status) return STATUS.UNKNOWN;

    // Convert to string for consistent comparison (smart parsing may convert XML numbers)
    const statusStr = status.toString();

    switch (statusStr) {
      case '0': return STATUS.UNKNOWN;
      case '1': return STATUS.OK;
      case '2': return STATUS.WARNING;
      case '3': return STATUS.CRITICAL;
      default: return STATUS.UNKNOWN;
    }
  }

  private mapInterface(interfaceType: string | number | undefined): string {
    if (!interfaceType) return 'Unknown';

    // Convert to string for consistent comparison (smart parsing may convert XML numbers)
    const interfaceTypeStr = interfaceType.toString();

    switch (interfaceTypeStr) {
      case '1': return 'SCSI';
      case '2': return 'Fibre';
      case '3': return 'SAS';
      case '4': return 'SMF';
      default: return 'Unknown';
    }
  }

  /**
   * Format coordinate object
   */
  private formatCoordinate(coordinate: any): string {
    if (!coordinate) return 'Unknown';
    return `${coordinate.frame || '0'}-${coordinate.rack || '0'}-${coordinate.section || '0'}-${coordinate.column || '0'}-${coordinate.row || '0'}`;
  }

  /**
   * Get blade type description based on type code
   */
  private getBladeTypeDescription(type: number | string | undefined): string {
    const typeNum = this.safeParseInt(type);
    const types = {
      1: 'FC IO Blade',
      2: 'Ethernet Expansion Blade (EEB)',
      3: 'Management Control Blade (MCB)',
      4: 'LTFS Blade',
      5: 'Windows Blade',
      6: 'Ethernet Management Blade (EMB)'
    };
    return types[typeNum] || 'Unknown Blade';
  }

  /**
   * Generate magazine ID from coordinate if no ID is provided
   */
  private generateMagazineId(magazine: any): string {
    const coord = magazine.coordinate || magazine.location;
    if (coord) {
      return `${coord.frame || 1}-${coord.rack || 1}-${coord.section || 1}-${coord.column || 1}`;
    }
    return `magazine-${Date.now()}`;
  }

  /**
   * Calculate utilization percentage
   */
  private calculateUtilization(capacity: string | number | undefined, used: string | number | undefined): number {
    const capacityNum = this.safeParseInt(capacity);
    const usedNum = this.safeParseInt(used);
    if (capacityNum === 0) return 0;
    return Math.round((usedNum / capacityNum) * 100);
  }

  /**
   * Map magazine status to text
   */
  private mapMagazineStatusText(status: string | number | undefined): string {
    const statusNum = this.safeParseInt(status);
    const statuses = {
      1: 'Good/Operational',
      2: 'Ejected',
      3: 'Sequestered',
      4: 'Pending Insert'
    };
    return statuses[statusNum] || 'Unknown';
  }

  /**
   * Map magazine state to text
   */
  private mapMagazineStateText(state: string | number | undefined): string {
    const stateNum = this.safeParseInt(state);
    const states = {
      1: 'Ready',
      2: 'Not Ready'
    };
    return states[stateNum] || 'Unknown';
  }

  /**
   * Map robot status to text (enhanced from existing method)
   */
  private mapRobotStatusText(status: string | number | undefined): string {
    const statusNum = this.safeParseInt(status);
    const statuses = {
      0: 'Unknown',
      1: 'Active',
      2: 'Not Installed',
      3: 'Initializing',
      4: 'Failed',
      5: 'N/A',
      6: 'Active Media Present',
      7: 'Failed Media Present',
      8: 'Inoperable'
    };
    return statuses[statusNum] || 'Unknown';
  }

  /**
   * Map robot state to text (enhanced from existing method)
   */
  private mapRobotStateText(state: string | number | undefined): string {
    const stateNum = this.safeParseInt(state);
    const states = {
      0: 'Unknown',
      1: 'Varied On',
      2: 'Varied Off'
    };
    return states[stateNum] || 'Unknown';
  }

  /**
   * Map library mode to text - from Figure 170: physicalLibrary
   */
  private mapLibraryModeText(mode: string | number | undefined): string {
    const modeNum = this.safeParseInt(mode);
    const modes = {
      1: 'Online',
      2: 'Offline'
    };
    return modes[modeNum] || 'Unknown';
  }

  /**
   * Map library state to text - from Figure 170: physicalLibrary and Figure 127: libraryStatus
   */
  private mapLibraryStateText(state: string | number | undefined): string {
    const stateNum = this.safeParseInt(state);
    const states = {
      0: 'Unknown',
      1: 'Ready',
      2: 'Not Ready',
      3: 'Becoming Ready' // From Figure 127: libraryStatus
    };
    return states[stateNum] || 'Unknown';
  }

  /**
   * Map system status to text - from Figure 127: libraryStatus
   */
  private mapSystemStatusText(systemStatus: string | number | undefined): string {
    const statusNum = this.safeParseInt(systemStatus);
    const statuses = {
      0: 'Unknown',
      1: 'OK',
      2: 'Offline Devices',
      3: 'Not Ready Devices'
    };
    return statuses[statusNum] || 'Unknown';
  }

  /**
   * Map RAS status to text - from Figure 179: RASGroupStatus
   */
  private mapRasStatusText(rasStatus: string | number | undefined): string {
    const statusNum = this.safeParseInt(rasStatus);
    const statuses = {
      1: 'Good/Operational',
      2: 'Failed',
      3: 'Degraded',
      4: 'Warning',
      5: 'Informational',
      6: 'Unknown',
      7: 'Invalid',
      8: 'Attention'
    };
    return statuses[statusNum] || 'Unknown';
  }

  /**
   * Map element status to text - from Figure 70: element
   */
  private mapElementStatusText(status: string | number | undefined): string {
    const statusNum = this.safeParseInt(status);
    const statuses = {
      1: 'Not Installed',
      2: 'Accessible',
      3: 'Not Accessible'
    };
    return statuses[statusNum] || 'Unknown';
  }

  /**
   * Map IE status to text - from Figure 70: element
   */
  private mapIeStatusText(ieStatus: string | number | undefined): string {
    const statusNum = this.safeParseInt(ieStatus);
    const statuses = {
      0: 'None',
      1: 'Shared',
      2: 'System Partition'
    };
    return statuses[statusNum] || 'Unknown';
  }

  /**
   * Map coordinate type to text - from Figure 29: coordinate
   */
  private mapCoordinateTypeText(coordinateType: string | number | undefined): string {
    const typeNum = this.safeParseInt(coordinateType);
    const types = {
      0: 'N/A',
      1: 'Robot',
      2: 'Storage',
      3: 'IE',
      4: 'Drive',
      5: 'XIE',
      6: 'Cleaning'
    };
    return types[typeNum] || 'Unknown';
  }

  /**
   * Map license type to text - from Figure 129: license
   */
  private mapLicenseTypeText(licenseType: string | number | undefined): string {
    const typeNum = this.safeParseInt(licenseType);
    const types = {
      2: 'Advanced Reporting',
      3: 'Active Vault',
      4: 'Capacity On Demand',
      6: 'Extended Data Lifecycle Management',
      7: 'Encryption Key Management',
      8: 'Partition',
      9: 'Partition Utilization',
      11: 'Path Failover/Native Storage Networking (SNW)',
      13: 'Service Level (i3/i6/i6H Only)',
      15: 'Path Failover (i3/i6/i6H Only)',
      16: 'Advanced Path Failover (i3/i6/i6H Only)',
      17: 'Scalar Key Manager SKM (i3/i6/i6H Only)'
    };
    return types[typeNum] || 'Unknown';
  }

  /**
   * Map license expiration status to human readable format - from Figure 129: license
   */
  private mapLicenseExpirationStatus(expiration: string | undefined): string {
    if (!expiration) return 'Unknown';

    const exp = expiration.toLowerCase();
    if (exp === 'active') return 'Active';
    if (exp === 'permanent') return 'Permanent';
    if (exp === 'expired') return 'Expired';
    if (exp === 'n/a') return 'Not Applicable';

    // Check if it's a date format (Month Day, Year)
    if (expiration.includes(',')) {
      return `Expires: ${expiration}`;
    }

    return expiration;
  }

  /**
   * Check if physical library is operational
   */
  private isPhysicalLibraryOperational(physicalLibrary: any, libraryStatus: any): boolean {
    // Library is operational if mode is Online (1) and state is Ready (1)
    const libraryMode = this.safeParseInt(physicalLibrary.mode);
    const libraryState = this.safeParseInt(physicalLibrary.state);
    return libraryMode === 1 && libraryState === 1;
  }

  /**
   * Map partition type to text - from Figure 166: partition
   */
  private mapPartitionTypeText(type: string | number | undefined): string {
    const typeNum = this.safeParseInt(type);
    const types = {
      1: 'Standard',
      2: 'EDLM (Not supported on i3)',
      3: 'AMP (Not supported on i3/i6/i6H)',
      4: 'Active Vault',
      6: 'Linear Tape File System (LTFS) (Only supported on i3/i6/i6H)'
    };
    return types[typeNum] || 'Unknown';
  }

  /**
   * Map drive domain type to text - from Figure 166: partition
   */
  private mapDriveDomainTypeText(driveDomainType: string | number | undefined): string {
    const typeNum = this.safeParseInt(driveDomainType);
    const types = {
      0: 'Unknown',
      3: 'LTO2',
      4: 'LTO3',
      5: 'LTO4',
      6: 'LTO5',
      7: 'LTO6',
      8: 'LTO7',
      9: 'LTO8',
      10: 'LTO9',
      99: 'None',
      554: 'Mixed'
    };
    return types[typeNum] || 'Unknown';
  }

  /**
   * Map partition mode to text - from Figure 166: partition
   */
  private mapPartitionModeText(mode: string | number | undefined): string {
    const modeNum = this.safeParseInt(mode);
    const modes = {
      1: 'Online',
      2: 'Offline'
    };
    return modes[modeNum] || 'Unknown';
  }

  /**
   * Map partition state to text - from Figure 166: partition
   */
  private mapPartitionStateText(state: string | number | undefined): string {
    const stateNum = this.safeParseInt(state);
    const states = {
      0: 'Unknown',
      1: 'Ready',
      2: 'Not Ready',
      3: 'Becoming Ready'
    };
    return states[stateNum] || 'Unknown';
  }

  /**
   * Map barcode reporting to text - from Figure 166: partition
   */
  private mapBarcodeReportingText(barcodeReporting: string | number | undefined): string {
    const reportingNum = this.safeParseInt(barcodeReporting);
    const reportings = {
      1: 'Prefix / Media ID first',
      2: 'Suffix / Media ID last',
      3: 'Disabled / Standard',
      4: 'Pass Through / Extended',
      5: 'Standard 6 (i3/i6/i6H only)',
      6: 'Plus 6 (i3/i6/i6H only)'
    };
    return reportings[reportingNum] || 'Unknown';
  }

  /**
   * Map media type checking to text - from Figure 166: partition
   */
  private mapMediaTypeCheckingText(mediaTypeChecking: string | number | undefined): string {
    const checkingNum = this.safeParseInt(mediaTypeChecking);
    const checkings = {
      1: 'Not Required',
      2: 'Disabled',
      3: 'Required'
    };
    return checkings[checkingNum] || 'Unknown';
  }

  /**
   * Map vendor ID to text - from Figure 166: partition
   */
  private mapVendorText(vendorId: string | number | undefined): string {
    const vendorNum = this.safeParseInt(vendorId);
    const vendors = {
      0: 'ADIC',
      1: 'Quantum'
    };
    return vendors[vendorNum] || 'Unknown';
  }

  /**
   * Map product ID to text - from Figure 166: partition
   */
  private mapProductText(productId: string | number | undefined): string {
    const productNum = this.safeParseInt(productId);
    const products = {
      1: '(ADIC) Scalar 24',
      2: '(ADIC) Scalar 100',
      3: '(ADIC) Scalar 1000',
      4: '(ADIC) Scalar 10k',
      5: '(ADIC/Quantum) Scalar i500',
      6: '(ADIC/Quantum) Scalar i2000',
      7: '(ADIC/Quantum) Scalar i6000',
      8: '(ADIC/Quantum) Scalar i40-i80',
      9: '(Quantum) Scalar i3-i6'
    };
    return products[productNum] || 'Unknown';
  }

  /**
   * Map control path provider to text - from Figure 166: partition
   */
  private mapControlPathProviderText(controlPathProvider: string | number | undefined): string {
    const providerNum = this.safeParseInt(controlPathProvider);
    const providers = {
      0: 'None',
      1: 'Drive',
      2: 'Management Control Blade'
    };
    return providers[providerNum] || 'Unknown';
  }

  /**
   * Generate partition summary message
   */
  private generatePartitionSummaryMessage(partition: any, assignedElements: any[], assignedSegments: any[]): string {
    const partitionName = partition.name || 'Partition';
    const utilization = this.safeParseInt(partition.storageSlotCount) > 0 ?
      Math.round((this.safeParseInt(partition.mediaCount) / this.safeParseInt(partition.storageSlotCount)) * 100) : 0;
    const driveCount = this.safeParseInt(partition.driveCount);
    const mediaCount = this.safeParseInt(partition.mediaCount);
    const isOperational = this.safeParseInt(partition.mode) === 1 && this.safeParseInt(partition.state) === 1;

    if (!isOperational) {
      return `Partition ${partitionName} is offline or not ready`;
    } else if (utilization > 90) {
      return `Partition ${partitionName} is ${utilization}% full with ${mediaCount} media and ${driveCount} drives`;
    } else if (driveCount === 0) {
      return `Partition ${partitionName} has no assigned drives`;
    } else if ((assignedElements?.length || 0) === 0 && (assignedSegments?.length || 0) === 0) {
      return `Partition ${partitionName} has no assigned elements or segments`;
    } else {
      return `Partition ${partitionName} operational: ${driveCount} drives, ${mediaCount} media, ${assignedElements?.length || 0} elements, ${assignedSegments?.length || 0} segments`;
    }
  }

  /**
   * Extract LTO generation from media type
   */
  private extractLTOGeneration(mediaType: string | number | undefined): number {
    if (!mediaType) return -1;

    // Convert to string if it's a number (smart parsing may convert XML numbers)
    const mediaTypeStr = typeof mediaType === 'number' ? mediaType.toString() : mediaType;

    const match = mediaTypeStr.match(/(?:LTO[-_]?)?([LM]?)(\d+)/i);
    return match ? parseInt(match[2]) : -1;
  }

  /**
   * Group media by type
   */
  private groupMediaByType(media: MediaInfo[]): Array<{ type: string; count: number }> {
    const groups: Record<string, number> = {};
    media.forEach(m => {
      const type = m.type || 'Unknown';
      groups[type] = (groups[type] || 0) + 1;
    });
    return Object.entries(groups).map(([type, count]) => ({ type, count }));
  }

  /**
   * Count media by status
   */
  private countMediaByStatus(media: MediaInfo[]): Record<string, number> {
    const counts: Record<string, number> = {};
    media.forEach(m => {
      const status = m.status || 'Unknown';
      counts[status] = (counts[status] || 0) + 1;
    });
    return counts;
  }

  /**
   * Logout and cleanup session
   */
  async logout(): Promise<void> {
    if (this.cookies.length === 0) {
      this.logger.debug('No active session to logout from');
      return;
    }

    try {
      await this.makeRequestWithCookies(QUANTUM_SCALAR_API_ENDPOINTS.LOGOUT, 'DELETE');
      this.cookies = []; // Clear cookies after logout
      this.logger.debug('Quantum Scalar logout successful');
    } catch (error) {
      this.logger.debug(`Quantum Scalar logout failed: ${error.message}`);
      // Clear cookies anyway in case of error
      this.cookies = [];
    }
  }

  /**
   * Get parser statistics for monitoring and debugging
   */
  getParserStatistics() {
    return this.dataParser.getStatistics();
  }

  /**
   * Parse external data using the integrated smart parser
   */
  async parseExternalData(data: string | Buffer, source?: string): Promise<any> {
    if ((this.config as any).debug && source) {
      this.logger.debug(`Parsing external data from ${source}`, 1);
    }

    const result = this.dataParser.parse(data);

    if (result.success) {
      return result.data;
    } else {
      throw new Error(`Failed to parse external data: ${result.error}`);
    }
  }

  /**
   * Process raw XML data specifically (useful for debugging)
   */
  async processXmlData(xmlData: string): Promise<any> {
    const parseResult = this.dataParser.parse(xmlData);

    if (!parseResult.success) {
      throw new Error(`XML processing failed: ${parseResult.error}`);
    }

    return parseResult.data;
  }

  /**
   * Map sled type to human-readable text - Figure 36
   */
  private mapSledTypeText(sledType: string | number | undefined): string {
    const type = this.safeParseInt(sledType);
    switch (type) {
      case 0: return 'Unknown';
      case 1: return 'Standard';
      case 2: return 'EDLM';
      default: return 'Unknown';
    }
  }

  /**
   * Map drive interface to human-readable text - Figure 36
   */
  private mapDriveInterfaceText(interfaceType: string | number | undefined): string {
    const type = this.safeParseInt(interfaceType);
    switch (type) {
      case 0: return 'Unknown';
      case 1: return 'SCSI';
      case 2: return 'Fibre';
      case 3: return 'SAS';
      case 4: return 'SMF';
      default: return 'Unknown';
    }
  }

  /**
   * Map drive mode to human-readable text - Figure 36
   */
  private mapDriveModeText(mode: string | number | undefined): string {
    const modeNum = this.safeParseInt(mode);
    switch (modeNum) {
      case 1: return 'Online';
      case 2: return 'Offline';
      default: return 'Unknown';
    }
  }

  /**
   * Map drive state to human-readable text - Figure 36
   */
  private mapDriveStateText(state: string | number | undefined): string {
    const stateNum = this.safeParseInt(state);
    switch (stateNum) {
      case 1: return 'Varied On';
      case 2: return 'Varied Off';
      case 3: return 'Pending Status Change';
      default: return 'Unknown';
    }
  }

  /**
   * Map drive status to human-readable text - Figure 36
   */
  private mapDriveStatusText(status: string | number | undefined): string {
    const statusNum = this.safeParseInt(status);
    switch (statusNum) {
      case 0: return 'Unknown';
      case 1: return 'Good/Operational';
      case 2: return 'Failed';
      case 3: return 'Degraded';
      case 4: return 'Not Installed';
      case 5: return 'Initializing';
      case 6: return 'Not Ready';
      case 7: return 'Firmware Updating';
      default: return 'Unknown';
    }
  }

  /**
   * Map cleaning status to human-readable text - Figure 36
   */
  private mapCleaningStatusText(cleaningStatus: string | number | undefined): string {
    const status = this.safeParseInt(cleaningStatus);
    const messages: string[] = [];

    if (status === 0) return 'Cleaning not needed';

    if (status & 1) messages.push('Cleaning recommended (periodic)');
    if (status & 2) messages.push('Cleaning required (clean now)');
    if (status & 4) messages.push('Cleaning recommended (error-based)');
    if (status & 8) messages.push('Cleaning advised (log page 3E)');

    return messages.length > 0 ? messages.join(', ') : 'Unknown';
  }

  /**
   * Map control path type to human-readable text - Figure 36
   */
  private mapControlPathTypeText(type: string | number | undefined): string {
    const typeNum = this.safeParseInt(type);
    switch (typeNum) {
      case 1: return 'None';
      case 2: return 'Standard/CP';
      case 3: return 'Basic/CPF';
      case 4: return 'Advanced/ACPF';
      case 5: return 'Multi Control Path';
      case 6: return 'Advanced Control Path IBM';
      default: return 'Unknown';
    }
  }

  /**
   * Map control path sub type to human-readable text - Figure 36
   */
  private mapControlPathSubTypeText(subType: string | number | undefined): string {
    const subTypeNum = this.safeParseInt(subType);
    switch (subTypeNum) {
      case 1: return 'None';
      case 2: return 'Active';
      case 3: return 'Standby';
      default: return 'Unknown';
    }
  }

  /**
   * Map data path to human-readable text - Figure 36
   */
  private mapDataPathText(dataPath: string | number | undefined): string {
    const pathNum = this.safeParseInt(dataPath);
    switch (pathNum) {
      case 1: return 'Standard';
      case 2: return 'Basic';
      case 3: return 'Advanced';
      case 4: return 'MultiPath';
      default: return 'Unknown';
    }
  }

  /**
   * Map encryption method to human-readable text - Figure 36
   */
  private mapEncryptionMethodText(method: string | number | undefined): string {
    const methodNum = this.safeParseInt(method);
    switch (methodNum) {
      case 0: return 'None';
      case 1: return 'AME (Application-Managed)';
      case 2: return 'LME (Library-Managed)';
      case 4: return 'SME (System-Managed)';
      default: return 'Unknown';
    }
  }

  /**
   * Map blade attached type to human-readable text - Figure 36
   */
  private mapBladeAttachedTypeText(type: string | number | undefined): string {
    const typeNum = this.safeParseInt(type);
    switch (typeNum) {
      case 0: return 'None';
      case 1: return 'FC IO Blade';
      case 2: return 'EEB';
      case 4: return 'NAS/LTFS Blade';
      case 5: return 'Windows Blade';
      case 6: return 'EMB';
      default: return 'Unknown';
    }
  }

  /**
   * Map drive license to human-readable text - Figure 36
   */
  private mapDriveLicenseText(license: string | number | undefined): string {
    const licenseNum = this.safeParseInt(license);
    switch (licenseNum) {
      case 7: return 'EKM';
      case 11: return 'SNW (Path Failover/Native Storage Networking)';
      case 15: return 'Path Failover';
      case 16: return 'Advanced Path Failover';
      case 17: return 'SKM';
      default: return 'None';
    }
  }

  /**
   * Check if drive is operational based on status and mode
   */
  private isDriveOperational(drive: any): boolean {
    return drive.mode === 1 && drive.status === 1;
  }

  /**
   * Map port type to human-readable text - Figure 176
   */
  private mapPortTypeText(type: string | number | undefined): string {
    const typeNum = this.safeParseInt(type);
    switch (typeNum) {
      case 1: return 'SCSI';
      case 2: return 'Fibre Channel';
      case 3: return 'SAS';
      default: return 'Unknown';
    }
  }

  /**
   * Map port status to human-readable text - Figure 176
   */
  private mapPortStatusText(status: string | number | undefined): string {
    const statusNum = this.safeParseInt(status);
    switch (statusNum) {
      case 0: return 'N/A';
      case 1: return 'Down';
      case 2: return 'Active';
      case 4: return 'Passive';
      default: return 'Unknown';
    }
  }

  /**
   * Map topology to human-readable text - Figure 176
   */
  private mapTopologyText(topology: string | number | undefined): string {
    const topologyNum = this.safeParseInt(topology);
    switch (topologyNum) {
      case -1:
      case 0: return 'N/A';
      case 1: return 'Loop Preferred (LN)';
      case 2: return 'P2P/Fabric (N)';
      case 3: return 'Loop (L)';
      case 4: return 'P2P/Fabric Preferred (NL)';
      default: return 'Unknown';
    }
  }

  /**
   * Map speed to human-readable text - Figure 176
   */
  private mapSpeedText(speed: string | number | undefined, portType?: string | number): string {
    const speedNum = this.safeParseInt(speed);
    const typeNum = this.safeParseInt(portType);

    switch (speedNum) {
      case -1: return 'N/A';
      case 0: return 'Auto';
      case 1:
        return typeNum === 1 ? '1 MB/s' : '1 Gb/s';
      case 2:
        return typeNum === 1 ? '2 MB/s' : '2 Gb/s';
      case 4:
        return typeNum === 1 ? '4 MB/s' : '4 Gb/s';
      case 8:
        return typeNum === 1 ? '8 MB/s' : '8 Gb/s';
      default: return 'Unknown';
    }
  }

  /**
   * Map loop ID to human-readable text - Figure 176
   */
  private mapLoopIdText(loopId: string | number | undefined): string {
    const loopNum = this.safeParseInt(loopId);
    switch (loopNum) {
      case -1: return 'Cannot determine';
      case 0: return 'Soft (Auto)';
      case 126: return 'Soft';
      default: {
        if (loopNum >= 1 && loopNum <= 125) {
          return `Hard (${loopNum})`;
        }
        return 'Invalid';
      }
    }
  }

  /**
   * Get speed unit based on port type - Figure 176
   */
  private getSpeedUnit(portType: string | number | undefined): string {
    const typeNum = this.safeParseInt(portType);
    switch (typeNum) {
      case 1: return 'MB/s'; // SCSI
      case 2: return 'Gb/s'; // Fibre Channel
      case 3: return 'Gb/s'; // SAS
      default: return 'Unknown';
    }
  }

  /**
   * Format port address based on type
   */
  private formatPortAddress(port: any): string {
    if (!port.address) return 'Unknown';

    const typeNum = this.safeParseInt(port.type);
    switch (typeNum) {
      case 2: // Fibre Channel - format as WWPN
        return this.formatWWPN(port.address);
      case 1: // SCSI
      case 3: // SAS
      default:
        return port.address;
    }
  }

  /**
   * Format WWPN address
   */
  private formatWWPN(address: string): string {
    if (!address || address.length < 16) return address;
    // Format as XX:XX:XX:XX:XX:XX:XX:XX
    return address.match(/.{2}/g)?.join(':') || address;
  }

  /**
   * Check if port is operational
   */
  private isPortOperational(port: any): boolean {
    return this.safeParseInt(port.status) === 2; // Active
  }

  /**
   * Check if port configuration matches requested settings
   */
  private isPortConfigurationMatch(port: any): boolean {
    let matches = true;

    if (port.speed && port.speed.actual !== port.speed.requested) {
      matches = false;
    }

    if (port.topology && port.topology.actual !== port.topology.requested) {
      matches = false;
    }

    if (port.loop && port.loop.actual !== port.loop.requested) {
      matches = false;
    }

    return matches;
  }

  /**
   * Get port type category for UI grouping
   */
  private getPortTypeCategory(portType: string | number | undefined): string {
    const typeNum = this.safeParseInt(portType);
    switch (typeNum) {
      case 1: return 'scsi';
      case 2: return 'fc';
      case 3: return 'sas';
      default: return 'unknown';
    }
  }

  /**
   * Find drive number by serial number
   */
  private findDriveNumber(serialNumber: string): number | undefined {
    const drive = this.collectedData.drives?.find((d: any) => d.logicalSerialNumber === serialNumber);
    return drive?.driveNumber ? this.safeParseInt(drive.driveNumber) : undefined;
  }

  /**
   * Find drive object by serial number
   */
  private findDriveBySerial(serialNumber: string): any {
    return this.collectedData.drives?.find((d: any) => d.logicalSerialNumber === serialNumber);
  }

  /**
   * Map IE Station status to human-readable text - Figure 111
   */
  private mapIEStationStatusText(status: string | number | undefined): string {
    const statusNum = this.safeParseInt(status);
    switch (statusNum) {
      case 1: return 'Locked';
      case 2: return 'Unlocked';
      default: return 'Unknown';
    }
  }

  /**
   * Map IE Station mode to human-readable text - Figure 111
   */
  private mapIEStationModeText(mode: string | number | undefined): string {
    const modeNum = this.safeParseInt(mode);
    switch (modeNum) {
      case 1: return 'Online';
      case 2: return 'Offline';
      default: return 'Unknown';
    }
  }

  /**
   * Map IE Station state to human-readable text - Figure 111
   */
  private mapIEStationStateText(state: string | number | undefined): string {
    const stateNum = this.safeParseInt(state);
    switch (stateNum) {
      case 1: return 'Varied On';
      case 2: return 'Varied Off';
      default: return 'Unknown';
    }
  }

  /**
   * Check if IE Station is operational
   */
  private isIEStationOperational(ieStation: any): boolean {
    // IE Station is operational if it's online (mode=1) and varied on (state=1)
    return this.safeParseInt(ieStation.mode) === 1 && this.safeParseInt(ieStation.state) === 1;
  }

  /**
   * Map Tower mode to human-readable text - Figure 226
   */
  private mapTowerModeText(mode: string | number | undefined): string {
    const modeNum = this.safeParseInt(mode);
    switch (modeNum) {
      case 1: return 'Online';
      case 2: return 'Offline';
      default: return 'Unknown';
    }
  }

  /**
   * Map Tower state to human-readable text - Figure 226
   */
  private mapTowerStateText(state: string | number | undefined): string {
    const stateNum = this.safeParseInt(state);
    switch (stateNum) {
      case 1: return 'Varied On';
      case 2: return 'Varied Off';
      default: return 'Unknown';
    }
  }

  /**
   * Map Tower status to human-readable text - Figure 226
   */
  private mapTowerStatusText(status: string | number | undefined): string {
    const statusNum = this.safeParseInt(status);
    switch (statusNum) {
      case 1: return 'Not Present';
      case 2: return 'Failed';
      case 3: return 'Not Ready';
      case 4: return 'Initializing';
      case 5: return 'Ready/Operational';
      default: return 'Unknown';
    }
  }

  /**
   * Check if Tower is operational
   */
  private isTowerOperational(tower: any): boolean {
    // Tower is operational if Ready/Operational (status=5), Online (mode=1) and Varied On (state=1)
    return this.safeParseInt(tower.status) === 5 &&
      this.safeParseInt(tower.mode) === 1 &&
      this.safeParseInt(tower.state) === 1;
  }

  /**
   * Get Tower health status
   */
  private getTowerHealthStatus(tower: any): string {
    if (this.safeParseInt(tower.status) === 2) return 'Failed';
    if (this.safeParseInt(tower.status) === 3) return 'Not Ready';
    if (this.safeParseInt(tower.status) === 4) return 'Initializing';
    if (this.safeParseInt(tower.status) === 1) return 'Not Present';
    if (this.isTowerOperational(tower)) return 'Operational';
    if (this.safeParseInt(tower.mode) === 2) return 'Offline';
    if (this.safeParseInt(tower.state) === 2) return 'Varied Off';
    return 'Unknown';
  }

  /**
 * Get Tower summary message
 */
  private getTowerSummary(tower: any): string {
    const id = tower.id || 'Unknown';
    const scanner = this.parseBooleanValue(tower.scannerPresent) ? 'Scanner present' : 'No scanner';
    const door = this.parseBooleanValue(tower.doorOpened) ? 'Door open' : 'Door closed';

    if (this.isTowerOperational(tower)) {
      return `Tower ${id} operational - ${scanner}, ${door}`;
    }

    const statusText = this.mapTowerStatusText(tower.status);
    return `Tower ${id}: ${statusText} - ${scanner}, ${door}`;
  }



  /**
   * Map RAS Group to human-readable text - Figure 179
   */
  private mapRasGroupText(group: string | number | undefined): string {
    const groupNum = this.safeParseInt(group);
    switch (groupNum) {
      case 0: return 'All';
      case 1: return 'Connectivity'; // i6000 only
      case 2: return 'Control';
      case 3: return 'Media';
      case 4: return 'Drives';
      case 5: return 'Power'; // i6000 only
      case 6: return 'Robotics'; // i6000 only
      case 7: return 'Library'; // i3/i6/i6H only
      default: return 'Unknown';
    }
  }

  /**
   * Map RAS Ticket State to human-readable text - Figure 185
   */
  private mapRasTicketStateText(state: string | number | undefined): string {
    const stateNum = this.safeParseInt(state);
    switch (stateNum) {
      case 1: return 'New';
      case 2: return 'Open';
      case 3: return 'Suspended';
      case 4: return 'Closed';
      case 5: return 'Verified';
      default: return 'Unknown';
    }
  }

  /**
   * Map RAS Severity to human-readable text - Figure 184
   */
  private mapRasSeverityText(severity: string | number | undefined): string {
    const severityNum = this.safeParseInt(severity);
    switch (severityNum) {
      case 1: return 'Critical';
      case 2: return 'Degraded';
      case 3: return 'Warning';
      case 4: return 'Attention';
      case 5: return 'Informational';
      default: return 'Unknown';
    }
  }

  /**
   * Get RAS Event summary message
   */
  private getRasEventSummary(ticket: any): string {
    const ticketId = ticket.ticketId || 'Unknown';
    const severity = this.mapRasSeverityText(ticket.severity);
    const group = this.mapRasGroupText(ticket.groupStatus?.group);
    const state = this.mapRasTicketStateText(ticket.RASTicketState?.state || ticket.state);
    const description = ticket.description || 'No description';

    return `${severity} ${group} Issue #${ticketId}: ${description} (${state})`;
  }

  /**
 * Get RAS Event health impact
 */
  private getRasEventHealthImpact(ticket: any): string {
    const severity = this.safeParseInt(ticket.severity);
    const group = this.safeParseInt(ticket.groupStatus?.group);

    if (severity === 1) { // Critical
      return 'High - Immediate attention required';
    } else if (severity === 2) { // Degraded
      return 'Medium - Performance may be affected';
    } else if (group === 4) { // Drives
      return 'Medium - Drive operations may be impacted';
    } else if (group === 6) { // Robotics
      return 'Medium - Robot operations may be impacted';
    } else {
      return 'Low - Monitor for escalation';
    }
  }

  /**
   * Map Media Type to human-readable text - Figure 138
   */
  private mapMediaTypeText(mediaType: string | number | undefined): string {
    const typeNum = this.safeParseInt(mediaType);
    switch (typeNum) {
      case 2: return 'LTO1';
      case 3: return 'LTO2';
      case 4: return 'LTO3';
      case 5: return 'LTO4';
      case 6: return 'LTO5';
      case 7: return 'LTO6';
      case 8: return 'LTO7';
      case 9: return 'LTO8';
      case 10: return 'LTO9';
      case 20: return 'Cleaning';
      default: return 'Unknown';
    }
  }

  /**
   * Map Media Type for legacy compatibility
   */
  private mapMediaType(mediaType: string | number | undefined): string {
    return this.mapMediaTypeText(mediaType);
  }

  /**
   * Map Cartridge Type for legacy compatibility
   */
  private mapCartridgeType(cartridgeType: string | number | undefined): string {
    return this.mapCartridgeTypeText(cartridgeType);
  }

  /**
   * Map Access Status for legacy compatibility
   */
  private mapAccessStatus(accessStatus: string | number | undefined): string {
    return this.mapAccessStatusText(accessStatus);
  }

  /**
   * Map Cartridge Type to human-readable text - Figure 138
   */
  private mapCartridgeTypeText(cartridgeType: string | number | undefined): string {
    const typeNum = this.safeParseInt(cartridgeType);
    switch (typeNum) {
      case 0: return 'Data';
      case 1: return 'Cleaning';
      case 2: return 'FUP';
      case 3: return 'Diagnostic';
      default: return 'Unknown';
    }
  }

  /**
   * Map IE Status to human-readable text - Figure 138
   */
  private mapIEStatusText(ieStatus: string | number | undefined): string {
    const statusNum = this.safeParseInt(ieStatus);
    switch (statusNum) {
      case 0: return 'None';
      case 1: return 'Shared';
      case 2: return 'System Partition';
      default: return 'Unknown';
    }
  }

  /**
   * Map Access Status to human-readable text - Figure 138
   */
  private mapAccessStatusText(accessStatus: string | number | undefined): string {
    const statusNum = this.safeParseInt(accessStatus);
    switch (statusNum) {
      case 0: return 'Accessible';
      case 1: return 'Loaded in unavailable drive';
      case 2: return 'Loaded in unavailable robot';
      case 3: return 'Ejected/Open IE';
      case 4: return 'Sequestered';
      case 5: return 'Logically Blocked';
      case 6: return 'Varied Off Tower, Drive, or Robot';
      case 7: return 'Defective Element';
      default: return 'Unknown';
    }
  }

  /**
   * Get Media operational status
   */
  private isMediaOperational(media: any): boolean {
    // Media is operational if accessible and not blocked
    return this.parseBooleanValue(media.accessible) &&
      this.safeParseInt(media.accessStatus) === 0;
  }

  /**
   * Get Media status
   */
  private getMediaStatus(media: any): string {
    if (!this.parseBooleanValue(media.accessible)) return 'Not Accessible';
    if (this.safeParseInt(media.accessStatus) !== 0) return this.mapAccessStatusText(media.accessStatus);
    return 'Available';
  }

  /**
   * Get Media summary
   */
  private getMediaSummary(media: any): string {
    const barcode = media.barcode || 'Unknown';
    const type = this.mapCartridgeTypeText(media.cartridgeType);
    const mediaType = this.mapMediaTypeText(media.mediaType);
    const owner = media.currentOwner !== 'N/A' ? ` (${media.currentOwner})` : '';
    const encryption = media.encryption === 'Encrypted' ? ' [Encrypted]' : '';
    const worm = this.parseBooleanValue(media.isWorm) ? ' [WORM]' : '';

    return `${type} ${mediaType} cartridge ${barcode}${owner}${encryption}${worm}`;
  }

  /**
   * Cleanup session and resources
   * Call this when all operations are complete
   */
  async cleanup(): Promise<void> {
    await this.logout();
    this.collectedData = {};

    // Log parser statistics if debug is enabled
    if ((this.config as any).debug) {
      const stats = this.dataParser.getStatistics();
      if (stats.totalParseOperations > 0) {
        this.logger.debug(
          `Parser statistics: ${stats.totalParseOperations} operations, ` +
          `${stats.xmlToJsonConversions} XML conversions, ` +
          `${stats.successfulParses}/${stats.totalParseOperations} successful`, 1
        );
      }
    }
  }
}