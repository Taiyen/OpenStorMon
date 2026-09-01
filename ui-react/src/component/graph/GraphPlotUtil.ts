import { METRIC_AGGREGATE, UNIT_PREFIX } from "@const/pageResponse.constants";
import { GraphBase, GraphTablePropertyItem, Metric } from "@dto/pageResponse.dto";
import { Unit } from "@dto/subsystemMetricsResponse.dto";
import { TimeseriesDTO, TimeseriesItem, TimeseriesMetadata } from "@dto/timeseriesResponse.dto";
import { DateUtil } from "@dto/util/DateUtil";
import { UnitUtil } from "@dto/util/UnitUtil";
import { AbstractGraphPart } from "@parts/graph/AbstractGraphPart";
import getPathValue from '@rc-component/util/es/utils/get';
import { SortOrder } from "antd/es/table/interface";
import { Datum, Layout, PlotData } from "plotly.js";
import { ColorUtil } from "src/util/ColorUtil";
import { GLOB } from "src/util/Glob";
import { nameof } from "ts-simple-nameof";
import { ColProps } from "../grid/gridTypes";
import { CommonGraphProps, GraphData, GraphState, GraphType, KTM, LayoutProps, TICK_FORMAT_FIXED, TICK_FORMAT_SI, UidName, X_HOVER_TIME_FORMAT } from "./GraphTypes";

/**
 * Graph start/end time by type (short/day,long/[week,month,year]) in seconds
 */
export interface GraphRangeState {
  endShort: number;
  startDay: number;

  endLong: number;
  startWeek: number;
  startMonth: number;
  startYear: number;
}

interface PlotDataMeta extends UidName {
  itemName: string;
  metric: string;
  parent: string;
}

const HOVER_X_FORMAT = `%{x|${X_HOVER_TIME_FORMAT}}`;
const HOVER_X_STYLED = `<span style='font-size: 9px'>${HOVER_X_FORMAT}</span>`;

function sumax(tblData: KTM[], metric: string, stacked: boolean) {
  return tblData.map(ktm => ktm.data[metric].max || 0).reduce((prev, current) => stacked ? (prev + current) : Math.max(prev, current), 0);
}

/**
 * Helpers for plotting
 */
export class GraphPlotUtil {

  /**
   * Metric name key for when there's just one
   */
  static readonly SINGLE_ITEM = 'singleItem';
  /**
   * Maximum number of metrics to show them side by side in columns, otherwise in rows
   */
  static readonly MAX_GROUP_METRICS = 2;
  /**
   * Limit value to display formatted value with SI
   */
  static readonly MIN_SI_VALUE = 9;

  private readonly box: GraphBase;
  private readonly common: CommonGraphProps;
  private readonly graphState: GraphState;

  private totalSumOffset: number = 0;

  private _itemsCountCurrentOthers: number = 0;
  private _itemsCountCurrentShown: number = 0;
  /**
   * Current view metric metadata shown/others count
   */
  get itemsCount() {
    return {
      others: this._itemsCountCurrentOthers,
      shown: this._itemsCountCurrentShown
    };
  }

  private _maxValue = 0;
  /**
   * Current view metric metadata max
   */
  get maxValue() { return this._maxValue; }

  readonly userSort: { col?: ColProps<KTM>['dataIndex']; order?: SortOrder; } = {};

  constructor(box: GraphBase, common: CommonGraphProps, data: GraphData, graphState: GraphState) {
    this.box = box;
    this.common = common || {};
    if (data) {
      this._maxValue = data.max;
    }
    this.graphState = graphState;
    if (this.isMetricItems() && this.box.sort?.order) {
      this.userSort.order = 'descend';
      this.userSort.col = [nameof<KTM>(k => k.data), GraphPlotUtil.SINGLE_ITEM, this.box.sort.order];
    }
    this.compareKTM = this.compareKTM.bind(this);
    this.isSummable = this.isSummable.bind(this);
  }

