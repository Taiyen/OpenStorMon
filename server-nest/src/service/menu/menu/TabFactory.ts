import { CHART_TYPE, METRIC_AGGREGATE } from "@xormon/common/constants/pageResponse.constants";
import { Metric, GraphBaseParent, Tab, Help } from "@xormon/common/pageResponse.dto";
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { ClassKey } from '@xormon/common/constants/class.constants';
import { GraphBuilder } from "./GraphBuilder";
import { Color } from "@const/color.constants";

type MetricWithDefault = Partial<Metric> & { default?: string };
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
        type: CHART_TYPE.line,
        order: 0,
        stacked: false,
        aggregate: METRIC_AGGREGATE.items
    },
}
export class TabFactory {
    private tabs: Tab[] = [];
    private subtabTabs: { [tabTitle: string]: Tab[] } = {};
    constructor(private _class: ClassKey, private hwType: HwTypeKey, private subsystem: string, private itemIds: string[]) { }
    createTab = (title: string, mp: MetricWithDefault[] | MetricWithDefault, label?: string, parent?: GraphBaseParent, setAggregated?: boolean, tabId?: string, overrideInterval?: number, help?: Help, skipNull?: boolean) => {

        const gb = new GraphBuilder(this._class, this.hwType, this.subsystem)
            .addItems(this.itemIds);

        if (label) gb.setLabel(label);
        if (parent) gb.setParent(parent);
        if (setAggregated) gb.setAggregated();
        if (overrideInterval) gb.setOverrideInterval(overrideInterval);
        if (skipNull) gb.setSkipNull(skipNull);

        if (Array.isArray(mp)) {
            const metrics = mp.map(this.setDefaults);
            for (const p of metrics) {
                gb.addMetric(p.metric, p.type, p.stacked, p.order, p.color);
            }
        } else {
            const metric = this.setDefaults(mp);
            gb.addMetric(metric.metric, metric.type, metric.stacked, metric.order, metric.color);
        }

        return {
            title: title,
            tabId: tabId,
            content: [
                gb.generateGraph()
            ],
            help: help
        }
    }

    public addTab(title: string, mp: MetricWithDefault[] | MetricWithDefault, label?: string, parent?: GraphBaseParent, setAggregated?: boolean, tabId?: string, help?: Help, skipNull?: boolean) {
        this.tabs.push(this.createTab(title, mp, label, parent, setAggregated, tabId, undefined, help, skipNull));
    }

    public addSubtab(parentTabTitle: string, tabId: string, title: string, mp: MetricWithDefault[] | MetricWithDefault, label?: string, parent?: GraphBaseParent, setAggregated?: boolean) {
        if (!this.subtabTabs[parentTabTitle]) this.subtabTabs[parentTabTitle] = [];
        this.subtabTabs[parentTabTitle].push(this.createTab(title, mp, label, parent, setAggregated, tabId));
    }

    public getSubtabs() {
        const tabs: Tab[] = [];
        for (const tabTitle in this.subtabTabs) {
            tabs.push({
                title: tabTitle,
                content: [],
                subTabs: this.subtabTabs[tabTitle]
            });
        }
        return tabs;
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
    public addTabWithInterval(title: string, mp: MetricWithDefault[] | MetricWithDefault, overrideInterval: number, label?: string, parent?: GraphBaseParent, setAggregated?: boolean) {
        this.tabs.push(this.createTab(title, mp, label, parent, setAggregated, undefined, overrideInterval));
    }

    public getTabs() {
        return this.tabs;
    }

    private setDefaults(mp: MetricWithDefault) {
        if (mp.default) {
            return { ...defaultPicker[mp.default], ...mp };
        } else if (!(mp.color || mp.order === 0 || mp.order || mp.stacked !== null || mp.stacked !== undefined)) {
            return { ...defaultPicker[MPDefault.LINE] };
        }
        return mp;
    }

    public setItems(itemIds: string[]) {
        this.itemIds = itemIds;
    }

    public setSubsystem(subsystem: string) {
        this.subsystem = subsystem;
    }

    public clearFactory() {
        this.tabs = [];
        this.subtabTabs = {};
    }
}