import { TapeLibrarySectionPage } from './TapeLibrarySectionPage';
import { TapeLibraryMenuType } from '../constants/types';
import { TapeLibraryRepository } from '../repositories/TapeLibraryRepository';
import { Request } from 'express';
import { Box, Tab, TextBox } from '@dto/pageResponse.dto';
import { BOX_TYPE, TEXT_STYLE_CLASS } from '@const/pageResponse.constants';
import { UNIT } from '@const/subsystemMetricsResponse.constants';
import { Table } from '@xormon/service/menu/menu/Table';
import { TapeLibraryConfigurationHelper } from '../helpers/TapeLibraryConfigurationHelper';
import { EthernetPortsConfigurationHelper, EthernetPortsTableConfig } from '../helpers/EthernetPortsConfigurationHelper';
import { Color } from '@const/color.constants';

/**
 * Base class for tape library configuration pages
 * Provides common functionality for displaying configuration data in table format
 */
export abstract class TapeLibraryConfigurationBasePage extends TapeLibrarySectionPage {
  public abstract readonly hwType: string;
  protected repository: TapeLibraryRepository;
  protected parentId?: string;

  constructor(itemId: string, request: Request, menuType: TapeLibraryMenuType, group_id?: string, parentId?: string) {
    super(itemId, request, menuType, group_id);
    this.repository = new TapeLibraryRepository(this.objectItemsRepository);
    this.parentId = parentId;
  }

  async getPageTitle(): Promise<string> {
    const libraryInfo = await this.repository.getLibraryInfo(this.itemId);
    return `${this.getSectionTitle()} - ${libraryInfo.libraryName}`;
  }

  /**
   * Default implementation that creates tabs with configuration data
   * Automatically adds Ethernet Ports tab at the end for all tape library pages
   */
  async getContent(): Promise<Tab<Box>[]> {
    const tabs: Tab<Box>[] = [];

    try {
      // Check if subclass implements createConfigurationTabs (multi-tab layout)
      if (typeof (this as any).createConfigurationTabs === 'function') {
        const configData = await this.loadConfigurationData();
        //console.log(`[TapeLibraryConfigurationBasePage] configData: ${JSON.stringify(configData)}`);
        if (configData) {
          const createdTabs = await (this as any).createConfigurationTabs(configData);
          tabs.push(...createdTabs);
        } else {
          tabs.push(this.createNoDataTab('No configuration data available'));
        }
      } else {
        // Fallback to single tab layout for simple pages
        const mainTab: Tab<Box> = {
          title: this.getTabTitle(),
          content: []
        };

        const configTable = await this.createConfigurationTable();
        mainTab.content.push(configTable.generateBox());
        tabs.push(mainTab);
      }

      // Always add Ethernet Ports tab at the end - automatically handled by base class
      const ethernetPortsTab = await this.createEthernetPortsTab();
      if (ethernetPortsTab) {
        tabs.push(ethernetPortsTab);
      }

    } catch (error) {
      console.error(`[${this.constructor.name}.getContent] Error loading configuration for ${this.itemId}:`, error);
      tabs.push(this.createErrorTab(error));
    }

    return tabs;
  }

  /**
   * Abstract method to create the main configuration table
   * Must be implemented by subclasses
   */
  protected abstract createConfigurationTable(): Promise<Table>;

  /**
   * Load configuration data - to be implemented by subclasses that need it
   */
  protected async loadConfigurationData(): Promise<any> {
    // Default implementation - subclasses can override
    return null;
  }

  /**
   * Create a "no data" tab when no configuration data is available
   */
  protected createNoDataTab(message: string): Tab<Box> {
    const noDataTab: Tab<Box> = {
      title: 'No Data',
      content: []
    };

    const noDataTable = new Table();
    noDataTable.setLabel('No Configuration Data');
    noDataTable.addHeader({ value: 'Message', property: 'message', trim: false });
    noDataTable.addRow([
      { order: 0, value: message }
    ]);

    noDataTab.content.push(noDataTable.generateBox());
    return noDataTab;
  }

  /**
   * Get the title for the main configuration tab
   * Override in subclasses for custom titles
   */
  protected getTabTitle(): string {
    return 'Configuration';
  }

