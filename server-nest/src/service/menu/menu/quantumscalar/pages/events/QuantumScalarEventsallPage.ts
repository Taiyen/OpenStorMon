import { AbstractTapeLibraryPage } from '../../../tapelibrary/base/AbstractTapeLibraryPage';
import { HwTypeKey } from '@const/hwTypeKey.constants';
import { Tab, Box, Page } from '@dto/pageResponse.dto';
import { TapeLibraryRepository } from '../../../tapelibrary/repositories/TapeLibraryRepository';
import { Table } from '@menu/menu/Table';
import { Request } from 'express';
import { Color } from '@const/color.constants';

export class QuantumScalarEventsallPage extends AbstractTapeLibraryPage {
  protected repository: TapeLibraryRepository;

  constructor(itemId: string, request: Request, groupId?: string) {
    super(HwTypeKey.QUANTUMSCALAR, itemId, request, groupId);
    this.repository = new TapeLibraryRepository(this.objectItemsRepository);
  }

  async getPage(): Promise<Page> {
    //console.log(`[QuantumScalarEventsallPage] Getting page for itemId: ${this.itemId}`);

    try {
      const tabs: Tab<Box>[] = await this.getContent();

      return {
        title: 'Quantum Scalar Events',
        tabs: tabs
      };
    } catch (error) {
      //console.error(`[QuantumScalarEventsallPage] Error getting page:`, error);
      throw error;
    }
  }

  async getContent(): Promise<Tab<Box>[]> {
    const tabs: Tab<Box>[] = [];

    try {
      const events = await this.getEventsInfo();

      // Events Summary Tab
      const eventsTab: Tab<Box> = {
        title: 'Events Summary',
        content: []
      };

      const eventsTable = this.createEventsSummaryTable(events);
      eventsTab.content.push(eventsTable.generateBox());
      tabs.push(eventsTab);

      // Events Details Tab (if events exist)
      if (this.hasEventsData(events)) {
        const detailsTab: Tab<Box> = {
          title: 'Events Details',
          content: []
        };

        const detailsTable = this.createEventsDetailsTable(events);
        detailsTab.content.push(detailsTable.generateBox());
        tabs.push(detailsTab);
      }

    } catch (error) {
      //console.error(`[QuantumScalarEventsallPage] Error loading events data:`, error);
      tabs.push(this.createErrorTab(error));
    }

    return tabs;
  }

  async getPageTitle(): Promise<string> {
    return 'Quantum Scalar Events';
  }

  private async getEventsInfo(): Promise<any> {
    try {
      // Placeholder implementation - would need to be implemented based on actual data structure
      // In real implementation, this would fetch events from the repository
      // const events = await this.repository.getEvents?.(this.itemId, this.hwType) || null;
      const events = null; // Placeholder until getEvents method is implemented

      if (events && Array.isArray(events)) {
        const totalEvents = events.length;
        const criticalEvents = events.filter(e => e.severity === 'critical').length;
        const warningEvents = events.filter(e => e.severity === 'warning').length;
        const infoEvents = events.filter(e => e.severity === 'info').length;

        return {
          totalEvents,
          criticalEvents,
          warningEvents,
          infoEvents,
          eventsList: events
        };
      }

      return {
        totalEvents: 0,
        criticalEvents: 0,
        warningEvents: 0,
        infoEvents: 0,
        eventsList: []
      };
    } catch (error) {
      //console.error(`[QuantumScalarEventsallPage] Error getting events info:`, error);
      return {
        totalEvents: 0,
        criticalEvents: 0,
        warningEvents: 0,
        infoEvents: 0,
        eventsList: []
      };
    }
  }

