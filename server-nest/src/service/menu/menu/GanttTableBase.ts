import { InitialZoom, StartEnd, StateTimelineBox, StateTimelineData, StateTimelineItem, StateTimelineMetadata, StateTimelineStateConfig, TableContentRequest } from "@xormon/common/pageResponse.dto";
import { TableBase } from "./TableBase";

// Default fetch window for StateTimeline data — matches the frontend's
// InitialZoom.LastTwoDays so the initial 2-day view is fully populated.
export const DEFAULT_TIMELINE_RANGE_HOURS = 48;

/**
 * Abstract base class for Gantt tables with shared functionality
 */
export abstract class GanttTableBase<TState extends string | number> extends TableBase {
  protected startEnd: StartEnd;
  protected itemIds: string[] = [];
  protected itemLabel: string;
  protected intervalMinutes: number = 5;
  protected stretch: boolean = false;
  protected reload: number = 5;
  protected refId: string | null = null;
  protected timezone: string = 'Etc/UTC'; // User timezone for time formatting
  protected apiUrl: string | null = null; // API URL for contentRequest

  constructor(startEnd: StartEnd, itemLabel?: string, intervalMinutes: number = 5) {
    super();
    this.startEnd = startEnd;
    this.intervalMinutes = intervalMinutes;
    if (itemLabel) {
      this.itemLabel = itemLabel;
    }
  }

  addItemIds(itemIds: string[]) {
    this.itemIds = itemIds;
  }

  setStretch() {
    this.stretch = true;
  }

  setReload(reload: number) {
    this.reload = reload;
  }

  setTimezone(timezone: string) {
    this.timezone = timezone;
    return this;
  }

  setApiUrl(url: string) {
    this.apiUrl = url;
    return this;
  }