  /**
   * Create an error tab when configuration loading fails
   */
  protected createErrorTab(error: any): Tab<Box> {
    const errorTab: Tab<Box> = {
      title: 'Error',
      content: []
    };

    const errorTable = new Table();
    errorTable.setLabel('Error Loading Configuration');
    errorTable.addHeader({ value: 'Error Message', property: 'error', trim: false });
    errorTable.addRow([
      { order: 0, value: error?.message || 'Unknown error occurred' }
    ]);

    errorTab.content.push(errorTable.generateBox());
    return errorTab;
  }

  /**
   * Helper method to create a standard configuration table with common headers
   */
  protected createStandardTable(label: string): Table {
    const table = new Table();
    table.setLabel(label);
    return table;
  }

  /**
   * Helper method to add a "no data" row to a table
   */
  protected addNoDataRow(table: Table, columnCount: number, message: string = 'No data available'): void {
    const row = [{ order: 0, value: message }];
    for (let i = 1; i < columnCount; i++) {
      row.push({ order: i, value: '-' });
    }
    table.addRow(row);
  }

  /**
   * Helper method to add an error row to a table
   */
  protected addErrorRow(table: Table, columnCount: number, message: string = 'Error loading data'): void {
    const row = [{ order: 0, value: message }];
    for (let i = 1; i < columnCount; i++) {
      row.push({ order: i, value: '-' });
    }
    table.addRow(row);
  }

  /**
   * Format status values with proper styling/colors
   */
  protected formatStatus(status: string): string {
    if (!status) return 'Unknown';

    const statusLower = status.toLowerCase();
    switch (statusLower) {
      case 'online':
      case 'onlineactive':
      case 'normal':
        return status;
      case 'offline':
      case 'error':
      case 'failed':
        return status;
      case 'warning':
      case 'limited':
        return status;
      default:
        return status;
    }
  }

  /**
   * Format location values for display
   */
  protected formatLocation(location: string): string {
    if (!location) return '-';
    // Remove prefix if it exists (e.g., "accessor_Aa" -> "Aa")
    return location.replace(/^[a-zA-Z]+_/, '');
  }

  /**
   * Format numeric values for display
   */
  protected formatNumber(value: number | null | undefined): string {
    if (value === null || value === undefined) return '-';
    return value.toLocaleString();
  }

  /**
   * Format percentage values
   */
  protected formatPercentage(value: number | null | undefined): string {
    if (value === null || value === undefined) return '-';
    return `${value}%`;
  }

  /**
   * Format temperature values
   */
  protected formatTemperature(value: number | null | undefined): string {
    if (value === null || value === undefined) return '-';
    return `${value}°C`;
  }

  /**
   * Sort array of objects by a property
   */
  protected sortByProperty<T>(array: T[], property: keyof T): T[] {
    return array.sort((a, b) => {
      const aVal = a[property];
      const bVal = b[property];

      if (typeof aVal === 'string' && typeof bVal === 'string') {
        return aVal.localeCompare(bVal);
      }

      if (typeof aVal === 'number' && typeof bVal === 'number') {
        return aVal - bVal;
      }

      return 0;
    });
  }


  /**
 * Get safe value with fallback to "N/A"
 */
  protected getSafeValue(value: any): string {
    if (value === null || value === undefined || value === '') {
      return 'N/A';
    }
    return String(value);
  }

  /**
  * Convert date string to timestamp
  */
  protected dateToTimestamp(date: string | undefined): number | null {
    if (!date) return null;
    try {
      return new Date(date).getTime() / 1000;
    } catch (error) {
      return null;
    }
  }

  // ===============================
  // SHARED TAB CREATION METHODS
  // ===============================

  /**
   * Create Basic Configuration Tab - shared between device and logical library pages
   */
  protected createBasicConfigurationTab(configData: any, tabConfig?: {
    title?: string;
    sections?: Array<{
      title: string;
      tableMethod: string;
    }>;
  }): Tab<Box> | null {
    try {
      const content: Box[] = [];
      const config = tabConfig || {
        title: 'Basic Configuration',
        sections: [
          { title: 'Basic Information', tableMethod: 'createBasicInformationTable' },
          { title: 'System Settings', tableMethod: 'createSystemSettingsTable' }
        ]
      };

      // Dynamically create sections based on configuration
      for (const section of config.sections || []) {
        const tableMethod = (this as any)[section.tableMethod];
        if (typeof tableMethod === 'function') {
          const table = tableMethod.call(this, configData);
          if (table) {
            content.push(
              {
                type: BOX_TYPE.TextBox,
                text: section.title,
                styleClass: TEXT_STYLE_CLASS.h3
              } as TextBox,
              table
            );
          }
        }
      }

      return {
        title: config.title || 'Basic Configuration',
        content: content
      };
    } catch (error) {
      console.error('Error creating basic configuration tab:', error);
      return null;
    }
  }

