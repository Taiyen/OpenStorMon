import { ALERT_LEVEL, AlertType, getAlertLevelIndex } from '@const/alerting.constants';
import { ClassKey } from '@const/class.constants';
import { HwTypeKey } from '@const/hwTypeKey.constants';
import { AlertLevel } from '@dto/alerting.dto';
import { InitialZoom, SingleTimeRangeGraphBox, StateTimelineBox, StateTimelineData, StateTimelineItem, StateTimelineMetadata, StateTimelineStateConfig, TableContentRequest } from '@dto/pageResponse.dto';
import { getDataSource } from '@xormon/config/dataSource';
import { Alerting } from '@entity/alerting.entity';
import { AlertingGroup } from '@entity/alertingGroup.entity';
import { AlertingHistory } from '@entity/alertingHistory.entity';
import { ObjectItem } from '@entity/objectItem.entity';
import { Between, In } from 'typeorm';
import { DEFAULT_TIMELINE_RANGE_HOURS } from './GanttTableBase';
import { GraphBuilder } from './GraphBuilder';
import { CustomGroupWrapper } from '../../custom_group/CustomGroupWrapper';
import { ItemGroupWrapper } from '../../custom_group/ItemGroupWrapper';
import { Settings } from '../../configuration/Settings';
import { pingMetric } from '@common/elements/alert.elements';
import { Color } from '@const/color.constants';

const OK_STATE = 'ok';
const OK_STATE_METRICS = 'ok_metrics';
const TRIGGERED_STATE = 'triggered';
const OK_COLOR = Color.alerting.ok;
const TRIGGERED_COLOR = Color.alerting.triggered;

const LEVEL_LABELS: Record<AlertLevel, string> = {
  undefined: 'Undefined',
  info: 'Info',
  warning: 'Warning',
  minor: 'Minor',
  major: 'Major',
  critical: 'Critical',
};

const LEVEL_COLORS: Record<AlertLevel, string> = {
  undefined: Color.alerting.severity.undefined,
  info: Color.alerting.severity.info,
  minor: Color.alerting.severity.minor,
  warning: Color.alerting.severity.warning,
  major: Color.alerting.severity.major,
  critical: Color.alerting.severity.critical,
};

const DEFAULT_PEAK_MINUTES = 30;

// Tolerance for merging adjacent windows: if two windows are within this many milliseconds of each other, they will be merged into one.
const ADJACENCY_TOLERANCE_MS = 60 * 1000;

interface Episode {
  start: number;
  end: number;
  level?: AlertLevel;
}

async function getDefaultPeakMinutes(): Promise<number> {
  const settings = await Settings.get({ keys: ['ALERTING_PEAK_TIME'] });
  const minutes = +settings.ALERTING_PEAK_TIME;
  return minutes > 0 ? minutes : DEFAULT_PEAK_MINUTES;
}

function durationMsForPeak(peak: number | null | undefined, defaultPeakMinutes: number): number {
  const minutes = peak ? +peak : defaultPeakMinutes;
  return minutes * 60 * 1000;
}

function mergeWindows(windows: Episode[], windowStartMs: number, windowEndMs: number): Episode[] {
  if (windows.length === 0) {
    return [];
  }
  const now = Date.now();
  const sorted = [...windows].sort((a, b) => a.start - b.start);

  const merged: Episode[] = [];
  let current: Episode = { ...sorted[0] };

  for (let i = 1; i < sorted.length; i++) {
    const w = sorted[i];
    if (w.start <= current.end + ADJACENCY_TOLERANCE_MS) {
      current.end = Math.max(current.end, w.end);
      if (w.level !== undefined && (current.level === undefined || getAlertLevelIndex(w.level) > getAlertLevelIndex(current.level))) {
        current.level = w.level;
      }
    } else {
      merged.push(current);
      current = { ...w };
    }
  }
  merged.push(current);

  return merged
    .map(ep => ({ start: Math.max(ep.start, windowStartMs), end: Math.min(ep.end, windowEndMs, now), level: ep.level }))
    .filter(ep => ep.end > ep.start);
}

function mergeWithLevelSplit(windows: Episode[], windowStartMs: number, windowEndMs: number): Episode[] {
  if (windows.length === 0) {
    return [];
  }

  const byLevel = new Map<AlertLevel | undefined, Episode[]>();
  for (const w of windows) {
    if (!byLevel.has(w.level)) {
      byLevel.set(w.level, []);
    }
    byLevel.get(w.level)!.push(w);
  }

  const perLevelEpisodes: Episode[] = [];
  for (const levelWindows of byLevel.values()) {
    perLevelEpisodes.push(...mergeWindows(levelWindows, windowStartMs, windowEndMs));
  }

  return partitionByMaxLevel(perLevelEpisodes);
}

