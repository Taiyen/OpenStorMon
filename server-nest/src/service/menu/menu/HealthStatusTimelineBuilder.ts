import { COLORS } from "@const/healthStatus.constants";
import { InitialZoom, StateTimelineBox, StateTimelineData, StateTimelineItem, StateTimelineMetadata, StateTimelineStateConfig, Tab } from "@dto/pageResponse.dto";
import { DEFAULT_TIMELINE_RANGE_HOURS } from "./GanttTableBase";
import { getDataSource } from "@xormon/config/dataSource";
import { HealthStatusHistory } from "@entity/healthStatusHistory.entity";
import { ObjectItem } from "@entity/objectItem.entity";
import { HealthStatus, Status, StatusType } from "@entity/healthStatus.entity";
import { Any, In, IsNull, LessThanOrEqual, MoreThanOrEqual } from "typeorm";
import { URL } from "./URL";
import { Color } from '@const/color.constants';

const STATUS_LABELS: Record<Status, string> = {
  [Status.OK]: 'OK',
  [Status.WARNING]: 'Warning',
  [Status.ERROR]: 'Critical',
  [Status.UNKNOWN]: 'Unknown',
  [Status.IGNORED]: 'Ignored',
  [Status.TEST]: 'Test',
};

const STATUS_TEXTS: Record<Status, string> = {
  [Status.OK]: 'Healthy - all checks passing',
  [Status.WARNING]: 'Warning - potential issues detected',
  [Status.ERROR]: 'Critical - issues detected',
  [Status.UNKNOWN]: 'Unknown - status cannot be determined',
  [Status.IGNORED]: 'Ignored - monitoring suppressed',
  [Status.TEST]: 'Test mode active',
};

const TYPE_LEGEND_TITLES: Record<StatusType, string> = {
  [StatusType.HEALTH]: 'Health Status History',
  [StatusType.DATA]: 'Data Status History',
  [StatusType.CONNECTION]: 'Connection Status History',
  [StatusType.PING]: 'Ping Status History',
};

const DEFAULT_COLORS: Record<Status, string> = {
  [Status.OK]: Color.palette.greenDark,
  [Status.WARNING]: COLORS[Status.WARNING],
  [Status.ERROR]: COLORS[Status.ERROR],
  [Status.UNKNOWN]: COLORS[Status.UNKNOWN],
  [Status.IGNORED]: COLORS[Status.IGNORED],
  [Status.TEST]: COLORS[Status.TEST],
};

export class HealthStatusTimelineBuilder {
  private itemIds: string[] = [];
  private types: StatusType[] = [StatusType.HEALTH];
  private startMs: number | null = null;
  private endMs: number | null = null;
  private apiUrl: string | null = null;
  private timezone: string = 'Etc/UTC';
  private label?: string;
  private fillEmptySpans: boolean = false;
  private fillEmptyStatus: Status = Status.UNKNOWN;
  private fillEmptyStatusText: string = '';
  private noURL: boolean = false;
  private includeParentInName: string = '';
  private includeSubsystemInName: boolean = false;
  private lazy: boolean = true;

  setItemIds(itemIds: string[]): this {
    this.itemIds = itemIds;
    return this;
  }

  setTypes(types: StatusType[]): this {
    this.types = types;
    return this;
  }

  setStartEnd(startMs: number, endMs: number): this {
    this.startMs = startMs;
    this.endMs = endMs;
    return this;
  }

  setTimezone(timezone: string): this {
    this.timezone = timezone;
    return this;
  }

  setApiUrl(url: string): this {
    this.apiUrl = url;
    return this;
  }

  setLabel(label: string): this {
    this.label = label;
    return this;
  }

  setNoURL(noURL: boolean): this {
    this.noURL = noURL;
    return this;
  }

  setIncludeParentInName(includeSubsysName: string): this {
    this.includeParentInName = includeSubsysName;
    return this;
  }

  setIncludeSubsystemInName(include: boolean): this {
    this.includeSubsystemInName = include;
    return this;
  }

  setLazy(lazy: boolean): this {
    this.lazy = lazy;
    return this;
  }

