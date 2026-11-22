import { getDataSource } from '@xormon/config/dataSource';
import { TIMESERIES_TOP_ORDER } from '@const/timeseriesRequest.contants';
import { NetflowDimension, NetflowSource, TimeseriesCustom, TimeseriesRequestDTO, TimeseriesRequestParams } from '@dto/timeseriesRequest.dto';
import { TimeseriesDTO, TimeseriesItem } from '@dto/timeseriesResponse.dto';
import { MetricsHelper } from '../MetricsHelper';
import { portLabel, protocolName } from './netflowLabels';

type NetflowColumn = 'bytes' | 'packets' | 'flows' | 'bits_per_sec' | 'packets_per_sec';

// Requestable metrics = columns of the aggregates: per-bucket totals and
// bits_per_sec/packets_per_sec, rates the aggregate stores itself (see Netflow migration).
// Summed over the keys collapsed into one series (e.g. Others).
const METRICS: Record<NetflowColumn, true> = {
  bytes: true,
  packets: true,
  flows: true,
  bits_per_sec: true,
  packets_per_sec: true,
};

// key: text expression of the column for the series key, cast: filter array type
const DIMENSIONS: Record<NetflowDimension, { key: string; cast: string; }> = {
  exporter_ip: { key: 'host(exporter_ip)', cast: 'inet[]' },
  src_ip: { key: 'host(src_ip)', cast: 'inet[]' },
  dst_ip: { key: 'host(dst_ip)', cast: 'inet[]' },
  protocol: { key: 'protocol::text', cast: 'smallint[]' },
  service_port: { key: 'service_port::text', cast: 'integer[]' },
  host_ip: { key: 'host(host_ip)', cast: 'inet[]' },
  role: { key: 'role', cast: 'varchar[]' },
  if_index: { key: 'if_index::text', cast: 'integer[]' },
  direction: { key: 'direction', cast: 'varchar[]' },
};

// columns of each metrics.netflow_agg_<source> table (see Netflow migration)
const SOURCES: Record<NetflowSource, NetflowDimension[]> = {
  conversations: ['src_ip', 'dst_ip', 'protocol', 'service_port'],
  talkers: ['host_ip', 'role'],
  interfaces: ['exporter_ip', 'if_index', 'direction'],
};

const DEFAULT_SOURCE: NetflowSource = 'conversations';

// columns matched by the `ip` filter (traffic of an IP in either direction)
const IP_COLUMNS: NetflowDimension[] = ['src_ip', 'dst_ip', 'host_ip'];

// coarsest aggregate of a source, if it doesn't have all levels up to _1d —
// conversations keep only _5m/_20m/_1h with a week of data (see Netflow migration)
const MAX_INTERVAL: Partial<Record<NetflowSource, number>> = {
  conversations: 60,
};

// request values end up in SQL — accept only own keys (not e.g. 'constructor')
const isKeyOf = <T extends object>(record: T, key: unknown): key is keyof T =>
  typeof key === 'string' && Object.prototype.hasOwnProperty.call(record, key);

// top N series when the request sets no `top`
const DEFAULT_TOP = 100;

// keys of a graph's item list (items()): a week of conversations can have
// hundreds of thousands of them, which made the page too slow and too large;
// traffic of the others still counts in the graphs as Others
const MAX_ITEMS = 1000;

const UUID_PREFIX = 'netflow:';
const KEY_SEPARATOR = '|';

// placeholder uuid of the Others series until prepareTable() is done
const OTHERS_UUID = 'others';

export interface NetflowItem {
  uuid: string;
  // formatted value of each dimension, in NetflowTimeseries.dimensions() order
  values: string[];
}

interface NetflowRow {
  ts: string;
  key: string | null;
  others_keys: string;
  bytes: string;
  packets: string;
  flows: string;
  bits_per_sec: string;
  packets_per_sec: string;
}