  /**
   * Create events summary table
   */
  private createEventsSummaryTable(events: any): Table {
    const table = new Table();
    table.setLabel('Events Summary');
    table.addHeader({ value: 'Event Type', property: 'eventType', trim: false });
    table.addHeader({ value: 'Count', property: 'count', trim: false, number: true });
    table.addHeader({ value: 'Status', property: 'status', trim: false });

    if (this.hasEventsData(events)) {
      table.addRow([
        { order: 0, value: 'Total Events' },
        { order: 1, value: events.totalEvents },
        { order: 2, value: events.totalEvents > 0 ? 'Active' : 'None', bgColor: events.totalEvents > 0 ? Color.tape.default.active : Color.tape.default.ok }
      ]);
      table.addRow([
        { order: 0, value: 'Critical Events' },
        { order: 1, value: events.criticalEvents },
        { order: 2, value: this.getEventStatus(events.criticalEvents, 'Critical'), bgColor: this.getEventColor(events.criticalEvents, 'critical') }
      ]);
      table.addRow([
        { order: 0, value: 'Warning Events' },
        { order: 1, value: events.warningEvents },
        { order: 2, value: this.getEventStatus(events.warningEvents, 'Warning'), bgColor: this.getEventColor(events.warningEvents, 'warning') }
      ]);
      table.addRow([
        { order: 0, value: 'Info Events' },
        { order: 1, value: events.infoEvents },
        { order: 2, value: this.getEventStatus(events.infoEvents, 'Info'), bgColor: this.getEventColor(events.infoEvents, 'info') }
      ]);
    } else {
      table.addRow([
        { order: 0, value: 'No events data available' },
        { order: 1, value: 0 },
        { order: 2, value: 'No Data', bgColor: Color.tape.default.noData }
      ]);
    }

    return table;
  }

  /**
   * Create events details table
   */
  private createEventsDetailsTable(events: any): Table {
    const table = new Table();
    table.setLabel('Events Details');
    table.addHeader({ value: 'Timestamp', property: 'timestamp', trim: false });
    table.addHeader({ value: 'Severity', property: 'severity', trim: false });
    table.addHeader({ value: 'Message', property: 'message', trim: false });
    table.addHeader({ value: 'Source', property: 'source', trim: false });

    if (events.eventsList && Array.isArray(events.eventsList) && events.eventsList.length > 0) {
      // Sort events by timestamp (newest first)
      const sortedEvents = events.eventsList.sort((a: any, b: any) => {
        return new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime();
      });

      // Show only the last 50 events to avoid performance issues
      const recentEvents = sortedEvents.slice(0, 50);

      recentEvents.forEach((event: any) => {
        table.addRow([
          { order: 0, value: this.formatTimestamp(event.timestamp) },
          { order: 1, value: event.severity || 'Unknown', bgColor: this.getSeverityColor(event.severity) },
          { order: 2, value: event.message || 'No message' },
          { order: 3, value: event.source || 'Unknown' }
        ]);
      });
    } else {
      table.addRow([
        { order: 0, value: 'No events available' },
        { order: 1, value: '-' },
        { order: 2, value: '-' },
        { order: 3, value: '-' }
      ]);
    }

    return table;
  }

  /**
   * Create error tab when events loading fails
   */
  private createErrorTab(error: any): Tab<Box> {
    const errorTab: Tab<Box> = {
      title: 'Error',
      content: []
    };

    const errorTable = new Table();
    errorTable.setLabel('Error Loading Events Data');
    errorTable.addHeader({ value: 'Error Message', property: 'error', trim: false });
    errorTable.addRow([
      { order: 0, value: error?.message || 'Unknown error occurred' }
    ]);

    errorTab.content.push(errorTable.generateBox());
    return errorTab;
  }

  /**
   * Check if events data is available and not all default values
   */
  private hasEventsData(events: any): boolean {
    if (!events) return false;
    return events.totalEvents > 0;
  }

  /**
   * Get event status description
   */
  private getEventStatus(count: number, type: string): string {
    if (count === 0) return 'None';
    if (count === 1) return `1 ${type}`;
    return `${count} ${type}s`;
  }

  /**
   * Get background color for event count based on type
   */
  private getEventColor(count: number, type: string): string | undefined {
    if (count === 0) return Color.tape.severity.ok; // Green - no events

    switch (type) {
      case 'critical':
        return Color.tape.severity.major; // Red - critical events
      case 'warning':
        return Color.tape.severity.warning; // Yellow - warning events
      case 'info':
        return Color.tape.severity.info; // Blue - info events
      default:
        return Color.tape.severity.default; // Gray - unknown
    }
  }

  /**
   * Get background color for severity
   */
  private getSeverityColor(severity: string): string | undefined {
    if (!severity) return Color.tape.severity.default;

    switch (severity.toLowerCase()) {
      case 'critical':
      case 'error':
        return Color.tape.severity.major; // Red
      case 'warning':
        return Color.tape.severity.warning; // Yellow
      case 'info':
      case 'information':
        return Color.tape.severity.info; // Blue
      default:
        return Color.tape.severity.default; // Gray
    }
  }

  /**
   * Format timestamp for display
   */
  private formatTimestamp(timestamp: string | number | Date): string {
    if (!timestamp) return 'Unknown';

    try {
      const date = new Date(timestamp);
      return date.toLocaleString();
    } catch (error) {
      return 'Invalid Date';
    }
  }
}