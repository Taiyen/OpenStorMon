import { Box, TextBox, TableBox } from '@xormon/common/pageResponse.dto';
import { Table } from '../../Table';
import { BOX_TYPE, TEXT_STYLE_CLASS } from '@xormon/common/constants/pageResponse.constants';

/**
 * Configuration for table-type modal
 */
export interface TableModalColumn {
  key: string;          // Property key in data object
  label: string;        // Column header label
  number?: boolean;     // Is numeric value
  trim?: boolean;       // Should trim text
  unit?: any;          // Unit for formatting
}

/**
 * Modal generator configuration
 */
export interface ModalGeneratorConfig {
  title?: string;                    // Modal title (can be overridden at call time)
  type: 'table' | 'list' | 'json';  // Type of modal content
  dataPath?: string;                 // Path to data in item object (e.g., 'backup_locations')
  columns?: TableModalColumn[];      // Columns for table type
  sortByColumn?: number;             // Column index to sort by (0-based)
  sortDescending?: boolean;          // Sort order (true = desc, false = asc)
}

/**
 * Helper class for generating modal content from data
 * Used in configuration tables to display detailed information in modals
 */
export class ModalGeneratorHelper {
  /**
   * Generate modal content based on configuration
   *
   * @param data - Raw data (can be JSON string or parsed object/array)
   * @param config - Modal generator configuration
   * @param itemLabel - Label of the item (for modal title)
   * @returns Array of Box elements for modal content, or null if no data
   */
  static generateModal(
    data: any,
    config: ModalGeneratorConfig,
    itemLabel?: string
  ): Box[] | null {
    // Parse data if it's a JSON string
    const parsedData = this.parseData(data);

    if (!parsedData) {
      return null;
    }

    // Generate modal based on type
    switch (config.type) {
      case 'table':
        return this.generateTableModal(parsedData, config, itemLabel);

      case 'list':
        return this.generateListModal(parsedData, config, itemLabel);

      case 'json':
        return this.generateJsonModal(parsedData, config, itemLabel);

      default:
        console.warn(`[ModalGeneratorHelper] Unknown modal type: ${config.type}`);
        return null;
    }
  }

  /**
   * Parse data from various formats (JSON string, object, array)
   */
  private static parseData(data: any): any {
    if (!data) {
      return null;
    }

    // If already an object or array, return as is
    if (typeof data === 'object') {
      return Array.isArray(data) && data.length === 0 ? null : data;
    }

    // Try to parse as JSON string
    if (typeof data === 'string') {
      try {
        const parsed = JSON.parse(data);
        return Array.isArray(parsed) && parsed.length === 0 ? null : parsed;
      } catch (e) {
        console.warn('[ModalGeneratorHelper] Failed to parse JSON data:', e);
        return null;
      }
    }

    return null;
  }

  /**
   * Generate table modal content
   */
  private static generateTableModal(
    data: any[],
    config: ModalGeneratorConfig,
    itemLabel?: string
  ): Box[] | null {
    if (!Array.isArray(data) || data.length === 0) {
      return null;
    }

    if (!config.columns || config.columns.length === 0) {
      console.warn('[ModalGeneratorHelper] Table modal requires columns configuration');
      return null;
    }

    const table = new Table();

    // Set label if provided
    if (config.title) {
      table.setLabel(config.title);
    }

    // Add headers
    config.columns.forEach(col => {
      table.addHeader({
        value: col.label,
        property: col.key,
        number: col.number === true,
        trim: col.trim !== false,
        unit: col.unit
      });
    });

    // Add data rows
    data.forEach((item: any) => {
      const row = config.columns!.map((col, index) => {
        const value = this.getNestedValue(item, col.key);
        return {
          order: index,
          value: this.formatValue(value)
        };
      });

      table.addRow(row);
    });

    // Apply sorting if configured
    if (config.sortByColumn !== undefined) {
      table.sortByIndex(
        config.sortByColumn,
        config.sortDescending !== false,  // Default to descending
        false  // Not a number sort by default
      );
    }

    // Create modal content with optional title
    const boxes: Box[] = [];

    if (itemLabel || config.title) {
      const titleText = itemLabel
        ? `${itemLabel} - ${config.title || 'Details'}`
        : config.title || 'Details';

      boxes.push({
        type: BOX_TYPE.TextBox,
        styleClass: TEXT_STYLE_CLASS.h2,
        text: titleText
      } as TextBox);
    }

    boxes.push(table.generateBox());

    return boxes;
  }