  setFillEmptySpans(fill: boolean, status?: Status, fillEmptyStatusText?: string): this {
    this.fillEmptySpans = fill;
    this.fillEmptyStatus = status ?? Status.UNKNOWN;
    this.fillEmptyStatusText = fillEmptyStatusText ?? '';
    return this;
  }

  private resolveTimeRange(): { startMs: number; endMs: number; } {
    if (this.startMs !== null && this.endMs !== null) {
      return { startMs: this.startMs, endMs: this.endMs };
    }
    // Default to the last 2 days (rolling) so the initial 2-day zoom is populated.
    const now = new Date();
    return { startMs: now.getTime() - DEFAULT_TIMELINE_RANGE_HOURS * 3600 * 1000, endMs: now.getTime() };
  }

  // private startOfDayInTimezone(when: Date, timezone: string): number {
  //   // Wall-clock date in the target timezone
  //   const parts = new Intl.DateTimeFormat('en-CA', {
  //     timeZone: timezone,
  //     year: 'numeric', month: '2-digit', day: '2-digit',
  //   }).formatToParts(when);
  //   const part = (t: string) => parseInt(parts.find(p => p.type === t)!.value, 10);
  //   const y = part('year'), m = part('month'), d = part('day');

  //   // Use the offset trick: treat y-m-d 00:00 as UTC, then measure how that ms
  //   // displays in the target timezone, and subtract the offset back out.
  //   const naiveUtc = Date.UTC(y, m - 1, d, 0, 0, 0, 0);
  //   const tzParts = new Intl.DateTimeFormat('en-US', {
  //     timeZone: timezone,
  //     year: 'numeric', month: '2-digit', day: '2-digit',
  //     hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
  //   }).formatToParts(new Date(naiveUtc));
  //   const tzPart = (t: string) => parseInt(tzParts.find(p => p.type === t)!.value, 10);
  //   let tzH = tzPart('hour');
  //   if (tzH === 24) tzH = 0;
  //   const naiveTzAsUtc = Date.UTC(tzPart('year'), tzPart('month') - 1, tzPart('day'), tzH, tzPart('minute'), tzPart('second'), 0);
  //   const offsetMs = naiveTzAsUtc - naiveUtc;
  //   return naiveUtc - offsetMs;
  // }

  private buildStateConfig(): StateTimelineStateConfig<string> {
    const states = Object.values(Status) as string[];
    const info: Record<string, { color: string; label: string; text: string; tooltip: string; }> = {};

    for (const status of Object.values(Status)) {
      info[status] = {
        color: DEFAULT_COLORS[status] ?? Color.health.ignored,
        label: STATUS_LABELS[status],
        text: STATUS_TEXTS[status],
        tooltip: `Status is ${STATUS_LABELS[status]}. #`,
      };
    }

    const legendTitle = this.types.length === 1
      ? (TYPE_LEGEND_TITLES[this.types[0]] ?? 'Health Status History')
      : 'Status History';

    return {
      states,
      legend: {
        title: legendTitle,
        description: 'Historical health status over time',
      },
      info: info as Record<string, any>,
    };
  }

  private fillEmptyRowSpans(timelineData: StateTimelineData<string>, startMs: number, endMs: number): void {
    if (!this.fillEmptySpans) {
      return;
    }
    const now = new Date().getTime();
    for (const rowKey in timelineData) {
      const items = timelineData[rowKey];
      if (items.length === 0) {
        timelineData[rowKey].push({
          id: `${rowKey}_${startMs}_UNKNOWN`,
          start: startMs,
          end: Math.min(endMs, now),
          state: this.fillEmptyStatus,
          tooltipValue: this.fillEmptyStatusText,
        });
      } else {
        items.sort((a, b) => a.start - b.start);
        let lastEnd = startMs;
        for (const item of items) {
          if (item.start > lastEnd) {
            items.push({
              id: `${rowKey}_${lastEnd}_UNKNOWN`,
              start: lastEnd,
              end: item.start,
              state: this.fillEmptyStatus,
              tooltipValue: this.fillEmptyStatusText,
            });
          }
          lastEnd = Math.max(lastEnd, item.end);
        }
        if (lastEnd < endMs) {
          items.push({
            id: `${rowKey}_${lastEnd}_UNKNOWN`,
            start: lastEnd,
            end: Math.min(endMs, now),
            state: this.fillEmptyStatus,
            tooltipValue: this.fillEmptyStatusText,
          });
        }
      }
    }
  }

