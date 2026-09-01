import { Box, Tab, SubTab, TableBox } from '@xormon/common/pageResponse.dto';
import { VeeamBRRepository } from '../repositories/VeeamBRRepository';
import { VeeamBRConfigurationHelper, SchemaColumn } from './VeeamBRConfigurationHelper';
import { VeeamBRTransformHelper } from './VeeamBRTransformHelper';
import { ModalGeneratorHelper } from '../../commvault/helpers/ModalGeneratorHelper';
import { Table, ITableColumn } from '../../Table';
import { jobCategories } from '../config/menu.config';
import { URL } from '../../URL';

/**
 * Shared helper for generating Job Timeline tabs.
 * Used by VeeamBRGraphPage (totals/per-type) and VeeamBRItemPage (individual job).
 */
export class VeeamBRJobTimelineHelper {

  /**
   * Generate timeline tabs for Jobs Totals page (all jobs across all types).
   * Produces: "Backup Jobs Summary" (all) + per-type filtered tabs + "Session Performance" + "Storage & Retention"
   */
  static async generateTotalsTimelineTabs(
    repository: VeeamBRRepository,
    deviceId: string
  ): Promise<Tab<Box>[]> {
    const allJobs = await repository.getJobs(deviceId);
    if (allJobs.length === 0) return [];
    const repositoryUrlMap = await this.buildRepositoryUrlMap(repository, deviceId);

    const tabs: Tab<Box>[] = [];
    // Any job subsystem shares the same views - pick the first one available
    const referenceSubsystem = this.getFirstJobSubsystem(allJobs);

    // "Backup Jobs Summary" - all jobs
    const summaryTab = this.createTableTab(
      referenceSubsystem,
      'timeline_summary',
      allJobs,
      'Backup Jobs Summary',
      { deviceId, repositoryUrlMap }
    );
    if (summaryTab) tabs.push(summaryTab);

    // Per-type filtered tabs (only for types that have items)
    for (const [key, config] of Object.entries(jobCategories)) {
      const filtered = allJobs.filter(j => j.subsystem === config.subsystem);
      if (filtered.length === 0) continue;

      const typeTab = this.createTableTab(
        config.subsystem,
        'timeline_summary',
        filtered,
        config.label,
        { deviceId, repositoryUrlMap }
      );
      if (typeTab) tabs.push(typeTab);
    }

    // "Session Performance" - all jobs
    const perfTab = this.createTableTab(
      referenceSubsystem,
      'session_performance',
      allJobs,
      undefined,
      { deviceId, repositoryUrlMap }
    );
    if (perfTab) tabs.push(perfTab);

    // "Storage & Retention" - all jobs
    const storageTab = this.createTableTab(
      referenceSubsystem,
      'storage_retention',
      allJobs,
      undefined,
      { deviceId, repositoryUrlMap }
    );
    if (storageTab) tabs.push(storageTab);

    return this.wrapWithMainTimelineTab(tabs);
  }

  /**
   * Generate timeline tabs for Job Type Totals page (jobs of a specific type).
   * Produces: "Backup Jobs Summary" + "Session Performance" + "Storage & Retention"
   */
  static async generateTypeTimelineTabs(
    repository: VeeamBRRepository,
    deviceId: string,
    subsystem: string,
    timelineViews?: string[]
  ): Promise<Tab<Box>[]> {
    const jobs = await repository.getJobsForSubsystem(deviceId, subsystem);
    if (jobs.length === 0) return [];
    const repositoryUrlMap = await this.buildRepositoryUrlMap(repository, deviceId);

    const views = timelineViews || ['timeline_summary', 'session_performance', 'storage_retention'];
    const tabs: Tab<Box>[] = [];

    for (const viewName of views) {
      const tab = this.createTableTab(
        subsystem,
        viewName,
        jobs,
        undefined,
        { deviceId, repositoryUrlMap }
      );
      if (tab) tabs.push(tab);
    }

    return this.wrapWithMainTimelineTab(tabs);
  }