  private getKTMCmpVal(ktm: KTM) {
    if (this.isMetricItems()) {
      if (this.userSort.col && this.userSort.order) {
        return getPathValue(ktm, this.userSort.col as []);
      }
      return this.getMetric(ktm)?.order;
    }

    let metricMetas = Object.values(ktm.data);
    if (this.graphState.sortMetric) {
      metricMetas = [ktm.data[this.graphState.sortMetric]];
    }
    const vals = metricMetas.map((tm) => tm[this.graphState.orderBy]);
    if (vals.every(v => v == null)) return null;
    return vals.reduce((prev, act) => prev + act, 0);
  }

  protected compareKTM(a: KTM, b: KTM) {
    if (a.isLast() || b.isFirst()) return 1;
    if (b.isLast() || a.isFirst()) return -1;

    const metricCmp = this.cmpKtmIfMetric(a, b);
    if (metricCmp != null) return metricCmp;

    const aVal = this.getKTMCmpVal(a);
    const bVal = this.getKTMCmpVal(b);
    if (aVal == null) return 1;
    if (bVal == null) return -1;
    return GLOB.naturalSort(bVal, aVal);
  }

  private getMetric(ktm: KTM) {
    return this.box.metrics.find(m => m.metric === ktm.name);
  }

  cmpKtmIfMetric(a: KTM, b: KTM) {
    const am = this.getMetric(a);
    const bm = this.getMetric(b);
    if (am?.legendTop && this.isMetricItems(am)) {
      if (bm?.legendTop && this.isMetricItems(bm))
        return bm.order - am.order;
      else
        return -1;
    } else if (bm?.legendTop && this.isMetricItems(bm))
      return 1;
  }

  /**
   * Returns predicate function to find passed uid/ metricName in plotData
   * @param uid
   * @param metricName optional metric name,
   * @returns function to check plot data
   */
  static traceMatcher(uid: string, metricName?: string) {
    return (pd: Partial<PlotData>) => pd.meta?.uid === uid && (!metricName || metricName === GraphPlotUtil.SINGLE_ITEM || pd.legendgrouptitle.text === metricName);
  }

  private static equals(pd: Partial<PlotData>, ktm: KTM) {
    return pd.name === ktm.name && pd.meta.parent === ktm.parent?.label;
  }

  /**
   * Sort passed plot data according to current passed table data
   * @param pds plot data array
   * @param table table data array
   */
  sortPlotByTable(pds: Partial<PlotData>[], table: KTM[]) {
    return this.box.aggregated || this.graphState.stacked || this.box.metrics.some(m => m.type === 'area') ? pds.sort((a, b) => table.findIndex(ktm => GraphPlotUtil.equals(b, ktm))
      - table.findIndex(ktm => GraphPlotUtil.equals(a, ktm))) : pds;
  }

  /**
   * Reset table color square render update count
   * @param tblData
   * @returns
   */
  static resetUpdates(tblData: KTM[]) {
    return tblData.map(ktm => new KTM({ ...ktm, updateCount: 0, updated: false }));
  }

  /**
   * Decides if item 'Others' can appear
   * @param box graph base data
   * @returns true if can limit loaded items
   */
  static isOthersAllowed(box: GraphBase) {
    return !GraphPlotUtil.isMetricItems(box.metrics, box.aggregated);
  }

  /**
  * Checks if legend table contains items and metrics
  */
  isMixedMetricItem() {
    return this.box.metrics.some(m => m.legendTop);
  }

  /**
   * @see {@link GraphPlotUtil.isSingleItem}
   */
  isSingleItem() {
    return GraphPlotUtil.isSingleItem(this.box);
  }

  /**
   * Decides if metrics are per table row
   * @param box
   * @returns true to display metrics in rows
   */
  static isSingleItem(box: LayoutProps['box']) {
    return GraphPlotUtil.isMetricItems(box.metrics, box.aggregated) || box.metrics.length > GraphPlotUtil.MAX_GROUP_METRICS;
  }

  /**
   * @see {@link GraphPlotUtil.isMetricItems}
   */
  isMetricItems(metric?: Metric | Metric[]) {
    const metrics = metric ? Array.isArray(metric) ? metric : [metric] : this.box.metrics;
    return GraphPlotUtil.isMetricItems(metrics, this.box.aggregated);
  }

