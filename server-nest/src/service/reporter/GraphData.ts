import { AnomalyResponse } from "@xormon/common/elements/alert.elements";
import { TimeseriesItem } from "@xormon/common/timeseriesResponse.dto";
import { getDataSource } from "@xormon/config/dataSource";
import { ObjectItem } from "@xormon/entity/objectItem.entity";
import { IMetric } from "@xormon/service/metrics/Classes";
import { RootParents } from "../metrics/Definitions";
import { createHash } from "@xormon/util/crypto";
import { In } from "typeorm";
import { IMetricItem } from "../metrics/MetricsWrapper";
import { PerformanceBuilder } from "../metrics/PerformanceBuilder";
import { TimeDataPoint, Vega } from "./Vega";


export type GraphInterval = 1 | 5 | 60 | 360 | 1440;

export interface GraphRequest {
  metrics: string[];
  itemIds: string[];
  /** Unix seconds. */
  start: number;
  /** Unix seconds. */
  end: number;
  timezone: string;
  stacked?: boolean;
  includeLegend?: boolean;
  alertLimit?: number;
  graphTitle?: string;
  width?: number;
  height?: number;
  format: 'svg' | 'png';
  overrideInterval?: GraphInterval;
  dataOverride?: IMetricItem;
}

export function makeGraphRequest(metrics: string[], itemIds: string[], startMs: number, endMs: number, timezone: string): GraphRequest {
  return {
    metrics,
    itemIds,
    start: Math.floor(startMs / 1000),
    end: Math.floor(endMs / 1000),
    timezone: timezone ?? "Etc/Utc",
    format: 'png',
  };
}

export function withImageProperties(request: GraphRequest, config: { format: string; width?: number; height?: number; pngWidth?: number; pngHeight?: number; }): GraphRequest {
  return {
    ...request,
    format: config.format as GraphRequest['format'],
    width: config.format === "png" ? config.pngWidth : config.width,
    height: config.format === "png" ? config.pngHeight : config.height,
  };
}


export function getRootParentLabel(rootParents: RootParents, itemId: string): string {
  return rootParents && rootParents[itemId]?.label ? rootParents[itemId].label : "";
}

export { RootParents };

export interface GraphSeries {
  objectItems: ObjectItem[];
  rawData: IMetricItem;
  interval: number;
}

async function fetchObjectItems(itemIds: string[]): Promise<ObjectItem[]> {
  return getDataSource().getRepository(ObjectItem).findBy({
    item_id: In(itemIds),
  });
}

export async function collectGraphSeries(request: GraphRequest, preloadedItems?: ObjectItem[]): Promise<GraphSeries> {
  const objectItems = preloadedItems ?? await fetchObjectItems(request.itemIds);
  if (objectItems.length === 0) {
    return { objectItems, rawData: {}, interval: request.overrideInterval ?? 0 };
  }
  if (request.dataOverride && Object.keys(request.dataOverride).length) {
    return { objectItems, rawData: request.dataOverride, interval: request.overrideInterval ?? 5 };
  }
  const performanceBuilder = await new PerformanceBuilder(request.metrics, request.itemIds).init();
  const rawData = await performanceBuilder.getTimeseries(
    request.start,
    request.end,
    true,
    true,
    request.overrideInterval,
  ) as IMetricItem;
  const interval = request.overrideInterval ?? performanceBuilder.getInterval(request.start, request.end);

  return { objectItems, rawData, interval };
}

export interface GraphModel {
  request: GraphRequest;
  interval: number;
  objectItems: ObjectItem[];
  timeserieItems: TimeseriesItem[];
  timeDataPoints: TimeDataPoint[];
  prediction: TimeDataPoint[];
  max: number;
  stacked: boolean;
  metricSpecification: Partial<IMetric>;
  rootParents: RootParents;
}

export interface DeriveOptions {
  metricSpecification?: Partial<IMetric> | {};
  rootParents?: RootParents;
  anomalies?: AnomalyResponse;
}

export function deriveGraphModel(request: GraphRequest, series: GraphSeries, opts: DeriveOptions = {}): GraphModel {
  const metricSpecification = resolveMetricSpecification(opts.metricSpecification);
  const stacked = !!request.stacked && metricSpecification.stackable !== false;
  const offset = tzOffsetMs(request.timezone);
  const anomalyWindows = opts.anomalies ? findAnomalyWindows(opts.anomalies, offset) : new Map<string, AnomalyWindow[]>();

  const labelsById = new Map<string, string>();
  for (const objectItem of series.objectItems) {
    labelsById.set(objectItem.item_id, objectItem.label);
  }

  const { timeserieItems, presentItemIds } = makeTimeserieItems(request, series, labelsById);
  const { timeDataPoints, prediction } = makeTimeDataPoints(series.rawData, timeserieItems, offset, anomalyWindows);

  return {
    request,
    interval: series.interval,
    objectItems: series.objectItems.filter((item) => presentItemIds.has(item.item_id)),
    timeserieItems,
    timeDataPoints,
    prediction,
    max: stacked ? findSumMax(timeDataPoints) : findItemsMax(timeserieItems),
    stacked,
    metricSpecification,
    rootParents: opts.rootParents ?? {},
  };
}