  protected generateRefId(): string {
    return `ref_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
  }

  /**
   * Generate time range for full day (00:00 - 23:59) in specified timezone
   * @param timezone - IANA timezone string (e.g., 'Europe/Prague', 'America/Chicago')
   * @returns StartEnd with UTC timestamps covering full day in specified timezone
   */
  static generateFullDayRange(timezone: string = 'Etc/UTC'): StartEnd {
    const now = new Date();

    // Get today's date in target timezone
    const formatter = new Intl.DateTimeFormat('en-CA', { timeZone: timezone });
    const dateStr = formatter.format(now);

    // Create start and end strings
    const startStr = `${dateStr}T00:00:00`;
    const endStr = `${dateStr}T23:59:59`;

    // Get timezone offset
    const testDate = new Date();
    const tzOffsetStr = testDate.toLocaleString('en-US', {
      timeZone: timezone,
      timeZoneName: 'longOffset'
    });

    const offsetMatch = tzOffsetStr.match(/GMT([+-]\d{2}):(\d{2})/);
    let offsetHours = 0;
    if (offsetMatch) {
      offsetHours = parseInt(offsetMatch[1]) + parseInt(offsetMatch[2]) / 60;
    }

    // Create dates and apply offset
    const startDate = new Date(startStr + 'Z');
    const endDate = new Date(endStr + 'Z');

    const startUTC = startDate.getTime() - (offsetHours * 60 * 60 * 1000);
    const endUTC = endDate.getTime() - (offsetHours * 60 * 60 * 1000);

    return {
      start: Math.floor(startUTC / 1000),
      end: Math.floor(endUTC / 1000)
    };
  }

  /**
   * Generate a rolling range covering the last N hours (now - hours -> now).
   * Used as the default fetch window so the "last 2 days" initial zoom has data.
   * @returns StartEnd in Unix seconds
   */
  static generateLastHoursRange(hours: number = DEFAULT_TIMELINE_RANGE_HOURS): StartEnd {
    const nowSec = Math.floor(Date.now() / 1000);
    return {
      start: nowSec - hours * 3600,
      end: nowSec
    };
  }

  // Abstract methods to be implemented by subclasses
  protected abstract loadData(itemIds: string[], startTime: number, endTime: number): Promise<any>;
  protected abstract normalizeNumberToState(stateNumber: number): string;
  protected abstract getStateColor(state: string): string;
  protected abstract getStateConfig(): StateTimelineStateConfig<TState>;
  protected abstract getItemLabels(): Promise<Record<string, string>>;

  // Optional methods
  protected getItemUrls?(): Promise<Record<string, string>>; // Get URLs for each item/row
  protected extractTooltipValue?(data: any): string | undefined; // Extract tooltip value from data (e.g., cartridge name, device name)

  /**
   * Generate StateTimeline box with data in timeline format
   */
  async genStateTimelineBox(): Promise<StateTimelineBox<TState>> {
    this.refId = this.generateRefId();

    // First load data to know which items actually have data after filtering
    const metricsData = await this.loadData(this.itemIds, this.startEnd.start, this.startEnd.end);

    // Get item IDs that actually have data
    const itemIdsWithData = Object.keys(metricsData);

    // Convert metrics data to StateTimeline format
    const timelineData: StateTimelineData<TState> = {};

    for (const [itemId, itemData] of Object.entries(metricsData)) {
      const timelineItems: StateTimelineItem<TState>[] = [];

      // Sort timestamps
      const timestamps = Object.keys(itemData as any).sort();

      if (timestamps.length === 0) {
        timelineData[itemId] = [];
        continue;
      }

      // Data is periodic (sampled every ~intervalMinutes). A spacing notably larger
      // than that means missing samples — a real gap that the span must NOT bridge,
      // otherwise the last state before the gap stretches across an empty period.
      const intervalMs = (this.intervalMinutes || 5) * 60 * 1000;
      const gapThresholdMs = intervalMs * 1.5;

      let currentSpan: StateTimelineItem<TState> | null = null;

      for (let i = 0; i < timestamps.length; i++) {
        const timestamp = timestamps[i];
        const data = itemData[timestamp];
        const state = this.extractState(data) as TState;
        const tooltipValue = this.extractTooltipValue?.(data);
        const time = new Date(timestamp).getTime();

        const nextTime = timestamps[i + 1] ? new Date(timestamps[i + 1]).getTime() : null;
        const gapAfter = nextTime === null || (nextTime - time) > gapThresholdMs;
        // Contiguous samples run up to the next sample; across a gap (or at the last
        // sample) the span covers only one sampling interval.
        const segmentEnd = gapAfter ? time + intervalMs : nextTime!;

        if (!currentSpan || currentSpan.state !== state || currentSpan.tooltipValue !== tooltipValue) {
          if (currentSpan) {
            timelineItems.push(currentSpan);
          }

          currentSpan = {
            id: `${itemId}_${time}_${state}`,
            start: time,
            end: segmentEnd,
            state: state,
            tooltipValue: tooltipValue
          };
        } else {
          currentSpan.end = segmentEnd;
        }

        // Close the span at a gap so the empty period stays empty.
        if (gapAfter) {
          timelineItems.push(currentSpan);
          currentSpan = null;
        }
      }

      // Safety: push any span left open (shouldn't happen — a gap closes the last one).
      if (currentSpan) {
        timelineItems.push(currentSpan);
      }

      timelineData[itemId] = timelineItems;
    }

    // Now load labels and URLs only for items that have data
    // Temporarily store original itemIds and replace with filtered ones
    const originalItemIds = this.itemIds;
    this.itemIds = itemIdsWithData;

    // console.log('[GanttTableBase] DEBUG - Loading metadata only for items with data:', {
    //   originalItemCount: originalItemIds.length,
    //   itemsWithDataCount: itemIdsWithData.length,
    //   filteredOutCount: originalItemIds.length - itemIdsWithData.length
    // });

    const items = await this.getItemLabels();
    const itemUrls = this.getItemUrls ? await this.getItemUrls() : undefined;

    // Restore original itemIds
    this.itemIds = originalItemIds;

    const metadata: StateTimelineMetadata<TState> = {
      stateConfig: this.getStateConfig(),
      itemLabels: items,
      itemUrls: itemUrls,
      deviceType: this.getDeviceType?.()
    };

    const box = new StateTimelineBox<TState>();
    box.label = this.label;
    box.data = timelineData;
    box.metadata = metadata;
    box.range = {
      start: this.startEnd.start * 1000,
      end: this.startEnd.end * 1000
    };
    box.options = {
      maxHeight: 300,
      showCursor: false,
      initialZoom: InitialZoom.LastTwoDays
    };
    box.help = this.generateHelpWithLegend?.();

    // Generate contentRequest if apiUrl is set
    if (this.apiUrl) {
      box.contentRequest = {
        url: this.apiUrl,
        body: {
          start: this.startEnd.start,
          end: this.startEnd.end,
          timezone: this.timezone // Include timezone for frontend refresh requests
        }
      };
    }

    return box;
  }

  // Optional method for device type (used by drive gantt)
  protected getDeviceType?(): string;

  // Optional method for help/legend generation
  protected generateHelpWithLegend?(): any;

  // Helper to extract state from data object (override if needed)
  protected extractState(data: any): TState {
    // Default: look for common metric names
    return (data['drive_operation'] ?? data['job_status'] ?? 0) as TState;
  }
}