  private applyUnknownMask(
    timelineData: StateTimelineData<string>,
    spansByRowKey: Map<string, Array<{ start: number; end: number; }>>,
    tooltipValue: string,
  ): void {
    if (spansByRowKey.size === 0) return;

    for (const [rowKey, maskSpans] of spansByRowKey) {
      const dataItems = timelineData[rowKey];
      if (!dataItems) continue;

      const result: StateTimelineItem<string>[] = [];

      for (const dataItem of dataItems) {
        let segments: Array<{ start: number; end: number; state: string; tooltipValue?: string; }> = [
          { start: dataItem.start, end: dataItem.end, state: dataItem.state, tooltipValue: dataItem.tooltipValue },
        ];

        for (const maskSpan of maskSpans) {
          const next: typeof segments = [];
          for (const seg of segments) {
            const overlapStart = Math.max(seg.start, maskSpan.start);
            const overlapEnd = Math.min(seg.end, maskSpan.end);

            if (overlapEnd <= overlapStart) {
              next.push(seg); // no overlap
              continue;
            }

            // portion before overlap — keep original state
            if (seg.start < overlapStart) {
              next.push({ start: seg.start, end: overlapStart, state: seg.state, tooltipValue: seg.tooltipValue });
            }
            // overlapping portion → UNKNOWN
            next.push({ start: overlapStart, end: maskSpan.end, state: Status.UNKNOWN, tooltipValue });
            // portion after overlap — keep original state
            if (seg.end > overlapEnd) {
              next.push({ start: maskSpan.end, end: seg.end, state: seg.state, tooltipValue: seg.tooltipValue });
            }
          }
          segments = next;
        }

        for (const seg of segments) {
          result.push({
            id: `${rowKey}_${seg.start}_${seg.state}`,
            start: seg.start,
            end: seg.end,
            state: seg.state,
            tooltipValue: seg.tooltipValue,
          });
        }
      }
      //fill any portion of a mask span not covered by any existing data item
      result.sort((a, b) => a.start - b.start);
      const gapFills: StateTimelineItem<string>[] = [];
      for (const maskSpan of maskSpans) {
        let cursor = maskSpan.start;
        for (const item of result) {
          if (item.end <= maskSpan.start || item.start >= maskSpan.end) continue;
          if (item.start > cursor) {
            gapFills.push({
              id: `${rowKey}_${cursor}_gap_${Status.UNKNOWN}`,
              start: cursor,
              end: item.start,
              state: Status.UNKNOWN,
              tooltipValue,
            });
          }
          cursor = Math.max(cursor, item.end);
        }
        if (cursor < maskSpan.end) {
          gapFills.push({
            id: `${rowKey}_${cursor}_gap_${Status.UNKNOWN}`,
            start: cursor,
            end: maskSpan.end,
            state: Status.UNKNOWN,
            tooltipValue,
          });
        }
      }

      timelineData[rowKey] = [...result, ...gapFills];
    }
  }

  private buildConnectionErrorSpans(
    connectionErrorRecords: HealthStatusHistory[],
    startMs: number,
    endMs: number,
    isSingleType: boolean,
    typesToMask: StatusType[],
  ): Map<string, Array<{ start: number; end: number; }>> {
    const now = Date.now();
    const spansByRowKey = new Map<string, Array<{ start: number; end: number; }>>();
    for (const rec of connectionErrorRecords) {
      const spanStart = Math.max(rec.createdAt!.getTime(), startMs);
      const spanEnd = rec.endedAt
        ? Math.min(rec.endedAt.getTime(), endMs)
        : Math.min(now, endMs);
      if (spanEnd <= spanStart) continue;
      for (const targetType of typesToMask) {
        const rowKey = isSingleType ? rec.item_id : `${rec.item_id}::${targetType}`;
        if (!spansByRowKey.has(rowKey)) spansByRowKey.set(rowKey, []);
        spansByRowKey.get(rowKey)!.push({ start: spanStart, end: spanEnd });
      }
    }
    return spansByRowKey;
  }