function resolveMetricSpecification(metricSpecification: DeriveOptions['metricSpecification']): Partial<IMetric> {
  if (metricSpecification && 'metric' in metricSpecification && typeof metricSpecification.metric === "string") {
    return metricSpecification;
  }
  return {};
}

function tzOffsetMs(timezone: string): number {
  const date = new Date();
  const baseline = new Date(date.toLocaleString("en-US", { timeZone: "Etc/Utc" })).valueOf();
  const userTime = new Date(date.toLocaleString("en-US", { timeZone: timezone })).valueOf();

  return baseline - userTime;
}

interface AnomalyWindow { mostRecent: number; leastRecent: number; }

/** 20-minute windows ending at each timestamp the anomaly detector flagged. */
function findAnomalyWindows(anomaliesResponse: AnomalyResponse, offset: number): Map<string, AnomalyWindow[]> {
  const windows = new Map<string, AnomalyWindow[]>();
  if (anomaliesResponse.error_code) {
    return windows;
  }
  for (const body of anomaliesResponse.body) {
    const timestamps: AnomalyWindow[] = [];
    for (const timestamp of Object.keys(body.result.labels)) {
      if (!body.result.labels[timestamp]) {
        continue;
      }
      const mostRecent = new Date(timestamp).getTime() - offset;
      timestamps.push({ mostRecent, leastRecent: mostRecent - 1200000 });
    }
    windows.set(body.item_id, timestamps);
  }
  return windows;
}

function isAnomaly(windows: Map<string, AnomalyWindow[]>, timestamp: number, itemId: string): boolean {
  return (windows.get(itemId) ?? []).some((w) => timestamp < w.mostRecent && timestamp > w.leastRecent);
}

/** First/last datapoint time per metric, from whichever item carries the metric first. */
function findMetricRanges(rawData: IMetricItem): Map<string, { start: number; end: number; }> {
  const ranges = new Map<string, { start: number; end: number; }>();
  for (const uuid in rawData) {
    for (const metric in rawData[uuid]) {
      if (!ranges.has(metric)) {
        const times = Object.keys(rawData[uuid][metric]);
        ranges.set(metric, { start: new Date(times[0]).valueOf(), end: new Date(times[times.length - 1]).valueOf() });
      }
    }
  }
  return ranges;
}

function makeTimeserieItems(request: GraphRequest, series: GraphSeries, labelsById: Map<string, string>): { timeserieItems: TimeseriesItem[]; presentItemIds: Set<string>; } {
  const ranges = findMetricRanges(series.rawData);
  const timeserieItems: TimeseriesItem[] = [];
  const presentItemIds = new Set<string>();
  for (const itemId of request.itemIds) {
    if (!series.rawData[itemId]) {
      continue;
    }
    for (const metric of request.metrics) {
      if (!series.rawData[itemId][metric]) {
        continue;
      }
      presentItemIds.add(itemId);
      const label = metric.includes("alert_predicted") ? "Prediction" : labelsById.get(itemId) ?? itemId;
      const range = ranges.get(metric);
      const timeserie = [];
      for (const dataPoint in series.rawData[itemId][metric]) {
        timeserie.push(request.itemIds.length > 1 ? +series.rawData[itemId][metric][dataPoint] : series.rawData[itemId][metric][dataPoint]);
      }

      const countNumbers = timeserie.filter((e): e is number => e !== null).length;
      const sum: number = timeserie.reduce((a, b) => Number(a) + Number(b), 0);
      const avg = +(sum / countNumbers).toFixed(2) || 0;
      const max = Math.max(...timeserie);

      timeserieItems.push({
        metadata: {
          metric: metric,
          uuid: itemId,
          name: label,
          start: range?.start ?? null,
          end: range?.end ?? null,
          interval: series.interval,
          avg: avg,
          max: max,
        },
        timeseries: timeserie,
      });
    }
  }
  timeserieItems.sort((a, b) => (a.metadata.avg < b.metadata.avg ? 1 : -1));

  return { timeserieItems, presentItemIds };
}

