import { Request } from 'express';
import { Tab, Box } from '@xormon/common/pageResponse.dto';
import { TapeLibraryConfigurationBasePage } from '../../../tapelibrary/base/TapeLibraryConfigurationBasePage';
import { TapeLibraryMenuType } from '../../../tapelibrary/constants/types';
import { Table } from '../../../Table';
import { TapeLibraryRepository } from '../../../tapelibrary/repositories/TapeLibraryRepository';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';

/**
 * Physical Library Configuration page for Quantum Scalar
 * Shows configuration of physical library components and segments
 */
export class QuantumScalarPhysicallibraryConfigurationPage extends TapeLibraryConfigurationBasePage {
  public readonly hwType: string = HwTypeKey.QUANTUMSCALAR;
  protected dataLoader: TapeLibraryRepository;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.CONFIGURATION, group_id);
    this.dataLoader = new TapeLibraryRepository(this.objectItemsRepository);
  }

  async getPageTitle(): Promise<string> {
    const deviceInfo = await this.dataLoader.getDeviceInfo(this.itemId);
    return `Physical Library Configuration - ${deviceInfo?.label || this.itemId}`;
  }

  protected getSectionTitle(): string {
    return 'Physical Library Configuration';
  }

  async getContent(): Promise<Tab<Box>[]> {
    const tabs: Tab<Box>[] = [];

    try {
      const configData = await this.dataLoader.getConfiguration(this.itemId, 'physicallibrary');

      // Library Configuration Tab
      const libraryTab: Tab<Box> = {
        title: 'Library Configuration',
        content: []
      };

      const libraryTable = await this.createLibraryConfigurationTable(configData.libraryConfiguration);
      libraryTab.content.push(libraryTable.generateBox());
      tabs.push(libraryTab);

      // Segment Configuration Tab
      if (configData.segmentConfiguration) {
        const segmentTab: Tab<Box> = {
          title: 'Segment Configuration',
          content: []
        };

        const segmentTable = await this.createSegmentConfigurationTable(configData.segmentConfiguration);
        segmentTab.content.push(segmentTable.generateBox());
        tabs.push(segmentTab);
      }

      // Add standard Ethernet Ports tab
      const ethernetTab = await this.createEthernetPortsTab();
      if (ethernetTab) {
        tabs.push(ethernetTab);
      }

    } catch (error) {
      console.error('[QuantumScalarPhysicallibraryConfigurationPage] Error loading configuration data:', error);
      tabs.push(this.createErrorTab(error));
    }

    return tabs;
  }

  protected async createConfigurationTable(): Promise<Table> {
    // Not used in this implementation - we override getContent()
    return new Table();
  }

  /**
   * Create library configuration table
   */
  private async createLibraryConfigurationTable(libraryConfig: any): Promise<Table> {
    const table = new Table();
    table.setLabel('Physical Library Configuration');
    table.addHeader({ value: 'Property', property: 'property', trim: false });
    table.addHeader({ value: 'Value', property: 'value', trim: false });
    table.addHeader({ value: 'Description', property: 'description', trim: false });

    // Basic library properties
    const properties = [
      { property: 'Library Type', value: libraryConfig.libraryType, description: 'Type of tape library' },
      { property: 'Model', value: libraryConfig.model, description: 'Library model number' },
      { property: 'Serial Number', value: libraryConfig.serialNumber, description: 'Library serial number' },
      { property: 'Firmware Version', value: libraryConfig.firmwareVersion, description: 'Current firmware version' },
      { property: 'Total Slots', value: libraryConfig.totalSlots, description: 'Total number of cartridge slots' },
      { property: 'Total Drives', value: libraryConfig.totalDrives, description: 'Total number of tape drives' },
      { property: 'Robotic Accessors', value: libraryConfig.roboticAccessors, description: 'Number of robotic accessors' },
      { property: 'Import/Export Slots', value: libraryConfig.importExportSlots, description: 'Number of I/E slots' }
    ];

    properties.forEach(prop => {
      if (prop.value !== undefined && prop.value !== null) {
        table.addRow([
          { order: 0, value: prop.property },
          { order: 1, value: this.getSafeValue(prop.value) },
          { order: 2, value: prop.description }
        ]);
      }
    });

    // Check if we have any rows by attempting to add a check row
    let hasData = false;
    properties.forEach(prop => {
      if (prop.value !== undefined && prop.value !== null) {
        hasData = true;
      }
    });

    if (!hasData) {
      this.addNoDataRow(table, 3, 'No library configuration data available');
    }

    return table;
  }

  /**
   * Create segment configuration table
   */
  private async createSegmentConfigurationTable(segmentConfig: any): Promise<Table> {
    const table = new Table();
    table.setLabel('Segment Configuration');
    table.addHeader({ value: 'Segment ID', property: 'segmentId', trim: false });
    table.addHeader({ value: 'Type', property: 'type', trim: false });
    table.addHeader({ value: 'Capacity', property: 'capacity', trim: false });
    table.addHeader({ value: 'Used', property: 'used', trim: false });
    table.addHeader({ value: 'Status', property: 'status', trim: false });
    table.addHeader({ value: 'Location', property: 'location', trim: false });

    if (segmentConfig.segments && Array.isArray(segmentConfig.segments)) {
      segmentConfig.segments.forEach((segment: any) => {
        table.addRow([
          { order: 0, value: segment.segmentId || 'Unknown' },
          { order: 1, value: segment.type || 'N/A' },
          { order: 2, value: segment.capacity || 'N/A' },
          { order: 3, value: segment.used || 'N/A' },
          { order: 4, value: this.formatStatus(segment.status), bgColor: this.getStateColor(segment.status) },
          { order: 5, value: segment.location || 'N/A' }
        ]);
      });
    }

    // Check if segments exist
    if (!segmentConfig.segments || segmentConfig.segments.length === 0) {
      this.addNoDataRow(table, 6, 'No segment configuration data available');
    }

    return table;
  }
}
