/**
 * IBM TS3500 Tape Library Collector
 * Collects data via SNMP protocol from TS3500 tape library
 *
 * Multi-frame architecture with sequential SNMP bulk walks
 * Uses 3 SNMP MIB bases (IBM Proprietary, IBM Automation, SNIA-SML)
 */

import * as snmp from 'net-snmp';
import * as fs from 'fs';
import * as path from 'path';
import { BaseCollector } from '../tape-core/base/BaseCollector';
import { ServiceLogger } from '../ts-modules/ServiceLogger';
import { ServiceClient } from '../ts-modules/ServiceClient';
import { SNMPClient } from '../ts-modules/SNMPClient';
import { UtilityFunctions } from '../ts-modules/UtilityFunctions';
import {
    TapeTaskInfo,
    TapeLibraryData,
    LibraryInfo,
    DriveInfo,
    MediaInfo,
    EventInfo
} from '../tape-core/interfaces/TapeTypes';
import { TapeArchitecture } from '../tape-core/models/TapeModels';
import { TS3500OIDs } from './TS3500OIDs';
import { TS3500ArchitectureBuilder, ArchitectureItem } from './TS3500ArchitectureBuilder';
import { TS3500ConfigurationManager } from './TS3500ConfigurationManager';
import { TS3500PerformanceManager } from './TS3500PerformanceManager';
import { TS3500StatusMapper } from './TS3500StatusMapper';

/**
 * TS3500 Collector implementation
 */
export class TS3500Collector extends BaseCollector {
    private snmpClient: SNMPClient;
    private architectureBuilder: TS3500ArchitectureBuilder;
    private configurationManager: TS3500ConfigurationManager;
    private performanceManager: TS3500PerformanceManager;
    private statusMapper: TS3500StatusMapper;

    // Collected data storage
    private collectedData: {
        library: any;
        frames: any[];
        drives: any[];
        fcPorts: any[];
        storageLocations: any[]; // All storage locations (slots, drives, I/E ports) - NOT in architecture, only in config
        logicalLibraries: any[];
    };

    constructor(taskInfo: TapeTaskInfo, serviceClient: ServiceClient, logger: ServiceLogger) {
        super(taskInfo, serviceClient, logger);

        // Initialize SNMP client (using SNMP fields from config)
        // 10s timeout with 0 retries = max 10s per individual SNMP request
        // - Native snmpwalk: 10s total execution limit (enough for frame/drive tables)
        // - net-snmp subtree: 10s per GetBulk batch (enough for 1018-entry columns)
        // - Non-existent tables: detected in max 10s (FC ports use scalar pre-check)
        const snmpTimeout = this.config.snmpTimeout || 10000;
        const snmpRetries = this.config.snmpRetries ?? 0;
        const snmpMaxRepetitions = this.config.snmpMaxRepetitions || 10;

        this.snmpClient = new SNMPClient(
            {
                host: this.config.snmpHost || this.config.host,
                port: this.config.snmpPort || 161,
                community: this.config.snmpCommunity || 'public',
                version: snmp.Version2c,
                timeout: snmpTimeout,
                retries: snmpRetries,
                maxRepetitions: snmpMaxRepetitions
            },
            this.logger
        );

        this.logger.debug(`SNMP client initialized with timeout=${snmpTimeout}ms, retries=${snmpRetries}, maxRepetitions=${snmpMaxRepetitions}`, 1);

        // Initialize managers with proper config
        const builderConfig = {
            hostcfg_id: this.config.hostcfg_id,
            hostalias: this.config.hostalias,
            hw_type: this.config.libraryType
        };
        this.architectureBuilder = new TS3500ArchitectureBuilder(builderConfig);
        this.configurationManager = new TS3500ConfigurationManager(builderConfig);
        this.performanceManager = new TS3500PerformanceManager(builderConfig);
        this.statusMapper = new TS3500StatusMapper();

        // Initialize collected data
        this.collectedData = {
            library: {},
            frames: [],
            drives: [],
            fcPorts: [],
            storageLocations: [],
            logicalLibraries: []
        };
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
     * Test SNMP connection
     */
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
        this.logger.debug('Testing SNMP connection...', 1);

        const isConnected = await this.snmpClient.testConnection();
        if (!isConnected) {
            throw new Error('SNMP connection test failed');
        }

        this.logger.debug('SNMP connection successful', 1);
    }

    /**
     * Collect all data from TS3500 via SNMP
     */
    async collectData(): Promise<TapeLibraryData> {
        this.logger.debug('Starting TS3500 data collection via SNMP', 1);

        try {
            // Collect all SNMP data (sequential bulk walks)
            await this.collectAllData();

            // Build TapeLibraryData structure
            const data: TapeLibraryData = {
                library: this.collectedData.library as LibraryInfo,
                drives: this.collectedData.drives as DriveInfo[],
                media: [] as MediaInfo[], // Slots not collected via SNMP (too slow)
                events: [] as EventInfo[], // TS3500 doesn't have events via SNMP
                collectionTimestamp: new Date().toISOString(),
                timestamp: Date.now()
            };

            // Attach TS3500 specific data (preserved for internal use)
            (data as any).frames = this.collectedData.frames;
            (data as any).fcPorts = this.collectedData.fcPorts;
            (data as any).storageLocations = []; // No longer collected (replaced by GETBULK + scalars)
            (data as any).logicalLibraries = this.collectedData.logicalLibraries;

            const drivesWithMedia = data.drives.filter((d: any) => d.mediaLoaded).length;
            this.logger.debug(`Data collection completed: ${data.drives.length} drives (${drivesWithMedia} with media)`, 1);

            return data;
        } catch (error) {
            this.logger.error(`Data collection failed: ${error.message}`);
            throw error;
        }
    }

    /**
     * Generate architecture data for storage
     * NOTE: Storage locations are NOT included in architecture (per user requirement)
     */
    generateArchitecture(data: TapeLibraryData): TapeArchitecture {
        return this.architectureBuilder.build({
            library: data.library,
            drives: data.drives,
            frames: (data as any).frames || [],
            fcPorts: (data as any).fcPorts || [],
            logicalLibraries: (data as any).logicalLibraries || []
        });
    }

    /**
     * Generate configuration data for storage
     * NOTE: Storage locations ARE included in configuration (all slots, drives, I/E ports)
     */
    generateConfiguration(data: TapeLibraryData): any {
        return this.configurationManager.generateConfiguration({
            library: data.library,
            drives: data.drives,
            frames: (data as any).frames || [],
            fcPorts: (data as any).fcPorts || [],
            storageLocations: (data as any).storageLocations || [], // ALL locations for config
            logicalLibraries: (data as any).logicalLibraries || []
        });
    }

    /**
     * Generate performance metrics
     */
    generatePerformance(data: TapeLibraryData): any {
        return this.performanceManager.generatePerformance({
            library: data.library,
            drives: data.drives,
            fcPorts: (data as any).fcPorts || []
        });
    }