  /**
   * Decides if timeserie items are metrics
   * @param aggregated
   * @param metric optional metric to check aggregation, checks all otherwise
   * @returns true if data items are metrics
   */
  static isMetricItems(metrics: Metric[], aggregated: boolean) {
    return !aggregated || metrics.every(m => m.aggregate && m.aggregate !== METRIC_AGGREGATE.items);
  }

  private isSummable(this: void, pd: Partial<PlotData>) {
    return pd.visible === true && pd.line.width === 0;
  }

  private isSumMetric(this: void, metric: Metric) {
    return metric.stacked && metric.type === 'area';
  }

  /**
   * Prepares plot and table data
   * @param series timeseries to build data from
   * @param oldData current plot data to maintain visibility
   * @returns object with new data
   */
  updatePlotData(series: TimeseriesDTO, oldData: Partial<PlotData>[], metrics = this.box.metrics): { unitSize: string, plotData: Partial<PlotData>[], tableData: KTM[]; } {
    this._maxValue = 0;
    if (this.graphState.peakMetric) metrics = [...metrics, this.box.peakMetric];

    for (const key in series.metrics) {
      if (Object.hasOwn(series.metrics, key)) {
        const ts = series.metrics[key];
        if (metrics.some(m => m.aggregate === METRIC_AGGREGATE.sum && m.metric === key)) {
          const metricMax = ts.map(ti => ti.metadata.max).reduce((prev, cur) => prev + cur, 0);
          if (metricMax > this.maxValue) this._maxValue = metricMax;
        } else {
          for (const item of ts) {
            if (item.metadata.max && this.maxValue < item.metadata.max) this._maxValue = item.metadata.max;
          }
        }
      }
    }

    this._itemsCountCurrentOthers = series.metadata.others ?? 0;
    this._itemsCountCurrentShown = series.metadata.items ?? 0;

    const metric = metrics[0];
    const sized = metric.defaultPrefix ? {
      unitSizePrefix: metric.defaultPrefix, unitSizedShortcut: metric.defaultPrefix + metric.shortcut,
      magnitude: Math.pow(UnitUtil.getUnitBase(metric.unit), Math.floor(Object.values(UNIT_PREFIX).indexOf(metric.defaultPrefix) / 2) + 1)
    }
      : UnitUtil.sizeUnit(this.maxValue, metric.shortcut, metric.unit);

    let refSumMet: Metric;
    if (!this.box.metrics.some(m => m.label === KTM.ITEM_TOTAL)) {
      refSumMet = this.box.peakMetric || this.box.metrics.find(this.isSumMetric);
      if (!Object.keys(series.metrics).includes(refSumMet?.metric)) {
        refSumMet = null;
        for (const metric of this.box.metrics) {
          if (this.isSumMetric(metric) && Object.keys(series.metrics).includes(metric.metric)) {
            refSumMet = metric;
            break;
          }
        }
      }
    }
    if (refSumMet?.unit === 'percent') {
      refSumMet = null;
    }

    if (!this.common.colorMap) {
      const usedUids = Object.values(series.metrics).flat().sort((a, b) => b.metadata.avg - a.metadata.avg).map(ti => ti.metadata.uuid);
      const mergedUids = [...usedUids, ...this.box.uuids].filter(GLOB.uniqueArrayFilter);
      this.common.colorMap = AbstractGraphPart.mapColors(mergedUids, this.box.metrics, this.box.aggregated).colorPalette;
      if (refSumMet)
        this.common.colorMap[KTM.ITEM_TOTAL + refSumMet.metric] = ColorUtil.TOTAL_COLOR;
    }

    const plotData: Partial<PlotData>[] = [];
    const tableData: Record<string, KTM> = {};

    for (const key in series.metrics) {
      if (Object.hasOwn(series.metrics, key)) {
        const serie = series.metrics[key];
        const met = metrics.find(m => m.metric === key);
        if (met.aggregate === METRIC_AGGREGATE.avg || met.aggregate === METRIC_AGGREGATE.sum) {
          plotData.push(this.plotCommon(serie, met, oldData, tableData, sized.magnitude));
        } else {
          for (const item of serie) {
            plotData.push(this.plotCommon(serie, met, oldData, tableData, sized.magnitude, item));
          }
        }
      }
    }

    if (refSumMet && !this.box.metrics.some(m => m.order < 0)) {

      const sumPDs = plotData.filter(this.isSummable);
      if (sumPDs.length > 1) {
        const data = sumPDs.map(pd => pd.y as number[]);
        let timeseries = data.reduce((sum, cur) => sum.map((d, i) => d == null ? cur[i] : d + cur[i]), new Array<number>(data[0].length).fill(null));
        let sum: number = null;
        let max: number = null;
        for (const y of timeseries) {
          if (y == null) continue;
          sum += y;
          max = Math.max(max, y);
        }
        const avg = sum ? sum / timeseries.length : sum;
        this.totalSumOffset = max / 1000;
        timeseries = timeseries.map(y => y == null ? null : y + this.totalSumOffset);
        const pd = this.plotCommon([], {
          ...refSumMet,
          metric: this.isMetricItems() ? KTM.ITEM_TOTAL : refSumMet.metric,
          order: 99,
          stacked: false,
          type: 'line',
          label: KTM.ITEM_TOTAL,
          color: ColorUtil.TOTAL_COLOR,
        }, oldData, tableData, sized.magnitude, {
          metadata: {
            ...series.metrics[refSumMet.metric][0].metadata,
            uuid: this.isMetricItems() ? KTM.ITEM_TOTAL : null,
            avg,
            max,
            name: KTM.ITEM_TOTAL,
            url: null,
            parent: null
          },
          timeseries
        });
        plotData.push(pd);
        pd.line.width = 0;
        pd.visible = this.graphState.hoverMode !== 'closest';
        this.totalSumOffset = 0;
      }
    }

    const sortedTable = Object.values(tableData).sort((a, b) => this.compareKTM(a, b));
    const lastTop = sortedTable.findLast(ktm => this.getMetric(ktm)?.legendTop);
    if (lastTop)
      lastTop.props = { ...lastTop.props, separator: true };

    this.sortPlotByTable(plotData, sortedTable);
    const numberOfTooltips = Math.round(this.graphState?.plotlyRef?.el?.clientHeight / 19);
    const tooltipCut = plotData.length - numberOfTooltips + 3; // 1 for others, 2 for lower padding
    plotData.forEach((pd, index, array) => {
      const meta = pd.meta as PlotDataMeta;
      if (KTM.isTotal(meta)) return;
      if (index < tooltipCut && !KTM.isOthers(meta.name, meta.uid)) {
        pd.hoverinfo = 'skip';
        if (this.graphState.hoverMode !== 'closest') pd.hovertemplate = null;
      } else if (!Array.isArray(pd.hoverinfo)) {
        pd.hoverinfo = null;
      }
    });
    return {
      plotData, tableData: sortedTable,
      unitSize: UnitUtil.isBaseUnit(metrics[0].unit) ? metric.shortcut : sized.unitSizedShortcut
    };
  }