/**
 * Timeseries for TimeseriesRequestDTO.custom.netflow — reads the
 * netflow_agg_<source> continuous aggregate chosen by PerformanceBuilder
 * and returns one series per distinct `group_by` key (top N + Others).
 */
export class NetflowTimeseries {
  constructor(
    private table: string,
    private interval: number,
  ) { }

  static uuidOf(key: string): string {
    return UUID_PREFIX + key;
  }

  private static keysOf(uuids: string | string[] | undefined): string[] {
    // a single ?fixed= arrives as a plain string
    return ([] as string[]).concat(uuids ?? []).filter(uuid => uuid?.startsWith(UUID_PREFIX)).map(uuid => uuid.slice(UUID_PREFIX.length));
  }

  /**
   * Source table without interval postfix (validated, safe to put into SQL)
   */
  static sourceTable(netflow: TimeseriesCustom['netflow']): string {
    return 'netflow_agg_' + NetflowTimeseries.source(netflow);
  }

  /**
   * Cheap has-data check of IPs (talkers _5m, indexed by host_ip) over the
   * last week — the Conversation data retention.
   */
  static async hasData(ips: string[]): Promise<boolean> {
    if (!ips.length) {
      return false;
    }
    const rows = await getDataSource().query(
      `SELECT 1 FROM metrics.netflow_agg_talkers_5m
       WHERE host_ip = ANY($1::inet[]) AND bucket >= now() - INTERVAL '7 days'
       LIMIT 1`, [ips]);
    return rows.length > 0;
  }

  /**
   * Interval capped to the coarsest aggregate the source has
   */
  static capInterval(netflow: TimeseriesCustom['netflow'], interval: number): number {
    const max = MAX_INTERVAL[NetflowTimeseries.source(netflow)];
    return max !== undefined && interval > max ? max : interval;
  }

  private static source(netflow: TimeseriesCustom['netflow']): NetflowSource {
    return isKeyOf(SOURCES, netflow.source) ? netflow.source : DEFAULT_SOURCE;
  }

  /**
   * Series key columns: group_by (only columns of the source), all source columns by default.
   * The first one is the series name, the others are GraphTableProperty
   * columns of the graph table (see items()).
   */
  static dimensions(netflow: TimeseriesCustom['netflow']): NetflowDimension[] {
    const columns = SOURCES[NetflowTimeseries.source(netflow)];
    const groupBy = netflow.group_by?.filter(d => columns.includes(d));
    return groupBy?.length ? groupBy : columns;
  }

  /**
   * Top MAX_ITEMS keys in [start, end] by bytes — the item list (uuids +
   * property values) of a graph, resolved when its page is generated.
   */
  async items(netflow: TimeseriesCustom['netflow'], start: number, end: number): Promise<NetflowItem[]> {
    const dimensions = NetflowTimeseries.dimensions(netflow);
    const params: unknown[] = [];
    const conditions = this.conditions(netflow, start, end, params);
    params.push(MAX_ITEMS);

    const rows: { key: string; }[] = await getDataSource().query(`
      SELECT ${this.keyExpression(dimensions)} AS key
      FROM ${this.table}
      WHERE ${conditions}
      GROUP BY 1
      ORDER BY SUM(bytes) DESC
      LIMIT $${params.length}`, params);

    return rows.map(r => ({ uuid: NetflowTimeseries.uuidOf(r.key), values: NetflowTimeseries.values(dimensions, r.key) }));
  }