  /**
   * Create Ethernet Ports Tab - shared across all tape library pages
   */
  protected async createEthernetPortsTab(): Promise<Tab<Box> | null> {
    try {
      // For logical libraries, use parentId (device ID), for device use itemId
      const deviceId = this.parentId || this.itemId;
      const ethernetData = await this.loadJsonProperty(`ethernetports_${deviceId}_id`);
      if (!ethernetData) return null;
      // Flatten data structure to consistent format
      const flattenedData = this.flattenEthernetPortsData({ data: ethernetData });

      // Configure table using shared helper
      const config: EthernetPortsTableConfig = {
        showFrameColumn: false,       // Library pages don't show frame column
        tableLabel: 'Ethernet Ports Configuration',
        showPortNumber: true,         // Library pages show port numbers
        showTimestamp: false,         // Library pages don't show timestamps
        showIPv6Address: true,        // Library style shows IPv6 address
        useIPv4Assignment: true,      // Library style uses assignment, not status
        locationFormatter: EthernetPortsConfigurationHelper.formatLocationInfo,
        safeValueFormatter: this.getSafeValue.bind(this)
      };

      const table = EthernetPortsConfigurationHelper.createCompleteEthernetPortsTable(flattenedData, config);

      return {
        title: 'Ethernet Configuration',
        content: [table.generateBox()]
      };
    } catch (error) {
      console.error('Error creating ethernet ports tab:', error);
      return null;
    }
  }

  /**
   * Load ethernet ports data
   */
  protected async loadEthernetPortsData(): Promise<any> {
    try {
      const properties = await this.repository.getPropertiesForItem(this.itemId);

      // Extract ethernet ports data from properties - look for ethernetports_XXX_id keys
      const ethernetPortsData: any[] = [];

      // Parse all properties as ethernet ports data
      Object.keys(properties).forEach(propertyName => {
        try {
          const parsedData = JSON.parse(properties[propertyName]);
          ethernetPortsData.push(parsedData);
        } catch (parseError) {
          console.error(`Error parsing ethernet ports data for ${propertyName}:`, parseError);
        }
      });

      return {
        data: ethernetPortsData,
        totalCount: Object.keys(ethernetPortsData).length
      };
    } catch (error) {
      console.error('Error loading ethernet ports data:', error);
      return null;
    }
  }



  /**
   * Helper method to flatten ethernet ports data structure
   * Handles both single port and multiple ports scenarios
   */
  protected flattenEthernetPortsData(ethernetPortsData: any): any[] {
    const allPorts: any[] = [];

    // Handle direct object with ports (new format)
    if (ethernetPortsData?.data && !Array.isArray(ethernetPortsData.data)) {
      const portCollection = ethernetPortsData.data;
      if (portCollection && typeof portCollection === 'object') {
        Object.entries(portCollection).forEach(([key, portData]: [string, any]) => {
          if (portData && typeof portData === 'object') {
            // Ensure location is set from key if not present
            if (!portData.location) {
              portData.location = key;
            }
            allPorts.push(portData);
          }
        });
      }
    }
    // Handle array of port collections (old format)
    else if (ethernetPortsData?.data && Array.isArray(ethernetPortsData.data)) {
      ethernetPortsData.data.forEach((portCollection: any) => {
        if (portCollection && typeof portCollection === 'object') {
          // Handle nested structure - iterate through all keys
          Object.entries(portCollection).forEach(([key, portData]: [string, any]) => {
            if (portData && typeof portData === 'object') {
              // Ensure location is set from key if not present
              if (!portData.location) {
                portData.location = key;
              }
              allPorts.push(portData);
            }
          });
        }
      });
    }

    return allPorts;
  }

  // ===============================
  // UTILITY METHODS (from TapeLibraryConfigurationHelper)
  // ===============================

  /**
   * Get background color for utilization percentage
   */
  protected getUtilizationColor(utilization: number | null): string | undefined {
    if (utilization === null || utilization === undefined) {
      return undefined;
    }

    if (utilization < 50) {
      return Color.tape.utilization.low; // Light green - low utilization
    } else if (utilization < 80) {
      return Color.tape.utilization.medium; // Light yellow - medium utilization
    } else if (utilization < 95) {
      return Color.tape.utilization.high; // Light red - high utilization
    } else {
      return Color.tape.utilization.critical; // Dark red - critical utilization
    }
  }