  private plotCommon(serie: TimeseriesItem[], metric: Metric, oldData: Partial<PlotData>[], tableData: Record<string, KTM>, magnitude: number, item?: TimeseriesItem) {
    const pd: Partial<PlotData> = {};
    const y: number[] = [];
    const x: number[] = [];

    if (item) {
      for (const key in item.timeseries) {
        const val: number = item.timeseries[key];
        y.push(val ? (metric.order < 0 ? -val : val) : val);
      }
    } else {
      if (!serie || serie.length < 1) {
        console.debug('No items in timeserie', serie);
        return pd;
      }
      for (const key in serie[0].timeseries) {
        let sum: number = null;
        for (const ti of serie) {
          if (ti.timeseries[key] === null)
            continue;
          sum += Number(ti.timeseries[key]);
        }
        y.push(metric.aggregate === METRIC_AGGREGATE.avg ? (sum === null ? null : sum / serie.length) : sum);
      }
    }

    const meta = item ? item.metadata : serie[0].metadata;
    const uuid = meta.uuid || (KTM.isDeleted(meta.name, meta.uuid) ? KTM.ITEM_DELETED : KTM.isOthers(meta.name, meta.uuid) ? KTM.ITEM_OTHERS : meta.uuid);
    const datumEnd = meta.end * 1000 + DateUtil.OFFSET;
    const datumStart = meta.start * 1000 + DateUtil.OFFSET;
    const datumIncrement = meta.interval * 1000 * 60;
    for (let datum = datumStart; datum <= datumEnd; datum += datumIncrement) {
      x.push(datum);
    }
    pd.x = x;
    pd.y = y;
    // scattergl fills not implemented, browsers limit number of figures on page
    pd.type = 'scatter';
    pd.marker = { size: 3 };

    pd.line = {};
    const colorMap = this.common.colorMap;
    if (this.isMetricItems(metric) && metric.color) {
      pd.line.color = metric.color;
    } else if (colorMap) {
      if (this.isMetricItems(metric)) {
        pd.line.color = colorMap[metric.metric];
        // should be just one extra color
        if (!pd.line.color) pd.line.color = ColorUtil.colorPalette[Object.keys(colorMap).length % ColorUtil.colorPalette.length];
      } else {
        pd.line.color = colorMap[uuid + GraphPlotUtil.SINGLE_ITEM];
        if (!pd.line.color) pd.line.color = colorMap[uuid + metric.metric];
      }
    }
    let uid: string;
    let name: string;
    let otherName: string;
    if (item && !this.isMetricItems(metric)) {
      uid = uuid;
      if (this.box.metrics.length > GraphPlotUtil.MAX_GROUP_METRICS) {
        uid += metric.metric;
        otherName = GraphPlotUtil.SINGLE_ITEM;
      } else {
        otherName = metric.metric;
        pd.legendgrouptitle = { text: otherName };
      }
      name = item.metadata.name;
    } else {
      uid = name = metric.metric;
      otherName = GraphPlotUtil.SINGLE_ITEM;
      pd.legendgrouptitle = { text: otherName };
    }
    pd.name = name;

    const extraNames = [meta?.parent?.label, ...(this.box.properties?.filter(p => p.showInGraph).map(p => p.values[uid]?.value) || [])].filter(Boolean);
    const nameExtra = extraNames?.length ? ` (${extraNames.join(', ')})` : '';
    const itemName = ((item?.metadata?.name ?? '') + nameExtra) || undefined;
    const pdm: PlotDataMeta = {
      uid,
      name: this.isMetricItems(this.box.metrics.filter(m => m.legendTop === metric.legendTop)) ? metric.label : itemName || metric.label,
      itemName,
      metric: metric.label,
      parent: meta.parent?.label
    };
    pd.meta = pdm;

    if (oldData?.length) {
      const oldPd = oldData.find(GraphPlotUtil.traceMatcher(uid, otherName));
      if (oldPd) {
        pd.visible = oldPd.visible;
      }
      else {
        pd.visible = oldData.every(pd => pd.visible === true || pd.name === KTM.ITEM_TOTAL);
      }
    } else {
      pd.visible = metric.legendOnly ? 'legendonly' : true;
    }

    if (metric.stacked && this.graphState.stacked) {
      pd.stackgroup = this.isMetricItems() ? 'one' : metric.metric;
      pd.line.width = 0;
    } else if (metric.type === 'area' && this.graphState.stacked) {
      pd.line.width = 1;
      pd.fill = 'tozeroy';
    } else {
      pd.line.width = 1;
    }
    if (metric.type === 'area' && !metric.stacked) {
      const gapsY: Datum[] = [];
      const gapsX: Datum[] = [];
      pd.y.forEach((value, index) => {
        if (value === null) {
          // start gap
          if (index > 0 && pd.y[index - 1] !== null) {
            gapsY.push(0);
            gapsX.push(pd.x[index - 1] as number + 1);
          }
          // end gap
          if (index < pd.y.length - 1 && pd.y[index + 1] !== null) {
            gapsY.push(value);
            gapsX.push(pd.x[index] as Datum);

            // area gap must be surrounded by 0 otherwise it continues to next value
            // single value spikes in stacked graph should not have this
            gapsY.push(0);
            gapsX.push(pd.x[index + 1] as number - 1);
            return;
          }
        }
        gapsY.push(value);
        gapsX.push(pd.x[index] as Datum);
      });
      pd.y = gapsY;
      pd.x = gapsX;
    }
    const isBi = this.isBiMetric(metric);
    pd.customdata = pd.y.map(y => y == null ? null : UnitUtil.formatSI(Math.abs(y as number) - this.totalSumOffset, 2, isBi, metric));
    this.assignHovertemplate(pd);

    let ktm = tableData[uid];
    if (!ktm) {
      ktm = new KTM();
      tableData[uid] = ktm;
      if (item)
        ktm.key = metric.metric + item.metadata.name + item.metadata.uuid;
      else
        ktm.key = metric.metric;
      ktm.name = name;
      ktm.parent = meta.parent;
      ktm.metric = metric.label;
      ktm.uid = uid;
      ktm.props = {
        itemProps: this.box.properties?.reduce((prev, current) => ({ ...prev, [current.label]: current.values[uid] }), null as Record<string, GraphTablePropertyItem>)
      };

      if (ktm.isOthers()) {
        this.graphState.othersCount = this._itemsCountCurrentOthers;
        const itemsTotal = this._itemsCountCurrentOthers + this._itemsCountCurrentShown;
        if (this.box.uuids.length > itemsTotal) {
          this.graphState.othersTooltip = (this.box.uuids.length - itemsTotal) + ' items removed (no data)';
        } else {
          this.graphState.othersTooltip = null;
        }
      }
    }

    // compute metadata
    const rendered: Record<string, string | number> = {};
    if (item) {
      ktm.data[otherName] = item.metadata;

      for (const key in item.metadata) {
        if (Object.hasOwn(item.metadata, key)) {
          const val = item.metadata[key];
          rendered[key] = metric === this.box.peakMetric && key === 'avg' ? null : UnitUtil.roundValue(val, magnitude, metric?.unit, metric);
        }
      }
    }
    else {
      const metadata: TimeseriesMetadata = { name: name, min: 0, avg: 0, max: 0 };
      for (const element of serie) {
        const itemMeta = element.metadata;
        metadata.avg += itemMeta.avg;
        metadata.max += itemMeta.max;
      }
      if (metric.aggregate === METRIC_AGGREGATE.avg) {
        const count = serie.length;
        metadata.avg = metadata.avg / count;
        metadata.max = metadata.max / count;
      }
      ktm.data[otherName] = metadata;

      for (const key in metadata) {
        if (Object.hasOwn(metadata, key)) {
          const val = metadata[key];
          rendered[key] = UnitUtil.roundValue(val, magnitude, metric?.unit, metric);
        }
      }
    }

    ktm.rendered[otherName] = rendered;

    return pd;
  }