  /**
   * One series per requested uuid (key) — top N of them by the first metric
   * (request `top`, DEFAULT_TOP without it, like the generic timeseries), the
   * rest of them and all traffic of other keys collapsed into Others.
   */
  async get(request: TimeseriesRequestDTO, params: Pick<TimeseriesRequestParams, 'top' | 'order' | 'fixed'>): Promise<TimeseriesDTO> {
    const netflow = request.custom.netflow;
    const dimensions = NetflowTimeseries.dimensions(netflow);
    const metrics = request.metrics.filter(m => isKeyOf(METRICS, m));
    const requestedKeys = NetflowTimeseries.keysOf(request.uuid);

    const data: TimeseriesDTO = {
      metadata: {
        start: request.start,
        end: request.end,
        items: 0,
        deleted: 0,
        others: 0,
        metrics: Object.fromEntries(metrics.map(m => [m, { items: 0, others: 0, skipped: 0 }])),
      },
      metrics: {},
    };

    if (!metrics.length || !requestedKeys.length) {
      return data;
    }

    const top = +params.top || DEFAULT_TOP;
    const rankColumn = metrics[0] as NetflowColumn;
    const rankFunc = params.order === TIMESERIES_TOP_ORDER.max ? 'MAX' : 'SUM';
    const fixedKeys = NetflowTimeseries.keysOf(params.fixed);

    const [query, queryParams] = this.buildQuery(netflow, dimensions, request.start, request.end, requestedKeys, top, rankColumn, rankFunc, fixedKeys);
    const rows: NetflowRow[] = await getDataSource().query(query, queryParams);

    if (!rows.length) {
      return data;
    }

    // shared time grid over the whole requested range: buckets in
    // [start, end), same as PerformanceBuilder.getTimeseries() (it drops the
    // aligned bucket before start, which the query never returns)
    // UI derives the x axis from start/end/interval
    const step = this.interval * 60;
    const start = Math.ceil(request.start / step) * step;
    const length = Math.max(Math.ceil((request.end - start) / step), 1);
    const end = start + (length - 1) * step;

    const keys = [...new Set(rows.map(r => r.key).filter((k): k is string => k !== null))];
    const hasOthers = rows.some(r => r.key === null);

    data.metadata.items = keys.length;
    data.metadata.others = hasOthers ? +rows[0].others_keys : 0;

    for (const metric of metrics) {

      // bucket without data = null, same as PerformanceBuilder
      const series = new Map<string | null, number[]>();
      for (const key of [...keys, ...(hasOthers ? [null] : [])]) {
        series.set(key, new Array(length).fill(null));
      }
      for (const row of rows) {
        const index = Math.round((+row.ts - start) / step);
        if (index >= 0 && index < length) {
          series.get(row.key)[index] = +row[metric];
        }
      }

      const metricsItem = {};
      const metadata = {};
      const labels = {};
      for (const [key, timeseries] of series) {
        const uuid = key === null ? OTHERS_UUID : NetflowTimeseries.uuidOf(key);
        metricsItem[uuid] = { timeseries };
        metadata[uuid] = { start: start * 1000, end: end * 1000 };
        labels[uuid] = { label: key === null ? 'Others' : NetflowTimeseries.values(dimensions, key)[0] };
      }

      const items: TimeseriesItem[] = MetricsHelper.prepareTable(metricsItem, metadata, Object.keys(metricsItem), this.interval, labels, {}, metric, undefined, undefined, false);
      for (const item of items) {
        if (item.metadata.uuid === OTHERS_UUID) {
          item.metadata.uuid = null;
        }
      }

      const rank = (item: TimeseriesItem) => params.order === TIMESERIES_TOP_ORDER.max ? item.metadata.max : item.metadata.avg;
      items.sort((a, b) => a.metadata.uuid === null ? 1 : b.metadata.uuid === null ? -1 : rank(b) - rank(a));

      data.metrics[metric] = items;
      data.metadata.metrics[metric].items = data.metadata.items;
      data.metadata.metrics[metric].others = data.metadata.others;
    }

    return data;
  }

