import { BOX_TYPE, CHART_TYPE, METRIC_AGGREGATE } from "@const/pageResponse.constants";
import { Metric, GraphBaseParent, GraphTableProperty, Tab, Help, Box, FourGraphBox, SingleGraphBox, MultiGraphBox, GraphBaseInterval, GraphInterval, SingleTimeRangeGraphBox } from "@dto/pageResponse.dto";
import { HwTypeKey } from '@const/hwTypeKey.constants';
import { ClassKey } from '@const/class.constants';
import { GraphBuilder } from "./GraphBuilder";
import { TimeseriesCustom } from "@dto/timeseriesRequest.dto";
import { Color } from "@const/color.constants";
import { Prediction } from "@xormon/service/metrics/Prediction";
import { MetricsWrapper } from "@xormon/service/metrics/MetricsWrapper";

export type MetricWithDefault = Partial<Metric> & { default?: string; };
type MetricParamsDefault = Partial<MetricWithDefault>;
export enum MPDefault {
    AREA = "area",
    LINE = "line",
    AREA_STACKED = "area_stacked",
    LINE_STACKED = "line_stacked",
    READ_LINE_AGGR = "r_line_aggr",
    WRITE_LINE_AGGR = "w_line_aggr",
    READ_LINE = "r_line",
    WRITE_LINE = "w_line",
    LINE_AGGR = "line_aggr",
    AREA_AGGR = "area_aggr",
}

export const defaultPicker: { [key in MPDefault]: MetricParamsDefault } = {
    [MPDefault.AREA]: {
        type: CHART_TYPE.area,
        order: 0,
        stacked: false
    },
    [MPDefault.LINE]: {
        type: CHART_TYPE.line,
        order: 0,
        stacked: false
    },
    [MPDefault.AREA_STACKED]: {
        type: CHART_TYPE.area,
        order: 0,
        stacked: true
    },
    [MPDefault.LINE_STACKED]: {
        type: CHART_TYPE.line,
        order: 0,
        stacked: true
    },
    [MPDefault.READ_LINE_AGGR]: {
        type: CHART_TYPE.line,
        order: -1,
        stacked: false,
        color: Color.metric.read,
        aggregate: METRIC_AGGREGATE.items
    },
    [MPDefault.WRITE_LINE_AGGR]: {
        type: CHART_TYPE.line,
        order: 0,
        stacked: false,
        color: Color.metric.write,
        aggregate: METRIC_AGGREGATE.items
    },
    [MPDefault.READ_LINE]: {
        type: CHART_TYPE.line,
        order: -1,
        stacked: false,
        color: Color.metric.read,
    },
    [MPDefault.WRITE_LINE]: {
        type: CHART_TYPE.line,
        order: 0,
        stacked: false,
        color: Color.metric.write,
    },
    [MPDefault.LINE_AGGR]: {
        type: CHART_TYPE.line,
        order: 0,
        stacked: false,
        aggregate: METRIC_AGGREGATE.items
    },
    [MPDefault.AREA_AGGR]: {
        type: CHART_TYPE.area,
        order: 0,
        stacked: false,
        aggregate: METRIC_AGGREGATE.items
    },
};
export function setDefaults(mp: MetricWithDefault) {
    if (mp.default) {
        const { default: _, ...rest } = mp;
        return { ...defaultPicker[mp.default], ...rest };
    } else if (mp.color == null && mp.order == null && mp.stacked == null) {
        return { ...defaultPicker[MPDefault.LINE] };
    }
    return mp;
}

export type TabOptions = {
    label?: string;
    graphLabel?: string;
    parent?: GraphBaseParent | null;
    setAggregated?: boolean;
    tabId?: string;
    overrideInterval?: number;
    minInterval?: number;
    help?: Help;
    skipNull?: boolean;
    properties?: GraphTableProperty[];
    withoutDeleted?: boolean;
    custom?: TimeseriesCustom;
};

export type PredictionSpec = {
    metric?: string;
    color?: string;
    order?: number;
    graphLabel?: string;
    other_metrics?: string[];
    command: 'predict_cpu' | 'predict_capacity' | 'predict_vm' | 'predict_memory';
    frequency: '5m' | '20m' | '1h' | '6h' | '1d';
    interval: 'year' | 'month';
    max: number;
};

export class TabFactory {
    private tabs: Tab[] = [];
    private subtabGroups: { [tabTitle: string]: Tab; } = {};
    constructor(private _class: ClassKey, private hwType: HwTypeKey, private subsystem: string, private itemIds: string[]) { }

