import { BOX_TYPE, CHART_TYPE, GRAPH_INTERVAL, METRIC_AGGREGATE } from "@xormon/common/constants/pageResponse.constants";
import { ChartType, FourGraphBox, GraphBaseParent, GraphTableProperty, Metric, MetricAggregate, MultiGraphBox, SingleGraphBox, SingleTimeRangeGraphBox } from "@xormon/common/pageResponse.dto";
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { ClassKey } from '@xormon/common/constants/class.constants';
import { MetricsWrapper } from "@xormon/service/metrics/MetricsWrapper";
import { ItemSingleProperty } from "@xormon/service/configuration/ItemPropertiesWrapper";
import { getDataSource } from "@xormon/config/dataSource";
import { ObjectItem } from "@xormon/entity/objectItem.entity";
import { Any, In } from "typeorm";
import { URL } from './URL';

export class GraphBuilder {

    #aggregated: boolean = false;
    #itemIds: string[] = [];
    #metrics: Partial<Metric>[] = [];
    #parent: GraphBaseParent;
    #label: string;
    #graphLabel: string;
    #overrideInterval: number;
    #properties: GraphTableProperty[] = [];
    #withoutDeleted: boolean = undefined;
    #skipNull: boolean = false;

    /**
     * @param _class class (storage, virtualization...)
     * @param hwType hw_type (vmware, nutanix...)
     * @param subsystem subsystem (vm, volume, pool...)
     */
    constructor(
        private _class: ClassKey,
        private hwType: HwTypeKey,
        private subsystem: string,
    ) { }

    /**
     * Adds a metric to the graph
     *
     * @param metric metric key
     * @param type chart type (line/area), default line
     * @param stacked stacked (true/false), default false
     * @param order metric order (number), default 0
     * @param color metric color, default palette
     * @param aggregate metric aggregated, default undefined
     * @returns GraphBuilder object
     */
    public addMetric(metric: string, type?: ChartType, stacked?: boolean, order?: number, color?: string, aggregate?: MetricAggregate) {
        let gMetric: Partial<Metric> = {
            metric: metric,
            type: type ? type : 'line',
            stacked: stacked ? stacked : false,
            order: order ? order : 0,
            color: color ? color : undefined,
            aggregate: aggregate ? aggregate : undefined
        };
        const definition = MetricsWrapper.getMetric(this._class, this.hwType, this.subsystem, metric);
        if (definition) {
            gMetric = {
                ...definition,
                ...gMetric
            };
        }
        this.#metrics.push(gMetric);
        return this;
    }

    /**
     * Adds item ids to the graph
     *
     * @param itemIds array of item ids
     * @returns GraphBuilder object
     */
    public addItems(itemIds: string[]) {
        this.#itemIds = itemIds;
        return this;
    }

    /**
     * Set graph to aggregated (n items, m metrics)
     *
     * @returns GraphBuilder object
     */
    public setAggregated() {
        this.#aggregated = true;
        return this;
    }

    setWithoutDeleted(withoutDeleted: boolean) {
        this.#withoutDeleted = withoutDeleted;
        return this;
    }

    setSkipNull(skipNull: boolean) {
        this.#skipNull = skipNull;
        return this;
    }

    getWithoutDeleted() {
        if (!this.#withoutDeleted) {
            if (this.#metrics.some(m => m.type === 'line' && this.#aggregated)) {
                return true;
            }
        } else {
            return this.#withoutDeleted;
        }
        return undefined;
    }

    /**
     * Set item parent type
     * After setting, a new column with a parent appears in the table below the graph
     *
     * @param parent GraphBaseParent { label: string, subsystem: string }
     * @returns GraphBuilder object
     */
    public setParent(parent: GraphBaseParent) {
        this.#parent = parent;
        return this;
    }

    /**
     * Set item label in table
     *
     * @param label label in table
     * @returns GraphBuilder object
     */
    public setLabel(label: string) {
        this.#label = label;
        return this;
    }

    /**
     * Set item label in table
     *
     * @param graphLabel label on top of a graph
     * @returns GraphBuilder object
     */
    public setGraphLabel(label: string) {
        this.#graphLabel = label;
        return this;
    }

    /**
     * Add property to be shown in table below the graph
     *
     * @param property GraphTableProperty
     * @returns GraphBuilder object
     */
    public addProperty(property: GraphTableProperty) {
        this.#properties.push(property);
        return this;
    }

    /**
     * Set override interval for timeseries data requests
     *
     * @param interval interval in minutes (1, 5, 60, 360, 1440)
     * @returns GraphBuilder object
     */
    public setOverrideInterval(interval: number) {
        this.#overrideInterval = interval;
        return this;
    }

    /**
     * Generate graph
     *
     * @returns FourGraphBox
     */
    public generateGraph(): FourGraphBox {
        return {
            type: BOX_TYPE.FourGraphBox,
            metrics: this.#metrics,
            uuids: this.#itemIds,
            aggregated: this.#aggregated,
            parent: this.#parent ? this.#parent : undefined,
            label: this.#label ? this.#label : undefined,
            overrideInterval: this.#overrideInterval ? this.#overrideInterval : undefined,
            properties: this.#properties.length > 0 ? this.#properties : undefined,
            withoutDeleted: this.getWithoutDeleted(),
            skipNull: this.#skipNull
        } as FourGraphBox;
    }

    public generateSingleGraph(interval: 'day' | 'week' | 'month' | 'year'): SingleGraphBox {
        return {
            type: BOX_TYPE.SingleGraphBox,
            metrics: this.#metrics,
            uuids: this.#itemIds,
            aggregated: this.#aggregated,
            parent: this.#parent ? this.#parent : undefined,
            label: this.#label ? this.#label : undefined,
            interval: interval,
            graphLabel: this.#graphLabel,
            overrideInterval: this.#overrideInterval ? this.#overrideInterval : undefined,
            properties: this.#properties.length > 0 ? this.#properties : undefined,
            withoutDeleted: this.getWithoutDeleted(),
            skipNull: this.#skipNull
        } as SingleGraphBox;
    }

    public static async addParentAsProperty(label: string, itemIds: string[], parentSubsystem: string): Promise<GraphTableProperty> {
        let parentValues: ItemSingleProperty = {};

        const items = await getDataSource().getRepository(ObjectItem).find({
            relations: {
                children: true
            }, where: {
                subsystem: parentSubsystem,
                children: {
                    child: Any(itemIds)
                }
            }
        });

        let parents: { [childId: string]: ObjectItem; } = {};
        for (const item of items) {
            for (const child of item.children) {
                parents[child.child] = item;
            }
        }

        for (const itemId of itemIds) {
            const parent = parents[itemId];
            parentValues[itemId] = {
                value: parent ? parent.label : null,
                url: parent ? URL.generate(parent.hw_type, parent.subsystem, parent.item_id) : null
            };
        }

        return {
            label: label,
            values: parentValues,
            search: true
        };
    }
}