  // time range + filters from custom.netflow, values appended to `params`
  private conditions(netflow: TimeseriesCustom['netflow'], start: number, end: number, params: unknown[]): string {
    const columns = SOURCES[NetflowTimeseries.source(netflow)];
    params.push(start, end);
    const conditions = [`bucket >= to_timestamp($${params.length - 1})`, `bucket <= to_timestamp($${params.length})`];

    for (const dimension of columns) {
      const values = netflow[dimension] as unknown[] | undefined;
      if (values?.length) {
        params.push(values);
        conditions.push(`${dimension} = ANY($${params.length}::${DIMENSIONS[dimension].cast})`);
      }
    }

    // either direction — OR over the source's IP columns
    const ipColumns = columns.filter(c => IP_COLUMNS.includes(c));
    if (netflow.ip?.length && ipColumns.length) {
      params.push(netflow.ip);
      conditions.push(`(${ipColumns.map(c => `${c} = ANY($${params.length}::inet[])`).join(' OR ')})`);
    }
    return conditions.join(' AND ');
  }

  private keyExpression(dimensions: NetflowDimension[]): string {
    return `concat_ws('${KEY_SEPARATOR}', ${dimensions.map(d => DIMENSIONS[d].key).join(', ')})`;
  }

  private buildQuery(
    netflow: TimeseriesCustom['netflow'],
    dimensions: NetflowDimension[],
    start: number,
    end: number,
    requestedKeys: string[],
    top: number,
    rankColumn: NetflowColumn,
    rankFunc: 'SUM' | 'MAX',
    fixedKeys: string[],
  ): [string, unknown[]] {
    const params: unknown[] = [];
    const conditions = this.conditions(netflow, start, end, params);

    params.push(requestedKeys);
    const requestedParam = `$${params.length}::text[]`;
    params.push(top);
    const topParam = `$${params.length}`;
    params.push(fixedKeys);
    const fixedParam = `$${params.length}::text[]`;

    // grouped: per bucket per key; ranked: top N of the requested keys by the
    // first metric (fixed keys always kept); everything else = key NULL = Others
    const query = `
      WITH grouped AS (
        SELECT bucket, ${this.keyExpression(dimensions)} AS key,
               SUM(bytes) AS bytes, SUM(packets) AS packets, SUM(flows) AS flows, SUM(bits_per_sec) AS bits_per_sec, SUM(packets_per_sec) AS packets_per_sec
        FROM ${this.table}
        WHERE ${conditions}
        GROUP BY 1, 2
      ),
      ranked AS (
        SELECT key FROM grouped
        WHERE key = ANY(${requestedParam}) AND key <> ALL(${fixedParam})
        GROUP BY key
        ORDER BY ${rankFunc}(${rankColumn}) DESC
        LIMIT GREATEST(${topParam} - cardinality(${fixedParam}), 0)
      ),
      shown AS (
        SELECT key FROM ranked
        UNION
        SELECT DISTINCT key FROM grouped WHERE key = ANY(${fixedParam}) AND key = ANY(${requestedParam})
      ),
      others AS (
        SELECT count(DISTINCT key) AS others_keys FROM grouped WHERE key NOT IN (SELECT key FROM shown)
      )
      SELECT extract(epoch FROM bucket)::bigint AS ts,
             CASE WHEN key IN (SELECT key FROM shown) THEN key END AS key,
             (SELECT others_keys FROM others) AS others_keys,
             SUM(bytes) AS bytes, SUM(packets) AS packets, SUM(flows) AS flows, SUM(bits_per_sec) AS bits_per_sec, SUM(packets_per_sec) AS packets_per_sec
      FROM grouped
      GROUP BY 1, 2
      ORDER BY 1`;

    return [query, params];
  }

  // formatted value of each dimension of the key, in `dimensions` order
  private static values(dimensions: NetflowDimension[], key: string): string[] {
    const raw = key.split(KEY_SEPARATOR);
    const protocolIndex = dimensions.indexOf('protocol');
    const protocol = protocolIndex >= 0 ? +raw[protocolIndex] : undefined;

    return dimensions.map((dimension, i) => {
      switch (dimension) {
        case 'protocol': return protocolName(+raw[i]);
        case 'service_port': return portLabel(protocol, +raw[i]) || '-';
        default: return raw[i];
      }
    });
  }
}
