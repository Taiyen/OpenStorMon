import { MetricDataQuery, MetricDataResult } from "@aws-sdk/client-cloudwatch";
import { limitConcurrency } from "./ConcurrencyLimiter";

/** CloudWatch's hard cap on MetricDataQueries per GetMetricData call. */
const MAX_QUERIES_PER_BATCH = 500;

export interface MetricSpec {
  metricName: string;
  namespace: string;
  dimensionName: string;
  stat: "Average" | "Sum";
  perSecond?: boolean;
}

export interface MetricRequest extends MetricSpec {
  itemId: string;
  dimensionValue: string;
}

export interface MetricPoint {
  itemId: string;
  metricName: string;
  timestamp: number;
  value: number;
}

export function buildMetricRequests(
  resources: { itemId: string; dimensionValue: string; }[],
  specs: MetricSpec[]
): MetricRequest[] {
  const requests: MetricRequest[] = [];
  for (const resource of resources) {
    for (const spec of specs) {
      requests.push({ ...spec, itemId: resource.itemId, dimensionValue: resource.dimensionValue });
    }
  }
  return requests;
}

/**
 * Splits metric requests into ≤500-query CloudWatch GetMetricData batches and runs them with
 */
export class MetricQueryBatcher {
  constructor(
    private readonly getMetricData: (queries: MetricDataQuery[], startTime: Date, endTime: Date) => Promise<MetricDataResult[]>,
    private readonly period: number,
    private readonly concurrency: number = 10
  ) { }

  public async fetch(requests: MetricRequest[], startTime: Date, endTime: Date): Promise<MetricPoint[]> {
    if (requests.length === 0) {
      return [];
    }

    const idToRequest = new Map<string, MetricRequest>();
    const queries: MetricDataQuery[] = requests.map((request, index) => {
      const id = `m${index}`;
      idToRequest.set(id, request);
      return {
        Id: id,
        MetricStat: {
          Metric: {
            Namespace: request.namespace,
            MetricName: request.metricName,
            Dimensions: [{ Name: request.dimensionName, Value: request.dimensionValue }],
          },
          Period: this.period,
          Stat: request.stat,
        },
        ReturnData: true,
      };
    });

    const batches: MetricDataQuery[][] = [];
    for (let i = 0; i < queries.length; i += MAX_QUERIES_PER_BATCH) {
      batches.push(queries.slice(i, i + MAX_QUERIES_PER_BATCH));
    }

    const limit = limitConcurrency(this.concurrency);
    const batchResults = await Promise.all(
      batches.map((batch) => limit(() => this.getMetricData(batch, startTime, endTime)))
    );

    const points: MetricPoint[] = [];
    for (const results of batchResults) {
      for (const result of results) {
        const request = idToRequest.get(result.Id ?? "");
        if (!request || !result.Timestamps || !result.Values) {
          continue;
        }
        result.Timestamps.forEach((timestamp, order) => {
          const value = result.Values?.[order];
          if (value === undefined || !timestamp) {
            return;
          }
          points.push({
            itemId: request.itemId,
            metricName: request.metricName,
            timestamp: Math.floor(timestamp.getTime() / 1000),
            value: request.perSecond ? value / this.period : value,
          });
        });
      }
    }
    return points;
  }
}
