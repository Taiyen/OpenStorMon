import { Tab, Box } from '@xormon/common/pageResponse.dto';
import { TapeLibraryRepository } from '../../repositories/TapeLibraryRepository';
import { TapeLibraryConfigurationBasePage } from '../../base/TapeLibraryConfigurationBasePage';
import { TapeLibraryMenuType } from '../../constants/types';
import { Table } from '../../../Table';
import { Request } from 'express';

/**
 * Base page for displaying drives configuration information
 * Shows configuration data for all drives in a logical library
 */
export abstract class TapeLibraryDrivesConfigurationPage extends TapeLibraryConfigurationBasePage {
  public abstract readonly hwType: string;
  protected repository: TapeLibraryRepository;

  constructor(itemId: string, request: Request, groupId?: string) {
    super(itemId, request, TapeLibraryMenuType.CONFIGURATION, groupId);
    this.repository = new TapeLibraryRepository();
  }

  public async getPageTitle(): Promise<string> {
    return 'Drives Configuration';
  }

  protected async createConfigurationTable(): Promise<Table> {
    return await this.createDrivesConfigurationTable();
  }



  /**
   * Create table showing drives configuration data
   */
  protected async createDrivesConfigurationTable(): Promise<Table> {
    const table = new Table();
    table.setLabel('Drives Configuration Summary');

    // Add comprehensive headers for configuration table
    table.addHeader({ value: 'Location3333', property: 'location', trim: false })
      .addHeader({ value: 'Serial Number', property: 'serialNumber', trim: false })
      .addHeader({ value: 'Model', property: 'model', trim: false })
      .addHeader({ value: 'Vendor', property: 'vendor', trim: false })
      .addHeader({ value: 'Logical Library', property: 'logicalLibrary', trim: false })
      .addHeader({ value: 'Manufacturer Serial Number', property: 'mfgSerialNumber', trim: false })
      .addHeader({ value: 'Firmware', property: 'firmwareVersion', trim: false })
      .addHeader({ value: 'Interface', property: 'interface', trim: false })
      .addHeader({ value: 'WWNN', property: 'wwnn', trim: false })
      .addHeader({ value: 'Generation', property: 'generation', trim: false })
      .addHeader({ value: 'Logical Number', property: 'logicalNumber', trim: false })
      .addHeader({ value: 'Physical Number', property: 'physicalNumber', trim: false })
      .addHeader({ value: 'Power Status', property: 'powerStatus', trim: false })
      .addHeader({ value: 'Presence Status', property: 'presenceStatus', trim: false })
      .addHeader({ value: 'Encryption', property: 'encryption', trim: false })
      .addHeader({ value: 'Cartridge Loaded', property: 'cartridgeLoaded', trim: false })
      .addHeader({ value: 'Mounts', property: 'mounts', trim: false })
      .addHeader({ value: 'Last Update', property: 'timestamp', trim: false });

    try {
      // Get configuration data for drives
      const configData = await this.repository.getConfiguration(this.itemId, 'drives');
      //console.log(`[TapeLibraryDrivesConfigurationPage] Config data for ${this.itemId}:`, configData);

      if (configData && typeof configData === 'object') {
        // Convert object to array if needed
        const drivesArray = Array.isArray(configData) ? configData : Object.values(configData);

        // Filter drives for this specific logical library
        const filteredDrives = drivesArray.filter((drive: any) => {
          if (typeof drive !== 'object' || drive === null) return false;

          const driveLogicalLibrary = drive.logicalLibrary ||
            drive.operationalConfig?.logicalLibrary ||
            drive.logicalLibraryId;

          // Check if this drive belongs to the current logical library
          return driveLogicalLibrary === this.itemId;
        });

        //console.log(`[TapeLibraryDrivesConfigurationPage] Filtered ${filteredDrives.length} drives for logical library ${this.itemId}`);

        // Sort drives by location
        filteredDrives.sort((a: any, b: any) => {
          const locationA = a.location || a.physicalConfig?.location || '';
          const locationB = b.location || b.physicalConfig?.location || '';
          return locationA.localeCompare(locationB);
        });

        for (const drive of filteredDrives) {
          if (typeof drive === 'object' && drive !== null) {
            // Extract data from different possible structures
            const location = drive.location || drive.physicalConfig?.location || 'N/A';
            const serialNumber = drive.serialNumber || drive.physicalConfig?.serialNumber || 'N/A';
            const model = drive.model || drive.physicalConfig?.model || 'N/A';
            const vendor = drive.vendor || 'N/A';
            const logicalLibrary = drive.logicalLibrary || drive.operationalConfig?.logicalLibrary || 'N/A';
            const mfgSerialNumber = drive.mfgSerialNumber || serialNumber || 'N/A';
            const firmwareVersion = drive.firmwareVersion || drive.operationalConfig?.firmwareVersion || 'N/A';
            const interface_ = drive.interface || drive.interfaceConfig?.type || 'N/A';
            const wwnn = drive.wwnn || drive.interfaceConfig?.wwnn || 'N/A';
            const generation = drive.generation || 'N/A';
            const logicalNumber = drive.logicalNumber || 'N/A';
            const physicalNumber = drive.physicalNumber || 'N/A';
            const powerStatus = drive.powerStatus || 'N/A';
            const presenceStatus = drive.presenceStatus || 'N/A';
            const encryption = drive.encryption || drive.capabilityConfig?.encryptionCapable || 'N/A';
            const cartridgeLoaded = drive.cartridgeLoaded || drive.operationalConfig?.cartridgeLoaded || 'N/A';
            const mounts = drive.mounts || drive.operationalConfig?.mounts || 'N/A';
            const timestamp = drive.timestamp || 'N/A';

            table.addRow([
              { order: 0, value: location },
              { order: 1, value: serialNumber },
              { order: 2, value: model },
              { order: 3, value: vendor },
              { order: 4, value: logicalLibrary },
              { order: 5, value: mfgSerialNumber },
              { order: 6, value: firmwareVersion },
              { order: 7, value: interface_ },
              { order: 8, value: wwnn },
              { order: 9, value: generation },
              { order: 10, value: logicalNumber },
              { order: 11, value: physicalNumber },
              { order: 12, value: this.booleanToYesNo(powerStatus) },
              { order: 13, value: this.booleanToYesNo(presenceStatus) },
              { order: 14, value: encryption },
              { order: 15, value: this.booleanToYesNo(cartridgeLoaded) },
              { order: 16, value: mounts },
              { order: 17, value: this.dateToTimestamp(timestamp) }
            ]);
          }
        }

        // If no drives found, add empty row
        if (filteredDrives.length === 0) {
          this.addNoDataRow(table, 18, 'No drives found for this logical library');
        }
      } else {
        this.addNoDataRow(table, 18, 'No configuration data available');
      }

    } catch (error) {
      console.error('[TapeLibraryDrivesConfigurationPage.createDrivesConfigurationTable] Error:', error);
      this.addErrorRow(table, 18, 'Error loading drives configuration data');
    }

    return table;
  }
}