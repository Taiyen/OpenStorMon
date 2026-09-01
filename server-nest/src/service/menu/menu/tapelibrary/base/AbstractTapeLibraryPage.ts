import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { Box, Page, Tab, SummaryBox, TextBox } from "@xormon/common/pageResponse.dto";
import { Table } from '../../Table';
import { TapeLibraryPage } from './TapeLibraryPage';
import { TapeLibraryRepository } from '../repositories/TapeLibraryRepository';
import { Request } from 'express';
import { RootFolderResolver } from '../utils/RootFolderResolver';

/**
 * Abstract base class for all tape library pages
 * Provides common functionality for TS4300, TS4500 and future tape libraries
 */
export abstract class AbstractTapeLibraryPage extends TapeLibraryPage {
  public hwType: string;
  protected repository: TapeLibraryRepository;

  constructor(hwType: string, itemId: string, request: Request, groupId?: string) {
    super(itemId, request, groupId);
    this.hwType = hwType;
    // this.repository = new TapeLibraryRepository(this.objectItemsRepository);

    // Initialize rootFolder after hwType is set
    this.initializeRootFolder();
  }

  /**
   * Initialize the correct rootFolder based on hwType
   * This method is called after the object is fully constructed
   */
  protected initializeRootFolder(): void {
    RootFolderResolver.setRootFolder(this, this.hwType);
  }

  /**
   * Create a standard configuration table for tape library components
   */
  protected createConfigurationTable(title: string, data: Record<string, any>): Table {
    const table = new Table();
    table.setLabel(title);

    table.addHeader({ value: 'Property', property: 'property', trim: false })
      .addHeader({ value: 'Value', property: 'value', trim: false });

    Object.entries(data).forEach(([key, value]) => {
      if (value !== undefined && value !== null) {
        table.addRow([
          { order: 0, value: this.formatPropertyName(key) },
          { order: 1, value: this.formatPropertyValue(value) }
        ]);
      }
    });

    return table;
  }

  /**
   * Create a standard metrics summary box
   */
  protected createMetricsSummaryBox(title: string, metrics: Record<string, number>): Box {
    let content = '';
    Object.entries(metrics).forEach(([key, value]) => {
      content += `${this.formatPropertyName(key)}: ${this.formatMetricValue(value)}\n`;
    });

    return {
      type: 'TextBox',
      text: content.trim(),
      styleClass: 'h3'
    } as TextBox;
  }

  /**
   * Create a standard health status box
   */
  protected createHealthStatusBox(status: string, details?: Record<string, any>): Box {
    let content = `Status: ${status}\n`;

    if (details) {
      Object.entries(details).forEach(([key, value]) => {
        content += `${this.formatPropertyName(key)}: ${this.formatPropertyValue(value)}\n`;
      });
    }

    return {
      type: 'TextBox',
      text: content.trim(),
      styleClass: 'h3'
    } as TextBox;
  }

  /**
   * Format property names for display
   */
  protected formatPropertyName(property: string): string {
    return property
      .replace(/([A-Z])/g, ' $1')
      .replace(/^./, str => str.toUpperCase())
      .trim();
  }

  /**
   * Format property values for display
   */
  protected formatPropertyValue(value: any): string {
    if (typeof value === 'boolean') {
      return value ? 'Yes' : 'No';
    }
    if (typeof value === 'number') {
      return value.toLocaleString();
    }
    if (value === null || value === undefined) {
      return 'N/A';
    }
    return String(value);
  }

  /**
   * Format metric values with appropriate units
   */
  protected formatMetricValue(value: number): string {
    if (value >= 1024 * 1024 * 1024) {
      return `${(value / (1024 * 1024 * 1024)).toFixed(2)} GB`;
    }
    if (value >= 1024 * 1024) {
      return `${(value / (1024 * 1024)).toFixed(2)} MB`;
    }
    if (value >= 1024) {
      return `${(value / 1024).toFixed(2)} KB`;
    }
    return `${value} B`;
  }

  /**
   * Get library-specific branding prefix
   */
  protected getLibraryBrandingPrefix(): string {
    switch (this.hwType) {
      case HwTypeKey.IBMTS4300:
        return 'IBM TS4300';
      case HwTypeKey.IBMTS4500:
        return 'IBM TS4500';
      default:
        return 'Tape Library';
    }
  }

  /**
   * Create a branded page title
   */
  protected createBrandedTitle(baseTitle: string): string {
    return `${this.getLibraryBrandingPrefix()} ${baseTitle}`;
  }

  /**
   * Handle common page errors
   */
  protected handlePageError(error: any, context: string): Tab<Box>[] {
    console.error(`[${this.constructor.name}.${context}] Error:`, error);

    const errorTab = new Tab<Box>();
    errorTab.title = 'Error';

    const errorBox: TextBox = {
      type: 'TextBox',
      text: `An error occurred while loading the page: ${error.message || 'Unknown error'}`,
      styleClass: 'h3'
    };

    errorTab.content = [errorBox];
    return [errorTab];
  }
}