function partitionByMaxLevel(intervals: Episode[]): Episode[] {
  if (intervals.length === 0) {
    return [];
  }

  const points = [...new Set(intervals.flatMap(iv => [iv.start, iv.end]))].sort((a, b) => a - b);

  const segments: Episode[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const segStart = points[i];
    const segEnd = points[i + 1];
    if (segEnd <= segStart) {
      continue;
    }

    let maxLevel: AlertLevel | undefined;
    for (const iv of intervals) {
      if (iv.start <= segStart && iv.end >= segEnd && iv.level !== undefined) {
        if (maxLevel === undefined || getAlertLevelIndex(iv.level) > getAlertLevelIndex(maxLevel)) {
          maxLevel = iv.level;
        }
      }
    }
    if (maxLevel === undefined) {
      continue; // no alert active in this sub-range
    }

    const last = segments[segments.length - 1];
    if (last && last.level === maxLevel && last.end === segStart) {
      last.end = segEnd; // extend rather than fragment when the level didn't actually change
    } else {
      segments.push({ start: segStart, end: segEnd, level: maxLevel });
    }
  }

  return segments;
}

function episodesToItems(
  rowKey: string,
  episodes: Episode[],
  windowStartMs: number,
  windowEndMs: number,
  stateForEpisode: (ep: Episode) => string,
): StateTimelineItem<string>[] {
  const items: StateTimelineItem<string>[] = [];
  let cursor = windowStartMs;
  for (const ep of episodes) {
    if (ep.start > cursor) {
      items.push({ id: `${rowKey}_${cursor}_${OK_STATE}`, start: cursor, end: ep.start, state: OK_STATE });
    }
    const state = stateForEpisode(ep);
    items.push({ id: `${rowKey}_${ep.start}_${state}`, start: ep.start, end: ep.end, state });
    cursor = Math.max(cursor, ep.end);
  }
  if (cursor < windowEndMs) {
    items.push({ id: `${rowKey}_${cursor}_${OK_STATE}`, start: cursor, end: windowEndMs, state: OK_STATE });
  }
  return items;
}

abstract class AlertingTimelineBuilderBase {
  protected alertingGroupId: string;
  protected startMs: number | null = null;
  protected endMs: number | null = null;
  protected apiUrl: string | null = null;
  protected label?: string;
  protected lazy: boolean = false;
  protected timezone: string = 'Etc/UTC';

  setAlertingGroupId(alertingGroupId: string): this {
    this.alertingGroupId = alertingGroupId;
    return this;
  }

  setStartEnd(startMs: number, endMs: number): this {
    this.startMs = startMs;
    this.endMs = endMs;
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

  setLazy(lazy: boolean): this {
    this.lazy = lazy;
    return this;
  }

  setTimezone(timezone: string): this {
    this.timezone = timezone;
    return this;
  }

  protected resolveTimeRange(): { startMs: number; endMs: number; } {
    if (this.startMs !== null && this.endMs !== null) {
      return { startMs: this.startMs, endMs: this.endMs };
    }
    const now = new Date();
    return { startMs: now.getTime() - DEFAULT_TIMELINE_RANGE_HOURS * 3600 * 1000, endMs: now.getTime() };
  }

  protected buildBox(data: StateTimelineData<string>, metadata: StateTimelineMetadata<string>, startMs: number, endMs: number, requestBody: Record<string, any>): StateTimelineBox<string> {
    const box = new StateTimelineBox<string>();
    box.label = this.label;
    box.data = data;
    box.metadata = metadata;
    box.range = { start: startMs, end: endMs };
    box.options = { maxHeight: 300, showCursor: false, initialZoom: InitialZoom.LastTwoDays };
    if (this.apiUrl) {
      box.contentRequest = this.buildContentRequest(requestBody);
    }
    return box;
  }

  protected buildContentRequest(body: Record<string, any>): TableContentRequest {
    return {
      url: this.apiUrl,
      body: {
        start: 0,
        end: 0,
        timezone: this.timezone,
        ...body,
      },
    };
  }

  abstract build(): Promise<StateTimelineBox<string>>;
}

export class AlertingGroupAndMetricsTimelineBuilder extends AlertingTimelineBuilderBase {
  private buildStateConfig(): StateTimelineStateConfig<string> {
    const states = [OK_STATE, TRIGGERED_STATE, ...Object.values(ALERT_LEVEL)];
    const info: Record<string, any> = {
      [OK_STATE]: { color: OK_COLOR, label: 'OK', text: 'Not triggered', tooltip: 'OK' },
      [OK_STATE_METRICS]: { color: OK_COLOR, label: 'OK', tooltip: 'OK' },
      [TRIGGERED_STATE]: { color: TRIGGERED_COLOR, label: 'Triggered', text: 'One or more alerts triggered', tooltip: 'Triggered #' },
    };
    for (const level of Object.values(ALERT_LEVEL)) {
      info[level] = {
        color: LEVEL_COLORS[level],
        label: LEVEL_LABELS[level],
        tooltip: `Triggered (${LEVEL_LABELS[level]}) #`,
      };
    }
    return {
      states,
      legend: { title: 'Alert Group Timeline', description: 'Group status and per-metric alert levels' },
      info,
      legendSections: [
        { title: 'Group status', states: [OK_STATE, TRIGGERED_STATE] },
        { title: 'Alert severity by metric', states: [OK_STATE_METRICS, ...Object.values(ALERT_LEVEL)] },
      ],
    };
  }