  /**
   * Get color for state values
   */
  protected getStateColor(state: string): string | undefined {
    const stateColors = {
      'ok': Color.tape.state.ok,
      'good': Color.tape.state.good,
      'online': Color.tape.state.online,
      'ready': Color.tape.state.ready,
      'normal': Color.tape.state.normal,
      'warning': Color.tape.state.warning,
      'degraded': Color.tape.state.degraded,
      'error': Color.tape.state.error,
      'critical': Color.tape.state.critical,
      'offline': Color.tape.state.offline,
      'failed': Color.tape.state.failed,
      'unknown': Color.tape.state.unknown
    };

    return stateColors[state.toLowerCase()] || stateColors['unknown'];
  }

  /**
   * Convert boolean to Yes/No string
   */
  protected booleanToYesNo(value: boolean | undefined): string {
    if (value === undefined) return 'N/A';
    return value ? 'Yes' : 'No';
  }

  /**
   * Convert boolean values to enabled/disabled
   */
  protected booleanToEnabledDisabled(value: any): string {
    if (value === 'enabled' || value === 'disabled') {
      return value;
    }
    if (typeof value === 'boolean') {
      return value ? 'enabled' : 'disabled';
    }
    return this.getSafeValue(value);
  }

  /**
   * Calculate percentage safely
   */
  protected calculatePercentage(used: number, total: number): number {
    if (!total || total === 0) return 0;
    return Math.round((used / total) * 100 * 100) / 100; // Round to 2 decimal places
  }

  /**
   * Format bytes to human readable format
   */
  protected formatBytes(bytes: number, decimals: number = 2): string {
    if (bytes === 0) return '0 Bytes';

    const k = 1024;
    const dm = decimals < 0 ? 0 : decimals;
    const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB', 'PB', 'EB', 'ZB', 'YB'];

    const i = Math.floor(Math.log(bytes) / Math.log(k));

    return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
  }

  /**
   * Format TB to readable format
   */
  protected formatTB(tb: number, decimals: number = 1): string {
    if (tb === 0) return '0 TB';
    if (tb < 1) return `${(tb * 1024).toFixed(decimals)} GB`;
    if (tb < 1024) return `${tb.toFixed(decimals)} TB`;
    return `${(tb / 1024).toFixed(decimals)} PB`;
  }

  /**
 * Create table row data with optional background color (for Table class)
 */
  protected createTableRowData(label: string, value: string, backgroundColor?: string): any[] {
    const row: any[] = [
      { order: 0, value: label, weight: TEXT_STYLE_CLASS.st },
      { order: 1, value: value }
    ];

    if (backgroundColor) {
      row[1].backgroundColor = backgroundColor;
    }

    return row;
  }

  /**
   * Create utilization row with color coding
   */
  protected createUtilizationRowData(label: string, used: number, total: number, unit: string = ''): any[] {
    const utilization = this.calculatePercentage(used, total);
    const backgroundColor = this.getUtilizationColor(utilization);

    const displayValue = total > 0
      ? `${used}${unit} / ${total}${unit} (${utilization}%)`
      : `${used}${unit}`;

    return this.createTableRowData(label, displayValue, backgroundColor);
  }

  /**
   * Create state row with color coding
   */
  protected createStateRowData(label: string, state: string): any[] {
    const backgroundColor = this.getStateColor(state);
    return this.createTableRowData(label, state, backgroundColor);
  }