    private buildGraphBuilder(mp: MetricWithDefault[] | MetricWithDefault, options: TabOptions = {}): GraphBuilder {
        const { label, graphLabel, parent, setAggregated, overrideInterval, minInterval, skipNull, properties, withoutDeleted, custom } = options;

        const gb = new GraphBuilder(this._class, this.hwType, this.subsystem)
            .addItems(this.itemIds);

        if (label) gb.setLabel(label);
        if (graphLabel) gb.setGraphLabel(graphLabel);
        if (parent) gb.setParent(parent);
        if (setAggregated) gb.setAggregated();
        if (overrideInterval) gb.setOverrideInterval(overrideInterval);
        if (minInterval) gb.setMinInterval(minInterval);
        if (skipNull) gb.setSkipNull(skipNull);
        if (properties) properties.forEach(p => gb.addProperty(p));
        if (withoutDeleted != null) gb.setWithoutDeleted(withoutDeleted);
        if (custom) gb.setCustom(custom);

        const metrics = (Array.isArray(mp) ? mp : [mp]).map(setDefaults);
        for (const p of metrics) {
            gb.addMetric(p.metric, p.type, p.stacked, p.order, p.color, p.aggregate, undefined, undefined, p.label, p.longLabel);
        }

        return gb;
    }

    /**
     * Build a box (FourGraphBox, SingleGraphBox or MultiGraphBox) without wrapping it in a
     * tab, so it can be combined with other boxes (e.g. built over a different item-id set
     * via setItems) inside addContentTab.
     */
    public buildBox(mp: MetricWithDefault[] | MetricWithDefault, type: typeof BOX_TYPE.FourGraphBox, param?: undefined, options?: TabOptions): FourGraphBox;
    public buildBox(mp: MetricWithDefault[] | MetricWithDefault, type: typeof BOX_TYPE.SingleGraphBox, param: 'day' | 'week' | 'month' | 'year', options?: TabOptions): SingleGraphBox;
    public buildBox(mp: MetricWithDefault[] | MetricWithDefault, type: typeof BOX_TYPE.MultiGraphBox, param: GraphInterval[], options?: TabOptions): MultiGraphBox<GraphBaseInterval>;
    public buildBox(mp: MetricWithDefault[] | MetricWithDefault, type: typeof BOX_TYPE.SingleTimeRangeGraphBox, param: { start: number; end: number; }, options?: TabOptions): SingleTimeRangeGraphBox;
    public buildBox(mp: MetricWithDefault[] | MetricWithDefault, type: string, param?: any, options: TabOptions = {}): FourGraphBox | SingleGraphBox | MultiGraphBox<GraphBaseInterval> | SingleTimeRangeGraphBox {
        const gb = this.buildGraphBuilder(mp, options);
        switch (type) {
            case BOX_TYPE.SingleGraphBox: return gb.generateSingleGraph(param);
            case BOX_TYPE.MultiGraphBox: return gb.generateMultiGraph(param);
            case BOX_TYPE.SingleTimeRangeGraphBox: return gb.generateTimeRangeGraph(param.start, param.end);
            case BOX_TYPE.FourGraphBox:
            default: return gb.generateGraph();
        }
    }

    createTab = (title: string, mp: MetricWithDefault[] | MetricWithDefault, options: TabOptions = {}) => {
        return {
            title: title,
            tabId: options.tabId,
            subsystem: this.subsystem,
            content: [
                this.buildBox(mp, BOX_TYPE.FourGraphBox, undefined, { ...options, graphLabel: options.graphLabel ?? title })
            ],
            help: options.help
        };
    };

    /**
     * Build a bare interval graph (no box `type`), for embedding inside a custom
     * MultiGraphBox.graphs array assembled by the caller (e.g. combining graphs
     * over different item-id sets/subsystems at the same interval).
     */
    public buildIntervalGraph(mp: MetricWithDefault[] | MetricWithDefault, interval: GraphInterval, options: TabOptions = {}): GraphBaseInterval {
        return this.buildGraphBuilder(mp, options).generateIntervalGraph(interval);
    }

    /**
     * Add tab with a MultiGraphBox (multiple graphs at different intervals, e.g. month + year).
     */
    public addMultiIntervalTab(title: string, mp: MetricWithDefault[] | MetricWithDefault, intervals: GraphInterval[], options: TabOptions = {}) {
        this.tabs.push({
            title: title,
            tabId: options.tabId,
            subsystem: this.subsystem,
            content: [this.buildBox(mp, BOX_TYPE.MultiGraphBox, intervals, { ...options, graphLabel: options.graphLabel ?? title })],
            help: options.help
        });
    }

    public addTab(title: string, mp: MetricWithDefault[] | MetricWithDefault, options?: Omit<TabOptions, "overrideInterval">) {
        this.tabs.push(this.createTab(title, mp, options));
    }

    private buildPredictionMetric(metricKey: string, color?: string, order?: number): Metric {
        const definition = MetricsWrapper.getMetric(this._class, this.hwType, this.subsystem, metricKey);
        return {
            metric: metricKey,
            type: 'line',
            stacked: false,
            order: order ?? 0,
            color: color ?? Color.palette.redDark,
            ...definition,
            ...(color ? { color } : {}),
            ...(order != null ? { order } : {}),
        } as Metric;
    }