  /**
   * Decides if metric has base 2 or 10 unit conversion
   * @param metric optional metric with unit to check, uses first graph metric otherwise
   * @returns true if based 2
   */
  static isBiMetric(metric: Metric, maxValue: number) {
    return UnitUtil.isBiUnit(metric.unit) && maxValue > GraphPlotUtil.MIN_SI_VALUE;
  }

  /**
   * @see {@link isBiMetric}
   */
  isBiMetric(metric?: Metric) {
    return GraphPlotUtil.isBiMetric(metric || this.box.metrics[0], this.maxValue);
  }

  /**
   * Set hover template to passed plot data based on hover mode and aggregation
   * @param pd
   * @param hoverMode
   */
  static assignHoverTemplate(pd: Partial<PlotData>, hoverMode: Layout['hovermode']) {
    const meta: PlotDataMeta = pd.meta;
    if (hoverMode === 'closest') {
      if (meta.itemName) {
        pd.hovertemplate = `<b style='color: ${String(pd.line?.color)}'> ${meta.itemName}</b> <br><br> ${meta.metric}: <b>%{customdata}</b> <br> ${HOVER_X_STYLED} <extra></extra>`;
      } else {
        pd.hovertemplate = `<b style='color: ${String(pd.line?.color)}'> ${meta.metric}:</b> <b>%{customdata}</b> <br> ${HOVER_X_STYLED} <extra></extra>`;
      }
    } else {
      if (pd.hoverinfo === 'skip')
        pd.hovertemplate = null;
      else
        pd.hovertemplate = `<b style='color: ${String(pd.line?.color)}'> ${meta.name}:</b> <b>%{customdata}</b> <extra></extra>`;// <extra>${HOVER_X_FORMAT}</extra>`;
    }
  }