  /**
   * Generate list modal content (simple text list)
   */
  private static generateListModal(
    data: any[],
    config: ModalGeneratorConfig,
    itemLabel?: string
  ): Box[] | null {
    if (!Array.isArray(data) || data.length === 0) {
      return null;
    }

    const boxes: Box[] = [];

    // Add title
    if (itemLabel || config.title) {
      const titleText = itemLabel
        ? `${itemLabel} - ${config.title || 'Details'}`
        : config.title || 'Details';

      boxes.push({
        type: BOX_TYPE.TextBox,
        styleClass: TEXT_STYLE_CLASS.h2,
        text: titleText
      } as TextBox);
    }

    // Add list items
    const listText = data.map((item, index) => {
      if (typeof item === 'object') {
        // If object, try to display a meaningful representation
        const displayValue = item.name || item.label || item.id || JSON.stringify(item);
        return `${index + 1}. ${displayValue}`;
      }
      return `${index + 1}. ${item}`;
    }).join('\n');

    boxes.push({
      type: BOX_TYPE.TextBox,
      text: listText
    } as TextBox);

    return boxes;
  }

  /**
   * Generate JSON viewer modal content (formatted JSON)
   */
  private static generateJsonModal(
    data: any,
    config: ModalGeneratorConfig,
    itemLabel?: string
  ): Box[] | null {
    if (!data) {
      return null;
    }

    const boxes: Box[] = [];

    // Add title
    if (itemLabel || config.title) {
      const titleText = itemLabel
        ? `${itemLabel} - ${config.title || 'Details'}`
        : config.title || 'Details';

      boxes.push({
        type: BOX_TYPE.TextBox,
        styleClass: TEXT_STYLE_CLASS.h2,
        text: titleText
      } as TextBox);
    }

    // Add formatted JSON
    boxes.push({
      type: BOX_TYPE.TextBox,
      text: JSON.stringify(data, null, 2)
    } as TextBox);

    return boxes;
  }

  /**
   * Get nested value from object using dot notation
   * e.g., 'user.address.city' => obj.user.address.city
   */
  private static getNestedValue(obj: any, path: string): any {
    if (!path || !obj) {
      return obj;
    }

    const keys = path.split('.');
    let current = obj;

    for (const key of keys) {
      if (current === null || current === undefined) {
        return null;
      }
      current = current[key];
    }

    return current;
  }

  /**
   * Format value for display (handle null, undefined, etc.)
   */
  private static formatValue(value: any): string {
    if (value === null || value === undefined) {
      return 'N/A';
    }

    if (typeof value === 'boolean') {
      return value ? 'Yes' : 'No';
    }

    if (typeof value === 'object') {
      return JSON.stringify(value);
    }

    return String(value);
  }

  /**
   * Helper method to create a simple table modal configuration
   */
  static createTableConfig(
    title: string,
    columns: TableModalColumn[],
    sortByColumn?: number,
    sortDescending?: boolean
  ): ModalGeneratorConfig {
    return {
      title,
      type: 'table',
      columns,
      sortByColumn,
      sortDescending
    };
  }

  /**
   * Helper method to create a list modal configuration
   */
  static createListConfig(title: string): ModalGeneratorConfig {
    return {
      title,
      type: 'list'
    };
  }

  /**
   * Helper method to create a JSON viewer modal configuration
   */
  static createJsonConfig(title: string): ModalGeneratorConfig {
    return {
      title,
      type: 'json'
    };
  }
}