  /**
   * Generate detail tabs for an individual job item.
   * Produces: "Job Details" + "Session Performance" + "Storage & Retention" + "Protection Settings"
   * Protection Settings tab includes modals for virtual_machines and fs_indexing_settings.
   */
  static async generateItemTimelineTabs(
    repository: VeeamBRRepository,
    subsystem: string,
    itemId: string
  ): Promise<Tab<Box>[]> {
    const item = await repository.getItemWithProperties(itemId);
    if (!item) return [];
    const deviceId = this.extractDeviceId(itemId);
    const repositoryUrlMap = deviceId
      ? await this.buildRepositoryUrlMap(repository, deviceId)
      : {};

    const tabs: Tab<Box>[] = [];
    const dataArray = [item];
    const detailsTabWithUrls = this.createTableTab(
      subsystem,
      'timeline_summary',
      dataArray,
      'Job Details',
      { deviceId, repositoryUrlMap }
    );
    if (detailsTabWithUrls) tabs.push(detailsTabWithUrls);

    const perfTabWithUrls = this.createTableTab(
      subsystem,
      'session_performance',
      dataArray,
      undefined,
      { deviceId, repositoryUrlMap }
    );
    if (perfTabWithUrls) tabs.push(perfTabWithUrls);

    const storageTabWithUrls = this.createTableTab(
      subsystem,
      'storage_retention',
      dataArray,
      undefined,
      { deviceId, repositoryUrlMap }
    );
    if (storageTabWithUrls) tabs.push(storageTabWithUrls);

    // "Protection Settings" with modals
    const protectionTab = this.createProtectionTab(subsystem, item);
    if (protectionTab) tabs.push(protectionTab);

    return this.wrapWithMainTimelineTab(tabs);
  }

  /**
   * Check if a subsystem is a job type (has timeline views configured)
   */
  static isJobSubsystem(subsystem: string): boolean {
    return Object.values(jobCategories).some(c => c.subsystem === subsystem);
  }

  // ---------------------------------------------------------------------------
  // Private helpers
  // ---------------------------------------------------------------------------

  /**
   * Create a table tab from a view definition.
   * Uses columns from subsystem views config and handles transforms/units.
   */
  private static createTableTab(
    subsystem: string,
    viewName: string,
    data: any[],
    titleOverride?: string,
    opts?: { deviceId?: string; repositoryUrlMap?: Record<string, string> }
  ): Tab<Box> | null {
    let columns: SchemaColumn[];
    try {
      columns = VeeamBRConfigurationHelper.getColumnsForView(subsystem, viewName);
    } catch {
      return null;
    }

    if (!columns || columns.length === 0) return null;

    const viewTitle = titleOverride ||
      VeeamBRConfigurationHelper.getViewTitle(subsystem, viewName);

    const table = new Table();

    // Headers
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

    // Rows
    data.forEach(item => {
      const itemLabel = item.label || item.name || item.item_id || 'Item';
      const row: ITableColumn[] = [];

      columns.forEach((col, index) => {
        let value = item[col.source || col.key];
        let isNumber = col.number === true;

        // Check for modal generators on this column
        const modalConfig = VeeamBRConfigurationHelper.getModalGenerator(subsystem, col.key);
        let modalContent: Box[] | null = null;

        if (modalConfig && value) {
          try {
            const parsedValue = this.parseJsonValue(value);
            modalContent = ModalGeneratorHelper.generateModal(parsedValue, modalConfig, itemLabel);
            if (modalContent && modalContent.length > 0) {
              value = this.getModalDisplayText(parsedValue, modalConfig);
              isNumber = false;
            }
          } catch (error) {
            console.error(`[VeeamBRJobTimelineHelper] Error generating modal for ${col.key}:`, error);
          }
        }

        // Apply transform (e.g. booleanToYesNo)
        if (!modalContent && col.transform && value !== null && value !== undefined) {
          const transformFn = (VeeamBRTransformHelper as any)[col.transform];
          if (typeof transformFn === 'function') {
            value = transformFn.call(VeeamBRTransformHelper, value);
            isNumber = false;
          }
        }

        // Handle timestamp unit
        if (!modalContent && col.unit === 'timestamp' && col.number && value !== null && value !== undefined) {
          value = this.toUnixTimestamp(value);
        }

        const column: ITableColumn = {
          order: index,
          value: value !== null && value !== undefined ? value : (isNumber ? null : 'N/A'),
          number: isNumber
        };

        // Name column links to the job item page.
        if (col.key === 'name' && item.item_id) {
          const pageSubsystem = item.subsystem || subsystem;
          column.url = [URL.generate('veeambr', pageSubsystem, item.item_id)];
        }

        // Repository Name links to repository item page (if repository_id can be resolved).
        if (col.key === 'repository_name' && item.repository_id && opts?.repositoryUrlMap?.[item.repository_id]) {
          column.url = [opts.repositoryUrlMap[item.repository_id]];
        }

        if (modalContent && modalContent.length > 0) {
          column.modal = modalContent;
        }

        row.push(column);
      });

      table.addRow(row);
    });

    table.setStretch();

    const tableBox = new TableBox();
    tableBox.header = table.getHeaders();
    tableBox.rows = table.getRows();

    return {
      title: viewTitle,
      content: [tableBox]
    };
  }