function makeTimeDataPoints(rawData: IMetricItem, timeserieItems: TimeseriesItem[], offset: number, anomalyWindows: Map<string, AnomalyWindow[]>): { timeDataPoints: TimeDataPoint[]; prediction: TimeDataPoint[]; } {
  const timeDataPoints: TimeDataPoint[] = [];
  const prediction: TimeDataPoint[] = [];
  for (const item of timeserieItems) {
    const series = rawData?.[item.metadata.uuid]?.[item.metadata.metric] ?? {};
    const times = Object.keys(series);
    (item.timeseries as number[]).forEach((value: number, index: number) => {
      const time = times[index];
      if (time === undefined) {
        return;
      }
      const timestamp = new Date(time).valueOf() - offset;
      const target = item.metadata.metric.includes("alert_predicted") ? prediction : timeDataPoints;
      target.push(new TimeDataPoint(
        new Date(timestamp).toISOString(),
        value,
        item.metadata.uuid,
        item.metadata.metric,
        hashItem(`${item.metadata.uuid}-${item.metadata.metric}`),
        isAnomaly(anomalyWindows, timestamp, item.metadata.uuid),
        item.metadata.max,
      ));
    });
  }
  return { timeDataPoints, prediction };
}

function hashItem(item: string): string {
  return createHash('md5').update(item).digest('hex');
}

function findSumMax(timeDataPoints: TimeDataPoint[]): number {
  let max = -Infinity;
  const sums = new Map<string, number>();
  for (const timeDataPoint of timeDataPoints) {
    const sumSoFar = (sums.get(timeDataPoint.time) ?? 0) + timeDataPoint.value;
    sums.set(timeDataPoint.time, sumSoFar);
    max = Math.max(max, sumSoFar);
  }
  return max;
}

function findItemsMax(timeserieItems: TimeseriesItem[]): number {
  let max = -Infinity;
  for (const item of timeserieItems) {
    max = Math.max(max, item.metadata.max);
  }
  return max;
}

// ── Render stage: GraphModel → Vega spec → image ─────────────────────────────

export interface SingleItemRef { uuid: string; label: string; metric?: string; }

export interface GraphRenderOptions {
  /** Narrow the rendered graph to one item (per-item alert mails). */
  singleItem?: SingleItemRef;
  /** Overrides request.graphTitle for this one render. */
  graphTitle?: string;
  alertingOptions?: { legendTitle?: string; limitText?: string; daysToThreshold?: string; };
}

/** Legend labels ordered by avg descending, prediction series excluded. */
export function sortedItemLabels(model: GraphModel, singleItem?: SingleItemRef): { uuid: string; label: string; metric?: string; internalId: string; }[] {
  if (singleItem) {
    return [{
      uuid: singleItem.uuid,
      label: singleItem.label + ` [${getRootParentLabel(model.rootParents, singleItem.uuid)}]`,
      metric: singleItem.metric,
      internalId: hashItem(`${singleItem.uuid}-${singleItem.metric}`),
    }];
  }

  return [...model.timeserieItems]
    .sort((a, b) => b.metadata.avg - a.metadata.avg)
    .filter((item) => !item.metadata.metric.includes("alert_predicted"))
    .map((item) => ({
      uuid: item.metadata.uuid,
      label: item.metadata.name + ` [${getRootParentLabel(model.rootParents, item.metadata.uuid)}]`,
      metric: item.metadata.metric,
      internalId: hashItem(`${item.metadata.uuid}-${item.metadata.metric}`),
    }));
}

export function makeVegaSpec(model: GraphModel, opts: GraphRenderOptions = {}): object {
  const { request } = model;
  const singleItem = opts.singleItem;
  const points = singleItem
    ? {
      data: model.timeDataPoints.filter((tdPoint) => tdPoint.item === singleItem.uuid),
      prediction: model.prediction.filter((tdPoint) => tdPoint.item === singleItem.uuid),
    }
    : { data: model.timeDataPoints, prediction: model.prediction };

  return Vega.makeImgVegaData(
    points,
    model.metricSpecification,
    sortedItemLabels(model, singleItem),
    model.stacked,
    model.max,
    request.width,
    request.height,
    request.alertLimit,
    request.includeLegend,
    opts.graphTitle ?? request.graphTitle,
    opts.alertingOptions,
  );
}

/** Renders to an svg string or base64 png, retrying with backoff; throws the last error when every attempt fails. */
export async function renderGraphImage(model: GraphModel, opts: GraphRenderOptions = {}): Promise<string> {
  const vegaSpec = makeVegaSpec(model, opts);
  const maxRetries = 3;
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const imageData: any = await Vega.createImageBuffer(vegaSpec, model.request.format);
      return model.request.format === 'svg' ? imageData : Buffer.from(imageData).toString('base64');
    } catch (error) {
      console.error(`Graph generation attempt ${attempt}/${maxRetries} failed:`, error);
      lastError = error;
      if (attempt < maxRetries) {
        await new Promise((resolve) => setTimeout(resolve, Math.pow(2, attempt) * 1000));
      }
    }
  }
  throw lastError;
}
