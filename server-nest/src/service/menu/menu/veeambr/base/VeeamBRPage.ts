import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { Newable } from '@xormon/common/menuResponse.dto';
import { Box, Page, Tab, TableBox } from '@xormon/common/pageResponse.dto';
import { AbstractFolder, AbstractPage } from '../../AbstractMenu';
import { Request } from 'express';
import { VeeamBRRepository } from '../repositories/VeeamBRRepository';
import { Table, ITableColumn } from '../../Table';
import { VeeamBRRootFolder } from '../folders/VeeamBRRootFolder';
import { URL } from '../../URL';
import { VeeamBRConfigurationHelper } from '../helpers/VeeamBRConfigurationHelper';
import { VeeamBRTransformHelper } from '../helpers/VeeamBRTransformHelper';

const HWTYPE = 'veeambr';

/**
 * Base page for all VeeamBR pages
 */
export abstract class VeeamBRPage extends AbstractPage {
  hwType: string = HWTYPE;
  rootFolder: Newable<AbstractFolder> = VeeamBRRootFolder;
  withItemId: boolean = true;
  protected repository: VeeamBRRepository;

  constructor(itemId?: string, request?: Request, groupId?: string) {
    super(itemId, request, groupId);
    this.repository = new VeeamBRRepository();
  }

  /**
   * Renders the content for the page
   * @returns Promise with tabs containing boxes
   */
  protected abstract renderContent(): Promise<Tab<Box>[]>;

  /**
   * Gets the page title
   * @returns Page title
   */
  protected abstract getPageTitle(): Promise<string>;

  /**
   * Renders the page
   * @returns Promise with page object
   */
  async getPage(): Promise<Page> {
    const content = await this.renderContent();
    const title = await this.getPageTitle();
    return new Page(title, content);
  }

  /**
   * Get device ID (hostcfgId) from itemId
   * @returns Device ID
   */
  protected getDeviceId(): string {
    if (!this.itemId) throw new Error('No itemId provided');

    const parts = this.itemId.split('_');
    return parts[0]; // First part is always hostcfgId
  }

  /**
   * Create simple table from data array
   * @param headers - Array of header definitions
   * @param data - Array of data objects
   * @returns TableBox instance
   */
  protected createTable(
    headers: Array<{ label: string; key: string; number?: boolean }>,
    data: any[]
  ): TableBox {
    const table = new Table();

    // Add headers
    headers.forEach(header => {
      table.addHeader({
        value: header.label,
        property: header.key,
        number: header.number === true
      });
    });

    // Add rows
    data.forEach(item => {
      const row: ITableColumn[] = [];

      headers.forEach((header, index) => {
        const value = item[header.key];
        row.push({
          order: index,
          value: value !== null && value !== undefined ? String(value) : 'N/A',
          number: header.number === true
        });
      });

      table.addRow(row);
    });

    // Convert Table to TableBox
    const tableBox = new TableBox();
    tableBox.header = table.getHeaders();
    tableBox.rows = table.getRows();

    return tableBox;
  }

  /**
   * Create table with URL links in first column
   * @param headers - Array of header definitions
   * @param data - Array of data objects (must have item_id and label)
   * @param subsystem - Subsystem for URL generation
   * @returns TableBox instance
   */
  protected createTableWithUrls(
    headers: Array<{ label: string; key: string; number?: boolean }>,
    data: any[],
    subsystem: string
  ): TableBox {
    const table = new Table();

    // Add Name header first
    table.addHeader({
      value: 'Name',
      property: 'item_label'
    });

    // Add other headers
    headers.forEach(header => {
      table.addHeader({
        value: header.label,
        property: header.key,
        number: header.number === true
      });
    });

    // Add rows
    data.forEach(item => {
      const row: ITableColumn[] = [];

      // First column: item name with URL
      const itemId = item.item_id || item._item_id;
      const itemLabel = item.label || item._item_label || itemId || 'N/A';
      const itemUrl = itemId ? URL.generate(this.hwType, subsystem, itemId) : undefined;

      row.push({
        order: 0,
        value: itemLabel,
        url: itemUrl ? [itemUrl] : undefined
      });

      // Other columns
      headers.forEach((header, index) => {
        const value = item[header.key];
        row.push({
          order: index + 1,
          value: value !== null && value !== undefined ? String(value) : 'N/A',
          number: header.number === true
        });
      });

      table.addRow(row);
    });

    const tableBox = new TableBox();
    tableBox.header = table.getHeaders();
    tableBox.rows = table.getRows();

    return tableBox;
  }