  /**
   * Create Protection Settings tab with modals for array fields.
   */
  private static createProtectionTab(
    subsystem: string,
    item: any
  ): Tab<Box> | null {
    const itemLabel = item.label || item.name || 'Job';
    let columns: SchemaColumn[];
    try {
      columns = VeeamBRConfigurationHelper.getColumnsForView(subsystem, 'protection');
    } catch {
      return null;
    }
    if (!columns || columns.length === 0) return null;

    const table = new Table();
    table.addHeader({ value: 'Setting', property: 'setting' });
    table.addHeader({ value: 'Value', property: 'value' });

    columns.forEach(col => {
      let value = item[col.source || col.key];

      if (col.transform && value !== null && value !== undefined) {
        const transformFn = (VeeamBRTransformHelper as any)[col.transform];
        if (typeof transformFn === 'function') {
          value = transformFn.call(VeeamBRTransformHelper, value);
        }
      }

      table.addRow([
        { order: 0, value: col.label },
        { order: 1, value: value !== null && value !== undefined ? String(value) : 'N/A' }
      ]);
    });

    // Add clickable modal rows for nested arrays.
    this.addProtectionModalRow(table, subsystem, item, itemLabel, 'virtual_machines', 'Virtual Machines');
    this.addProtectionModalRow(table, subsystem, item, itemLabel, 'fs_indexing_settings', 'FS Indexing Settings');

    const tableBox = new TableBox();
    tableBox.header = table.getHeaders();
    tableBox.rows = table.getRows();

    return {
      title: 'Protection Settings',
      content: [tableBox]
    };
  }

  /**
   * Parse a JSON string value into an object/array. Returns the original if already parsed.
   */
  private static parseJsonValue(value: any): any {
    if (typeof value === 'object') return value;
    if (typeof value !== 'string') return value;

    try {
      return JSON.parse(value);
    } catch {
      return value;
    }
  }

  /**
   * Flatten array fields in an object to comma-separated strings.
   * E.g. { windowsPaths: ["%windir%", "%TEMP%"] } -> { windowsPaths: "%windir%, %TEMP%" }
   */
  private static flattenArrayFields(obj: any): any {
    if (!obj || typeof obj !== 'object') return obj;

    const result = { ...obj };
    for (const [key, value] of Object.entries(result)) {
      if (Array.isArray(value) && value.every(v => typeof v === 'string')) {
        result[key] = value.join(', ');
      }
    }
    return result;
  }

  /**
   * Get display text for a modal column (e.g. "2 Virtual Machines" instead of raw JSON).
   */
  private static getModalDisplayText(value: any, modalConfig: any): string {
    if (Array.isArray(value)) {
      const count = value.length;
      if (count === 0) return 'N/A';
      const title = modalConfig.title || 'Items';
      const singular = title.replace(/s$/, '');
      return count === 1 ? `1 ${singular}` : `${count} ${title}`;
    }
    if (typeof value === 'object' && value !== null) {
      return '1 item';
    }
    const str = String(value);
    return str.length > 50 ? str.substring(0, 47) + '...' : str;
  }