  /**
   * @see {@link assignHoverTemplate}
   * @param pd
   */
  assignHovertemplate(pd: Partial<PlotData>) {
    GraphPlotUtil.assignHoverTemplate(pd, this.graphState.hoverMode);
  }

  /**
   * Set axis tick format or compute for bi metrics
   * @param tblData get data for sum
   * @param plotData to filter visible plots
   * @param props graph properties
   * @param layout to assign ticks
   * @param maxValue minimal Y value to consider
   */
  static assignTickFormat(tblData: KTM[], plotData: Partial<PlotData>[], props: LayoutProps, layout: Partial<Layout>, maxValue: number) {
    if (GraphPlotUtil.isBiMetric(props.box.metrics[0], maxValue)) {
      let maxSum = 0;
      if (GraphPlotUtil.isSingleItem(props.box)) {
        const visibleData = plotData.length ? tblData.filter(ktm => plotData.find(GraphPlotUtil.traceMatcher(ktm.uid, GraphPlotUtil.SINGLE_ITEM)).visible === true) : tblData;
        maxSum = sumax(visibleData, GraphPlotUtil.SINGLE_ITEM, props.box.metrics.some(m => m.stacked));
      } else {
        for (const metric of props.box.metrics) {
          const visibleData = plotData.length ? tblData.filter(ktm => plotData.find(GraphPlotUtil.traceMatcher(ktm.uid, metric.metric))?.visible === true) : tblData;
          const sum = sumax(visibleData, metric.metric, metric.stacked);
          maxSum = Math.max(maxSum, sum);
        }
      }
      if (props.box.max) {
        maxSum = Math.max(maxSum, props.box.max);
      }
      if (maxValue) maxSum = Math.max(maxValue, maxSum);
      let reducedBi = maxSum;
      let power = -1;
      while (reducedBi >= 1024) {
        power++;
        reducedBi = reducedBi / 1024;
      }

      const sig2tmp = Number(String(reducedBi * 10).substring(0, 2));
      const significant2 = props.type === GraphType.modal ? Math.max(10, sig2tmp / 2) : sig2tmp;
      const vals: number[] = [];
      const texts: string[] = [];
      let step: number;
      if (significant2 <= 12) {
        step = 0.2;
      } else if (significant2 <= 28) {
        step = 0.5;
      } else if (significant2 <= 56) {
        step = 1;
      } else {// if (significant2 >= 57)
        step = 2;
      }
      const magnitudeStep = Math.pow(10, Math.floor(Math.log10(reducedBi)));
      const dtick = step * magnitudeStep;
      const magnitude = Math.pow(1024, power + 1);
      function sig(num: number) { return dtick < 1 ? num === Math.round(num) ? num : Number(num.toFixed(1)) : num; }
      let tick = sig(Math.round(reducedBi / dtick) * dtick);
      vals.push(tick * magnitude);
      if (String(tick).length > 3) {
        texts.push(tick / 1000 + UnitUtil.getSiSymbol(power + 1, true));
      } else
        texts.push(tick + UnitUtil.getSiSymbol(power, true));
      while ((tick = sig(tick - dtick)) > 0) {
        vals.push(tick * magnitude);
        texts.push(tick + UnitUtil.getSiSymbol(power, true));
      }
      vals.push(0);
      texts.push('0');
      layout.yaxis.tickvals = vals;
      layout.yaxis.ticktext = texts;
    }
    else
      layout.yaxis.tickformat = maxValue < GraphPlotUtil.MIN_SI_VALUE || !GraphPlotUtil.isSiPrefix(props.box.metrics[0].unit, props.type) ? TICK_FORMAT_FIXED : TICK_FORMAT_SI;

    layout.xaxis.showticklabels = !!tblData?.length;
  }

  /**
   * Should SI prefix be used
   * @param unit
   * @param graphType
   * @returns true for dashboards and non base units
   */
  static isSiPrefix(unit: Unit, graphType: GraphType) {
    return graphType === GraphType.dashboard || !UnitUtil.isBaseUnit(unit);
  }

}
