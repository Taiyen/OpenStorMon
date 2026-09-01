import { AbstractHealthStatusPage } from './AbstractHealthStatusPage';
import { TapeLibraryMenuType } from '../constants/types';
import { Request } from 'express';
import { Tab, Box, TextBox } from '@xormon/common/pageResponse.dto';
import { BOX_TYPE, TEXT_STYLE_CLASS, TABLE_STYLE_CLASS } from '@xormon/common/constants/pageResponse.constants';
import { Table } from '@xormon/service/menu/menu/Table';
import { URL } from '@xormon/service/menu/menu/URL';

/**
 * Abstract base class for device health status pages
 * Provides common functionality for displaying health status of individual devices
 */
export abstract class AbstractDeviceHealthStatusPage extends AbstractHealthStatusPage {
  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  /**
   * Get the section title for device health status
   */
  protected getSectionTitle(): string {
    return 'Device Health Status';
  }

  /**
   * Load health status data for this specific device
   */
  protected async loadDeviceHealthStatusData(): Promise<any> {
    const propertyKey = `health_status_data`;
    //console.log(`[AbstractDeviceHealthStatusPage] Loading property: ${propertyKey} for itemId: ${this.itemId}`);

    const result = await this.loadJsonProperty(propertyKey);
    //console.log(`[AbstractDeviceHealthStatusPage] Result:`, JSON.stringify(result, null, 2));

    // Handle different data structures
    if (result && typeof result === 'object') {
      // Check if it's the nested structure from collector
      if (result[this.itemId] && result[this.itemId].health_status_data) {
        return result[this.itemId].health_status_data;
      }
      // Or if it's the direct health_status_data
      else if (result.tableData || result.overallStatus) {
        return result;
      }
    }

    return null;
  }

  /**
   * Load JSON property from repository
   */
  protected async loadJsonProperty(propertyKey: string): Promise<any> {
    try {
      const properties = await this.repository.getPropertiesForItem(this.itemId);
      //console.log(`[AbstractDeviceHealthStatusPage] Properties for ${this.itemId}:`, properties);

      if (!properties || !properties[propertyKey]) {
        //console.log(`[AbstractDeviceHealthStatusPage] Property ${propertyKey} not found`);
        return null;
      }

      const jsonString = properties[propertyKey];
      //console.log(`[AbstractDeviceHealthStatusPage] Raw JSON string:`, jsonString);

      return JSON.parse(jsonString);
    } catch (error) {
      console.error(`[AbstractDeviceHealthStatusPage] Error loading property ${propertyKey}:`, error);
      return null;
    }
  }

  /**
   * Create main health status tab
   */
  protected async createHealthStatusTab(healthData: any): Promise<Tab<Box>> {
    const content: Box[] = [];

    // Component status tables from tableData
    if (healthData.tableData && Array.isArray(healthData.tableData)) {
      const detailsTables = this.createComponentDetailsTable(healthData.tableData);
      content.push(...detailsTables);
    }

    // Recent events section
    if (healthData.recentCriticalEvents && healthData.recentCriticalEvents > 0) {
      content.push({
        type: BOX_TYPE.TextBox,
        text: `Recent Critical Events: ${healthData.recentCriticalEvents}`,
        styleClass: TEXT_STYLE_CLASS.h3
      } as TextBox);
    }

    return {
      title: this.getSectionTitle(),
      content: content
    };
  }

  /**
   * Create detailed component status tables - one for each component type
   */
  protected createComponentDetailsTable(tableData: any[]): Box[] {
    const boxes: Box[] = [];

    if (!tableData || tableData.length === 0) {
      return boxes;
    }

    const dataObject = tableData[0]; // Get first object containing component data

    // Iterate through each component type (library, drives, accessors, etc.)
    Object.keys(dataObject).forEach(componentKey => {
      const componentData = dataObject[componentKey];

      if (!componentData || !componentData.label) {
        return; // Skip if no proper structure
      }

      // Add section title
      boxes.push({
        type: BOX_TYPE.TextBox,
        text: componentData.label,
        styleClass: TEXT_STYLE_CLASS.h3
      } as TextBox);

      // Create table for this component type
      const table = new Table();
      table
        .addHeader({ value: 'Component', property: 'label', trim: true })
        .addHeader({ value: 'Status', property: 'status', styleClass: TABLE_STYLE_CLASS.healthStatus })
        .addHeader({ value: 'Location', property: 'location', trim: true })
        .addHeader({ value: 'Status Details', property: 'data', trim: true, trimLength: 80 });

      // Handle both single object (library) and array (drives, accessors) data
      const items = Array.isArray(componentData.data) ? componentData.data : [componentData.data];

      items.forEach(item => {
        if (!item) return; // Skip null/undefined items

        const rowData: any[] = [];

        // Component name with potential URL link
        const componentCell: any = {
          order: 0,
          value: item.label || item.name || 'Unknown Component'
        };

        // Generate URL for component if item_id is available
        if (item.item_id) {
          const url = this.generateComponentUrl(item, componentKey);
          if (url) {
            componentCell.url = url;
          }
        }

        rowData.push(componentCell);

        // Status with background color
        rowData.push({
          order: 1,
          value: item.status,
          bgStatus: item.status
        });

        // Location information
        rowData.push({
          order: 2,
          value: item.location || 'N/A'
        });

        // Status details
        rowData.push({
          order: 3,
          value: item.data
        });

        table.addRow(rowData);
      });

      boxes.push(table.generateBox());
    });

    return boxes;
  }

  /**
   * Map component keys to URL keys
   */
  protected componentUrlMap: Record<string, string> = {
    'drives': 'drive',
    'accessors': 'robotic-accessors-configuration',
    'library': 'device-configuration'
  };

  /**
   * Generate URL for component based on its key
   */
  protected generateComponentUrl(item: any, componentKey: string): string | null {
    const hwType = this.getHwType().toLowerCase();

    // Use component key to determine URL type
    if (this.componentUrlMap[componentKey]) {
      // fck this
      if (componentKey === 'drives') {
        return URL.generate(hwType, this.componentUrlMap[componentKey], item.item_id, undefined, undefined, this.group_id);
      }

      return URL.generate(hwType, this.componentUrlMap[componentKey], this.itemId, undefined, undefined, this.group_id);
    }

    return null;
  }

  /**
   * Create configuration table as fallback
   */
  protected async createConfigurationTable(): Promise<Table> {
    const healthData = await this.loadDeviceHealthStatusData();

    if (!healthData) {
      const table = this.createStandardTable(`${this.getHwType()} Device Health Status`);
      table.addHeader({ value: 'Information', property: 'info', trim: false });
      this.addNoDataRow(table, 1, 'No health status data available');
      return table;
    }

    const table = this.createStandardTable(`${this.getHwType()} Device Health Status`);
    table.addHeader({ value: 'Component', property: 'component', trim: false });
    table.addHeader({ value: 'Status', property: 'status', trim: false });

    if (healthData.overallStatus) {
      table.addRow(this.createTableRowData('Overall Status', healthData.overallStatus));
    }

    return table;
  }
}