  private buildDisabledDeviceSpans(
    timelineData: StateTimelineData<string>,
    disabledItemIds: Set<string>,
    startMs: number,
    endMs: number,
    isSingleType: boolean,
  ): Map<string, Array<{ start: number; end: number; }>> {
    const spansByRowKey = new Map<string, Array<{ start: number; end: number; }>>();
    if (disabledItemIds.size === 0) return spansByRowKey;
    const cutoffMaxEnd = Math.min(endMs, Date.now());

    for (const itemId of disabledItemIds) {
      for (const type of this.types) {
        const rowKey = isSingleType ? itemId : `${itemId}::${type}`;
        const items = timelineData[rowKey];
        if (!items) continue;

        // Cutoff = end of the most recent non-OK record. Everything after that is "disabled".
        let cutoff = startMs;
        for (const item of items) {
          if (item.state !== Status.OK && item.end > cutoff) {
            cutoff = item.end;
          }
        }
        cutoff = Math.min(cutoff, cutoffMaxEnd);
        if (cutoff < cutoffMaxEnd) {
          spansByRowKey.set(rowKey, [{ start: cutoff, end: cutoffMaxEnd }]);
        }
      }
    }
    return spansByRowKey;
  }

  private buildLazyShell(): StateTimelineBox<string> {
    const box = new StateTimelineBox<string>();
    box.label = this.label;
    box.data = {};
    box.metadata = {
      stateConfig: this.buildStateConfig(),
      itemLabels: {},
      itemUrls: {},
    };
    box.options = { maxHeight: 300, showCursor: false, initialZoom: InitialZoom.LastTwoDays };
    if (this.apiUrl) {
      // start/end are 0 placeholders — the frontend must populate them from its
      // local time before firing the request (this is the whole point of lazy mode).
      box.contentRequest = {
        url: this.apiUrl,
        body: {
          start: 0,
          end: 0,
          timezone: this.timezone,
          itemIds: this.itemIds,
          types: this.types,
          includeParentInName: this.includeParentInName,
          includeSubsystemInName: this.includeSubsystemInName,
          noURL: this.noURL,
        },
      };
    }
    return box;
  }

