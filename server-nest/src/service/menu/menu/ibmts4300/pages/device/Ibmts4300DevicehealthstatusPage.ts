import { AbstractDeviceHealthStatusPage } from '../../../tapelibrary/base/AbstractDeviceHealthStatusPage';
import { Tab, Box } from '@xormon/common/pageResponse.dto';
import { Request } from 'express';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { Table } from '../../../Table';
import { TapeLibraryEventsPage } from '../../../tapelibrary/pages/events/TapeLibraryEventsPage';

/**
 * IBM TS4300 Device Health Status Page
 * Displays health status information for TS4300 tape library device components
 * and events data in multiple tabs
 */
export class Ibmts4300DevicehealthstatusPage extends AbstractDeviceHealthStatusPage {
  public readonly hwType = HwTypeKey.IBMTS4300;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, group_id);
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
      //console.error(`[Ibmts4300DevicehealthstatusPage.getContent] Error loading content for ${this.itemId}:`, error);
      tabs.push(this.createErrorTab(error));
    }

    return tabs;
  }

  /**
   * Create events tabs using the same logic as EventsAll page
   */
  private async createEventsTabs(): Promise<Tab<Box>[]> {
    try {
      // Load events data using standard method (TS4300 uses basic implementation)
      const eventsData = await this.loadProcessedEventsData();

      if (!eventsData || eventsData.length === 0) {
        return [this.createEventsErrorTab('No events data available')];
      }

      // Sort events by time (newest first)
      const sortedEvents = this.sortEventsByTime(eventsData);

      // Create tabs using TapeLibraryEventsPage methods
      const eventsTabs: Tab<Box>[] = [];

      // Events Overview Tab (Summary)
      const overviewTab = this.createEventsOverviewTab(sortedEvents);
      if (overviewTab) {
        eventsTabs.push(overviewTab);
      }

      // Events Details Tab
      const detailsTab = this.createEventsDetailsTab(sortedEvents);
      if (detailsTab) {
        eventsTabs.push(detailsTab);
      }

      // Component Analysis Tab (if supported)
      if (this.supportsComponentAnalysis()) {
        const componentTab = this.createComponentAnalysisTab(sortedEvents);
        if (componentTab) {
          eventsTabs.push(componentTab);
        }
      }

      return eventsTabs;

    } catch (error) {
      //console.error(`[Ibmts4300DevicehealthstatusPage.createEventsTabs] Error:`, error);
      return [this.createEventsErrorTab(error.message || 'Failed to load events data')];
    }
  }

  /**
   * Load processed events data using standard method (TS4300 uses basic implementation)
   */
  private async loadProcessedEventsData(): Promise<any[]> {
    try {
      // TS4300 uses basic events loading (no special data loader like TS4500)
      const eventItemIds = await this.repository.getItemIdsBySubsystem(this.itemId, 'event');
      if (eventItemIds && eventItemIds.length > 0) {
        const propsByItem = await this.repository.getPropertiesForItems(eventItemIds);
        const events: any[] = [];
        Object.entries(propsByItem).forEach(([id, props]) => {
          const mapped = this.mapEventProperties(id, props);
          events.push(mapped);
        });
        return events;
      }
      return [];
    } catch (error) {
      //console.error('Error loading processed events data:', error);
      return [];
    }
  }

  /**
   * Map flat item_properties to an event object (same as TapeLibraryEventsPage)
   */
  private mapEventProperties(itemId: string, props: Record<string, string>): any {
    const get = (k: string) => props[k];
    const toBool = (v?: string) => (v === 'true' || v === '1' || v === 'yes');
    const toNum = (v?: string) => {
      const n = v !== undefined ? Number(v) : NaN;
      return Number.isFinite(n) ? n : undefined;
    };

    return {
      itemId,
      timestamp: get('timestamp') || get('time'),
      time: get('time') || get('timestamp'),
      type: get('type') || 'event',
      eventId: get('eventId') || get('id') || itemId,
      errorCode: get('errorCode'),
      errorCodeDescription: get('errorCodeDescription'),
      errorCodeCategory: get('errorCodeCategory'),
      errorCodeSeverity: get('errorCodeSeverity'),
      isKnownErrorCode: toBool(get('isKnownErrorCode')),
      description: get('description') || 'No description',
      user: get('user') || 'System',
      location: get('location'),
      displayName: get('displayName') || get('location'),
      severity: get('severity'),
      normalizedSeverity: get('normalizedSeverity') || get('severity'),
      severityLevel: toNum(get('severityLevel')),
      severityDescription: get('severityDescription'),
      requiresAttention: toBool(get('requiresAttention')),
      state: get('state'),
      stateDescription: get('stateDescription'),
      category: get('category'),
      priority: toNum(get('priority')),
      impact: get('impact'),
      relatedComponent: get('relatedComponent'),
      recommendedAction: get('recommendedAction'),
      processed: toBool(get('processed')),
      processingTimestamp: get('processingTimestamp'),
      source: get('source'),
      resolved: toBool(get('resolved'))
    };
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
      title: 'Events - Summary',
      content: [errorTable.generateBox()]
    };
  }

  // Include all the methods from TapeLibraryEventsPage that we need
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

  private supportsComponentAnalysis(): boolean {
    return true; // TS4300 supports component analysis
  }

  // Delegate to TapeLibraryEventsPage methods by creating a temporary instance
  private createEventsOverviewTab(events: any[]): Tab<Box> | null {
    return this.delegateToEventsPage('createEventsOverviewTab', events);
  }

  private createEventsDetailsTab(events: any[]): Tab<Box> | null {
    return this.delegateToEventsPage('createEventsDetailsTab', events);
  }

  private createComponentAnalysisTab(events: any[]): Tab<Box> | null {
    return this.delegateToEventsPage('createComponentAnalysisTab', events);
  }

  /**
   * Helper method to delegate to TapeLibraryEventsPage methods
   */
  private delegateToEventsPage(methodName: string, events: any[]): Tab<Box> | null {
    try {
      // Create a temporary events page instance to use its methods
      const tempEventsPage = new (class extends TapeLibraryEventsPage {
        public readonly hwType = HwTypeKey.IBMTS4300;

        protected async loadProcessedEventsData(): Promise<any[]> {
          return events;
        }

        // TS4300 uses basic event table headers (no special configuration)
        protected addEventsTableHeaders(table: Table): void {
          super.addEventsTableHeaders(table);
        }

        protected addEventTableRow(table: Table, event: any): void {
          super.addEventTableRow(table, event);
        }
      })(this.itemId, this.request);

      // Call the method
      return (tempEventsPage as any)[methodName](events);
    } catch (error) {
      //console.error(`Error delegating to ${methodName}:`, error);
      return null;
    }
  }
}