  /**
   * Create capacity table for tape libraries
   */
  protected createCapacityTable(configData: any): Box | null {
    if (!configData || !configData.capacity) {
      return null;
    }

    const capacity = configData.capacity;
    const table = new Table();
    table.setLabel('Capacity Information');
    table.addHeader({ value: 'Metric', property: 'metric', trim: false });
    table.addHeader({ value: 'Value', property: 'value', trim: false });

    // Storage capacity
    if (capacity.totalCapacityTB !== undefined && capacity.usedCapacityTB !== undefined) {
      table.addRow(this.createUtilizationRowData(
        'Storage Capacity',
        capacity.usedCapacityTB,
        capacity.totalCapacityTB,
        ' TB'
      ));
    }

    // Slot utilization
    if (capacity.totalSlots !== undefined && capacity.usedSlots !== undefined) {
      table.addRow(this.createUtilizationRowData(
        'Slot Utilization',
        capacity.usedSlots,
        capacity.totalSlots
      ));
    }

    // Drive utilization
    if (capacity.totalDrives !== undefined && capacity.usedDrives !== undefined) {
      table.addRow(this.createUtilizationRowData(
        'Drive Utilization',
        capacity.usedDrives,
        capacity.totalDrives
      ));
    }

    // Additional capacity metrics
    if (capacity.availableCapacityTB !== undefined) {
      table.addRow(this.createTableRowData('Available Capacity', this.formatTB(capacity.availableCapacityTB)));
    }

    if (capacity.freeSlots !== undefined) {
      table.addRow(this.createTableRowData('Free Slots', capacity.freeSlots.toString()));
    }

    if (capacity.availableDrives !== undefined) {
      table.addRow(this.createTableRowData('Available Drives', capacity.availableDrives.toString()));
    }

    return table.generateBox();
  }

  /**
   * Create Basic Information Table - shared implementation
   */
  protected createBasicInformationTable(configData: any): Box | null {
    try {
      if (!configData) return null;

      const table = new Table();
      table
        .addHeader({ value: 'Property', property: 'property', trim: true })
        .addHeader({ value: 'Value', property: 'value', trim: true })
        .addHeader({ value: 'Last Update', property: 'lastUpdate', number: true, unit: UNIT.timestamp, trim: true });

      // Basic information rows
      const basicInfo = [
        { property: 'Name', value: configData.name || configData.libraryName },
        { property: 'Serial Number', value: configData.serialNumber },
        { property: 'Model', value: configData.model },
        { property: 'Type', value: configData.type },
        { property: 'Firmware Version', value: configData.firmwareVersion }
      ];

      basicInfo.forEach(info => {
        if (info.value !== undefined && info.value !== null) {
          table.addRow([
            { order: 0, value: info.property },
            { order: 1, value: TapeLibraryConfigurationHelper.getSafeValue(info.value) },
            { order: 2, value: TapeLibraryConfigurationHelper.dateToTimestamp(configData.timestamp) }
          ]);
        }
      });

      return table.generateBox();
    } catch (error) {
      console.error('Error creating basic information table:', error);
      return null;
    }
  }

  /**
   * Create Basic Information Tab - shared for logical libraries
   */
  protected createBasicInformationTab(libraryData: any): Tab<Box> | null {
    try {
      const content: Box[] = [];

      // Library Basic Information
      const basicInfoTable = this.createBasicInformationTable(libraryData);
      if (basicInfoTable) {
        content.push(
          {
            type: BOX_TYPE.TextBox,
            text: 'Basic Information',
            styleClass: TEXT_STYLE_CLASS.h3
          } as TextBox,
          basicInfoTable
        );
      }

      // Media Type Configuration
      const mediaTypeTable = this.createMediaTypeConfigurationTable(libraryData);
      if (mediaTypeTable) {
        content.push(
          {
            type: BOX_TYPE.TextBox,
            text: 'Media Type Configuration',
            styleClass: TEXT_STYLE_CLASS.h3
          } as TextBox,
          mediaTypeTable
        );
      }

      return {
        title: 'Basic Configuration',
        content: content
      };
    } catch (error) {
      console.error('Error creating basic information tab:', error);
      return null;
    }
  }

  /**
   * Create Capacity & Resources tab for logical library
   */
  protected createCapacityResourcesTab(libraryData: any): Tab<Box> | null {
    try {
      const content: Box[] = [];

      // Capacity Analysis
      const capacityTable = this.createCapacityAnalysisTable(libraryData);
      if (capacityTable) {
        content.push(
          {
            type: BOX_TYPE.TextBox,
            text: 'Capacity Analysis',
            styleClass: TEXT_STYLE_CLASS.h3
          } as TextBox,
          capacityTable
        );
      }

      // Drive Configuration
      const driveConfigTable = this.createDriveConfigurationTable(libraryData);
      if (driveConfigTable) {
        content.push(
          {
            type: BOX_TYPE.TextBox,
            text: 'Drive Configuration',
            styleClass: TEXT_STYLE_CLASS.h3
          } as TextBox,
          driveConfigTable
        );
      }

      // Virtual Slot Configuration
      const slotConfigTable = this.createVirtualSlotConfigurationTable(libraryData);
      if (slotConfigTable) {
        content.push(
          {
            type: BOX_TYPE.TextBox,
            text: 'Virtual Slot Configuration',
            styleClass: TEXT_STYLE_CLASS.h3
          } as TextBox,
          slotConfigTable
        );
      }

      return {
        title: 'Capacity & Resources',
        content: content
      };
    } catch (error) {
      console.error('Error creating capacity & resources tab:', error);
      return null;
    }
  }

