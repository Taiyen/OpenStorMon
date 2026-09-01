import { UNIT } from '@xormon/common/constants/subsystemMetricsResponse.constants';
import { TapeLibraryConfigurationBasePage } from '../../../tapelibrary/base/TapeLibraryConfigurationBasePage';
import { TapeLibraryMenuType } from '../../../tapelibrary/constants/types';
import { Tab, Box } from '@xormon/common/pageResponse.dto';
import { Table } from '@xormon/service/menu/menu/Table';
import { Request } from 'express';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';

/**
 * IBM TS4500 Logical Library Overview Page
 * Displays comprehensive overview information for TS4500 logical library
 */
export class Ibmts4500LogicallibraryoverviewPage extends TapeLibraryConfigurationBasePage {
  public readonly hwType = HwTypeKey.IBMTS4500;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.CONFIGURATION, group_id);
  }

  /**
   * Get the hardware type for TS4500
   * @returns HwTypeKey.IBMTS4500
   */
  protected getHwType(): HwTypeKey {
    return HwTypeKey.IBMTS4500;
  }

  protected getSectionTitle(): string {
    return 'Logical Library Overview';
  }

  /**
   * Load overview data for TS4500 logical library
   */
  protected async loadConfigurationData(): Promise<any> {
    try {
      //  console.log('[Ibmts4500LogicallibraryoverviewPage] Loading overview data for itemId:', this.itemId);

      const parentId = await this.findParentDeviceId();
      if (!parentId) {
        // console.error('[Ibmts4500LogicallibraryoverviewPage] No parent device ID found');
        return null;
      }

      // console.log('[Ibmts4500LogicallibraryoverviewPage] Parent device ID:', parentId);

      // Load all logical libraries data
      const logicalLibrariesKey = `logicallibraries_${parentId}_id`;
      const properties = await this.repository.getPropertiesForItem(logicalLibrariesKey);

      // console.log('[Ibmts4500LogicallibraryoverviewPage] Properties keys:', Object.keys(properties));

      // Parse the JSON data
      let allLibrariesData: any = null;

      Object.keys(properties).forEach(propertyName => {
        try {
          const parsedData = JSON.parse(properties[propertyName]);
          // console.log('[Ibmts4500LogicallibraryoverviewPage] Parsed data structure:', Object.keys(parsedData));

          // Check if parsed data has 'data' property (expected structure)
          if (parsedData && parsedData.data && typeof parsedData.data === 'object') {
            allLibrariesData = parsedData.data;
            // console.log('[Ibmts4500LogicallibraryoverviewPage] Found logical libraries:', Object.keys(allLibrariesData));
          } else {
            // If no 'data' property, use the parsed data directly
            allLibrariesData = parsedData;
            // console.log('[Ibmts4500LogicallibraryoverviewPage] Using parsed data directly:', Object.keys(allLibrariesData));
          }
        } catch (parseError) {
          // console.error(`Error parsing logical libraries data for ${propertyName}:`, parseError);
        }
      });

      if (!allLibrariesData) {
        // console.error('[Ibmts4500LogicallibraryoverviewPage] No logical libraries data found');
        return null;
      }

      // Get the specific logical library by itemId
      const libraryData = allLibrariesData[this.itemId];

      if (!libraryData) {
        // console.error(`[Ibmts4500LogicallibraryoverviewPage] No data found for library: ${this.itemId}`);
        // console.log('[Ibmts4500LogicallibraryoverviewPage] Available libraries:', Object.keys(allLibrariesData));
        return null;
      }

      // console.log('[Ibmts4500LogicallibraryoverviewPage] Successfully loaded library data for:', this.itemId);
      return libraryData;

    } catch (error) {
      // console.error('[Ibmts4500LogicallibraryoverviewPage] Error loading overview data:', error);
      return null;
    }
  }

  /**
   * Create overview tabs for TS4500 logical library
   */
  protected async createConfigurationTabs(configData: any): Promise<Tab<Box>[]> {
    const tabs: Tab<Box>[] = [];
    if (!configData) return tabs;

    // Overview Summary Tab
    const summaryTab = this.createOverviewSummaryTab(configData);
    if (summaryTab) tabs.push(summaryTab);

    // Resource Configuration Tab
    const resourceTab = this.createResourceConfigurationTab(configData);
    if (resourceTab) tabs.push(resourceTab);

    // Capacity Analysis Tab
    const capacityTab = this.createCapacityAnalysisTab(configData);
    if (capacityTab) tabs.push(capacityTab);

    // Security Overview Tab
    const securityTab = this.createSecurityOverviewTab(configData);
    if (securityTab) tabs.push(securityTab);

    return tabs;
  }

  /**
   * Create overview summary tab
   */
  private createOverviewSummaryTab(configData: any): Tab<Box> | null {
    try {
      const summaryTable = new Table();
      summaryTable
        .addHeader({ value: 'Component', property: 'component', trim: true })
        .addHeader({ value: 'Count/Value', property: 'value', trim: true })
        .addHeader({ value: 'Description', property: 'description', trim: true });

      // Basic Information
      summaryTable.addRow([
        { order: 0, value: 'Library Name' },
        { order: 1, value: configData.name || 'Unknown' },
        { order: 2, value: 'Logical library identifier' }
      ]);

      summaryTable.addRow([
        { order: 0, value: 'Media Type' },
        { order: 1, value: configData.mediaType || 'Unknown' },
        { order: 2, value: 'Supported media format' }
      ]);

      // Drive Configuration
      if (configData.driveConfiguration) {
        const driveConfig = configData.driveConfiguration;
        summaryTable.addRow([
          { order: 0, value: 'Assigned Drives' },
          { order: 1, value: driveConfig.assignedDrives || 0 },
          { order: 2, value: 'Tape drives assigned to this logical library' }
        ]);
      }

      // Virtual Slot Configuration
      if (configData.virtualSlotConfiguration) {
        const slotConfig = configData.virtualSlotConfiguration;
        summaryTable.addRow([
          { order: 0, value: 'Virtual Slots' },
          { order: 1, value: slotConfig.virtualSlots || 0 },
          { order: 2, value: 'Storage element addresses' }
        ]);

        summaryTable.addRow([
          { order: 0, value: 'I/O Slots' },
          { order: 1, value: slotConfig.virtualIOSlots || 0 },
          { order: 2, value: 'Import/export element addresses' }
        ]);
      }

      // Cartridge Assignment
      if (configData.cartridgeAssignment) {
        const cartridgeConfig = configData.cartridgeAssignment;
        summaryTable.addRow([
          { order: 0, value: 'Assigned Cartridges' },
          { order: 1, value: cartridgeConfig.assignedCartridges || 0 },
          { order: 2, value: 'Data cartridges assigned to this logical library' }
        ]);
      }

      return { title: 'Overview Summary', content: [summaryTable.generateBox()] };
    } catch (error) {
      // console.error('Error creating overview summary tab:', error);
      return null;
    }
  }

  /**
   * Create resource configuration tab
   */
  private createResourceConfigurationTab(configData: any): Tab<Box> | null {
    try {
      const resourceTable = new Table();
      resourceTable
        .addHeader({ value: 'Resource Type', property: 'resourceType', trim: true })
        .addHeader({ value: 'Allocated', property: 'allocated', number: true, trim: true })
        .addHeader({ value: 'Available', property: 'available', number: true, trim: true })
        .addHeader({ value: 'Description', property: 'description', trim: true });

      // Drive Resources
      if (configData.driveConfiguration) {
        const driveConfig = configData.driveConfiguration;
        resourceTable.addRow([
          { order: 0, value: 'Tape Drives' },
          { order: 1, value: driveConfig.assignedDrives || 0 },
          { order: 2, value: driveConfig.assignedDrives || 0 },
          { order: 3, value: driveConfig.driveCapacityDescription || 'Data transfer elements' }
        ]);
      }

      // Slot Resources
      if (configData.virtualSlotConfiguration) {
        const slotConfig = configData.virtualSlotConfiguration;
        const usedSlots = configData.cartridgeAssignment?.assignedCartridges || 0;
        const availableSlots = (slotConfig.virtualSlots || 0) - usedSlots;

        resourceTable.addRow([
          { order: 0, value: 'Virtual Slots' },
          { order: 1, value: slotConfig.virtualSlots || 0 },
          { order: 2, value: availableSlots },
          { order: 3, value: slotConfig.slotDescription || 'Storage element addresses' }
        ]);

        resourceTable.addRow([
          { order: 0, value: 'I/O Slots' },
          { order: 1, value: slotConfig.virtualIOSlots || 0 },
          { order: 2, value: slotConfig.virtualIOSlots || 0 },
          { order: 3, value: 'Import/export element addresses' }
        ]);
      }

      // Cartridge Resources
      if (configData.cartridgeAssignment) {
        const cartridgeConfig = configData.cartridgeAssignment;
        resourceTable.addRow([
          { order: 0, value: 'Cartridges' },
          { order: 1, value: cartridgeConfig.assignedCartridges || 0 },
          { order: 2, value: cartridgeConfig.availableSlots || 0 },
          { order: 3, value: cartridgeConfig.cartridgeDescription || 'Data cartridges' }
        ]);
      }

      return { title: 'Resource Configuration', content: [resourceTable.generateBox()] };
    } catch (error) {
      //      console.error('Error creating resource configuration tab:', error);
      return null;
    }
  }

  /**
   * Create capacity analysis tab
   */
  private createCapacityAnalysisTab(configData: any): Tab<Box> | null {
    try {
      if (!configData.capacityAnalysis) return null;

      const capacity = configData.capacityAnalysis;
      const capacityTable = new Table();
      capacityTable
        .addHeader({ value: 'Capacity Metric', property: 'metric', trim: true })
        .addHeader({ value: 'Value', property: 'value', number: true, trim: true })
        .addHeader({ value: 'Description', property: 'description', trim: true });

      capacityTable.addRow([
        { order: 0, value: 'Total Virtual Capacity' },
        { order: 1, value: capacity.totalVirtualCapacity || 0 },
        { order: 2, value: 'Maximum available virtual capacity' }
      ]);

      capacityTable.addRow([
        { order: 0, value: 'Used Capacity' },
        { order: 1, value: capacity.usedCapacity || 0 },
        { order: 2, value: 'Currently occupied capacity' }
      ]);

      capacityTable.addRow([
        { order: 0, value: 'Free Capacity' },
        { order: 1, value: capacity.freeCapacity || 0 },
        { order: 2, value: 'Available capacity for new cartridges' }
      ]);

      capacityTable.addRow([
        { order: 0, value: 'Capacity Utilization' },
        { order: 1, value: `${capacity.capacityUtilization || 0}%` },
        { order: 2, value: 'Percentage of capacity currently in use' }
      ]);

      if (capacity.capacityStatus) {
        capacityTable.addRow([
          { order: 0, value: 'Capacity Status' },
          { order: 1, value: capacity.capacityStatus },
          { order: 2, value: 'Overall capacity health assessment' }
        ]);
      }

      return { title: 'Capacity Analysis', content: [capacityTable.generateBox()] };
    } catch (error) {
      // console.error('Error creating capacity analysis tab:', error);
      return null;
    }
  }

  /**
   * Create security overview tab
   */
  private createSecurityOverviewTab(configData: any): Tab<Box> | null {
    try {
      const securityTable = new Table();
      securityTable
        .addHeader({ value: 'Security Feature', property: 'feature', trim: true })
        .addHeader({ value: 'Status', property: 'status', trim: true })
        .addHeader({ value: 'Configuration', property: 'configuration', trim: true })
        .addHeader({ value: 'Description', property: 'description', trim: true });

      // Encryption Configuration
      if (configData.encryptionConfiguration) {
        const encryption = configData.encryptionConfiguration;
        securityTable.addRow([
          { order: 0, value: 'Encryption' },
          { order: 1, value: encryption.encryptionEnabled ? 'Enabled' : 'Disabled' },
          { order: 2, value: encryption.encryptionMethod || 'None' },
          { order: 3, value: encryption.encryptionType || 'No encryption configured' }
        ]);

        securityTable.addRow([
          { order: 0, value: 'Security Level' },
          { order: 1, value: encryption.securityLevel || 'None' },
          { order: 2, value: 'N/A' },
          { order: 3, value: 'Current security level setting' }
        ]);
      }

      // Media Type Security Features
      if (configData.mediaTypeConfiguration && configData.mediaTypeConfiguration.mediaFeatures) {
        const securityFeatures = configData.mediaTypeConfiguration.mediaFeatures.filter((feature: string) =>
          feature.toLowerCase().includes('encryption') || feature.toLowerCase().includes('worm')
        );

        if (securityFeatures.length > 0) {
          securityTable.addRow([
            { order: 0, value: 'Media Security Features' },
            { order: 1, value: 'Available' },
            { order: 2, value: securityFeatures.join(', ') },
            { order: 3, value: 'Security features supported by media type' }
          ]);
        }
      }

      // Add operational security if available
      if (configData.operationalStatus) {
        const operational = configData.operationalStatus;
        securityTable.addRow([
          { order: 0, value: 'Configuration Validation' },
          { order: 1, value: operational.configurationValid ? 'Valid' : 'Invalid' },
          { order: 2, value: operational.operationalReadiness || 'Unknown' },
          { order: 3, value: 'Security configuration validation status' }
        ]);
      }

      return { title: 'Security Overview', content: [securityTable.generateBox()] };
    } catch (error) {
      // console.error('Error creating security overview tab:', error);
      return null;
    }
  }

  // Implementation of createConfigurationTable for fallback single-tab mode
  protected async createConfigurationTable(): Promise<Table> {
    const configData = await this.loadConfigurationData();

    if (!configData) {
      const table = this.createStandardTable('TS4500 Logical Library Overview');
      table.addHeader({ value: 'Information', property: 'info', trim: false });
      this.addNoDataRow(table, 1, 'No logical library overview data available');
      return table;
    }

    // Create a combined table with basic information
    const table = this.createStandardTable('TS4500 Logical Library Overview');
    table.addHeader({ value: 'Property', property: 'property', trim: false });
    table.addHeader({ value: 'Value', property: 'value', trim: false });

    // Basic Information
    table.addRow(this.createTableRowData('Logical Library Name', configData.name || 'Unknown'));
    table.addRow(this.createTableRowData('Media Type', configData.mediaType || 'Unknown'));
    table.addRow(this.createTableRowData('Type', configData.type || 'Unknown'));

    // Drive Configuration
    if (configData.driveConfiguration) {
      const driveConfig = configData.driveConfiguration;
      table.addRow(this.createTableRowData('Assigned Drives', driveConfig.assignedDrives?.toString() || '0'));
      table.addRow(this.createTableRowData('Drive Utilization', `${driveConfig.driveUtilization || 0}%`));
    }

    // Virtual Slot Configuration
    if (configData.virtualSlotConfiguration) {
      const slotConfig = configData.virtualSlotConfiguration;
      table.addRow(this.createTableRowData('Virtual Slots', slotConfig.virtualSlots?.toString() || '0'));
      table.addRow(this.createTableRowData('I/O Slots', slotConfig.virtualIOSlots?.toString() || '0'));
      table.addRow(this.createTableRowData('Slot Utilization', `${slotConfig.slotUtilization || 0}%`));
    }

    // Cartridge Assignment
    if (configData.cartridgeAssignment) {
      const cartridgeConfig = configData.cartridgeAssignment;
      table.addRow(this.createTableRowData('Assigned Cartridges', cartridgeConfig.assignedCartridges?.toString() || '0'));
      table.addRow(this.createTableRowData('Available Slots', cartridgeConfig.availableSlots?.toString() || '0'));
      table.addRow(this.createTableRowData('Cartridge Utilization', `${cartridgeConfig.cartridgeUtilization || 0}%`));
    }

    // Capacity Analysis
    if (configData.capacityAnalysis) {
      const capacity = configData.capacityAnalysis;
      table.addRow(this.createTableRowData('Total Virtual Capacity', capacity.totalVirtualCapacity?.toString() || '0'));
      table.addRow(this.createTableRowData('Used Capacity', capacity.usedCapacity?.toString() || '0'));
      table.addRow(this.createTableRowData('Free Capacity', capacity.freeCapacity?.toString() || '0'));
      table.addRow(this.createTableRowData('Capacity Utilization', `${capacity.capacityUtilization || 0}%`));
    }

    // Encryption Configuration
    if (configData.encryptionConfiguration) {
      const encryption = configData.encryptionConfiguration;
      table.addRow(this.createTableRowData('Encryption Enabled', encryption.encryptionEnabled ? 'Yes' : 'No'));
      table.addRow(this.createTableRowData('Encryption Method', encryption.encryptionMethod || 'None'));
      table.addRow(this.createTableRowData('Security Level', encryption.securityLevel || 'None'));
    }

    return table;
  }

  /**
   * Find parent device ID for this logical library
   */
  protected async findParentDeviceId(): Promise<string | null> {
    try {
      // Extract parent device ID from the logical library itemId
      // itemId format: 4b253b6d-5e49-4e01-b6e9-0748127e8544_iSeries_LTO7
      const uuidRegex = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})_/i;
      const match = this.itemId.match(uuidRegex);

      if (match) {
        const parentId = match[1];
        // console.log('[Ibmts4500LogicallibraryoverviewPage] Extracted parent device ID:', parentId);
        return parentId;
      }

      // console.error('[Ibmts4500LogicallibraryoverviewPage] Could not extract parent device ID from itemId:', this.itemId);
      return null;
    } catch (error) {
      // console.error(`[Ibmts4500LogicallibraryoverviewPage] Error finding parent device ID:`, error);
      return null;
    }
  }
}