    /**
     * Generate health status
     * Returns two formats:
     * - statuses: Array for saveStatus (health_status table)
     * - data: Object for saveConfJSON (item_properties table with health_status_data wrapper)
     */
    generateHealthStatus(data: TapeLibraryData): any {
        const statuses: any[] = [];
        const tableData: any = {
            library: { label: 'Library', data: [] },
            frames: { label: 'Frames', data: [] },
            drives: { label: 'Drives', data: [] },
            logicalLibraries: { label: 'Logical Libraries', data: [] },
            powerSupplies: { label: 'Power Supplies', data: [] }
        };

        // IMPORTANT: All status values sent to the API must be normalized to valid
        // database enum values: 'ok', 'warning', 'error', 'unknown'
        // SNIA statuses like 'degraded', 'stressed' etc. are NOT valid DB values.
        const normalize = TS3500StatusMapper.normalizeForHealthStatus;

        // Library health status
        const library = data.library as any;
        const libraryStatusRaw = this.statusMapper.mapLibraryStatus(library.statusRaw || 1);
        const libraryStatus = normalize(libraryStatusRaw);

        tableData.library.data.push({
            name: `${library.model || 'TS3500'} Library`,
            item_id: this.config.hostcfg_id,
            status: libraryStatus,
            data: `${libraryStatus === 'ok' ? 'The library status is normal.' : libraryStatus === 'warning' ? 'The library status is a warning.' : 'The library status is not normal.'}`
        });

        statuses.push({
            item_id: this.config.hostcfg_id,
            status: libraryStatus
        });

        // Drive health statuses
        for (const driveData of data.drives) {
            const drive = driveData as any;
            const driveId = `${this.config.hostcfg_id}_drive_${drive.name}`;
            //console.log(`Drive ${drive.name} | ${drive.healthStatusRaw}`);
            //console.log(`Drive ${drive.name} | ${TS3500StatusMapper.getDescription(drive.healthStatusRaw)}`);
            const driveStatusRaw = this.statusMapper.mapDriveStatus(drive.healthStatusRaw);
            let driveStatus = normalize(driveStatusRaw);

            // Determine drive readiness message and override status if cleaning needed
            let driveMessage = '';
            if (driveStatus === 'error') {
                driveMessage = TS3500StatusMapper.getDescription(drive.healthStatusRaw);
            } else {
                if (drive.needsCleaning) {
                    driveMessage = 'Drive needs cleaning';
                    driveStatus = 'warning';
                } else {
                    driveMessage = `Drive is online ${drive.mediaLoaded ? 'with a cartridge' : 'without a cartridge'}`;
                }
            }

            tableData.drives.data.push({
                name: drive.name,
                item_id: driveId,
                status: driveStatus,
                location: `Frame ${drive.frameNumber}, Row ${drive.rowNumber}`,
                data: driveMessage
            });

            statuses.push({
                item_id: driveId,
                status: driveStatus
            });
        }

        // Frame health statuses
        if ((data as any).frames) {
            for (const frame of (data as any).frames) {
                //console.log(`Frame ${frame.serialNumber} | ${frame.name}`);
                const frameId = `${this.config.hostcfg_id}_frame_${frame.frameId}`;
                const frameStatus = normalize(frame.operationalStatus);

                tableData.frames.data.push({
                    name: `Frame ${frame.name}`,
                    item_id: frameId,
                    status: frameStatus,
                    location: '',//frame.name,
                    data: ``
                });

                statuses.push({
                    item_id: frameId,
                    status: frameStatus
                });

                // Power Supply health statuses
                // PS status: 1=notInstalled, 2=ok, 3=notOk
                // Only create health status for installed PS (status >= 2)
                //console.log(`Frame ${frame.frameId} | ${frame.name} | PS1: ${frame.ps1Status} | PS2: ${frame.ps2Status}`);

                if (frame.ps1StatusRaw && frame.ps1StatusRaw >= 2 && frame.ps1Status !== 'notInstalled') {
                    const ps1Id = `${this.config.hostcfg_id}_powerSupply_${frame.frameId}PSa`;
                    const ps1Status = normalize(frame.ps1Status);

                    tableData.powerSupplies.data.push({
                        name: `${frame.name} Power Supply A`,
                        item_id: ps1Id,
                        status: ps1Status,
                        location: `Frame ${frame.name}`,
                        data: ``
                    });

                    statuses.push({
                        item_id: ps1Id,
                        status: ps1Status
                    });
                }

                if (frame.ps2StatusRaw && frame.ps2StatusRaw >= 2 && frame.ps2Status !== 'notInstalled') {
                    const ps2Id = `${this.config.hostcfg_id}_powerSupply_${frame.frameId}PSb`;
                    const ps2Status = normalize(frame.ps2Status);

                    tableData.powerSupplies.data.push({
                        name: `${frame.name} Power Supply B`,
                        item_id: ps2Id,
                        status: ps2Status,
                        location: `Frame ${frame.name}`,
                        data: ``
                    });

                    statuses.push({
                        item_id: ps2Id,
                        status: ps2Status
                    });
                }
            }
        }

        // Logical Libraries health statuses
        // NOTE: Logical libraries do NOT affect overall library health status
        // They are tracked separately for informational purposes
        if ((data as any).logicalLibraries) {
            for (const logLib of (data as any).logicalLibraries) {
                const logLibId = `${this.config.hostcfg_id}_loglib_${logLib.index}`;
                const logLibStatusRaw = logLib.operationalStatus || 'unknown';
                const logLibStatus = normalize(logLibStatusRaw);

                // Build data message with resource allocation information
                let dataMessage = logLib.description || '';
                if (logLib.allocatedDrives > 0 || logLib.allocatedCartridges > 0) {
                    dataMessage = `Partition is assigned ${logLib.allocatedDrives} drive(s) and up to ${logLib.allocatedCartridges} cartridges.`;
                }

                tableData.logicalLibraries.data.push({
                    name: logLib.name || `LogicalLib-${logLib.index}`,
                    item_id: logLibId,
                    status: logLibStatus,
                    location: '',
                    data: dataMessage
                });

                // Note: We add to statuses array but filter them out when calculating overall status
                statuses.push({
                    item_id: logLibId,
                    status: logLibStatus,
                    isLogicalLibrary: true // Flag to exclude from overall calculation
                });
            }
        }

        // Determine overall status from normalized values
        // NOTE: Exclude logical library statuses from overall calculation
        const allStatuses = statuses
            .filter(s => !s.isLogicalLibrary)
            .map(s => s.status);

        // NOTE: we only check for warning statuses, not error statuses, Overall status from devic is deprecated, we only use warning statuses
        //const hasError = allStatuses.some(s => s === 'error');
        const hasWarning = allStatuses.some(s => s === 'warning');
        //const overallStatus = hasError ? 'error' : (hasWarning ? 'warning' : 'ok');
        const overallStatus = libraryStatus === 'error' ? 'error' : (hasWarning ? 'warning' : 'ok');

        // Return structured health status (TS4500-like format)
        return {
            statuses: statuses,
            data: {
                [this.config.hostcfg_id]: {
                    health_status_data: {
                        tableData: [tableData],
                        timestamp: Math.floor(Date.now() / 1000),
                        overallStatus: overallStatus
                    }
                }
            }
        };
    }



    /**
     * Get SNMP debug command for manual testing
     */
    getSNMPDebugCommand(): string {
        const host = this.config.snmpHost || this.config.host;
        const community = this.config.snmpCommunity || 'public';
        const port = this.config.snmpPort || 161;
        return `snmpwalk -v2c -c ${community} ${host}:${port} ${TS3500OIDs.IBM_AUTO_BASE}`;
    }

    /**
     * Cleanup resources (required by BaseCollector)
     */
    async cleanup(): Promise<void> {
        this.logger.debug('Cleaning up TS3500 collector resources', 1);
        // Close SNMP session if needed
        if (this.snmpClient) {
            this.snmpClient.close();
        }
    }