  /**
   * Create Security & Operations tab for logical library
   */
  protected createSecurityOperationsTab(libraryData: any): Tab<Box> | null {
    try {
      const content: Box[] = [];

      // Encryption Configuration
      const encryptionTable = this.createEncryptionConfigurationTable(libraryData);
      if (encryptionTable) {
        content.push(
          {
            type: BOX_TYPE.TextBox,
            text: 'Encryption Configuration',
            styleClass: TEXT_STYLE_CLASS.h3
          } as TextBox,
          encryptionTable
        );
      }

      // Operational Status
      const operationalTable = this.createOperationalStatusTable(libraryData);
      if (operationalTable) {
        content.push(
          {
            type: BOX_TYPE.TextBox,
            text: 'Operational Status',
            styleClass: TEXT_STYLE_CLASS.h3
          } as TextBox,
          operationalTable
        );
      }

      return {
        title: 'Security & Operations',
        content: content
      };
    } catch (error) {
      console.error('Error creating security & operations tab:', error);
      return null;
    }
  }

  // ===============================
  // SHARED TABLE CREATION METHODS
  // ===============================

  /**
   * Create Capacity Analysis table for logical library
   */
  protected createCapacityAnalysisTable(libraryData: any): Box | null {
    try {
      if (!libraryData?.capacityAnalysis) return null;

      const capacity = libraryData.capacityAnalysis;
      const table = new Table();
      table
        .addHeader({ value: 'Capacity Type', property: 'capacityType', trim: true })
        .addHeader({ value: 'Total', property: 'total', number: true, trim: true })
        .addHeader({ value: 'Used', property: 'used', number: true, trim: true })
        .addHeader({ value: 'Free', property: 'free', number: true, trim: true })
        .addHeader({ value: 'Utilization %', property: 'utilization', number: true, trim: true });

      // Virtual Capacity
      table.addRow([
        { order: 0, value: 'Virtual Capacity' },
        { order: 1, value: capacity.totalVirtualCapacity || 0 },
        { order: 2, value: capacity.usedCapacity || 0 },
        { order: 3, value: capacity.freeCapacity || 0 },
        { order: 4, value: capacity.capacityUtilization || 0, bgColor: this.getUtilizationColor(capacity.capacityUtilization) }
      ]);

      return table.generateBox();
    } catch (error) {
      console.error('Error creating capacity analysis table:', error);
      return null;
    }
  }

  /**
   * Create Drive Configuration table for logical library
   */
  protected createDriveConfigurationTable(libraryData: any): Box | null {
    try {
      if (!libraryData?.driveConfiguration) return null;

      const driveConfig = libraryData.driveConfiguration;
      const table = new Table();
      table
        .addHeader({ value: 'Property', property: 'property', trim: true })
        .addHeader({ value: 'Value', property: 'value', trim: true })
        .addHeader({ value: 'Description', property: 'description', trim: true });

      table.addRow([
        { order: 0, value: 'Assigned Drives' },
        { order: 1, value: this.getSafeValue(driveConfig.assignedDrives) },
        { order: 2, value: this.getSafeValue(driveConfig.driveCapacityDescription) }
      ]);

      table.addRow([
        { order: 0, value: 'Drive Utilization' },
        { order: 1, value: `${driveConfig.driveUtilization || 0}%` },
        { order: 2, value: 'Current utilization of assigned drives' }
      ]);

      return table.generateBox();
    } catch (error) {
      console.error('Error creating drive configuration table:', error);
      return null;
    }
  }