  async build(): Promise<StateTimelineBox<string>> {
    if (this.lazy) {
      return this.buildLazyShell();
    }
    const { startMs, endMs } = this.resolveTimeRange();
    const now = new Date();
    const startDate = new Date(startMs);
    const endDate = new Date(endMs);

    const isSingleType = this.types.length === 1;

    //overlap condition: createdAt <= endDate AND (endedAt >= startDate OR endedAt IS NULL)
    const repo = getDataSource().getRepository(HealthStatusHistory);
    const hsRepo = getDataSource().getRepository(HealthStatus);
    const records = await repo.find({
      where: [
        {
          item_id: In(this.itemIds),
          type: In(this.types),
          createdAt: LessThanOrEqual(endDate),
          endedAt: MoreThanOrEqual(startDate),
          silent: false,
        },
        {
          item_id: In(this.itemIds),
          type: In(this.types),
          createdAt: LessThanOrEqual(endDate),
          endedAt: IsNull(),
          silent: false,
        },
      ],
      order: { item_id: 'ASC', type: 'ASC', createdAt: 'ASC' },
    });

    // Fetch CONNECTION=ERROR records for masking HEALTH spans.
    // Done separately so it works even when CONNECTION is not in this.types.
    const typesToMask = this.types.filter(t => t === StatusType.HEALTH);
    let connectionErrorRecords: HealthStatusHistory[] = [];
    if (typesToMask.length > 0) {
      const alreadyFetched = this.types.includes(StatusType.CONNECTION);
      if (alreadyFetched) {
        connectionErrorRecords = records.filter(
          r => r.type === StatusType.CONNECTION && r.status === Status.ERROR,
        );
      } else {
        connectionErrorRecords = await repo.find({
          where: [
            {
              item_id: In(this.itemIds),
              type: StatusType.CONNECTION,
              status: Status.ERROR,
              createdAt: LessThanOrEqual(endDate),
              endedAt: MoreThanOrEqual(startDate),
            },
            {
              item_id: In(this.itemIds),
              type: StatusType.CONNECTION,
              status: Status.ERROR,
              createdAt: LessThanOrEqual(endDate),
              endedAt: IsNull(),
            },
          ],
          order: { item_id: 'ASC', createdAt: 'ASC' },
        });
      }
    }

    const uniqueHealthStatuses = await hsRepo.find({
      where: {
        item_id: Any(this.itemIds),
        type: Any(this.types),
      },
      order: { item_id: 'ASC', type: 'ASC', createdAt: 'DESC' },
    });

    // Map item_id → { item_id, type } for label building
    const rowMeta: Map<string, { itemId: string; type: StatusType; }> = new Map();
    const timelineData: StateTimelineData<string> = {};
    const allRowKeys = new Set<string>();

    // Load item labels
    const itemRepo = getDataSource().getRepository(ObjectItem);
    let objectItems = await itemRepo.find({
      where: { item_id: In(this.itemIds) },
      relations: {
        hw_type_entity: true,
        hostcfg_relations: {
          _hostcfg: true,
        },
        parents: this.includeParentInName ? { _parent: true } : false,
      },
      order: { label: 'ASC' },
    });

    //filter items that have hs ignore in hostcfg (disabled items stay visible but get masked as UNKNOWN)
    objectItems = objectItems.filter(oi => {
      const hostcfg = oi.hostcfg_relations?.[0]?._hostcfg;
      return !hostcfg || !hostcfg.ignore_health_status;
    });
    const allowedItemIds = new Set(objectItems.map(oi => oi.item_id));
    const disabledItemIds = new Set(
      objectItems
        .filter(oi => oi.hostcfg_relations?.[0]?._hostcfg?.disabled)
        .map(oi => oi.item_id),
    );

    if (this.includeParentInName) {
      for (const oi of objectItems) {
        const parent = oi.parents.find(p => p?._parent?.subsystem === this.includeParentInName)?._parent;
        if (parent) {
          oi.label = `${parent.label} - ${oi.label}`;
        }
      }
    }

    if (this.includeSubsystemInName) {
      for (const oi of objectItems) {
        oi.label = `${oi.label} (${oi.subsystem})`;
      }
    }
    const itemIDLabelSortMap: Record<string, string> = {};
    for (const oi of objectItems) {
      itemIDLabelSortMap[oi.item_id] = oi.label || oi.item_id;
    }

    for (const itemId of this.itemIds.filter(id => allowedItemIds.has(id)).sort((a, b) => {
      const labelA = itemIDLabelSortMap[a] || a;
      const labelB = itemIDLabelSortMap[b] || b;
      return labelA.localeCompare(labelB);
    })) {
      for (const type of this.types) {
        const rowKey = isSingleType ? itemId : `${itemId}::${type}`;
        allRowKeys.add(rowKey);
        if (!rowMeta.has(rowKey)) {
          rowMeta.set(rowKey, { itemId, type });
          timelineData[rowKey] = [];
        }
      }
    }

    for (const hs of uniqueHealthStatuses) {
      const rowKey = isSingleType ? hs.item_id : `${hs.item_id}::${hs.type}`;
      allRowKeys.delete(rowKey);
    }
    for (const rowKey of allRowKeys) {
      delete timelineData[rowKey];
      rowMeta.delete(rowKey);
    }

    for (const record of records.sort((a, b) => {
      const labelA = itemIDLabelSortMap[a.item_id] || a.item_id;
      const labelB = itemIDLabelSortMap[b.item_id] || b.item_id;
      if (labelA === labelB) {
        return a.type.localeCompare(b.type);
      }
      return labelA.localeCompare(labelB);
    })) {
      const rowKey = isSingleType
        ? record.item_id
        : `${record.item_id}::${record.type}`;

      // Clamp span to the requested window
      const spanStart = Math.max(record.createdAt!.getTime(), startMs);
      const spanEnd = record.endedAt
        ? Math.min(record.endedAt.getTime(), endMs)
        : Math.min(now.getTime(), endMs);

      if (spanEnd <= spanStart) {
        continue;
      }

      const item: StateTimelineItem<string> = {
        id: `${rowKey}_${spanStart}_${record.status}`,
        start: spanStart,
        end: spanEnd,
        state: record.status,
        tooltipValue: record.reason || undefined,
      };

      if (!timelineData[rowKey]) {
        continue;
      }

      timelineData[rowKey].push(item);
    }
    const connErrSpans = this.buildConnectionErrorSpans(connectionErrorRecords, startMs, endMs, isSingleType, typesToMask);
    this.applyUnknownMask(timelineData, connErrSpans, 'Connection error – data status unknown');

    const disabledSpans = this.buildDisabledDeviceSpans(timelineData, disabledItemIds, startMs, endMs, isSingleType);
    this.applyUnknownMask(timelineData, disabledSpans, 'Device is disabled.');

    this.fillEmptyRowSpans(timelineData, startMs, endMs);

    const labelMap: Record<string, string> = {};
    objectItems.forEach(oi => {
      labelMap[oi.item_id] = oi.label || oi.item_id;
    });

    const urlMap: Record<string, string> = {};
    for (const item of objectItems) {
      urlMap[item.item_id] = this.noURL ? "" : URL.createHsLink(item.hw_type_entity.class, item.hw_type, item.label, item.item_id, { 'ALERTING_XORMON_URL': "/" });
    }

    // Build itemLabels keyed by row key
    const itemLabels: Record<string, string> = {};
    for (const [rowKey, { itemId, type }] of rowMeta) {
      const baseLabel = labelMap[itemId] || itemId;
      itemLabels[rowKey] = isSingleType ? baseLabel : `${baseLabel} (${type})`;
    }

    const metadata: StateTimelineMetadata<string> = {
      stateConfig: this.buildStateConfig(),
      itemLabels,
      itemUrls: urlMap,
    };

    const box = new StateTimelineBox<string>();
    box.label = this.label;
    box.data = timelineData;
    box.metadata = metadata;
    box.range = { start: startMs, end: endMs };
    box.options = { maxHeight: 300, showCursor: false, initialZoom: InitialZoom.LastTwoDays };

    if (this.apiUrl) {
      box.contentRequest = {
        url: this.apiUrl,
        body: {
          start: Math.floor(startMs / 1000),
          end: Math.floor(endMs / 1000),
          timezone: this.timezone,
          itemIds: this.itemIds,
          types: this.types,
          includeParentInName: this.includeParentInName,
          includeSubsystemInName: this.includeSubsystemInName,
          noURL: this.noURL,
        },
      };
    }

    return box;
  }
}