    /**
     * Collect all SNMP data sequentially
     */
    private async collectAllData(): Promise<void> {
        this.logger.debug('Collecting SNMP data...', 1);

        // 1. Library Information
        this.collectedData.library = await this.collectLibraryInfo();

        // 2. Frames Information
        this.collectedData.frames = await this.collectFrames();

        // 3. Drives Information (includes drive-level FC ports)
        this.collectedData.drives = await this.collectDrives();

        // 3a. Update library installed drives count from actual drive data
        // (Don't rely on .182 OID which may be empty)
        this.collectedData.library.installedDrives = this.collectedData.drives.length;
        this.collectedData.library.emptyDriveSlots =
            (this.collectedData.library.driveSlotCapacity || 0) - this.collectedData.drives.length;

        // 4. FC Ports Information (Library-level SNIA FC Port table)
        this.collectedData.fcPorts = await this.collectFCPorts();

        // 5. Logical Libraries (Partitions) - collected BEFORE storage locations
        // (small table, should not be delayed by heavy storage location walks)
        // NOTE: In TS3500, changerDevices represent logical libraries (partitions)
        // Physical medium changers (robots) are internal and not exposed via SNMP
        this.collectedData.logicalLibraries = await this.collectLogicalLibraries();

        // 6. Storage Media Locations - DISABLED (heavy walk replaced by GETBULK in collectDrives)
        // Media summary comes from SNIA scalars (NUM_STORAGE_LOCATIONS, NUM_PHYSICAL_MEDIAS)
        // collected in collectLibraryInfo(). Drive media detection uses GETBULK in collectDrives().
        // this.collectedData.storageLocations = await this.collectStorageLocations();
        this.collectedData.storageLocations = []; // Empty - no longer collected

        // 7. Calculate overall library status from components
        this.collectedData.library.statusRaw = TS3500StatusMapper.calculateLibraryStatus({
            frames: this.collectedData.frames,
            drives: this.collectedData.drives,
            logicalLibraries: this.collectedData.logicalLibraries
        });

        // Count drives with media loaded (from GETBULK detection in collectDrives)
        const drivesWithMedia = this.collectedData.drives.filter((d: any) => d.mediaLoaded).length;

        // Count drive-level FC ports
        const driveFCPorts = this.collectedData.drives.reduce((sum, drive) => {
            return sum + (drive.fcPorts?.length || 0);
        }, 0);

        this.logger.debug(
            `Collected: ${this.collectedData.frames.length} frames, ` +
            `${this.collectedData.drives.length} drives (${this.collectedData.library.installedDrives} installed, ${drivesWithMedia} with media, ${driveFCPorts} FC ports), ` +
            `${this.collectedData.fcPorts.length} library-level FC ports, ` +
            `${this.collectedData.logicalLibraries.length} logical libraries, ` +
            `${this.collectedData.library.totalLocations || 0} locations (${this.collectedData.library.mediaCount || 0} media) from scalars`, 1
        );
    }

    /**
     * Helper: Convert SNMP value to string (handles Buffer objects)
     */
    private snmpValueToString(value: any): string {
        if (!value) return '';
        if (Buffer.isBuffer(value)) {
            return value.toString('utf8');
        }
        return String(value);
    }

    /**
     * Helper: Convert SNMP value to integer
     */
    private snmpValueToInt(value: any): number {
        if (!value) return 0;
        if (Buffer.isBuffer(value)) {
            const str = value.toString('utf8');
            return parseInt(str) || 0;
        }
        return parseInt(value) || 0;
    }

    /**
     * Collect library information using bulk SNMP GET
     * Returns library configuration including:
     * - driveSlotCapacity: Maximum number of drive slots (from .257)
     * - installedDrives: Actually installed drives (calculated from drive table walk)
     * - ieStationCapacity: Maximum IE station slots
     *
     * NOTE: Installed drives count is calculated from actual drive table walk,
     * NOT from .182 OID which may be empty on some devices
     */
    private async collectLibraryInfo(): Promise<any> {
        this.logger.debug('Collecting library info (bulk GET)...', 1);

        try {
            // Collect all library OIDs in a single bulk request
            const libraryOIDs = [
                // Standard SNMP System
                TS3500OIDs.SYSTEM_DESCRIPTION,
                TS3500OIDs.SYSTEM_NAME,
                TS3500OIDs.SYSTEM_LOCATION,

                // IBM Automation Query MIB (.257)
                TS3500OIDs.LIB_FRAMES,
                TS3500OIDs.LIB_LOGICAL_LIBS,
                TS3500OIDs.LIB_COLUMNS,
                TS3500OIDs.LIB_DRIVES,          // Drive SLOTS (capacity, not installed)
                TS3500OIDs.LIB_IE_STATIONS,
                TS3500OIDs.LIB_VIO_ENABLED,
                TS3500OIDs.LIB_ENCRYPTION,
                TS3500OIDs.LIB_PATH_FAILOVER,

                // SNIA-SML MIB (.14851) - Product Group
                TS3500OIDs.PRODUCT_NAME,
                TS3500OIDs.PRODUCT_ID,
                TS3500OIDs.PRODUCT_VENDOR,
                TS3500OIDs.PRODUCT_VERSION,
                TS3500OIDs.PRODUCT_ELEMENT_NAME,

                // SNIA counts (scalars - no table walk needed)
                TS3500OIDs.NUM_CHANGERS,            // SNIA changer count
                TS3500OIDs.NUM_STORAGE_LOCATIONS,   // Total storage media locations
                TS3500OIDs.NUM_PHYSICAL_MEDIAS      // Total physical medias present
            ];

            const results = await this.snmpClient.getMultipleAsMap(libraryOIDs);

            // Extract values from the Map with safe fallbacks
            const sysDescr = results.get(TS3500OIDs.SYSTEM_DESCRIPTION);
            const sysName = results.get(TS3500OIDs.SYSTEM_NAME);
            const sysLocation = results.get(TS3500OIDs.SYSTEM_LOCATION);
            const frameCount = results.get(TS3500OIDs.LIB_FRAMES);
            const logicalLibs = results.get(TS3500OIDs.LIB_LOGICAL_LIBS);
            const totalSlots = results.get(TS3500OIDs.LIB_COLUMNS);
            const driveSlotCapacity = results.get(TS3500OIDs.LIB_DRIVES);
            const ieStationCapacity = results.get(TS3500OIDs.LIB_IE_STATIONS);
            const robotCount = results.get(TS3500OIDs.NUM_CHANGERS);
            const numStorageLocations = results.get(TS3500OIDs.NUM_STORAGE_LOCATIONS);
            const numPhysicalMedias = results.get(TS3500OIDs.NUM_PHYSICAL_MEDIAS);
            const vioEnabled = results.get(TS3500OIDs.LIB_VIO_ENABLED);
            const encryption = results.get(TS3500OIDs.LIB_ENCRYPTION);
            const pathFailover = results.get(TS3500OIDs.LIB_PATH_FAILOVER);

            // SNIA Product info
            const productName = results.get(TS3500OIDs.PRODUCT_NAME);
            const productId = results.get(TS3500OIDs.PRODUCT_ID);
            const productVendor = results.get(TS3500OIDs.PRODUCT_VENDOR);
            const productVersion = results.get(TS3500OIDs.PRODUCT_VERSION);
            const productElementName = results.get(TS3500OIDs.PRODUCT_ELEMENT_NAME);

            const driveSlotCapacityInt = this.snmpValueToInt(driveSlotCapacity);

            return {
                // Basic identification
                serialNumber: this.snmpValueToString(sysName) || 'Unknown',
                model: 'TS3500',
                firmwareVersion: this.snmpValueToString(sysDescr) || 'Unknown',
                location: this.snmpValueToString(sysLocation) || '',
                statusRaw: 2, // Default OK status (SNIA: 2=ok)

                // SNIA Product Group (.14851.3.1.3)
                productName: this.snmpValueToString(productName) || '',
                productId: this.snmpValueToString(productId) || '',
                productVendor: this.snmpValueToString(productVendor) || '',
                productVersion: this.snmpValueToString(productVersion) || '',
                productElementName: this.snmpValueToString(productElementName) || '',

                // Frame/Chassis
                frameCount: this.snmpValueToInt(frameCount),
                logicalLibraries: this.snmpValueToInt(logicalLibs),

                // Storage Slots
                totalSlots: this.snmpValueToInt(totalSlots),
                occupiedSlots: 0, // Will be calculated from media inventory
                availableSlots: this.snmpValueToInt(totalSlots),

                // Drives (capacity from .257, installed will be calculated from drive table)
                driveSlotCapacity: driveSlotCapacityInt,  // Max drive slots
                installedDrives: 0,                       // Will be set from actual drive count
                emptyDriveSlots: driveSlotCapacityInt,    // Will be recalculated after drive collection

                // Import/Export Stations
                ieStationCapacity: this.snmpValueToInt(ieStationCapacity),

                // Robots (from SNIA changers)
                robotCount: this.snmpValueToInt(robotCount),

                // Media (from SNIA scalars - no table walk needed)
                mediaCount: this.snmpValueToInt(numPhysicalMedias),
                totalLocations: this.snmpValueToInt(numStorageLocations),

                // Features
                vioEnabled: this.snmpValueToInt(vioEnabled) === 1,
                encryptionLicensed: this.snmpValueToInt(encryption) === 1,
                pathFailoverLicensed: this.snmpValueToInt(pathFailover) === 1
            };
        } catch (error) {
            this.logger.error(`Failed to collect library info: ${error.message}`);
            return {
                serialNumber: 'Unknown',
                model: 'TS3500',
                statusRaw: 0, // unknown
                frameCount: 0,
                driveSlotCapacity: 0,
                installedDrives: 0
            };
        }
    }