  /**
   * Create Virtual Slot Configuration table for logical library
   */
  protected createVirtualSlotConfigurationTable(libraryData: any): Box | null {
    try {
      if (!libraryData?.virtualSlotConfiguration) return null;

      const slotConfig = libraryData.virtualSlotConfiguration;
      const table = new Table();
      table
        .addHeader({ value: 'Slot Type', property: 'slotType', trim: true })
        .addHeader({ value: 'Count', property: 'count', number: true, trim: true })
        .addHeader({ value: 'Utilization %', property: 'utilization', number: true, trim: true })
        .addHeader({ value: 'Description', property: 'description', trim: true });

      // Virtual Slots
      table.addRow([
        { order: 0, value: 'Virtual Slots' },
        { order: 1, value: slotConfig.virtualSlots || 0 },
        { order: 2, value: slotConfig.slotUtilization || 0, bgColor: this.getUtilizationColor(slotConfig.slotUtilization) },
        { order: 3, value: this.getSafeValue(slotConfig.slotDescription) }
      ]);

      // Virtual I/O Slots
      if (slotConfig.ioSlotConfiguration) {
        table.addRow([
          { order: 0, value: 'Virtual I/O Slots' },
          { order: 1, value: slotConfig.virtualIOSlots || 0 },
          { order: 2, value: 'N/A' },
          { order: 3, value: this.getSafeValue(slotConfig.ioSlotConfiguration.ioSlotDescription) }
        ]);
      }

      return table.generateBox();
    } catch (error) {
      console.error('Error creating virtual slot configuration table:', error);
      return null;
    }
  }

  /**
   * Create Cartridge Assignment table for logical library
   */
  protected createCartridgeAssignmentTable(libraryData: any): Box | null {
    try {
      if (!libraryData?.cartridgeAssignment) return null;

      const cartridgeAssignment = libraryData.cartridgeAssignment;
      const table = new Table();
      table
        .addHeader({ value: 'Property', property: 'property', trim: true })
        .addHeader({ value: 'Value', property: 'value', trim: true })
        .addHeader({ value: 'Description', property: 'description', trim: true });

      table.addRow([
        { order: 0, value: 'Assigned Cartridges' },
        { order: 1, value: this.getSafeValue(cartridgeAssignment.assignedCartridges) },
        { order: 2, value: this.getSafeValue(cartridgeAssignment.cartridgeDescription) }
      ]);

      table.addRow([
        { order: 0, value: 'Available Slots' },
        { order: 1, value: this.getSafeValue(cartridgeAssignment.availableSlots) },
        { order: 2, value: 'Slots available for cartridge assignment' }
      ]);

      table.addRow([
        { order: 0, value: 'Cartridge Utilization' },
        { order: 1, value: `${cartridgeAssignment.cartridgeUtilization || 0}%` },
        { order: 2, value: 'Percentage of slots with assigned cartridges' }
      ]);

      table.addRow([
        { order: 0, value: 'Assignment Status' },
        { order: 1, value: this.getSafeValue(cartridgeAssignment.assignmentStatus) },
        { order: 2, value: 'Current assignment validation status' }
      ]);

      return table.generateBox();
    } catch (error) {
      console.error('Error creating cartridge assignment table:', error);
      return null;
    }
  }

  /**
   * Create Encryption Configuration table for logical library
   */
  protected createEncryptionConfigurationTable(libraryData: any): Box | null {
    try {
      if (!libraryData?.encryptionConfiguration) return null;

      const encryption = libraryData.encryptionConfiguration;
      const table = new Table();
      table
        .addHeader({ value: 'Property', property: 'property', trim: true })
        .addHeader({ value: 'Value', property: 'value', trim: true })
        .addHeader({ value: 'Description', property: 'description', trim: true });

      table.addRow([
        { order: 0, value: 'Encryption Enabled' },
        { order: 1, value: this.booleanToYesNo(encryption.encryptionEnabled) },
        { order: 2, value: 'Hardware encryption capability status' }
      ]);

      table.addRow([
        { order: 0, value: 'Encryption Method' },
        { order: 1, value: this.getSafeValue(encryption.encryptionMethod) },
        { order: 2, value: this.getSafeValue(encryption.encryptionType) }
      ]);

      table.addRow([
        { order: 0, value: 'Security Level' },
        { order: 1, value: this.getSafeValue(encryption.securityLevel) },
        { order: 2, value: 'Current security configuration level' }
      ]);

      return table.generateBox();
    } catch (error) {
      console.error('Error creating encryption configuration table:', error);
      return null;
    }
  }

