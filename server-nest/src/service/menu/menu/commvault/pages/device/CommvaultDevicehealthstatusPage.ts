import { CommvaultPage } from '../../base/CommvaultPage';
import { Tab, Box, TableBox, TextBox } from '@dto/pageResponse.dto';
import { BOX_TYPE, TABLE_STYLE_CLASS, TEXT_STYLE_CLASS } from '@const/pageResponse.constants';
import { Table, ITableColumn } from '@menu/menu/Table';
import { URL } from '@menu/menu/URL';
import { determineStatusFromString, sortByStatus, HealthStatus } from '../../helpers/CommvaultHealthStatusHelper';
import { storageCategories, hasItemPages } from '../../config/menu.config.v2';
import { CommvaultTransformHelper } from '../../helpers/CommvaultTransformHelper';
import { UNIT } from '@const/subsystemMetricsResponse.constants';
import { Color } from '@const/color.constants';

/**
 * Device Health Status Page - displays Health Status for specific device
 * Shows Components, Alerts and Events for this device
 */
export class CommvaultDevicehealthstatusPage extends CommvaultPage {
  /**
   * Map component subsystems to their display labels
   */
  private componentLabels: Record<string, string> = {
    //client: 'Client',
    mediaagent: 'MediaAgent',
    storagepool: 'Storage Pool',
    library: 'Library',
    diskstorage: 'Disk Storage',
    cloudstorage: 'Cloud Storage',
    hyperscalestorage: 'HyperScale Storage',
    //tapestorage: 'Tape Storage',
    localstorage: 'Local Storage',
    instance: 'Instance'
  };

  /**
   * Map component subsystems to storage category keys
   * Used to generate URLs to aggregate healthstatus pages
   */
  private subsystemToCategoryMap: Record<string, string> = {
    mediaagent: 'mediaagents',
    storagepool: 'storagepools',
    library: 'libraries',
    diskstorage: 'diskstorages',
    cloudstorage: 'cloudstorages',
    hyperscalestorage: 'hyperscalestorages',
    //tapestorage: 'tapestorages',
    localstorage: 'localstorages'
  };

  protected async getPageTitle(): Promise<string> {
    return 'Health Status';
  }

  protected async renderContent(): Promise<Tab<Box>[]> {
    const deviceId = this.getDeviceId();

    // Load alerts for this device
    const alertLoader = this.loaderFactory.getLoader('alert');
    const allAlerts = await alertLoader.loadBySubsystem('alert', deviceId);
    const alerts = allAlerts; // Already filtered by deviceId in repository

    // Load events for this device
    const eventLoader = this.loaderFactory.getLoader('event');
    const allEvents = await eventLoader.loadBySubsystem('event', deviceId);
    const events = allEvents; // Already filtered by deviceId in repository

    const tabs: Tab<Box>[] = [];

    // === TAB 1: Overview ===
    const overviewContent: Box[] = [];

    // Create components health status tables grouped by subsystem type
    const componentTables = await this.createComponentsHealthStatusTables(deviceId);
    overviewContent.push(...componentTables);

    tabs.push({
      title: 'Overview',
      content: overviewContent
    });

    // === TAB 2: Alerts ===
    if (alerts.length > 0) {
      const alertsTable = this.createAlertsTable(alerts);
      tabs.push({
        title: 'Alerts',
        content: [alertsTable]
      });
    }

    // === TAB 3: Events ===
    if (events.length > 0) {
      const eventsTable = this.createEventsTable(events);
      tabs.push({
        title: 'Events',
        content: [eventsTable]
      });
    }

    return tabs;
  }

