import { TapeLibrarySectionPage } from '../../base/TapeLibrarySectionPage';
import { TapeLibraryMenuType } from '../../constants/types';
import { TapeLibraryRepository } from '../../repositories/TapeLibraryRepository';
import { Request } from 'express';
import { Tab, Box, TableBox, TextBox } from '@xormon/common/pageResponse.dto';
import { Table } from '@xormon/service/menu/menu/Table';
import { UNIT } from '@xormon/common/constants/subsystemMetricsResponse.constants';
import { BOX_TYPE, TEXT_STYLE_CLASS } from '@xormon/common/constants/pageResponse.constants';
import { TapeLibraryConfigurationHelper } from '../../../tapelibrary/helpers/TapeLibraryConfigurationHelper';
import { TapeSubsystemConfigurationHelper } from '../../../tapelibrary/helpers/TapeSubsystemConfigurationHelper';

/**
 * Abstract base class for Tape Library Events Pages
 * PURE PRESENTATION LAYER - Only displays already processed events from configuration
 * All business logic is handled by Collectors during data collection
 */
export abstract class TapeLibraryEventsPage extends TapeLibrarySectionPage {
  public abstract readonly hwType: string;
  protected repository: TapeLibraryRepository;
  // hwType is now abstract and must be defined by concrete implementations

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.EVENTS, group_id);
    this.repository = new TapeLibraryRepository(this.objectItemsRepository);
  }

  async getPageTitle(): Promise<string> {
    const libraryInfo = await this.repository.getLibraryInfo(this.itemId);
    return `${this.getSectionTitle()} - ${libraryInfo.libraryName}`;
  }

  async getContent(): Promise<Tab<Box>[]> {
    try {
      // Load already processed events from configuration
      const eventsData = await this.loadProcessedEventsData();
      //console.log(`[TapeLibraryEventsPage.getContent] Loaded events: ${JSON.stringify(eventsData, null, 2)}`);

      if (!eventsData || eventsData.length === 0) {
        return [this.createErrorTab('No events data available')];
      }

      // Sort events by time (newest first) - only sorting, no processing
      const sortedEvents = this.sortEventsByTime(eventsData);

      // Create tabs with processed data
      return await this.createEventsTabs(sortedEvents);

    } catch (error) {
      // console.error(`[TapeLibraryEventsPage.getContent] Error loading events:`, error);
      return [this.createErrorTab(error.message || 'Failed to load events data')];
    }
  }

  /**
   * Load already processed events from configuration
   * Events are processed by Collectors and stored in configuration
   */
  protected async loadProcessedEventsData(): Promise<any[]> {
    try {
      //console.log(`[TapeLibraryEventsPage.loadProcessedEventsData] Loading events for item ${this.itemId}`);

      // Preferred: load flat events by item_id via subsystem lookup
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

      // Fallback: load grouped configuration if flat items are not available
      const eventsProperties = await this.repository.getPropertiesForItem(`events_${this.itemId}_id`);
      if (!eventsProperties || Object.keys(eventsProperties).length === 0) {
        return [];
      }
      return TapeLibraryConfigurationHelper.parseGenericDataMap(eventsProperties);
    } catch (error) {
      //console.error('Error loading processed events data:', error);
      return [];
    }
  }

  /**
   * Map flat item_properties to an event object
   */
  protected mapEventProperties(itemId: string, props: Record<string, string>): any {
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
   * Sort events by time (newest first) - pure sorting, no processing
   */
  protected sortEventsByTime(events: any[]): any[] {
    return events.sort((a, b) => {
      const timeA = this.parseEventTime(a.time || a.timestamp);
      const timeB = this.parseEventTime(b.time || b.timestamp);
      return timeB - timeA; // Newest first
    });
  }

  /**
   * Create tabs for processed events data
   */
  protected async createEventsTabs(events: any[]): Promise<Tab<Box>[]> {
    const tabs: Tab<Box>[] = [];

    try {
      // Events Overview Tab
      const overviewTab = this.createEventsOverviewTab(events);
      if (overviewTab) {
        tabs.push(overviewTab);
      }

      // Events Details Tab
      const detailsTab = this.createEventsDetailsTab(events);
      if (detailsTab) {
        tabs.push(detailsTab);
      }

      // Component Analysis Tab (if supported by hardware type)
      if (this.supportsComponentAnalysis()) {
        const componentTab = this.createComponentAnalysisTab(events);
        if (componentTab) {
          tabs.push(componentTab);
        }
      }

      // Allow subclasses to add additional custom tabs
      const customTabs = await this.createAdditionalCustomTabs(events);
      if (customTabs && customTabs.length > 0) {
        tabs.push(...customTabs);
      }

      return tabs;
    } catch (error) {
      //console.error('Error creating events tabs:', error);
      return [this.createErrorTab(error.message || 'Error creating events tabs')];
    }
  }

  /**
   * Hook for subclasses to add additional custom tabs
   */
  protected async createAdditionalCustomTabs(events: any[]): Promise<Tab<Box>[]> {
    return []; // Default: no additional custom tabs
  }

  /**
   * Check if this hardware type supports component analysis
   */
  protected supportsComponentAnalysis(): boolean {
    return this.hwType !== undefined; // Default: support if hwType is set
  }

  /**
   * Create generic Component Analysis Tab
   * Uses already processed component information from events
   */
  protected createComponentAnalysisTab(events: any[]): Tab<Box> | null {
    try {
      const content: Box[] = [];

      // Component breakdown using processed data
      const componentBreakdownBox = this.createComponentBreakdownTableBox(events);
      if (componentBreakdownBox) {
        content.push(
          {
            type: BOX_TYPE.TextBox,
            text: `Events by Components`,
            styleClass: TEXT_STYLE_CLASS.h3
          } as TextBox,
          componentBreakdownBox
        );
      }

      // Recent component events
      const recentComponentEventsBox = this.createRecentComponentEventsTableBox(events);
      if (recentComponentEventsBox) {
        content.push(
          {
            type: BOX_TYPE.TextBox,
            text: 'Recent Component Events (Last 24h)',
            styleClass: TEXT_STYLE_CLASS.h3
          } as TextBox,
          recentComponentEventsBox
        );
      }

      return {
        title: 'Component Analysis',
        content: content
      };
    } catch (error) {
      //console.error('Error creating component analysis tab:', error);
      return null;
    }
  }

  /**
   * Create component breakdown table using processed component data
   */
  protected createComponentBreakdownTableBox(events: any[]): Box | null {
    try {
      const table = new Table();

      // If we ever define component view in Tape.ts, we could use it here
      table
        .addHeader({ value: 'Component Type', property: 'componentType', trim: true })
        .addHeader({ value: 'Event Count', property: 'eventCount', number: true, trim: true })
        .addHeader({ value: 'Critical', property: 'critical', number: true, trim: true })
        .addHeader({ value: 'Last Event', property: 'lastEvent', number: true, unit: UNIT.timestamp, trim: false });

      const componentStats = this.calculateComponentStatsFromProcessedData(events);
      Object.entries(componentStats).forEach(([component, stats]: [string, any]) => {
        table.addRow([
          { order: 0, value: component || 'Unknown' },
          { order: 1, value: stats.total },
          { order: 2, value: stats.critical },
          { order: 3, value: stats.lastEvent }
        ]);
      });

      return table.generateBox();
    } catch (error) {
      //console.error('Error creating component breakdown table:', error);
      return null;
    }
  }

  /**
   * Calculate component statistics from already processed event data
   */
  protected calculateComponentStatsFromProcessedData(events: any[]): any {
    const stats: any = {};

    events.forEach(event => {
      // Use already processed component information from Collector
      const component = event.relatedComponent || event.category || 'Unknown';
      const isCritical = event.requiresAttention || this.isCriticalSeverity(event.normalizedSeverity || event.severity);
      const eventTime = TapeLibraryConfigurationHelper.dateToTimestamp(event.time || event.timestamp) || 0;

      if (!stats[component]) {
        stats[component] = { total: 0, critical: 0, lastEvent: 0 };
      }

      stats[component].total++;
      if (isCritical) {
        stats[component].critical++;
      }
      if (eventTime > stats[component].lastEvent) {
        stats[component].lastEvent = eventTime;
      }
    });

    return stats;
  }

  /**
   * Create recent component events table using processed data
   */
  protected createRecentComponentEventsTableBox(events: any[]): Box | null {
    try {
      const table = new Table();

      const view = TapeSubsystemConfigurationHelper.getView(this.hwType, 'event', 'recentComponents');
      const columns = view
        ? TapeSubsystemConfigurationHelper.getColumnsByKeys(this.hwType, 'event', view.keys)
        : [];

      if (columns.length) {
        TapeSubsystemConfigurationHelper.addHeaders(table, columns);
        const recentEvents = events
          .filter(event => this.isRecentEvent(event))
          .slice(0, 10)
          .map(e => ({
            // normalize keys expected by columns
            timestamp: e.timestamp || e.time,
            relatedComponent: e.relatedComponent || e.category || 'Unknown',
            severity: e.normalizedSeverity || e.severity || 'Unknown',
            description: e.description || 'No description',
            location: e.displayName || e.location || 'Unknown'
          }));
        recentEvents.forEach(item => table.addRow(TapeSubsystemConfigurationHelper.buildRow(item, columns)));
        return table.generateBox();
      }

      // Fallback to legacy rendering
      table
        .addHeader({ value: 'Time', property: 'time', number: true, unit: UNIT.timestamp, trim: false })
        .addHeader({ value: 'Component', property: 'component', trim: true })
        .addHeader({ value: 'Severity', property: 'severity', trim: true })
        .addHeader({ value: 'Description', property: 'description', trim: false })
        .addHeader({ value: 'Location', property: 'location', trim: true });

      const recentEvents = events.filter(event => this.isRecentEvent(event)).slice(0, 10);
      recentEvents.forEach((event) => {
        table.addRow([
          { order: 0, value: TapeLibraryConfigurationHelper.dateToTimestamp(event.time || event.timestamp) || 0 },
          { order: 1, value: event.relatedComponent || event.category || 'Unknown' },
          { order: 2, value: event.normalizedSeverity || event.severity || 'Unknown', bgColor: TapeLibraryConfigurationHelper.getSeverityColor(event.normalizedSeverity || event.severity) },
          { order: 3, value: event.description || 'No description' },
          { order: 4, value: event.displayName || event.location || 'Unknown' }
        ]);
      });
      return table.generateBox();
    } catch (error) {
      //  console.error('Error creating recent component events table:', error);
      return null;
    }
  }

  /**
   * Create Events Overview Tab with statistics from processed data
   */
  protected createEventsOverviewTab(events: any[]): Tab<Box> | null {
    try {
      const content: Box[] = [];

      // Events Statistics using processed data
      const statisticsBox = this.createEventsStatisticsTableBox(events);
      if (statisticsBox) {
        content.push(
          {
            type: BOX_TYPE.TextBox,
            text: 'Events Statistics',
            styleClass: TEXT_STYLE_CLASS.h3
          } as TextBox,
          statisticsBox
        );
      }

      // Category Summary using processed categories
      const categorySummaryBox = this.createCategorySummaryTableBox(events);
      if (categorySummaryBox) {
        content.push(
          {
            type: BOX_TYPE.TextBox,
            text: 'Events by Category',
            styleClass: TEXT_STYLE_CLASS.h3
          } as TextBox,
          categorySummaryBox
        );
      }

      return {
        title: 'Events Summary',
        content: content
      };
    } catch (error) {
      console.error('Error creating events overview tab:', error);
      return null;
    }
  }

  /**
   * Create Events Details Tab with full processed events table
   */
  protected createEventsDetailsTab(events: any[]): Tab<Box> | null {
    try {
      const content: Box[] = [];

      // Full Events Table using processed data
      const eventsTable = this.createEventsTable(events);
      content.push(
        {
          type: BOX_TYPE.TextBox,
          text: 'All Events',
          styleClass: TEXT_STYLE_CLASS.h3
        } as TextBox,
        eventsTable.generateBox()
      );

      return {
        title: 'Events Details',
        content: content
      };
    } catch (error) {
      console.error('Error creating events details tab:', error);
      return null;
    }
  }

  /**
   * Create events table with processed event information
   */
  protected createEventsTable(events: any[]): Table {
    const table = new Table();
    table.setStretch();

    // Add table headers
    this.addEventsTableHeaders(table);

    // Add events as rows using processed data
    events.forEach((event) => {
      this.addEventTableRow(table, event);
    });

    return table;
  }

  /**
   * Add table headers for processed events
   */
  protected addEventsTableHeaders(table: Table): void {
    table
      .addHeader({ value: 'Time', property: 'time', number: true, unit: UNIT.timestamp, trim: false })
      .addHeader({ value: 'Event ID', property: 'eventId', trim: true })
      .addHeader({ value: 'Error Code', property: 'errorCode', trim: true })
      .addHeader({ value: 'Error Code Description', property: 'errorCodeDescription', trim: false })
      .addHeader({ value: 'Location', property: 'location', trim: true })
      .addHeader({ value: 'User', property: 'user', trim: true })
      .addHeader({ value: 'Description', property: 'description', trim: false })
      .addHeader({ value: 'Category', property: 'category', trim: true })
      .addHeader({ value: 'Severity', property: 'severity', trim: true })
  }

  /**
   * Add event table row using processed data from Collector
   */
  protected addEventTableRow(table: Table, event: any): void {
    table.addRow([
      {
        order: 0,
        value: TapeLibraryConfigurationHelper.dateToTimestamp(event.time || event.timestamp) || 0,
        styleClass: undefined
      },
      {
        order: 1,
        value: TapeLibraryConfigurationHelper.getSafeValue(event.eventId),
        styleClass: undefined
      },
      {
        order: 2,
        value: TapeLibraryConfigurationHelper.getSafeValue(event.errorCode),
        styleClass: undefined
      },
      {
        order: 3,
        value: TapeLibraryConfigurationHelper.getSafeValue(event.errorCodeDescription),
        styleClass: undefined
      },
      {
        order: 4,
        value: event.displayName || event.location || 'Unknown',
        styleClass: undefined
      },
      {
        order: 5,
        value: TapeLibraryConfigurationHelper.getSafeValue(event.user),
        styleClass: undefined
      },
      {
        order: 6,
        value: event.description || 'No description',
        styleClass: undefined
      },
      {
        order: 7,
        value: event.category || 'Unknown',
        styleClass: undefined
      },
      {
        order: 8,
        value: event.normalizedSeverity || event.severity || 'Unknown',
        bgColor: TapeLibraryConfigurationHelper.getSeverityColor(event.normalizedSeverity || event.severity)
      }
    ]);
  }

  /**
   * Create events statistics table using processed data
   */
  protected createEventsStatisticsTableBox(events: any[]): Box | null {
    try {
      const table = new Table();
      table
        .addHeader({ value: 'Statistic', property: 'statistic', trim: true })
        .addHeader({ value: 'Count', property: 'count', number: true, trim: true });

      const statistics = this.calculateEventStatisticsFromProcessedData(events);

      statistics.forEach((stat) => {
        table.addRow([
          { order: 0, value: stat.statistic },
          { order: 1, value: stat.count }
        ]);
      });

      return table.generateBox();
    } catch (error) {
      console.error('Error creating events statistics table:', error);
      return null;
    }
  }

  /**
   * Calculate event statistics from processed data
   */
  protected calculateEventStatisticsFromProcessedData(events: any[]): Array<{ statistic: string; count: number }> {
    const totalEvents = events.length;
    const errorEvents = events.filter(e =>
      (e.normalizedSeverity || e.severity || '').toLowerCase() === 'error' ||
      e.requiresAttention === true
    ).length;
    const recentEvents = events.filter(e => this.isRecentEvent(e)).length;
    const todayEvents = events.filter(e => this.isEventFromToday(e)).length;
    const thisWeekEvents = events.filter(e => this.isEventFromThisWeek(e)).length;

    return [
      { statistic: 'Total Events', count: totalEvents },
      { statistic: 'Critical/Error Events', count: errorEvents },
      { statistic: 'Recent Events (24h)', count: recentEvents },
      { statistic: 'Events Today', count: todayEvents },
      { statistic: 'Events This Week', count: thisWeekEvents }
    ];
  }

  /**
   * Create category summary table using processed categories
   */
  protected createCategorySummaryTableBox(events: any[]): Box | null {
    try {
      const table = new Table();

      table
        .addHeader({ value: 'Category', property: 'category', trim: true })
        .addHeader({ value: 'Count', property: 'count', number: true, trim: true });

      const categoryStats = this.getCategoryStatisticsFromProcessedData(events);

      categoryStats.forEach((stat) => {
        table.addRow([
          { order: 0, value: stat.category },
          { order: 1, value: stat.count }
        ]);
      });

      return table.generateBox();
    } catch (error) {
      console.error('Error creating category summary table:', error);
      return null;
    }
  }

  /**
   * Get category statistics from processed data
   */
  protected getCategoryStatisticsFromProcessedData(events: any[]): Array<{ category: string; count: number }> {
    const categoryCount = new Map<string, number>();

    events.forEach(event => {
      const category = event.category || 'Unknown';
      categoryCount.set(category, (categoryCount.get(category) || 0) + 1);
    });

    return Array.from(categoryCount.entries())
      .map(([category, count]) => ({ category, count }))
      .sort((a, b) => b.count - a.count);
  }

  // ==================== SIMPLE UTILITY METHODS (NO BUSINESS LOGIC) ====================

  /**
   * Parse event time to timestamp - simple conversion
   */
  protected parseEventTime(timeStr: string): number {
    try {
      if (!timeStr) return Math.floor(Date.now() / 1000);
      const date = new Date(timeStr);
      return isNaN(date.getTime()) ? Math.floor(Date.now() / 1000) : Math.floor(date.getTime() / 1000);
    } catch (error) {
      return Math.floor(Date.now() / 1000);
    }
  }

  /**
   * Check if severity is considered critical - simple check
   */
  protected isCriticalSeverity(severity: string): boolean {
    if (!severity) return false;
    const severityLower = severity.toLowerCase();
    return severityLower.includes('critical') || severityLower.includes('error');
  }

  /**
   * Check if event is recent (within last 24 hours) - simple time check
   */
  protected isRecentEvent(event: any): boolean {
    try {
      const eventTime = event.time || event.timestamp;
      if (!eventTime) return false;
      const eventTimestamp = new Date(eventTime).getTime();
      const oneDayAgo = Date.now() - (24 * 60 * 60 * 1000);
      return eventTimestamp > oneDayAgo;
    } catch (error) {
      return false;
    }
  }

  /**
   * Check if event is from today - simple date check
   */
  protected isEventFromToday(event: any): boolean {
    try {
      const eventTime = event.time || event.timestamp;
      if (!eventTime) return false;
      const eventDate = new Date(eventTime);
      const today = new Date();
      return eventDate.toDateString() === today.toDateString();
    } catch (error) {
      return false;
    }
  }

  /**
   * Check if event is from this week - simple week check
   */
  protected isEventFromThisWeek(event: any): boolean {
    try {
      const eventTime = event.time || event.timestamp;
      if (!eventTime) return false;
      const eventTimestamp = new Date(eventTime).getTime();
      const oneWeekAgo = Date.now() - (7 * 24 * 60 * 60 * 1000);
      return eventTimestamp >= oneWeekAgo;
    } catch (error) {
      return false;
    }
  }

  /**
   * Create error tab when events cannot be loaded
   */
  protected createErrorTab(errorMessage: string): Tab<Box> {
    const errorTable = new Table();

    errorTable
      .addHeader({ value: 'Property', property: 'property', trim: true })
      .addHeader({ value: 'Value', property: 'value', trim: false });

    errorTable.addRow([
      { order: 0, value: 'Message' },
      { order: 1, value: errorMessage }
    ]);

    const content: Box[] = [
      {
        type: BOX_TYPE.TextBox,
        text: 'Information',
        styleClass: TEXT_STYLE_CLASS.h3
      } as TextBox,
      errorTable.generateBox()
    ];

    return {
      title: 'Events - Summary',
      content: content
    };
  }
}