export class HealthStatusTimeLineTabFactory {
  static async createForItemIds(itemIds: string[], types: StatusType[], title: string = "Health Status Timeline", startMs?: number, endMs?: number, includeParentInName?: string, includeSubsystemInName?: boolean, noURL?: boolean, timezone?: string): Promise<Tab> {
    const builder = new HealthStatusTimelineBuilder()
      .setItemIds(itemIds)
      .setTypes(types)
      .setFillEmptySpans(true, Status.OK)
      .setApiUrl('/api/menu/v1/healthstatus/timeline');
    if (startMs && endMs) {
      builder.setStartEnd(startMs, endMs);
    }
    if (includeParentInName) {
      builder.setIncludeParentInName(includeParentInName);
    }
    if (includeSubsystemInName) {
      builder.setIncludeSubsystemInName(includeSubsystemInName);
    }
    if (noURL) {
      builder.setNoURL(noURL);
    }
    if (timezone) {
      builder.setTimezone(timezone);
    }
    return {
      title,
      content: [await builder.build()],
    };
  }
  static async createForItemId(itemId: string, types: StatusType[], title: string = "Health Status Timeline", startMs?: number, endMs?: number, includeParentInName?: string, includeSubsystemInName?: boolean, noURL?: boolean, timezone?: string): Promise<Tab> {
    return await this.createForItemIds([itemId], types, title, startMs, endMs, includeParentInName, includeSubsystemInName, noURL, timezone);
  }