  /**
   * Create health status tables for all device components, grouped by subsystem type
   */
  private async createComponentsHealthStatusTables(deviceId: string): Promise<Box[]> {
    const boxes: Box[] = [];
    const componentSubsystems = Object.keys(this.componentLabels);

    for (const subsystem of componentSubsystems) {
      try {
        const items = await this.repository.findBySubsystem(subsystem, deviceId);
        if (items.length === 0) continue;

        // Load properties for all items
        const itemIds = items.map(i => i.item_id);
        const propertiesMap = await this.repository.getPropertiesForItems(itemIds);

        // Prepare components for this subsystem
        const components: Array<{
          item_id: string;
          label: string;
          status: string;
          normalizedStatus: HealthStatus;
          statusDescription: string;
        }> = [];

        for (const item of items) {
          const props = propertiesMap[item.item_id] || {};

          // Get status - try different field names
          const status = props.status || props.status_message || 'unknown';

          // Normalize status using HealthStatusUtils
          const normalizedStatus = determineStatusFromString(status);

          // Get status description
          const statusDescription = props.status_message ||
            props.description ||
            '';

          components.push({
            item_id: item.item_id,
            label: item.label || item.item_id,
            status: status,
            normalizedStatus: normalizedStatus,
            statusDescription: statusDescription
          });
        }

        if (components.length === 0) continue;

        // Sort components by status (error first, then warning, ok, unknown)
        sortByStatus(components);

        // Add section title
        const sectionTitle: TextBox = {
          type: BOX_TYPE.TextBox,
          text: this.componentLabels[subsystem],
          styleClass: TEXT_STYLE_CLASS.h3
        };
        boxes.push(sectionTitle);

        // Create table for this subsystem
        const table = new Table();
        table
          .addHeader({ value: 'Component', property: 'component', trim: true })
          .addHeader({ value: 'Status', property: 'status', styleClass: TABLE_STYLE_CLASS.healthStatus })
          .addHeader({ value: 'Description', property: 'description', trim: true });

        // Add rows
        for (const component of components) {
          const row: ITableColumn[] = [];

          // Component name with URL (links to aggregate healthstatus page for the category)
          const componentUrl = this.generateComponentUrl(subsystem, deviceId);

          row.push({
            order: 0,
            value: component.label,
            url: componentUrl ? [componentUrl] : undefined
          });

          // Status with background color (use normalized status)
          row.push({
            order: 1,
            value: component.status,
            bgStatus: component.normalizedStatus as any
          });

          // Description
          row.push({
            order: 2,
            value: component.statusDescription || 'N/A'
          });

          table.addRow(row);
        }

        boxes.push(table.generateBox());
      } catch (error) {
        console.error(`[CommvaultDevicehealthstatusPage] Error loading ${subsystem} components:`, error);
      }
    }

    return boxes;
  }

  /**
   * Generate URL for component based on its subsystem
   * Links to aggregate healthstatus page for the category (e.g., storage-mediaagents-healthstatus)
   * Uses deviceId (not component itemId) as item_id parameter
   * Only generates URL if the category has item pages defined
   */
  private generateComponentUrl(subsystem: string, deviceId: string): string | null {
    // Check if subsystem has a storage category mapping
    const categoryKey = this.subsystemToCategoryMap[subsystem];
    if (!categoryKey) {
      // For subsystems without storage category (client, job), return null (no link)
      return null;
    }

    // Check if this category has item pages (itemTabs defined in config)
    const shouldHaveUrl = hasItemPages(categoryKey);
    if (!shouldHaveUrl) {
      // Category doesn't have item pages (e.g., mediaagents is aggregate-only)
      return null;
    }

    // Generate URL: storage-{category}-healthstatus?item_id={deviceId}
    const urlPath = `storage-${categoryKey}-healthstatus`;
    return URL.generate(this.hwType, urlPath, deviceId);
  }

  /**
   * Get severity order for sorting (lower number = higher priority)
   */
  private getSeverityOrder(severity: string | number | null | undefined): number {
    if (severity === null || severity === undefined) return 99;

    // Handle numeric severity (events)
    if (typeof severity === 'number') {
      if (severity >= 9) return 0; // Critical
      if (severity >= 6) return 1; // Major
      if (severity >= 3) return 2; // Warning/Minor
      return 4; // Info
    }

    // Handle string severity (alerts)
    const severityLower = String(severity).toLowerCase();
    switch (severityLower) {
      case 'critical': return 0;
      case 'major': return 1;
      case 'warning': return 2;
      case 'minor': return 3;
      case 'info':
      case 'information': return 4;
      default: return 99;
    }
  }

  /**
   * Convert numeric severity to text (for events)
   */
  private severityNumberToText(severity: number | null | undefined): string {
    if (severity === null || severity === undefined) return 'Unknown';
    if (severity >= 9) return 'Critical';
    if (severity >= 6) return 'Major';
    if (severity >= 3) return 'Warning';
    return 'Info';
  }

  /**
   * Get severity color for background (handles both string and numeric severity)
   */
  private getSeverityColor(severity: string | number | null | undefined): string | undefined {
    if (severity === null || severity === undefined) return Color.commvault.severity.default; // Gray for unknown

    // Handle numeric severity (events)
    if (typeof severity === 'number') {
      if (severity >= 9) return Color.commvault.severity.critical; // Red - Critical
      if (severity >= 6) return Color.commvault.severity.major; // Light red - Major
      if (severity >= 3) return Color.commvault.severity.warning; // Yellow - Warning
      return Color.commvault.severity.info; // Blue - Info
    }

    // Handle string severity (alerts)
    const severityLower = String(severity).toLowerCase();
    switch (severityLower) {
      case 'critical':
        return Color.commvault.severity.critical; // Red
      case 'major':
        return Color.commvault.severity.major; // Light red
      case 'warning':
      case 'minor':
        return Color.commvault.severity.warning; // Yellow
      case 'info':
      case 'information':
        return Color.commvault.severity.info; // Blue
      default:
        return Color.commvault.severity.default; // Gray
    }
  }

