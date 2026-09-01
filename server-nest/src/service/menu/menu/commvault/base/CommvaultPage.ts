import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { Newable } from '@xormon/common/menuResponse.dto';
import { Box, Page, Tab, TableBox } from '@xormon/common/pageResponse.dto';
import { AbstractFolder, AbstractPage } from '../../AbstractMenu';
import { Request } from 'express';
import { CommvaultRepository } from '../repositories/CommvaultRepository';
import { CommvaultDataLoaderFactory } from '../loaders/CommvaultDataLoaderFactory';
import { CommvaultConfigurationHelper } from '../helpers/CommvaultConfigurationHelper';
import { CommvaultTransformHelper } from '../helpers/CommvaultTransformHelper';
import { ModalGeneratorHelper } from '../helpers/ModalGeneratorHelper';
import { Table, ITableColumn } from '../../Table';
import { CommvaultRootFolder } from '../folders/CommvaultRootFolder';
import { URL } from '../../URL';

const HWTYPE = HwTypeKey.COMMVAULT || 'commvault';

/**
 * Base page for all Commvault pages
 */
export abstract class CommvaultPage extends AbstractPage {
  hwType: string = HWTYPE;
  rootFolder: Newable<AbstractFolder> = CommvaultRootFolder;
  withItemId: boolean = true;
  protected repository: CommvaultRepository;
  protected loaderFactory: CommvaultDataLoaderFactory;

  constructor(itemId?: string, request?: Request, groupId?: string) {
    super(itemId, request, groupId);
    this.repository = new CommvaultRepository();
    this.loaderFactory = new CommvaultDataLoaderFactory(this.repository);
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
    // Extract device ID from itemId (e.g., "c5-550e8400-e29b-41d4-a716-446655440003_alert_123" -> "c5-550e8400...")
    if (!this.itemId) throw new Error('No itemId provided');

    const parts = this.itemId.split('_');
    return parts[0]; // First part is always hostcfgId
  }