  static async createForSingleType(itemIds: string[], type: StatusType, title: string = "Health Status Timeline", startMs?: number, endMs?: number, includeParentInName?: string, includeSubsystemInName?: boolean, noURL?: boolean, timezone?: string): Promise<Tab> {
    return await this.createForItemIds(itemIds, [type], title, startMs, endMs, includeParentInName, includeSubsystemInName, noURL, timezone);
  }
  static async createAllTypesForItemIds(itemIds: string[], title: string = "Health Status Timeline", startMs?: number, endMs?: number, includeParentInName?: string, includeSubsystemInName?: boolean, noURL?: boolean, timezone?: string): Promise<Tab> {
    const allTypes = [StatusType.HEALTH, StatusType.DATA, StatusType.CONNECTION];
    return await this.createForItemIds(itemIds, allTypes, title, startMs, endMs, includeParentInName, includeSubsystemInName, noURL, timezone);
  }

  static async createAllTypesForItemId(itemId: string, title: string = "Health Status Timeline", startMs?: number, endMs?: number, includeParentInName?: string, includeSubsystemInName?: boolean, noURL?: boolean, timezone?: string): Promise<Tab> {
    return await this.createAllTypesForItemIds([itemId], title, startMs, endMs, includeParentInName, includeSubsystemInName, noURL, timezone);
  }

  static async createAllTypesForItemIdsSeperateTabs(itemIds: string[], titlePrefix: string = "Health Status Timeline", includePing: boolean, startMs?: number, endMs?: number, includeParentInName?: string, includeSubsystemInName?: boolean, noURL?: boolean, timezone?: string): Promise<Tab[]> {
    const allTypes = [StatusType.HEALTH, StatusType.DATA, StatusType.CONNECTION];
    if (includePing) {
      allTypes.push(StatusType.PING);
    }
    const tabs: Tab[] = [];
    for (const type of allTypes) {
      const typeLabel = type.charAt(0).toUpperCase() + type.slice(1).toLowerCase();
      const tab = await this.createForSingleType(itemIds, type, `${typeLabel}`, startMs, endMs, includeParentInName, includeSubsystemInName, noURL, timezone);
      tab.tabId = `${type.toLowerCase()}-tab`;
      tabs.push(tab);
    }
    return tabs;
  }
  static async createAllTypesForItemIdsSeperateInSubTabs(itemIds: string[], titlePrefix: string = "Health Status Timeline", includePing: boolean = false, startMs?: number, endMs?: number, includeParentInName?: string, includeSubsystemInName?: boolean, noURL?: boolean, timezone?: string): Promise<Tab> {
    const mainTab: Tab = {
      title: titlePrefix,
      content: [],
      subTabs: [],
    };
    const subTabs = await this.createAllTypesForItemIdsSeperateTabs(itemIds, titlePrefix, includePing, startMs, endMs, includeParentInName, includeSubsystemInName, noURL, timezone);
    mainTab.subTabs.push(...subTabs);
    return mainTab;
  }

  static async createAllTypesForItemIdSeperateInSubTabs(itemId: string, titlePrefix: string = "Health Status Timeline", includePing: boolean = false, startMs?: number, endMs?: number, includeParentInName?: string, includeSubsystemInName?: boolean, noURL?: boolean, timezone?: string): Promise<Tab> {
    return await this.createAllTypesForItemIdsSeperateInSubTabs([itemId], titlePrefix, includePing, startMs, endMs, includeParentInName, includeSubsystemInName, noURL, timezone);
  }
}