    /**
     * Collect frames (chassis) using single SNMP table walk
     * Uses SNIA SubChassis table (.4.10.1) for basic frame data and operational status,
     * combined with IBM Frame Extended table (.3.2.1) for detailed configuration and PS status
     *
     * Strategy:
     * 1. Walk SNIA SubChassis table (.4.10.1) - standard frame info, operational status, serial
     * 2. Walk IBM Extended table (.3.2.1) - frame type, PS status, WWNN, ethernet IP, capacity
     *
     * NOTE: Old FRAME_TABLE (.4.2.1) is actually logicallibraryGroup - NOT physical frames!
     *
     * OPTIMIZATION: Single walk on entire tables instead of N walks on columns
     */
    private async collectFrames(): Promise<any[]> {
        this.logger.debug('Collecting frames (SNIA SubChassis + IBM Extended tables)...', 1);

        try {
            // Walk SNIA SubChassis table - primary source for frames
            this.logger.debug('Walking SNIA SubChassis table...', 2);

            const subChassisTableData = await this.snmpClient.walk(TS3500OIDs.SUB_CHASSIS_TABLE);

            if (subChassisTableData.length === 0) {
                this.logger.debug('No frames found in SNIA SubChassis table', 1);
                return [];
            }

            // Parse OID and build index maps for SNIA SubChassis data
            const dataMap = new Map<number, any>();

            for (const result of subChassisTableData) {
                // OID format: BASE.COLUMN.INDEX
                // Example: 1.3.6.1.4.1.14851.3.1.4.10.1.4.1 -> column=4, index=1
                const oidParts = result.oid.split('.');
                if (oidParts.length < 2) continue;

                const index = parseInt(oidParts[oidParts.length - 1], 10);
                const column = parseInt(oidParts[oidParts.length - 2], 10);

                if (isNaN(index) || isNaN(column)) continue;

                if (!dataMap.has(index)) {
                    dataMap.set(index, {});
                }

                // Map SNIA SubChassis column number to field
                const row = dataMap.get(index);
                switch (column) {
                    case 1: row.index = result.value; break;              // SUB_CHASSIS_INDEX
                    case 2: row.manufacturer = result.value; break;       // SUB_CHASSIS_MANUFACTURER
                    case 3: row.model = result.value; break;              // SUB_CHASSIS_MODEL
                    case 4: row.serial = result.value; break;             // SUB_CHASSIS_SERIAL
                    case 8: row.tag = result.value; break;                // SUB_CHASSIS_TAG
                    case 9: row.elementName = result.value; break;        // SUB_CHASSIS_ELEMENT_NAME
                    case 10: row.operStatusRaw = result.value; break;     // SUB_CHASSIS_OPER_STATUS
                    case 11: row.packageType = result.value; break;       // SUB_CHASSIS_PACKAGE_TYPE
                }
            }

            this.logger.debug(`Found ${dataMap.size} frame entries in SNIA SubChassis table`, 2);

            // Walk IBM Extended frame table for PS status, type, WWNN, ethernet
            this.logger.debug('Walking IBM Frame Extended table...', 2);

            let extendedDataAvailable = false;
            const extendedMap = new Map<number, any>();

            try {
                const extendedTableData = await this.snmpClient.walk(TS3500OIDs.FRAME_EXTENDED_TABLE);

                if (extendedTableData.length > 0) {
                    extendedDataAvailable = true;
                    this.logger.debug('IBM Frame Extended data available', 2);

                    for (const result of extendedTableData) {
                        // OID format: BASE.COLUMN.INDEX
                        const oidParts = result.oid.split('.');
                        if (oidParts.length < 2) continue;

                        const index = parseInt(oidParts[oidParts.length - 1], 10);
                        const column = parseInt(oidParts[oidParts.length - 2], 10);

                        if (isNaN(index) || isNaN(column)) continue;

                        if (!extendedMap.has(index)) {
                            extendedMap.set(index, {});
                        }

                        // Map IBM Extended column number to field
                        const row = extendedMap.get(index);
                        switch (column) {
                            case 1: row.extIndex = result.value; break;          // FRAME_EXTENDED_INDEX
                            case 2: row.typeRaw = result.value; break;           // FRAME_TYPE
                            case 3: row.ps1StatusRaw = result.value; break;      // FRAME_PS1_STATUS
                            case 4: row.ps2StatusRaw = result.value; break;      // FRAME_PS2_STATUS
                            case 5: row.numDrives = result.value; break;         // FRAME_NUM_DRIVES
                            case 6: row.ioType = result.value; break;            // FRAME_IO_TYPE
                            case 7: row.ioLocations = result.value; break;       // FRAME_IO_LOCATIONS
                            case 8: row.licensedCapacity = result.value; break;  // FRAME_LICENSED_CAP
                            case 9: row.extSerial = result.value; break;         // FRAME_SERIAL
                            case 10: row.groupWWNN = result.value; break;        // FRAME_GROUP_WWNN
                            case 11: row.maxAvailCap = result.value; break;      // FRAME_MAX_AVAIL_CAP
                            case 13: row.ethernetIP = result.value; break;       // FRAME_PORTA_ETH_IP
                        }
                    }
                } else {
                    this.logger.debug('IBM Frame Extended data not available', 2);
                }
            } catch (extError) {
                this.logger.debug(`IBM Frame Extended data not available: ${extError.message}`, 2);
            }

            // Frame type mapping (from IBM Extended table)
            const frameTypeMap: Record<number, string> = {
                1: 'lto',
                2: 'jaguar',
                3: 'unknown'
            };

            // Process all frames
            const frames: any[] = [];

            for (const [index, data] of dataMap.entries()) {
                try {
                    // Get name from SNIA element name or tag
                    const frameName = this.snmpValueToString(data.elementName) ||
                        this.snmpValueToString(data.tag) ||
                        `Frame-${index}`;

                    // Get serial from SNIA SubChassis (preferred) or IBM Extended (fallback)
                    let frameSerial = this.snmpValueToString(data.serial);

                    // Operational status from SNIA SubChassis
                    const operStatusRaw = this.snmpValueToInt(data.operStatusRaw) || 2;

            // Build frame with SNIA SubChassis data
                    const frame: any = {
                        frameId: frameSerial || frameName,
                        index: index,
                        name: frameName,
                        serialNumber: frameSerial || frameName,
                        manufacturer: this.snmpValueToString(data.manufacturer) || '',
                        model: this.snmpValueToString(data.model) || '',
                        operationalStatus: TS3500StatusMapper.mapChassisHealth(operStatusRaw),
                        operationalStatusRaw: operStatusRaw,
                        packageType: TS3500StatusMapper.mapPackageType(this.snmpValueToInt(data.packageType)),
                        // Default values for extended data
                        ps1Status: 'unknown',
                        ps1StatusRaw: 0,
                        ps2Status: 'unknown',
                        ps2StatusRaw: 0,
                        groupWWNN: '',
                        type: 'unknown',
                        typeRaw: 0,
                        numDrives: 0,
                        ioType: 0,
                        ioLocations: 0,
                        licensedCapacity: 0,
                        maxAvailCapacity: 0,
                        ethernetIP: '',
                        // Legacy fields (not in SNIA SubChassis, may be in Extended)
                        slotStart: 0,
                        slotEnd: 0
                    };

                    // Merge IBM Extended data if available
                    if (extendedDataAvailable && extendedMap.has(index)) {
                        const extData = extendedMap.get(index);

                        // Serial number from Extended (if SNIA didn't provide it)
                        if (!frameSerial) {
                            frameSerial = this.snmpValueToString(extData.extSerial);
                            if (frameSerial) {
                                frame.serialNumber = frameSerial;
                            }
                        }

                        // Frame type
                        const typeRaw = this.snmpValueToInt(extData.typeRaw);
                        frame.type = frameTypeMap[typeRaw] || 'unknown';
                        frame.typeRaw = typeRaw;

                        // Power Supply statuses - use StatusMapper
                        const ps1StatusRaw = this.snmpValueToInt(extData.ps1StatusRaw);
                        const ps2StatusRaw = this.snmpValueToInt(extData.ps2StatusRaw);
                        frame.ps1StatusRaw = ps1StatusRaw;
                        frame.ps2StatusRaw = ps2StatusRaw;
                        frame.ps1Status = TS3500StatusMapper.mapPowerSupplyStatus(ps1StatusRaw);
                        frame.ps2Status = TS3500StatusMapper.mapPowerSupplyStatus(ps2StatusRaw);

                        // Other extended fields
                        frame.groupWWNN = UtilityFunctions.formatWWN(this.snmpValueToString(extData.groupWWNN)) || '';
                        frame.numDrives = this.snmpValueToInt(extData.numDrives);
                        frame.ioType = this.snmpValueToInt(extData.ioType);
                        frame.ioLocations = this.snmpValueToInt(extData.ioLocations);
                        frame.licensedCapacity = this.snmpValueToInt(extData.licensedCapacity);
                        frame.maxAvailCapacity = this.snmpValueToInt(extData.maxAvailCap);
                        frame.ethernetIP = this.snmpValueToString(extData.ethernetIP) || '';
                    }

                    frames.push(frame);
                } catch (error) {
                    this.logger.debug(`Skipping frame ${index}: ${error.message}`, 2);
                }
            }

            this.logger.debug(`Collected ${frames.length} frames`, 1);
            return frames;
        } catch (error) {
            this.logger.error(`Failed to collect frames: ${error.message}`);
            return [];
        }
    }