  /**
   * Create custom alerts table with formatted values
   */
  private createAlertsTable(alerts: any[]): TableBox {
    // Sort alerts by severity (CRITICAL first)
    const sortedAlerts = [...alerts].sort((a, b) => {
      const orderA = this.getSeverityOrder(a.severity);
      const orderB = this.getSeverityOrder(b.severity);
      return orderA - orderB;
    });

    const table = new Table();

    // Add headers based on overview view
    table
      .addHeader({ value: 'Severity', property: 'severity', trim: true })
      .addHeader({ value: 'Alert Type', property: 'alert_type', trim: true })
      .addHeader({ value: 'Alert Message', property: 'info', trim: true })
      .addHeader({ value: 'Detection Criterion', property: 'detected_criterion', trim: true })
      .addHeader({ value: 'Detected Time', property: 'detected_time', number: true, unit: UNIT.timestamp })
      .addHeader({ value: 'Client Name', property: 'client_name', trim: true })
      .addHeader({ value: 'Read Status', property: 'read_status', trim: true })
      .addHeader({ value: 'Pin Status', property: 'pin_status', trim: true })
      .addHeader({ value: 'Notes', property: 'notes', trim: true });

    // Add rows with formatted values
    for (const alert of sortedAlerts) {
      const row: ITableColumn[] = [];

      // Severity with background color
      row.push({
        order: 0,
        value: alert.severity || 'N/A',
        bgColor: this.getSeverityColor(alert.severity)
      });

      // Alert Type
      row.push({
        order: 1,
        value: alert.alert_type || 'N/A'
      });

      // Alert Message
      row.push({
        order: 2,
        value: alert.info || 'N/A'
      });

      // Detection Criterion
      row.push({
        order: 3,
        value: alert.detected_criterion || 'N/A'
      });

      // Detected Time (Unix Epoch Time in seconds - formatted automatically by UNIT.timestamp)
      // Ensure it's a number for proper formatting
      const detectedTime = alert.detected_time != null
        ? (typeof alert.detected_time === 'string' ? parseFloat(alert.detected_time) : alert.detected_time)
        : null;
      row.push({
        order: 4,
        value: detectedTime,
        number: true
      });

      // Client Name
      row.push({
        order: 5,
        value: alert.client_name || 'N/A'
      });

      // Read Status (formatted boolean)
      row.push({
        order: 6,
        value: CommvaultTransformHelper.formatReadStatus(alert.read_status)
      });

      // Pin Status (formatted boolean)
      row.push({
        order: 7,
        value: CommvaultTransformHelper.formatPinStatus(alert.pin_status)
      });

      // Notes
      row.push({
        order: 8,
        value: alert.notes || 'N/A'
      });

      table.addRow(row);
    }

    return table.generateBox();
  }

  /**
   * Create custom events table with formatted values
   */
  private createEventsTable(events: any[]): TableBox {
    // Sort events by severity (Critical first)
    const sortedEvents = [...events].sort((a, b) => {
      const orderA = this.getSeverityOrder(a.severity);
      const orderB = this.getSeverityOrder(b.severity);
      return orderA - orderB;
    });

    const table = new Table();

    // Add headers based on overview view
    table
      .addHeader({ value: 'Severity', property: 'severity', trim: true })
      .addHeader({ value: 'Description', property: 'description', trim: true })
      .addHeader({ value: 'Event Time', property: 'time_source', number: true, unit: UNIT.timestamp })
      .addHeader({ value: 'Client Name', property: 'client_name', trim: true })
      .addHeader({ value: 'Acknowledged', property: 'acknowledge', trim: true });

    // Add rows with formatted values
    for (const event of sortedEvents) {
      const row: ITableColumn[] = [];

      // Severity - convert number to text and add background color
      const severityText = typeof event.severity === 'number'
        ? this.severityNumberToText(event.severity)
        : (event.severity || 'Unknown');

      row.push({
        order: 0,
        value: severityText,
        bgColor: this.getSeverityColor(event.severity)
      });

      // Description
      row.push({
        order: 1,
        value: event.description || 'N/A'
      });

      // Event Time (Unix Epoch Time in seconds - formatted automatically by UNIT.timestamp)
      // Ensure it's a number for proper formatting
      const eventTime = event.time_source != null
        ? (typeof event.time_source === 'string' ? parseFloat(event.time_source) : event.time_source)
        : null;
      row.push({
        order: 2,
        value: eventTime,
        number: true
      });

      // Client Name
      row.push({
        order: 3,
        value: event.client_name || 'N/A'
      });

      // Acknowledged (formatted boolean - 0/1 to Yes/No)
      const acknowledged = event.acknowledge != null
        ? CommvaultTransformHelper.booleanToYesNo(event.acknowledge === 1 || event.acknowledge === true || event.acknowledge === '1')
        : 'N/A';
      row.push({
        order: 4,
        value: acknowledged
      });

      table.addRow(row);
    }

    return table.generateBox();
  }
}