    private async buildPredictionBoxes(mp: MetricWithDefault[] | MetricWithDefault, predictions: PredictionSpec[]) {
        const metrics = Array.isArray(mp) ? mp : [mp];
        const itemId = this.itemIds[0];
        const boxes = [];
        for (const spec of predictions) {
            const metricKey = spec.metric ?? metrics[0].metric;
            boxes.push(await Prediction.generatePredictionBox({
                item_id: itemId,
                graphLabel: spec.graphLabel,
                metric: this.buildPredictionMetric(metricKey, spec.color, spec.order),
                other_metrics: (spec.other_metrics ?? []).map(m => this.buildPredictionMetric(m)),
                command: spec.command,
                frequency: spec.frequency,
                interval: spec.interval,
                max: spec.max,
            }));
        }
        return boxes;
    }

    public async addTabWithPredictions(title: string, mp: MetricWithDefault[] | MetricWithDefault, predictions: PredictionSpec[], options?: TabOptions) {
        const tab = this.createTab(title, mp, options);
        tab.content.push(...(await this.buildPredictionBoxes(mp, predictions)));
        this.tabs.push(tab);
    }

    public async addSubtabWithPredictions(parentTabTitle: string, tabId: string, title: string, mp: MetricWithDefault[] | MetricWithDefault, predictions: PredictionSpec[], options?: Pick<TabOptions, "label" | "parent" | "setAggregated" | "help" | "skipNull">) {
        const tab = this.createTab(title, mp, { ...options, tabId });
        tab.content.push(...(await this.buildPredictionBoxes(mp, predictions)));
        this.getOrCreateSubtabGroup(parentTabTitle).subTabs.push(tab);
    }

    private getOrCreateSubtabGroup(parentTabTitle: string): Tab & { subTabs: Tab[]; } {
        let group = this.subtabGroups[parentTabTitle];
        if (!group) {
            group = { title: parentTabTitle, subsystem: this.subsystem, content: [], subTabs: [] };
            this.subtabGroups[parentTabTitle] = group;
            this.tabs.push(group);
        }
        return group as Tab & { subTabs: Tab[]; };
    }

    /**
     * Wrap pre-built box content (TableBox, HsTableBox, HeatmapBox, SummaryBox,
     * MirrorBox, ...) into a tab, e.g. configuration tables, health status
     * or heatmap boxes built by Table/Heatmap/Summary/HealthStatus helpers.
     */
    private wrapContentTab(title: string, content: Box[], options: Pick<TabOptions, "tabId" | "help"> = {}): Tab {
        const { tabId, help } = options;
        return {
            title: title,
            tabId: tabId,
            subsystem: this.subsystem,
            content: content,
            help: help
        };
    }

    public addContentTab(title: string, content: Box[], options?: Pick<TabOptions, "tabId" | "help">) {
        this.tabs.push(this.wrapContentTab(title, content, options));
    }

    public addContentSubtab(parentTabTitle: string, tabId: string, title: string, content: Box[], options?: Pick<TabOptions, "help">) {
        this.getOrCreateSubtabGroup(parentTabTitle).subTabs.push(this.wrapContentTab(title, content, { ...options, tabId }));
    }

    public addSubtab(parentTabTitle: string, tabId: string, title: string, mp: MetricWithDefault[] | MetricWithDefault, options?: Pick<TabOptions, "label" | "parent" | "setAggregated" | "help" | "skipNull" | "properties">) {
        this.getOrCreateSubtabGroup(parentTabTitle).subTabs.push(this.createTab(title, mp, { ...options, tabId }));
    }

    /**
     * Add tab with override interval for timeseries data requests
     *
     * @param title tab title
     * @param mp metric configuration
     * @param overrideInterval interval in minutes (1, 5, 60, 360, 1440)
     * @param label graph label
     * @param parent parent configuration
     * @param setAggregated whether to aggregate data
     */
    public addTabWithInterval(title: string, mp: MetricWithDefault[] | MetricWithDefault, overrideInterval: number, options?: Pick<TabOptions, "label" | "parent" | "setAggregated">) {
        this.tabs.push(this.createTab(title, mp, { ...options, overrideInterval }));
    }

    /**
     * Add tab with a SingleGraphBox (single big graph with a fixed interval), as
     * opposed to the default FourGraphBox used by addTab.
     */
    public addSingleGraphTab(title: string, mp: MetricWithDefault[] | MetricWithDefault, interval: 'day' | 'week' | 'month' | 'year', options: TabOptions = {}) {
        this.tabs.push({
            title: title,
            tabId: options.tabId,
            subsystem: this.subsystem,
            content: [this.buildBox(mp, BOX_TYPE.SingleGraphBox, interval, options)],
            help: options.help
        });
    }

    public getTabs() {
        return this.tabs;
    }

    public setItems(itemIds: string[]) {
        this.itemIds = itemIds;
    }

    public setSubsystem(subsystem: string) {
        this.subsystem = subsystem;
    }

    public clearFactory() {
        this.tabs = [];
        this.subtabGroups = {};
    }
}