    /**
     * Collect drives information using single SNMP table walk
     *
     * OPTIMIZATION: Single walk on entire table instead of N walks on columns
     * Example: For 24 drives: 1 walk + 1 optional walk vs 11 parallel walks
     *
     * IMPORTANT: FC Port extended data (.19-.26 including WWPNs) may not exist on 3592 enterprise drives!
     * - LTO drives: HAVE FC Port WWPNs
     * - 3592 drives: DO NOT HAVE FC Port WWPNs (graceful degradation)
     */
    private async collectDrives(): Promise<any[]> {
        this.logger.debug('Collecting drives (single table walk)...', 1);

        try {
            // Walk entire drive config table once
            // Use native snmpwalk (fastest for this device)
            this.logger.debug('Walking entire drive config table...', 2);

            const driveTableData = await this.snmpClient.walk(TS3500OIDs.DRIVE_CONFIG_TABLE);

            if (driveTableData.length === 0) {
                this.logger.debug('No drives found in config table', 1);
                return [];
            }

            // Parse OID and build index maps
            const dataMap = new Map<number, any>();

            //console.log(`Drive table data: ${JSON.stringify(driveTableData, null, 2)}`);


            for (const result of driveTableData) {
                // OID format: BASE.COLUMN.INDEX
                // Example: 1.3.6.1.4.1.2.6.257.1.5.2.1.7.1 -> column=7, index=1
                const oidParts = result.oid.split('.');
                if (oidParts.length < 2) continue;

                const index = parseInt(oidParts[oidParts.length - 1], 10);
                const column = parseInt(oidParts[oidParts.length - 2], 10);

                if (isNaN(index) || isNaN(column)) continue;

                if (!dataMap.has(index)) {
                    dataMap.set(index, {});
                }

                // Map column number to field (Drive Config Table columns)
                const row = dataMap.get(index);
                switch (column) {
                    case 2: row.frameIdx = result.value; break;           // DRIVE_FRAME_IDX
                    case 4: row.rowIdx = result.value; break;             // DRIVE_ROW_IDX
                    case 5: row.logicalLibIdx = result.value; break;      // DRIVE_LOGICAL_LIB
                    case 7: row.installed = result.value; break;          // DRIVE_INSTALLED
                    case 9: row.typeRaw = result.value; break;            // DRIVE_TYPE
                    case 10: row.generation = result.value; break;        // DRIVE_GENERATION
                    case 13: row.port0StateRaw = result.value; break;     // DRIVE_PORT0_STATE
                    case 14: row.port1StateRaw = result.value; break;     // DRIVE_PORT1_STATE
                    // Extended FC Port data (may not exist on 3592)
                    case 19: row.port0speed = result.value; break;        // DRIVE_PORT0_SPEED_ACTUAL
                    case 20: row.port1speed = result.value; break;        // DRIVE_PORT1_SPEED_ACTUAL
                    case 21: row.port0topology = result.value; break;     // DRIVE_PORT0_TOPOLOGY_ACTUAL
                    case 22: row.port1topology = result.value; break;     // DRIVE_PORT1_TOPOLOGY_ACTUAL
                    case 24: row.port0wwpn = result.value; break;         // DRIVE_PORT0_WWPN
                    case 25: row.port1wwpn = result.value; break;         // DRIVE_PORT1_WWPN
                    case 26: row.wwn = result.value; break;               // DRIVE_WWN
                }

                // console.log(`Drive table data: ${JSON.stringify(row, null, 2)}`);
            }

            this.logger.debug(`Found ${dataMap.size} drive table entries (includes empty slots)`, 2);

            // Walk SNIA Media Access Device table for health and usage data
            this.logger.debug('Walking media access device table...', 2);

            const mediaDeviceTableData = await this.snmpClient.walk(TS3500OIDs.MEDIA_ACCESS_DEVICE_TABLE);

            for (const result of mediaDeviceTableData) {
                // OID format: BASE.COLUMN.INDEX
                const oidParts = result.oid.split('.');
                if (oidParts.length < 2) continue;

                const index = parseInt(oidParts[oidParts.length - 1], 10);
                const column = parseInt(oidParts[oidParts.length - 2], 10);

                if (isNaN(index) || isNaN(column)) continue;

                if (!dataMap.has(index)) {
                    dataMap.set(index, {});
                }

                // Map column number to field (Media Access Device Table columns)
                const row = dataMap.get(index);
                switch (column) {
                    case 2: row.objectType = result.value; break;         // MEDIA_ACCESS_DEVICE_OBJECT_TYPE
                    case 5: row.availability = result.value; break;       // MEDIA_ACCESS_DEVICE_AVAILABILITY
                    case 6: row.needsCleaning = result.value; break;      // MEDIA_ACCESS_DEVICE_NEEDS_CLEANING
                    case 7: row.mountCount = result.value; break;         // MEDIA_ACCESS_DEVICE_MOUNT_COUNT
                    case 8: row.deviceId = result.value; break;           // MEDIA_ACCESS_DEVICE_ID
                    case 9: row.powerOnHours = result.value; break;       // MEDIA_ACCESS_DEVICE_POWER_ON_HOURS
                    case 10: row.totalPowerOnHours = result.value; break; // MEDIA_ACCESS_DEVICE_TOTAL_POWER_ON_HOURS
                    case 11: row.operStatusRaw = result.value; break;     // MEDIA_ACCESS_DEVICE_OPER_STATUS
                }
            }

            // Check if FC Port WWPNs are available (indicates LTO drives)
            let fcPortDataAvailable = false;
            for (const [index, data] of dataMap.entries()) {
                if (data.port0wwpn || data.port1wwpn || data.wwn) {
                    fcPortDataAvailable = true;
                    break;
                }
            }

            if (fcPortDataAvailable) {
                this.logger.debug('FC Port WWPNs available (LTO drives detected)', 2);
            } else {
                this.logger.debug('FC Port WWPNs not available (3592 drives or unsupported)', 2);
            }

            // Process all drives (only installed ones; 1=installed, 2=not installed)
            const drives: any[] = [];
            let skippedNotInstalled = 0;
            const driveTypeMap: Record<number, string> = {
                1: 'LTO',
                2: '3592'
            };

            for (const [index, data] of dataMap.entries()) {
                try {
                    // Skip if drive is not installed (1=installed, 2=not installed)
                    //console.log(`Frame index: ${index} | Drive data: ${JSON.stringify(data, null, 2)}`);
                    const installedRaw = this.snmpValueToInt(data.installed);
                    if (installedRaw !== 1) {
                        skippedNotInstalled++;
                        continue;
                    }

                    // Extract core values
                    const typeRaw = this.snmpValueToInt(data.typeRaw);
                    const generation = this.snmpValueToInt(data.generation);
                    const frameIdx = this.snmpValueToInt(data.frameIdx);
                    const rowIdx = this.snmpValueToInt(data.rowIdx);
                    const port0StateRaw = this.snmpValueToInt(data.port0StateRaw);
                    const port1StateRaw = this.snmpValueToInt(data.port1StateRaw);
                    const operStatusRaw = this.snmpValueToInt(data.operStatusRaw);
                    const needsCleaning = this.snmpValueToInt(data.needsCleaning);
                    const mountCount = this.snmpValueToInt(data.mountCount);


                    // DeviceID is WWN in hex format (e.g., "50 05 07 63 0F 18 85 01")
                    const deviceIdRaw = this.snmpValueToString(data.deviceId);
                    const deviceId = UtilityFunctions.formatWWN(deviceIdRaw);

                    // NOTE: locationTag, mediaPresent, barcode removed - these were from LOC_* OIDs
                    // which walk entire Storage Location table (thousands of entries causing timeout)
                    // Location info is available from frameIdx and rowIdx
                    // Media presence/barcode is tape cartridge info, not drive hardware info

                    // Build drive type name
                    const driveTypeBase = driveTypeMap[typeRaw] || 'Unknown';
                    const typeName = generation > 0 ? `${driveTypeBase}-${generation}` : driveTypeBase;

                    // Location from IBM drive config OIDs (always available)
                    const frameNumber = frameIdx || 0;
                    const rowNumber = rowIdx || 0;

                    // Build drive object
                    const drive: any = {
                        name: `Drive${index}`,
                        index: index,
                        serialNumber: deviceId || '',
                        type: typeName,
                        typeRaw: typeRaw,

                        // Status from Media Access Device table
                        statusRaw: operStatusRaw,
                        healthStatusRaw: operStatusRaw || 2,
                        objectType: this.snmpValueToInt(data.objectType) || 3, // 3=tapeDrive
                        availability: this.snmpValueToInt(data.availability) || 0,
                        installed: this.snmpValueToInt(data.installed),

                        // Maintenance
                        needsCleaning: needsCleaning === 1,
                        mountCount: mountCount,
                        powerOnHours: this.snmpValueToInt(data.powerOnHours) || 0,
                        totalPowerOnHours: this.snmpValueToInt(data.totalPowerOnHours) || 0,

                        // Location and Logical Library assignment
                        elementAddress: index,
                        frameNumber: frameNumber,
                        rowNumber: rowNumber,
                        logicalLibrary: this.snmpValueToInt(data.logicalLibIdx) || 0,

                        // FC Ports
                        fcPorts: []
                    };

                    // Add FC Port data if available (from same dataMap)
                    if (fcPortDataAvailable) {
                        const port0wwpnRaw = this.snmpValueToString(data.port0wwpn);
                        const port1wwpnRaw = this.snmpValueToString(data.port1wwpn);

                        // Format WWPNs (remove spaces/colons, uppercase)
                        const port0wwpn = UtilityFunctions.formatWWN(port0wwpnRaw);
                        const port1wwpn = UtilityFunctions.formatWWN(port1wwpnRaw);

                        const validPort0 = UtilityFunctions.isValidWWN(port0wwpn);
                        const validPort1 = UtilityFunctions.isValidWWN(port1wwpn);

                        if (validPort0 || validPort1) {
                            // Set drive WWN if valid (reject null WWNs)
                            const driveWwnRaw = this.snmpValueToString(data.wwn);
                            const driveWwn = UtilityFunctions.formatWWN(driveWwnRaw);
                            if (UtilityFunctions.isValidWWN(driveWwn)) {
                                drive.wwn = driveWwn;
                            }

                            if (validPort0) {
                                drive.fcPorts.push({
                                    portNumber: 0,
                                    wwpn: port0wwpn,
                                    state: TS3500StatusMapper.mapPortState(port0StateRaw),
                                    stateRaw: port0StateRaw || 0,
                                    speed: this.snmpValueToInt(data.port0speed),
                                    speedRaw: this.snmpValueToInt(data.port0speed),
                                    topology: TS3500StatusMapper.mapPortTopology(this.snmpValueToInt(data.port0topology)),
                                    topologyRaw: this.snmpValueToInt(data.port0topology)
                                });
                            }

                            if (validPort1) {
                                drive.fcPorts.push({
                                    portNumber: 1,
                                    wwpn: port1wwpn,
                                    state: TS3500StatusMapper.mapPortState(port1StateRaw),
                                    stateRaw: port1StateRaw || 0,
                                    speed: this.snmpValueToInt(data.port1speed),
                                    speedRaw: this.snmpValueToInt(data.port1speed),
                                    topology: TS3500StatusMapper.mapPortTopology(this.snmpValueToInt(data.port1topology)),
                                    topologyRaw: this.snmpValueToInt(data.port1topology)
                                });
                            }
                        }
                    }

                    drives.push(drive);
                } catch (error) {
                    this.logger.debug(`Skipping drive ${index}: ${error.message}`, 2);
                }
            }

            if (skippedNotInstalled > 0) {
                this.logger.debug(`Collected ${drives.length} installed drives (${skippedNotInstalled} table entries skipped - slot empty)`, 1);
            } else {
                this.logger.debug(`Collected ${drives.length} installed drives`, 1);
            }

            // GETBULK: detect media presence in drive locations (SNIA storageMediaLocation)
            // Drive locations are always at indices 1..N in the storageMediaLocation table
            // CRITICAL: LOC_BARCODE (.19) only exists when media is present - must fetch separately
            if (drives.length > 0) {
                try {
                    this.logger.debug(`GETBULK media detection for ${drives.length} drive locations...`, 2);

                    // Step 1: GETBULK for LocationType + MediaPresent (always exist)
                    const bulkResult = await this.snmpClient.getBulk(
                        [TS3500OIDs.LOC_TYPE, TS3500OIDs.LOC_MEDIA_PRESENT],
                        drives.length
                    );

                    // Step 2: Identify drives with media loaded and collect their barcodes
                    const drivesWithMedia: number[] = [];
                    let mediaDetected = 0;

                    for (let i = 0; i < drives.length; i++) {
                        const driveIndex = i + 1;
                        const locTypeOid = TS3500OIDs.getIndexedOID(TS3500OIDs.LOC_TYPE, driveIndex);
                        const mediaPresentOid = TS3500OIDs.getIndexedOID(TS3500OIDs.LOC_MEDIA_PRESENT, driveIndex);

                        const locType = this.snmpValueToInt(bulkResult.get(locTypeOid));

                        // Verify this location is a drive (LocationType=4=mediaAccessDevice)
                        if (locType !== 4) {
                            this.logger.debug(`Location ${driveIndex} is not a drive (type=${locType}), stopping`, 2);
                            break;
                        }

                        // Media presence (1=true, 2=false)
                        const mediaPresent = this.snmpValueToInt(bulkResult.get(mediaPresentOid));
                        drives[i].mediaLoaded = (mediaPresent === 1);

                        if (drives[i].mediaLoaded) {
                            drivesWithMedia.push(driveIndex);
                            mediaDetected++;
                        }
                    }

                    this.logger.debug(`Media detection: ${mediaDetected}/${drives.length} drives have media loaded`, 1);

                    // Step 3: Fetch barcodes ONLY for drives with media (LOC_BARCODE only exists when media present)
                    if (drivesWithMedia.length > 0) {
                        this.logger.debug(`Fetching barcodes for ${drivesWithMedia.length} drives with media...`, 2);
                        const barcodeOids = drivesWithMedia.map(idx =>
                            TS3500OIDs.getIndexedOID(TS3500OIDs.LOC_BARCODE, idx)
                        );
                        const barcodeResults = await this.snmpClient.getMultipleAsMap(barcodeOids);

                        // Map barcodes to drives
                        for (let i = 0; i < drives.length; i++) {
                            const driveIndex = i + 1;
                            if (drives[i].mediaLoaded) {
                                const barcodeOid = TS3500OIDs.getIndexedOID(TS3500OIDs.LOC_BARCODE, driveIndex);
                                drives[i].loadedBarcode = this.snmpValueToString(barcodeResults.get(barcodeOid));
                            }
                        }
                    }

                } catch (error) {
                    // GETBULK failed - graceful fallback, drives remain without media info
                    this.logger.debug(`SNIA media detection not available: ${error.message}`, 1);
                }
            }

            //console.log(`Drives: ${JSON.stringify(drives, null, 2)}`);

            return drives;
        } catch (error) {
            this.logger.error(`Failed to collect drives: ${error.message}`);
            return [];
        }
    }