  private buildLazyShell(): StateTimelineBox<string> {
    return this.buildBox({}, { stateConfig: this.buildStateConfig(), itemLabels: {} }, 0, 0, { alertingGroupId: this.alertingGroupId });
  }

  async build(): Promise<StateTimelineBox<string>> {
    if (this.lazy) {
      return this.buildLazyShell();
    }
    const { startMs, endMs } = this.resolveTimeRange();

    const alertingGroup = await getDataSource().getRepository(AlertingGroup).findOneOrFail({ where: { alerting_group_id: this.alertingGroupId } });

    const currentAlerts = await getDataSource().getRepository(Alerting).find({ where: { alerting_group_id: this.alertingGroupId } });
    const defaultPeakMinutes = await getDefaultPeakMinutes();
    const defaultDurationMs = defaultPeakMinutes * 60 * 1000;
    const durationByMetricLevel = new Map<string, number>();
    for (const alert of currentAlerts) {
      durationByMetricLevel.set(`${alert.metric}::${alert.level}`, durationMsForPeak(alert.peak, defaultPeakMinutes));
    }
    const maxDurationMs = Math.max(defaultDurationMs, ...durationByMetricLevel.values());

    const repo = getDataSource().getRepository(AlertingHistory);
    const rows = await repo.find({
      where: {
        alerting_group_id: this.alertingGroupId,
        triggeredAt: Between(new Date(startMs - maxDurationMs), new Date(endMs)),
      },
      order: { triggeredAt: 'ASC' },
    });

    // Group row: any alert triggered, regardless of which metric/level.
    const groupWindows: Episode[] = rows.map(r => {
      const triggeredAtMs = r.triggeredAt.getTime();
      const durationMs = durationByMetricLevel.get(`${r.metric}::${r.level}`) ?? defaultDurationMs;
      return { start: triggeredAtMs - durationMs, end: triggeredAtMs };
    });
    const groupEpisodes = mergeWindows(groupWindows, startMs, endMs);
    const groupItems = episodesToItems('group', groupEpisodes, startMs, endMs, () => TRIGGERED_STATE);

    // Metric rows: one per metric, split by level where several alerts on it overlap.
    const byMetric = new Map<string, Episode[]>();
    for (const r of rows) {
      if (!byMetric.has(r.metric)) {
        byMetric.set(r.metric, []);
      }
      const triggeredAtMs = r.triggeredAt.getTime();
      const durationMs = durationByMetricLevel.get(`${r.metric}::${r.level}`) ?? defaultDurationMs;
      byMetric.get(r.metric)!.push({ start: triggeredAtMs - durationMs, end: triggeredAtMs, level: r.level as AlertLevel });
    }
    for (const alert of currentAlerts) {
      if (!byMetric.has(alert.metric)) {
        byMetric.set(alert.metric, []);
      }
    }

    const groupMetrics: Array<{ metric: string; label: string; }> = alertingGroup.custom_group_id
      ? await CustomGroupWrapper.getMetrics(alertingGroup.custom_group_id)
      : await ItemGroupWrapper.getMetrics(alertingGroup.item_group_id, 'alerting');
    const metricLabels = new Map([...groupMetrics, pingMetric].map(m => [m.metric, m.label]));

    // Insertion order is display order — "group" first, then metrics — so the group row
    // renders on top with the metric rows directly under it.
    const data: StateTimelineData<string> = { group: groupItems };
    const itemLabels: Record<string, string> = { group: alertingGroup.label ?? 'Group' };

    for (const [metric, windows] of [...byMetric.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      const episodes = mergeWithLevelSplit(windows, startMs, endMs);
      data[metric] = episodesToItems(metric, episodes, startMs, endMs, ep => ep.level ?? ALERT_LEVEL.undefined);
      itemLabels[metric] = metricLabels.get(metric) ?? metric;
    }

    const metadata: StateTimelineMetadata<string> = {
      stateConfig: this.buildStateConfig(),
      itemLabels,
      primaryRowIds: ['group'],
    };

    return this.buildBox(data, metadata, startMs, endMs, { alertingGroupId: this.alertingGroupId });
  }
}

export class AlertingItemTimelineBuilder extends AlertingTimelineBuilderBase {
  private metric: string;
  private level: AlertLevel | null = null;