  /**
   * Create Media Type Configuration table for logical library
   */
  protected createMediaTypeConfigurationTable(libraryData: any): Box | null {
    try {
      if (!libraryData?.mediaTypeConfiguration) return null;

      const mediaType = libraryData.mediaTypeConfiguration;
      const table = new Table();
      table
        .addHeader({ value: 'Property', property: 'property', trim: true })
        .addHeader({ value: 'Value', property: 'value', trim: true });

      table.addRow([
        { order: 0, value: 'Supported Media Type' },
        { order: 1, value: this.getSafeValue(mediaType.supportedMediaType) }
      ]);

      table.addRow([
        { order: 0, value: 'Description' },
        { order: 1, value: this.getSafeValue(mediaType.mediaTypeDescription) }
      ]);

      // Media Compatibility
      if (mediaType.mediaCompatibility && Array.isArray(mediaType.mediaCompatibility)) {
        table.addRow([
          { order: 0, value: 'Media Compatibility' },
          { order: 1, value: mediaType.mediaCompatibility.join(', ') }
        ]);
      }

      // Media Features
      if (mediaType.mediaFeatures && Array.isArray(mediaType.mediaFeatures)) {
        table.addRow([
          { order: 0, value: 'Media Features' },
          { order: 1, value: mediaType.mediaFeatures.join(', ') }
        ]);
      }

      return table.generateBox();
    } catch (error) {
      console.error('Error creating media type configuration table:', error);
      return null;
    }
  }

  /**
   * Create Operational Status table for logical library
   */
  protected createOperationalStatusTable(libraryData: any): Box | null {
    try {
      if (!libraryData?.operationalStatus) return null;

      const operational = libraryData.operationalStatus;
      const table = new Table();
      table
        .addHeader({ value: 'Property', property: 'property', trim: true })
        .addHeader({ value: 'Value', property: 'value', trim: true })
        .addHeader({ value: 'Description', property: 'description', trim: true });

      table.addRow([
        { order: 0, value: 'Configuration Valid' },
        { order: 1, value: this.booleanToYesNo(operational.configurationValid) },
        { order: 2, value: 'Configuration validation status' }
      ]);

      table.addRow([
        { order: 0, value: 'Operational Readiness' },
        { order: 1, value: this.getSafeValue(operational.operationalReadiness) },
        { order: 2, value: 'Current operational status' }
      ]);

      // Resource Allocation
      if (operational.resourceAllocation) {
        const allocation = operational.resourceAllocation;

        table.addRow([
          { order: 0, value: 'Drive Allocation' },
          { order: 1, value: this.getSafeValue(allocation.driveAllocation) },
          { order: 2, value: 'Current drive resource allocation' }
        ]);

        table.addRow([
          { order: 0, value: 'Slot Allocation' },
          { order: 1, value: this.getSafeValue(allocation.slotAllocation) },
          { order: 2, value: 'Current slot resource allocation' }
        ]);
      }

      return table.generateBox();
    } catch (error) {
      console.error('Error creating operational status table:', error);
      return null;
    }
  }

  /**
   * Load a JSON property from repository and parse it
   */
  protected async loadJsonProperty(propertyKey: string, itemId?: string): Promise<any> {
    const props = await this.repository.getPropertiesForItem(propertyKey);
    if (!props || typeof props.data !== 'string') return null;
    try {
      return JSON.parse(props.data);
    } catch {
      return null;
    }
  }



  /**
   * Find the correct device ID among parents (remove prefixes/suffixes and validate UUID)
   * If this.itemId is already a valid UUID, use it directly
   */
  protected async findParentDeviceId(): Promise<string | null> {
    try {
      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

      // First check if this.itemId is already a valid UUID (e.g. for TS4500)
      if (uuidRegex.test(this.itemId)) {
        //console.log(`[TapeLibraryConfigurationBasePage] Using itemId as device ID: ${this.itemId}`);
        return this.itemId;
      }

      // If not, search among parents (for other tape libraries)
      const parents = await this.repository.getParents(this.itemId);

      for (let parent of parents) {
        let clean = parent.replace(/^(logicallibraries_|library_|frame_)/, '').replace(/_id$/, '');
        if (uuidRegex.test(clean)) {
          //console.log(`[TapeLibraryConfigurationBasePage] Found parent device ID: ${clean}`);
          return clean;
        }
      }

      //console.log(`[TapeLibraryConfigurationBasePage] No valid UUID found in parents for itemId: ${this.itemId}`);
      return null;
    } catch (error) {
      //console.error(`[TapeLibraryConfigurationBasePage] Error finding parent device ID:`, error);
      return null;
    }
  }
}