export class HealthStatusTimelineBoxFactory {
  static async createForItemIds(itemIds: string[], types: StatusType[], title: string = "Health Status Timeline", startMs?: number, endMs?: number, includeParentInName?: string, includeSubsystemInName?: boolean, noURL?: boolean, timezone?: string): Promise<StateTimelineBox<string>> {
    const builder = new HealthStatusTimelineBuilder()
      .setItemIds(itemIds)
      .setTypes(types)
      .setFillEmptySpans(true, Status.OK)
      .setApiUrl('/api/menu/v1/healthstatus/timeline');
    if (startMs && endMs) {
      builder.setStartEnd(startMs, endMs);
    }
    if (includeParentInName) {
      builder.setIncludeParentInName(includeParentInName);
    }
    if (includeSubsystemInName) {
      builder.setIncludeSubsystemInName(includeSubsystemInName);
    }
    if (noURL) {
      builder.setNoURL(noURL);
    }
    if (timezone) {
      builder.setTimezone(timezone);
    }
    return await builder.build();
  }

  static async createForItemId(itemId: string, types: StatusType[], title: string = "Health Status Timeline", startMs?: number, endMs?: number, includeParentInName?: string, includeSubsystemInName?: boolean, noURL?: boolean, timezone?: string): Promise<StateTimelineBox<string>> {
    return await this.createForItemIds([itemId], types, title, startMs, endMs, includeParentInName, includeSubsystemInName, noURL, timezone);
  }

  static async createForSingleType(itemIds: string[], type: StatusType, title: string = "Health Status Timeline", startMs?: number, endMs?: number, includeParentInName?: string, includeSubsystemInName?: boolean, noURL?: boolean, timezone?: string): Promise<StateTimelineBox<string>> {
    return await this.createForItemIds(itemIds, [type], title, startMs, endMs, includeParentInName, includeSubsystemInName, noURL, timezone);
  }
  static async createAllTypesForItemIds(itemIds: string[], title: string = "Health Status Timeline", startMs?: number, endMs?: number, includeParentInName?: string, includeSubsystemInName?: boolean, noURL?: boolean, timezone?: string): Promise<StateTimelineBox<string>> {
    const allTypes = [StatusType.HEALTH, StatusType.DATA, StatusType.CONNECTION];
    return await this.createForItemIds(itemIds, allTypes, title, startMs, endMs, includeParentInName, includeSubsystemInName, noURL, timezone);
  }

  static async createAllTypesForItemId(itemId: string, title: string = "Health Status Timeline", startMs?: number, endMs?: number, includeParentInName?: string, includeSubsystemInName?: boolean, noURL?: boolean, timezone?: string): Promise<StateTimelineBox<string>> {
    return await this.createAllTypesForItemIds([itemId], title, startMs, endMs, includeParentInName, includeSubsystemInName, noURL, timezone);
  }

  static async createAllTypesDifferentBoxesForItemIds(itemIds: string[], titlePrefix: string = "Health Status Timeline", includePing: boolean, startMs?: number, endMs?: number, includeParentInName?: string, includeSubsystemInName?: boolean, noURL?: boolean, timezone?: string): Promise<StateTimelineBox<string>[]> {
    const allTypes = [StatusType.HEALTH, StatusType.DATA, StatusType.CONNECTION];
    if (includePing) {
      allTypes.push(StatusType.PING);
    }
    const boxes: StateTimelineBox<string>[] = [];
    for (const type of allTypes) {
      const typeLabel = type.charAt(0).toUpperCase() + type.slice(1).toLowerCase();
      const box = await this.createForItemIds(itemIds, [type], `${typeLabel}`, startMs, endMs, includeParentInName, includeSubsystemInName, noURL, timezone);
      box.label = `${titlePrefix} - ${typeLabel}`;
      boxes.push(box);
    }
    return boxes;
  }

  static async createAllTypesDifferentBoxesForItemId(itemId: string, titlePrefix: string = "Health Status Timeline", includePing: boolean = false, startMs?: number, endMs?: number, includeParentInName?: string, includeSubsystemInName?: boolean, noURL?: boolean, timezone?: string): Promise<StateTimelineBox<string>[]> {
    return await this.createAllTypesDifferentBoxesForItemIds([itemId], titlePrefix, includePing, startMs, endMs, includeParentInName, includeSubsystemInName, noURL, timezone);
  }
}