  setMetric(metric: string): this {
    this.metric = metric;
    return this;
  }

  setLevel(level: AlertLevel): this {
    this.level = level;
    return this;
  }

  private buildStateConfig(): StateTimelineStateConfig<string> {
    const states = [OK_STATE, ...Object.values(ALERT_LEVEL)];
    const info: Record<string, any> = {
      [OK_STATE]: { color: OK_COLOR, label: 'OK', text: 'Not triggered', tooltip: 'OK' },
    };
    for (const level of Object.values(ALERT_LEVEL)) {
      info[level] = {
        color: LEVEL_COLORS[level],
        label: LEVEL_LABELS[level],
        text: `Triggered at ${LEVEL_LABELS[level]} level`,
        tooltip: `Triggered (${LEVEL_LABELS[level]}) #`,
      };
    }
    return {
      states,
      legend: { title: `Item Timeline${this.metric ? ` - ${this.metric}` : ''}`, description: 'When each item triggered this metric alert' },
      info,
    };
  }

  private buildLazyShell(): StateTimelineBox<string> {
    return this.buildBox({}, { stateConfig: this.buildStateConfig(), itemLabels: {} }, 0, 0, { alertingGroupId: this.alertingGroupId, metric: this.metric, level: this.level });
  }

  async build(): Promise<StateTimelineBox<string>> {
    if (this.lazy) {
      return this.buildLazyShell();
    }
    const { startMs, endMs } = this.resolveTimeRange();

    const defaultPeakMinutes = await getDefaultPeakMinutes();
    const currentAlert = await getDataSource().getRepository(Alerting).findOne({
      where: this.level
        ? { alerting_group_id: this.alertingGroupId, metric: this.metric, level: this.level }
        : { alerting_group_id: this.alertingGroupId, metric: this.metric },
    });
    const durationMs = durationMsForPeak(currentAlert?.peak, defaultPeakMinutes);

    const historyRepo = getDataSource().getRepository(AlertingHistory);
    const historyRows = await historyRepo.find({
      where: {
        alerting_group_id: this.alertingGroupId,
        metric: this.metric,
        ...(this.level ? { level: this.level } : {}),
        triggeredAt: Between(new Date(startMs - durationMs), new Date(endMs)),
      },
      relations: { _items: true },
      order: { triggeredAt: 'ASC' },
    });

    const byItem = new Map<string, Episode[]>();
    for (const h of historyRows) {
      const triggeredAtMs = h.triggeredAt.getTime();
      for (const historyItem of h._items ?? []) {
        if (!byItem.has(historyItem.item_id)) {
          byItem.set(historyItem.item_id, []);
        }
        byItem.get(historyItem.item_id)!.push({ start: triggeredAtMs - durationMs, end: triggeredAtMs, level: h.level as AlertLevel });
      }
    }

    const objectItems = await getDataSource().getRepository(ObjectItem).find({
      where: { item_id: In([...byItem.keys()]) },
      order: { label: 'ASC' },
    });
    const labelMap: Record<string, string> = {};
    for (const oi of objectItems) {
      labelMap[oi.item_id] = oi.label || oi.item_id;
    }

    const data: StateTimelineData<string> = {};
    const itemLabels: Record<string, string> = {};
    for (const itemId of [...byItem.keys()].sort((a, b) => (labelMap[a] || a).localeCompare(labelMap[b] || b))) {
      const windows = byItem.get(itemId)!;
      const episodes = mergeWindows(windows, startMs, endMs);
      if (episodes.length === 0) {
        continue; // never triggered within the window - fully OK, not worth a row
      }
      data[itemId] = episodesToItems(itemId, episodes, startMs, endMs, ep => ep.level ?? ALERT_LEVEL.undefined);
      itemLabels[itemId] = labelMap[itemId] || itemId;
    }

    const metadata: StateTimelineMetadata<string> = {
      stateConfig: this.buildStateConfig(),
      itemLabels,
    };

    return this.buildBox(data, metadata, startMs, endMs, { alertingGroupId: this.alertingGroupId, metric: this.metric, level: this.level });
  }
}

export async function buildAlertingItemGraphBox(alertingGroupId: string, itemId: string, metric: string, level: AlertLevel | null, startSec: number, endSec: number): Promise<SingleTimeRangeGraphBox> {
  const [alertingGroup, alert, item] = await Promise.all([
    getDataSource().getRepository(AlertingGroup).findOneOrFail({ where: { alerting_group_id: alertingGroupId } }),
    getDataSource().getRepository(Alerting).findOne({
      where: level
        ? { alerting_group_id: alertingGroupId, metric, level }
        : { alerting_group_id: alertingGroupId, metric },
    }),
    getDataSource().getRepository(ObjectItem).findOneOrFail({ where: { item_id: itemId }, relations: { hw_type_entity: true } }),
  ]);

  const box = new GraphBuilder(item.hw_type_entity.class as ClassKey, item.hw_type as HwTypeKey, item.subsystem)
    .addItems([itemId])
    .addMetric(metric)
    .setLabel(item.label)
    .generateTimeRangeGraph(startSec, endSec);

  // Only performance alerts trigger off a fixed limit — anomaly alerts trigger off a
  // statistical model with no single number to draw as a threshold line.
  if (alertingGroup.alertType === AlertType.PERFORMANCE && alert?.limit != null) {
    box.thresholds = [{
      value: alert.limit,
      label: 'Limit',
      color: Color.alerting.limit,
    }];
  }

  const startMs = startSec * 1000;
  const endMs = endSec * 1000;
  const defaultPeakMinutes = await getDefaultPeakMinutes();
  const durationMs = durationMsForPeak(alert?.peak, defaultPeakMinutes);

  const historyRows = await getDataSource().getRepository(AlertingHistory).find({
    where: {
      alerting_group_id: alertingGroupId,
      metric,
      ...(level ? { level } : {}),
      triggeredAt: Between(new Date(startMs - durationMs), new Date(endMs)),
    },
    relations: { _items: true },
    order: { triggeredAt: 'ASC' },
  });

  const windows: Episode[] = [];
  for (const h of historyRows) {
    if (!h._items?.some(i => i.item_id === itemId)) continue;
    const triggeredAtMs = h.triggeredAt.getTime();
    windows.push({ start: triggeredAtMs - durationMs, end: triggeredAtMs });
  }

  const episodes = mergeWindows(windows, startMs, endMs);
  if (episodes.length > 0) {
    box.triggerPeriods = episodes.map(ep => ({
      start: Math.floor(ep.start / 1000),
      end: Math.ceil(ep.end / 1000),
    }));
  }

  return box;
}

export class AlertingTimelineBoxFactory {
  static async createGroupAndMetricsTimeline(alertingGroupId: string, startMs?: number, endMs?: number, timezone?: string): Promise<StateTimelineBox<string>> {
    const builder = new AlertingGroupAndMetricsTimelineBuilder().setAlertingGroupId(alertingGroupId);
    if (startMs && endMs) {
      builder.setStartEnd(startMs, endMs);
    }
    if (timezone) {
      builder.setTimezone(timezone);
    }
    return builder.build();
  }

  static async createItemTimeline(alertingGroupId: string, metric: string, level?: AlertLevel, startMs?: number, endMs?: number, timezone?: string): Promise<StateTimelineBox<string>> {
    const builder = new AlertingItemTimelineBuilder().setAlertingGroupId(alertingGroupId).setMetric(metric);
    if (level) {
      builder.setLevel(level);
    }
    if (startMs && endMs) {
      builder.setStartEnd(startMs, endMs);
    }
    if (timezone) {
      builder.setTimezone(timezone);
    }
    return builder.build();
  }
}