    /**
     * Collect FC Ports from SNIA FC Port table (.14851.3.1.15.2.1)
     * Returns library-level FC ports (not drive-level ports)
     *
     * NOTE: TS3500 typically does NOT have library-level FC ports in this table
     * This is common - the table may not exist or be empty
     * Drive-level FC ports are collected separately in collectDrives()
     */
    private async collectFCPorts(): Promise<any[]> {
        this.logger.debug('Collecting FC ports (SNIA FC Port table)...', 1);

        try {
            // Quick check: if numberOfFCPorts scalar returns 0 or error, skip the expensive walk
            try {
                const numPortsResult = await this.snmpClient.get(TS3500OIDs.NUM_FC_PORTS);
                const numPorts = typeof numPortsResult.value === 'number' ? numPortsResult.value : 0;
                if (numPorts === 0) {
                    this.logger.debug('No FC ports reported (numberOfFCPorts=0), skipping table walk', 1);
                    return [];
                }
                this.logger.debug(`FC Port count reported: ${numPorts}`, 2);
            } catch {
                // Scalar OID not available -> table likely does not exist either
                this.logger.debug('FC port count OID not available, skipping FC port collection', 1);
                return [];
            }

            // Walk FC Port table
            this.logger.debug('Walking FC port table...', 2);

            const fcPortTableData = await this.snmpClient.walk(TS3500OIDs.FC_PORT_TABLE);

            if (fcPortTableData.length === 0) {
                this.logger.debug('No FC ports found in SNIA FC Port table (normal for TS3500)', 1);
                return [];
            }

            this.logger.debug(`Retrieved ${fcPortTableData.length} FC port table entries`, 2);

            // Parse OID and build index maps
            const dataMap = new Map<number, any>();

            for (const result of fcPortTableData) {
                // OID format: BASE.COLUMN.INDEX
                const oidParts = result.oid.split('.');
                if (oidParts.length < 2) continue;

                const index = parseInt(oidParts[oidParts.length - 1], 10);
                const column = parseInt(oidParts[oidParts.length - 2], 10);

                if (isNaN(index) || isNaN(column)) continue;

                if (!dataMap.has(index)) {
                    dataMap.set(index, {});
                }

                // Map column number to field (FC Port Table columns)
                const row = dataMap.get(index);
                switch (column) {
                    case 1: row.index = result.value; break;              // FC_PORT_INDEX
                    case 2: row.deviceId = result.value; break;           // FC_PORT_DEVICE_ID
                    case 3: row.elementName = result.value; break;        // FC_PORT_ELEMENT_NAME
                    case 4: row.caption = result.value; break;            // FC_PORT_CAPTION
                    case 5: row.description = result.value; break;        // FC_PORT_DESCRIPTION
                    case 6: row.operStatus = result.value; break;         // FC_PORT_OPER_STATUS
                    case 7: row.wwpn = result.value; break;               // FC_PORT_PERMANENT_ADDRESS (WWPN)
                    case 8: row.scsiControllerIdx = result.value; break;  // FC_PORT_SCSI_PROTOCOL_CONTROLLER_IDX
                }
            }

            this.logger.debug(`Parsed ${dataMap.size} unique FC ports`, 2);

            // Process all FC ports
            const fcPorts: any[] = [];

            for (const [index, data] of dataMap.entries()) {
                try {
                    const wwpnRaw = this.snmpValueToString(data.wwpn);
                    const wwpn = UtilityFunctions.formatWWN(wwpnRaw);

                    fcPorts.push({
                        index: index,
                        name: this.snmpValueToString(data.caption) || this.snmpValueToString(data.elementName) || `FCPort${index}`,
                        deviceId: this.snmpValueToString(data.deviceId),
                        elementName: this.snmpValueToString(data.elementName),
                        caption: this.snmpValueToString(data.caption),
                        description: this.snmpValueToString(data.description),
                        wwpn: wwpn,
                        operationalStatus: TS3500StatusMapper.mapOperationalStatus(this.snmpValueToInt(data.operStatus)),
                        operationalStatusRaw: this.snmpValueToInt(data.operStatus) || 2,
                        scsiProtocolControllerIdx: this.snmpValueToInt(data.scsiControllerIdx)
                    });
                } catch (error) {
                    this.logger.debug(`Skipping FC port ${index}: ${error.message}`, 2);
                }
            }

            this.logger.debug(`Collected ${fcPorts.length} FC ports`, 1);
            return fcPorts;
        } catch (error) {
            // FC Port table often doesn't exist on TS3500 - this is normal
            this.logger.debug(`FC Port table not available (normal for TS3500): ${error.message}`, 2);
            return [];
        }
    }

