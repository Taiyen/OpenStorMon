import { Backup } from '@xormon/service/metrics/class/Backup';
import { Unit } from '@xormon/common/subsystemMetricsResponse.dto';
import { UnitPrefix } from '@xormon/common/pageResponse.dto';

export interface SchemaColumn {
  key: string;
  label: string;
  number?: boolean;
  trim?: boolean;
  unit?: Unit;
  prefix?: UnitPrefix;
  decimal?: number;
  multiplier?: 1024 | 1000;
  defaultPrefix?: UnitPrefix;
  source?: string;
  visible?: boolean;
  transform?: string;
}

/**
 * Universal helper for working with views, columns and tables for VeeamBR
 * Similar to CommvaultConfigurationHelper
 */
export class VeeamBRConfigurationHelper {
  /**
   * Get columns for view from Backup.ts configuration
   * @param subsystem - Subsystem name (e.g., 'device', 'job', 'repository')
   * @param viewName - View name (e.g., 'overview', 'registration')
   * @returns Array of SchemaColumn for table
   */
  static getColumnsForView(subsystem: string, viewName: string): SchemaColumn[] {
    const veeambrTech = (Backup.technology as any).veeambr;
    const subsystemConfig = veeambrTech?.subsystems?.[subsystem];

    if (!subsystemConfig) {
      throw new Error(`Subsystem '${subsystem}' not found in Backup.ts`);
    }

    // Get view configuration
    const view = subsystemConfig.views?.[viewName];
    if (!view) {
      throw new Error(`View '${viewName}' not found for subsystem '${subsystem}'`);
    }

    // Get configuration schema
    const configSchema = subsystemConfig.configuration;
    if (!configSchema) {
      throw new Error(`No configuration found for subsystem '${subsystem}'`);
    }

    // Handle different view formats
    let keysToMap: string[] = [];
    if (view.keys) {
      keysToMap = view.keys;
    } else if (view.sections) {
      // Flatten all keys from sections
      keysToMap = Object.values(view.sections).flat() as string[];
    } else {
      throw new Error(`View '${viewName}' has neither 'keys' nor 'sections' for subsystem '${subsystem}'`);
    }

    // Map keys to columns
    return keysToMap.map((key: string) => {
      const config = configSchema[key];

      if (!config) {
        console.warn(`Configuration key '${key}' not found for subsystem '${subsystem}'`);
        return {
          key,
          label: key,
          visible: true
        };
      }

      return {
        key,
        label: config.label || key,
        unit: config.unit,
        prefix: config.prefix,
        decimal: config.decimal,
        trim: config.trim !== false,
        number: config.number === true,
        visible: true,
        source: key,
        transform: config.transform
      };
    });
  }

  /**
   * Get all columns for subsystem (all keys from configuration)
   * @param subsystem - Subsystem name
   * @returns Array of SchemaColumn
   */
  static getColumns(subsystem: string): SchemaColumn[] {
    const veeambrTech = (Backup.technology as any).veeambr;
    const subsystemConfig = veeambrTech?.subsystems?.[subsystem];

    if (!subsystemConfig || !subsystemConfig.configuration) {
      return [];
    }

    return Object.entries(subsystemConfig.configuration).map(([key, config]: [string, any]) => ({
      key,
      label: config.label || key,
      unit: config.unit,
      prefix: config.prefix,
      decimal: config.decimal,
      trim: config.trim !== false,
      number: config.number === true,
      visible: true,
      source: key
    }));
  }

  /**
   * Get columns limited and ordered by provided keys
   * @param subsystem - Subsystem name
   * @param keys - Array of keys to include
   * @returns Array of SchemaColumn
   */
  static getColumnsByKeys(subsystem: string, keys: string[]): SchemaColumn[] {
    const all = this.getColumns(subsystem);
    const byKey = new Map(all.map(c => [c.key, c] as const));
    return keys
      .map(k => byKey.get(k))
      .filter((c): c is SchemaColumn => !!c);
  }

  /**
   * Get all views for subsystem
   * @param subsystem - Subsystem name
   * @returns Record of view names and their titles
   */
  static getViewsForSubsystem(subsystem: string): Record<string, { title: string; keys: string[] }> {
    const veeambrTech = (Backup.technology as any).veeambr;
    const subsystemConfig = veeambrTech?.subsystems?.[subsystem];
    return subsystemConfig?.views || {};
  }

  /**
   * Get view definition (title + keys) from Backup.ts
   * @param subsystem - Subsystem name
   * @param viewName - View name
   * @returns View definition or null
   */
  static getView(subsystem: string, viewName: string): { title: string; keys: string[] } | null {
    const views = this.getViewsForSubsystem(subsystem);
    return views[viewName] || null;
  }

  /**
   * Get view title
   * @param subsystem - Subsystem name
   * @param viewName - View name
   * @returns View title (for tab label)
   */
  static getViewTitle(subsystem: string, viewName: string): string {
    const view = this.getView(subsystem, viewName);
    return view?.title || viewName;
  }

  /**
   * Validate that view exists for subsystem
   * @param subsystem - Subsystem name
   * @param viewName - View name
   * @returns true if valid, throws error otherwise
   */
  static validateView(subsystem: string, viewName: string): boolean {
    const views = this.getViewsForSubsystem(subsystem);
    if (!views[viewName]) {
      throw new Error(`View '${viewName}' does not exist for subsystem '${subsystem}'`);
    }
    return true;
  }

  /**
   * Get modal generator configuration for a column/key
   * @param subsystem - Subsystem name
   * @param key - Configuration key that may have modal
   * @returns Modal generator configuration or null
   */
  static getModalGenerator(subsystem: string, key: string): any {
    const veeambrTech = (Backup.technology as any).veeambr;
    const subsystemConfig = veeambrTech?.subsystems?.[subsystem];

    if (!subsystemConfig) {
      return null;
    }

    const modalGenerators = subsystemConfig.modalGenerators;
    if (!modalGenerators || !modalGenerators[key]) {
      return null;
    }

    return modalGenerators[key];
  }

  /**
   * Get all modal generators for subsystem
   * @param subsystem - Subsystem name
   * @returns Record of modal generators or empty object
   */
  static getModalGenerators(subsystem: string): Record<string, any> {
    const veeambrTech = (Backup.technology as any).veeambr;
    const subsystemConfig = veeambrTech?.subsystems?.[subsystem];
    return subsystemConfig?.modalGenerators || {};
  }
}