  /**
   * Create table from view configuration
   * Multi-column table where each key = column header, each item = row
   * @param subsystem - Subsystem name (e.g., 'device', 'job')
   * @param viewName - View name (e.g., 'overview', 'registration')
   * @param data - Array of data objects
   * @returns TableBox instance
   */
  protected createTableFromView(
    subsystem: string,
    viewName: string,
    data: any[]
  ): TableBox {
    const columns = VeeamBRConfigurationHelper.getColumnsForView(subsystem, viewName);
    const table = new Table();


    // Add headers - each column key becomes a header
    columns.forEach(col => {
      table.addHeader({
        value: col.label,
        property: col.key,
        number: col.number === true,
        trim: col.trim !== false,
        unit: col.unit,
        prefix: col.prefix,
        decimal: col.decimal
      });
    });

    // Add rows - each item becomes a row
    data.forEach((item, itemIndex) => {
      const row: ITableColumn[] = [];

      console.log(`[VeeamBRPage] Processing item ${itemIndex}:`, Object.keys(item).length, 'keys');

      columns.forEach((col, index) => {
        let value = item[col.source || col.key];
        let isNumber = col.number === true;

        console.log(`[VeeamBRPage] Column ${col.key}: raw value =`, value);

        // Apply transform if specified
        if (col.transform && value !== null && value !== undefined) {
          const transformFn = (VeeamBRTransformHelper as any)[col.transform];
          if (typeof transformFn === 'function') {
            value = transformFn.call(VeeamBRTransformHelper, value);
            isNumber = false; // After transformation, value is a string
            console.log(`[VeeamBRPage] After transform:`, value);
          }
        }

        // Handle timestamp unit
        if (col.unit === 'timestamp' && col.number && value !== null && value !== undefined) {
          const timestamp = Number(value);
          if (!isNaN(timestamp)) {
            const date = new Date(timestamp * 1000);
            value = date.toLocaleString('en-GB', {
              year: 'numeric',
              month: '2-digit',
              day: '2-digit',
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit'
            });
            isNumber = false;
            console.log(`[VeeamBRPage] Timestamp formatted:`, value);
          }
        }

        // Handle bytes unit
        if (col.unit === 'bytes' && col.number && value !== null && value !== undefined) {
          const bytes = Number(value);
          if (!isNaN(bytes)) {
            value = VeeamBRTransformHelper.bytesToSize(bytes);
            isNumber = false;
            console.log(`[VeeamBRPage] Bytes formatted:`, value);
          }
        }

        row.push({
          order: index,
          value: value !== null && value !== undefined ? String(value) : 'N/A',
          number: isNumber
        });
      });

      table.addRow(row);
    });

    console.log(`[VeeamBRPage] Table rows created: ${table.getRows().length}`);

    table.setStretch();

    // Convert Table to TableBox
    const tableBox = new TableBox();
    tableBox.header = table.getHeaders();
    tableBox.rows = table.getRows();

    return tableBox;
  }

  /**
   * Create tabs from views
   * @param subsystem - Subsystem name
   * @param data - Data object or array (if single object, all tabs use same data)
   * @returns Array of Tabs
   */
  protected async createTabsFromViews(
    subsystem: string,
    data: any | any[]
  ): Promise<Tab<Box>[]> {
    const views = VeeamBRConfigurationHelper.getViewsForSubsystem(subsystem);
    const tabs: Tab<Box>[] = [];

    for (const [viewName, viewConfig] of Object.entries(views)) {
      const viewData = Array.isArray(data) ? data : [data];

      const table = this.createTableFromView(subsystem, viewName, viewData);

      tabs.push({
        title: viewConfig.title,
        content: [table]
      });
    }

    return tabs;
  }
}