  /**
   * Create table from view configuration
   * Supports modal generation for columns with modalGenerator configuration
   * @param subsystem - Subsystem name (e.g., 'alert', 'mediaagent')
   * @param viewName - View name (e.g., 'overview', 'properties')
   * @param data - Array of data objects
   * @returns TableBox instance with modals
   */
  protected createTableFromView(
    subsystem: string,
    viewName: string,
    data: any[]
  ): TableBox {
    const columns = CommvaultConfigurationHelper.getColumnsForView(subsystem, viewName);
    const table = new Table();

    // Add headers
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

    // Add rows with modal support
    data.forEach(item => {
      const row: ITableColumn[] = [];

      // Get item label for modal titles (use first available identifier)
      const itemLabel = item.label || item._item_label ||
        item.disk_storage_name || item.cloud_storage_name ||
        item.local_storage_name || item.item_id || 'Item';

      columns.forEach((col, index) => {
        const value = item[col.source || col.key];

        // Check if this column has modal configuration
        const modalConfig = CommvaultConfigurationHelper.getModalGenerator(subsystem, col.key);
        let modalContent: Box[] | null = null;
        let displayValue = value !== null && value !== undefined ? String(value) : 'N/A';

        if (modalConfig && value) {
          // Generate modal content using ModalGeneratorHelper
          try {
            modalContent = ModalGeneratorHelper.generateModal(
              value,
              modalConfig,
              itemLabel
            );

            // If modal was generated successfully, show friendly text instead of raw JSON
            if (modalContent && modalContent.length > 0) {
              displayValue = this.getModalDisplayText(value, modalConfig);
            }
          } catch (error) {
            console.error(`[CommvaultPage] Error generating modal for ${col.key}:`, error);
          }
        }

        // Create column with optional modal
        const column: ITableColumn = {
          order: index,
          value: displayValue,
          number: col.number === true
        };

        // Add modal if generated successfully
        if (modalContent && modalContent.length > 0) {
          column.modal = modalContent;
        }

        row.push(column);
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
   * Create table from view configuration with URL references in first column
   * First column links to individual item page
   * Supports modal generation for columns with modalGenerator configuration
   * @param subsystem - Subsystem name (e.g., 'mediaagent', 'diskstorage')
   * @param viewName - View name (e.g., 'overview', 'properties')
   * @param data - Array of data objects (must have item_id and label properties)
   * @param firstColumnName - Optional name for first column (default: 'Name')
   * @returns TableBox instance with URL in first column and modals
   */
  protected createTableFromViewWithUrls(
    subsystem: string,
    viewName: string,
    data: any[],
    firstColumnName: string = 'Name'
  ): TableBox {
    const columns = CommvaultConfigurationHelper.getColumnsForView(subsystem, viewName);
    const table = new Table();

    // Add headers - first column will be item name/label with URL
    table.addHeader({
      value: firstColumnName,
      property: 'item_label'
    });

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

    // Add rows with URL in first column and modals where configured
    data.forEach(item => {
      const row: ITableColumn[] = [];

      // First column: item label with URL to item page
      const itemId = item.item_id || item._item_id;
      const itemLabel = item.label || item._item_label || itemId || 'N/A';
      const itemUrl = itemId ? URL.generate(this.hwType, subsystem, itemId) : undefined;

      row.push({
        order: 0,
        value: itemLabel,
        url: itemUrl ? [itemUrl] : undefined
      });

      // Remaining columns: data from view (with modal support)
      columns.forEach((col, index) => {
        let value = item[col.source || col.key];
        let isNumber = col.number === true;

        // Apply transform if specified
        if (col.transform && value !== null && value !== undefined) {
          const transformFn = (CommvaultTransformHelper as any)[col.transform];
          if (typeof transformFn === 'function') {
            // Call with correct 'this' context so static methods can reference each other
            value = transformFn.call(CommvaultTransformHelper, value);
            isNumber = false; // After transformation, value is a string
          }
        }

        // Check if this column has modal configuration
        const modalConfig = CommvaultConfigurationHelper.getModalGenerator(subsystem, col.key);
        let modalContent: Box[] | null = null;
        let displayValue = value !== null && value !== undefined ? String(value) : 'N/A';

        if (modalConfig && value) {
          // Generate modal content using ModalGeneratorHelper
          try {
            modalContent = ModalGeneratorHelper.generateModal(
              value,
              modalConfig,
              itemLabel
            );

            // If modal was generated successfully, show friendly text instead of raw JSON
            if (modalContent && modalContent.length > 0) {
              displayValue = this.getModalDisplayText(value, modalConfig);
            }
          } catch (error) {
            console.error(`[CommvaultPage] Error generating modal for ${col.key}:`, error);
          }
        }

        // Create column with optional modal
        const column: ITableColumn = {
          order: index + 1,
          value: displayValue,
          number: isNumber
        };

        // Add modal if generated successfully
        if (modalContent && modalContent.length > 0) {
          column.modal = modalContent;
        }

        row.push(column);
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
   * Create tabs from views
   * @param subsystem - Subsystem name
   * @param data - Data object or array (if single object, all tabs use same data)
   * @returns Array of Tabs
   */
  protected async createTabsFromViews(
    subsystem: string,
    data: any | any[]
  ): Promise<Tab<Box>[]> {
    const views = CommvaultConfigurationHelper.getViewsForSubsystem(subsystem);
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

  /**
   * Get display text for modal column
   * Instead of showing raw JSON, show friendly text like "7 locations"
   * @param value - Raw value (JSON string or array)
   * @param modalConfig - Modal configuration
   * @returns Friendly display text
   */
  private getModalDisplayText(value: any, modalConfig: any): string {
    try {
      // Try to parse JSON if it's a string
      let parsed = value;
      if (typeof value === 'string') {
        try {
          parsed = JSON.parse(value);
        } catch (e) {
          // Not JSON, return as is (truncated)
          return value.length > 50 ? value.substring(0, 47) + '...' : value;
        }
      }

      // If it's an array, show count
      if (Array.isArray(parsed)) {
        const count = parsed.length;
        if (count === 0) {
          return 'N/A';
        }

        // Determine label from modal title
        const title = modalConfig.title || 'Items';
        const singularLabel = title.replace(/s$/, ''); // Remove trailing 's'

        return count === 1
          ? `1 ${singularLabel}`
          : `${count} ${title}`;
      }

      // For objects, show "1 item"
      if (typeof parsed === 'object' && parsed !== null) {
        return '1 item';
      }

      // Fallback: return string representation (truncated)
      const str = String(value);
      return str.length > 50 ? str.substring(0, 47) + '...' : str;
    } catch (error) {
      console.error('[CommvaultPage] Error getting modal display text:', error);
      return 'Data available';
    }
  }
}