    /**
     * Collect storage media locations (ALL: slots, drives, I/E ports) using parallel column walks
     *
     * CRITICAL: This table contains media presence, barcodes, and location info for ALL locations
     * Returns ALL locations (not filtered) - filtering happens in configuration manager
     *
     * PERFORMANCE: Walking entire table (.13.3.1) times out on large libraries (7000+ entries)
     * Solution: Walk only CRITICAL columns in parallel (much faster)
     *
     * NOTE: This data goes ONLY to configuration, NOT to architecture (per user requirement)
     */
    // DISABLED: Full storage location walk replaced by:
    //   1. SNIA scalars (NUM_STORAGE_LOCATIONS, NUM_PHYSICAL_MEDIAS) in collectLibraryInfo()
    //   2. GETBULK for drive media detection in collectDrives()
    // Original method walked 18 columns * 1018+ entries (~20 seconds).
    // Kept commented out for reference if full per-slot data is ever needed again.
    private async collectStorageLocations(): Promise<any[]> {
        this.logger.debug('Storage location walk disabled (replaced by GETBULK + scalars)', 1);
        return [];
        /*
        // Original implementation: parallel column walks with allSettled
        // See git history for full implementation
        */
    }


    /**
     * Collect logical libraries (partitions) using single SNMP table walk
     * Uses SNIA-SML changerDevice table (.11.2.1)
     *
     * IMPORTANT: In TS3500 terminology:
     * - ChangerDevice = Logical Library (partition) with allocated resources
     * - NOT a physical medium changer/robot (those are internal and not exposed via SNMP)
     * - Each partition has allocated drives and cartridge slots
     *
     * OPTIMIZATION: Single walk on entire table instead of N walks on columns
     */
    private async collectLogicalLibraries(): Promise<any[]> {
        this.logger.debug('Collecting logical libraries/partitions (single table walk)...', 1);

        try {
            // Walk entire changerDevice table once
            this.logger.debug('Walking entire changerDevice table...', 2);

            const changerTableData = await this.snmpClient.walk(TS3500OIDs.CHANGER_TABLE);

            if (changerTableData.length === 0) {
                this.logger.debug('No logical libraries found', 1);
                return [];
            }

            // Parse OID and build index maps
            const dataMap = new Map<number, any>();

            for (const result of changerTableData) {
                // OID format: BASE.COLUMN.INDEX
                // Example: 1.3.6.1.4.1.14851.3.1.11.2.1.2.1 -> column=2, index=1
                const oidParts = result.oid.split('.');
                if (oidParts.length < 2) continue;

                const index = parseInt(oidParts[oidParts.length - 1], 10);
                const column = parseInt(oidParts[oidParts.length - 2], 10);

                if (isNaN(index) || isNaN(column)) continue;

                if (!dataMap.has(index)) {
                    dataMap.set(index, {});
                }

                // Map column number to field (Changer Device Table columns)
                const row = dataMap.get(index);
                switch (column) {
                    case 1: row.index = result.value; break;              // CHANGER_INDEX
                    case 2: row.deviceId = result.value; break;           // CHANGER_DEVICE_ID
                    case 3: row.mediaFlip = result.value; break;          // CHANGER_MEDIA_FLIP
                    case 4: row.elementName = result.value; break;        // CHANGER_ELEMENT_NAME
                    case 5: row.caption = result.value; break;            // CHANGER_CAPTION
                    case 6: row.description = result.value; break;        // CHANGER_DESCRIPTION
                    case 8: row.availability = result.value; break;       // CHANGER_AVAILABILITY
                    case 9: row.operStatus = result.value; break;         // CHANGER_OPER_STATUS
                    case 10: row.storageLocIdx = result.value; break;     // CHANGER_STORAGE_LOC_IDX
                }
            }

            this.logger.debug(`Found ${dataMap.size} logical library entries`, 2);

            // Process all logical libraries
            const logicalLibs: any[] = [];

            for (const [index, data] of dataMap.entries()) {
                try {
                    const deviceId = this.snmpValueToString(data.deviceId);
                    const mediaFlipRaw = this.snmpValueToInt(data.mediaFlip);
                    const elementName = this.snmpValueToString(data.elementName);
                    const caption = this.snmpValueToString(data.caption) || `LogicalLib-${index}`;
                    const description = this.snmpValueToString(data.description);
                    const availabilityRaw = this.snmpValueToInt(data.availability);
                    const operationalStatusRaw = this.snmpValueToInt(data.operStatus);
                    const storageLocIdx = this.snmpValueToInt(data.storageLocIdx);

                    // Parse resource allocation from description
                    // Format: "Library partition is assigned X drives and up to Y cartridges."
                    const resourceMatch = description.match(/(\d+)\s+drives?\s+and\s+up\s+to\s+(\d+)\s+cartridges?/i);
                    const allocatedDrives = resourceMatch ? parseInt(resourceMatch[1], 10) : 0;
                    const allocatedCartridges = resourceMatch ? parseInt(resourceMatch[2], 10) : 0;

                    const logicalLib = {
                        index: index,
                        name: caption,
                        fullName: elementName,
                        deviceId: deviceId,

                        // Resource allocation
                        allocatedDrives: allocatedDrives,
                        allocatedCartridges: allocatedCartridges,
                        description: description,

                        // Status (includes medium changer operational status)
                        operationalStatus: TS3500StatusMapper.mapOperationalStatus(operationalStatusRaw),
                        operationalStatusRaw: operationalStatusRaw,
                        availability: availabilityRaw,
                        availabilityStatus: TS3500StatusMapper.mapAvailability(availabilityRaw),

                        // Features
                        mediaFlipSupported: mediaFlipRaw === 1,

                        // Association
                        storageLocationIndex: storageLocIdx
                    };

                    logicalLibs.push(logicalLib);

                    this.logger.debug(
                        `Logical library ${caption}: ${allocatedDrives} drives, ${allocatedCartridges} cartridges, status=${logicalLib.operationalStatus}`,
                        2
                    );
                } catch (error) {
                    this.logger.debug(`Skipping logical library ${index}: ${error.message}`, 2);
                }
            }

            this.logger.debug(`Collected ${logicalLibs.length} logical libraries/partitions`, 1);
            return logicalLibs;
        } catch (error) {
            this.logger.error(`Failed to collect logical libraries: ${error.message}`);
            return [];
        }
    }

}