  /**
   * Get the first available job subsystem name from loaded jobs.
   * All job subsystems share the same views, so any one works for column lookup.
   */
  private static getFirstJobSubsystem(jobs: any[]): string {
    for (const job of jobs) {
      if (job.subsystem) return job.subsystem;
    }
    const firstCategory = Object.values(jobCategories)[0];
    return firstCategory?.subsystem || 'vmbackup';
  }

  private static extractDeviceId(itemId: string): string | undefined {
    if (!itemId) return undefined;
    return itemId.split('_')[0];
  }

  /**
   * Convert mixed timestamp input to UNIX seconds expected by table formatter.
   * Supports UNIX seconds, UNIX millis and ISO date strings.
   */
  private static toUnixTimestamp(value: any): any {
    if (value === null || value === undefined || value === '') return value;

    if (typeof value === 'number') {
      return value > 9999999999 ? Math.floor(value / 1000) : value;
    }

    if (typeof value === 'string') {
      const numeric = Number(value);
      if (!Number.isNaN(numeric)) {
        return numeric > 9999999999 ? Math.floor(numeric / 1000) : numeric;
      }

      const parsed = Date.parse(value);
      if (!Number.isNaN(parsed)) {
        return Math.floor(parsed / 1000);
      }
    }

    return value;
  }

  /**
   * Build map repository_id -> URL(repository item page) for clickable Repository Name.
   */
  private static async buildRepositoryUrlMap(
    repository: VeeamBRRepository,
    deviceId: string
  ): Promise<Record<string, string>> {
    const map: Record<string, string> = {};
    const repoSubsystems = ['repository', 'objectstorage', 'scaleoutrepository'];

    for (const subsystem of repoSubsystems) {
      const items = await repository.findBySubsystem(subsystem, deviceId);
      if (!items.length) continue;

      const itemIds = items.map(i => i.item_id);
      const propertiesMap = await repository.getPropertiesForItems(itemIds);

      for (const item of items) {
        const repositoryId = propertiesMap[item.item_id]?.repository_id;
        if (!repositoryId) continue;
        map[repositoryId] = URL.generate('veeambr', subsystem, item.item_id);
      }
    }

    return map;
  }

  /**
   * Wrap timeline subtabs under one primary tab.
   * UI then displays "Job Timeline" with nested subtabs.
   */
  private static wrapWithMainTimelineTab(subTabs: Tab<Box>[]): Tab<Box>[] {
    if (!subTabs || subTabs.length === 0) {
      return [];
    }

    const mappedSubTabs: SubTab[] = subTabs.map(tab => ({
      title: tab.title,
      content: tab.content,
      lazyContent: tab.lazyContent,
      export: tab.export,
      help: tab.help,
      tabId: tab.tabId
    }));

    return [{
      title: 'Job Timeline',
      content: [],
      subTabs: mappedSubTabs
    }];
  }

  /**
   * Add one table row with modal content in the Value cell.
   */
  private static addProtectionModalRow(
    table: Table,
    subsystem: string,
    item: any,
    itemLabel: string,
    key: string,
    label: string
  ): void {
    const modalConfig = VeeamBRConfigurationHelper.getModalGenerator(subsystem, key);
    const rawValue = item[key];

    if (!modalConfig || !rawValue) {
      return;
    }

    const parsedValue = this.parseJsonValue(rawValue);
    if (!parsedValue || (Array.isArray(parsedValue) && parsedValue.length === 0)) {
      return;
    }

    const flatData = Array.isArray(parsedValue)
      ? parsedValue.map(row => this.flattenArrayFields(row))
      : [this.flattenArrayFields(parsedValue)];

    const modalBoxes = ModalGeneratorHelper.generateModal(flatData, modalConfig, itemLabel);
    if (!modalBoxes || modalBoxes.length === 0) {
      return;
    }

    const displayValue = this.getModalDisplayText(flatData, modalConfig);
    table.addRow([
      { order: 0, value: label },
      { order: 1, value: displayValue, modal: modalBoxes }
    ]);
  }
}
