import { AbstractDeviceHealthStatusPage } from '../../../tapelibrary/base/AbstractDeviceHealthStatusPage';
import { Tab, Box } from '@xormon/common/pageResponse.dto';
import { Request } from 'express';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { QuantumScalarEventDataLoader } from '../../data-loaders/QuantumScalarEventDataLoader';
import { TapeSubsystemConfigurationHelper } from '../../../tapelibrary/helpers/TapeSubsystemConfigurationHelper';
import { Table } from '../../../Table';

/**
 * Quantum Scalar Device Health Status Page
 * Displays health status information for Quantum Scalar tape library device components
 */
export class QuantumScalarDevicehealthstatusPage extends AbstractDeviceHealthStatusPage {
  public readonly hwType = HwTypeKey.QUANTUMSCALAR;

  constructor(itemId: string, request: Request, groupId?: string) {
    super(itemId, request, groupId);
  }

  protected getHwType(): string {
    return this.hwType;
  }

  /**
   * Override getContent to include both health status and events tabs
   */
  async getContent(): Promise<Tab<Box>[]> {
    const tabs: Tab<Box>[] = [];

    try {
      // Tab 1: Health Status (original content)
      const healthData = await this.loadDeviceHealthStatusData();
      if (healthData) {
        const healthTab = await this.createHealthStatusTab(healthData);
        tabs.push(healthTab);
      } else {
        tabs.push(this.createNoDataTab('No health status data available'));
      }

      // Add events tabs
      const eventsTabs = await this.createEventsTabs();
      tabs.push(...eventsTabs);

    } catch (error) {
      //console.error(`[QuantumScalarDevicehealthstatusPage.getContent] Error loading content for ${this.itemId}:`, error);
      tabs.push(this.createErrorTab(error));
    }

    return tabs;
  }

  /**
   * Create events tabs based on Tape.ts views configuration
   */
  private async createEventsTabs(): Promise<Tab<Box>[]> {
    try {
      // Load events data once
      const eventsData = await this.loadProcessedEventsData();

      if (!eventsData || eventsData.length === 0) {
        return [this.createEventsErrorTab('No events data available')];
      }

      // Sort events by time (newest first)
      const sortedEvents = this.sortEventsByTime(eventsData);

      // Create tabs based on Tape.ts views
      const eventsTabs: Tab<Box>[] = [];

      // Overview tab - based on 'overview' view from Tape.ts
      const overviewTab = this.createEventsTab(sortedEvents, 'overview', 'Event Overview');
      if (overviewTab) {
        eventsTabs.push(overviewTab);
      }

      // Details tab - based on 'details' view from Tape.ts
      const detailsTab = this.createEventsTab(sortedEvents, 'details', 'Event Details');
      if (detailsTab) {
        eventsTabs.push(detailsTab);
      }

      // Technical tab - based on 'technical' view from Tape.ts
      const technicalTab = this.createEventsTab(sortedEvents, 'technical', 'Technical Information');
      if (technicalTab) {
        eventsTabs.push(technicalTab);
      }

      return eventsTabs;

    } catch (error) {
      //console.error(`[QuantumScalarDevicehealthstatusPage.createEventsTabs] Error:`, error);
      return [this.createEventsErrorTab(error.message || 'Failed to load events data')];
    }
  }

  /**
   * Load processed events data using Quantum Scalar specific loader
   */
  private async loadProcessedEventsData(): Promise<any[]> {
    try {
      const deviceInfo = await this.repository.getDeviceInfo(this.itemId);

      const deviceId = deviceInfo?.device_id || this.itemId;
      const loader = new QuantumScalarEventDataLoader(this.repository);
      const result = await loader.loadConfigurationData(deviceId);
      return result.events || [];
    } catch (error) {
      //console.error('Error loading processed events data:', error);
      return [];
    }
  }

  /**
   * Create events error tab
   */
  private createEventsErrorTab(errorMessage: string): Tab<Box> {
    const errorTable = new Table();
    errorTable
      .addHeader({ value: 'Property', property: 'property', trim: true })
      .addHeader({ value: 'Value', property: 'value', trim: false });

    errorTable.addRow([
      { order: 0, value: 'Message' },
      { order: 1, value: errorMessage }
    ]);

    return {
      title: 'Events -  Summary',
      content: [errorTable.generateBox()]
    };
  }

  // Helper methods for event processing
  private sortEventsByTime(events: any[]): any[] {
    return events.sort((a, b) => {
      const timeA = this.parseEventTime(a.time || a.timestamp);
      const timeB = this.parseEventTime(b.time || b.timestamp);
      return timeB - timeA; // Newest first
    });
  }

  private parseEventTime(timeStr: string): number {
    try {
      if (!timeStr) return Math.floor(Date.now() / 1000);
      const date = new Date(timeStr);
      return isNaN(date.getTime()) ? Math.floor(Date.now() / 1000) : Math.floor(date.getTime() / 1000);
    } catch (error) {
      return Math.floor(Date.now() / 1000);
    }
  }

  /**
   * Create a single events tab based on Tape.ts view configuration
   */
  private createEventsTab(events: any[], viewName: string, title: string): Tab<Box> | null {
    try {
      // Get view configuration from Tape.ts
      const view = TapeSubsystemConfigurationHelper.getView(HwTypeKey.QUANTUMSCALAR, 'event', viewName);
      if (!view) {
        console.warn(`[QuantumScalarDevicehealthstatusPage] View '${viewName}' not found for quantumscalar.event`);
        return null;
      }

      // Get columns configuration for this view
      const columns = TapeSubsystemConfigurationHelper.getColumnsByKeys(HwTypeKey.QUANTUMSCALAR, 'event', view.keys);
      if (!columns || columns.length === 0) {
        console.warn(`[QuantumScalarDevicehealthstatusPage] No columns found for view '${viewName}'`);
        return null;
      }

      // Create table with headers
      const table = new Table();
      TapeSubsystemConfigurationHelper.addHeaders(table, columns);

      // Add event rows
      events.forEach(event => {
        const row = TapeSubsystemConfigurationHelper.buildRow(event, columns);
        table.addRow(row);
      });

      return {
        title: title,
        content: [table.generateBox()]
      };

    } catch (error) {
      console.error(`[QuantumScalarDevicehealthstatusPage] Error creating events tab '${viewName}':`, error);
      return null;
    }
  }
}