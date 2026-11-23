import { BOX_TYPE, CHART_TYPE, GRAPH_INTERVAL, METRIC_AGGREGATE } from "@const/pageResponse.constants";
import { ChartType, FourGraphBox, GraphBaseInterval, GraphBaseParent, GraphInterval, GraphTableProperty, IWithUnit, Metric, MetricAggregate, MultiGraphBox, PerformanceBox, PerformanceColumn, SingleGraphBox, SingleTimeRangeGraphBox } from "@dto/pageResponse.dto";
import { HwTypeKey, OS_AGENT_HW_TYPES } from '@const/hwTypeKey.constants';
import { ClassKey } from '@const/class.constants';
import { MetricsWrapper } from "@xormon/service/metrics/MetricsWrapper";
import { ItemPropertiesWrapper, ItemSingleProperty } from "@xormon/service/configuration/ItemPropertiesWrapper";
import { getDataSource } from "@xormon/config/dataSource";
import { ObjectItem } from "@entity/objectItem.entity";
import { Any, FindOptionsRelations, In } from "typeorm";
import { URL } from './URL';
import { Color } from "@const/color.constants";
import { TimeseriesCustom } from "@dto/timeseriesRequest.dto";

export class GraphBuilder {

    // classes that define shared metrics at class level (San.metrics...) - the pre-TabFactory pages looked them up there
    private static readonly CLASS_LEVEL_METRIC_CLASSES: ClassKey[] = [ClassKey.STORAGE, ClassKey.SAN, ClassKey.LAN];

    #aggregated: boolean = false;
    #itemIds: string[] = [];
    #metrics: Partial<Metric>[] = [];
    // metrics without a definition on the builder's own subsystem (possibly OS agent metrics, see resolveAgentMetricDefinitions)
    #undefinedMetrics: Set<string> = new Set();
    #parent: GraphBaseParent;
    #label: string;
    #graphLabel: string;
    #overrideInterval: number;
    #minInterval?: number;
    #properties: GraphTableProperty[] = [];
    #withoutDeleted: boolean = undefined;
    #skipNull: boolean = false;
    #custom: TimeseriesCustom = undefined;
    #filterProperties: string[] = [];
    #timeRanges: GraphInterval[] = [];
    #nameColumnLabel: string = undefined;
    #url: boolean = false;
    #itemLabel: string = undefined;
    #tab: string = undefined;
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
     * @param legendOnly if true, metric is shown only in the table, not charted, default undefined
     * @param thermometer if true, table column is shown as a thermometer bar, default undefined
     * @param label label overriding the one from the metric definition, default undefined
     * @param longLabel long label overriding the one from the metric definition, default undefined
     * @returns GraphBuilder object
     */
    public addMetric(metric: string, type?: ChartType, stacked?: boolean, order?: number, color?: string, aggregate?: MetricAggregate, legendOnly?: boolean, thermometer?: boolean, label?: string, longLabel?: string) {
        const chartType = type ? type : 'line';
        let calculatedType = chartType;
        if (chartType.toString().includes('line')) {
            calculatedType = 'line';
        } else if (chartType.toString().includes('area')) {
            calculatedType = 'area';
        }

        let gMetric: Partial<Metric> = {
            metric: metric,
            type: calculatedType,
            stacked: stacked ? stacked : false,
            order: order ? order : 0,
            aggregate: aggregate ? aggregate : undefined,
            legendOnly: legendOnly ? legendOnly : undefined,
            thermometer: thermometer ? thermometer : undefined,
            // explicit labels win over the registry definition, but must not overwrite it with undefined
            ...(label !== undefined && { label }),
            ...(longLabel !== undefined && { longLabel }),
        };
        let definition = MetricsWrapper.getMetric(this._class, this.hwType, this.subsystem, metric);
        if (!definition?.metric) {
            // the hw type/subsystem doesn't register the metric (e.g. totals pages spanning hw types, or a subsystem
            // without a definition): fall back to the class-level definition, as the pre-TabFactory pages did
            const classDefinition = GraphBuilder.CLASS_LEVEL_METRIC_CLASSES.includes(this._class)
                ? MetricsWrapper.getClassMetric(this._class, metric)
                : undefined;
            if (classDefinition?.metric) {
                definition = classDefinition;
            } else {
                this.#undefinedMetrics.add(metric);
            }
        }
        if (definition) {
            gMetric = {
                ...definition,
                ...gMetric
            };
        }

        // Stacked metrics render as a filled/stacked area on the frontend regardless of `type`,
        // so the color variant must follow the effective (rendered) type, not the declared one.
        const effectiveType = gMetric.stacked ? 'area' : calculatedType;

        let calculatedColor = gMetric.color ? gMetric.color : color ? color : undefined;
        if (calculatedColor && !gMetric.forceColor) {
            calculatedColor = Color.graphColors[effectiveType]?.[calculatedColor] ?? calculatedColor;
        }
        gMetric.color = calculatedColor;

        this.#metrics.push(gMetric);
        return this;
    }

    /**
     * Returns the metrics added so far, merged with their registry definitions
     *
     * @returns merged metrics
     */
    public getMetrics(): Partial<Metric>[] {
        return this.#metrics;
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

    /**
     * Custom timeseries source (e.g. netflow), sent as TimeseriesRequestDTO.custom
     */
    setCustom(custom: TimeseriesCustom) {
        this.#custom = custom;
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

    public getItemIds() {
        return [...this.#itemIds];
    }

    /**
     * Set minimum interval for the graph's data points (e.g. 60 to force hourly buckets)
     *
     * @param minInterval interval in minutes
     * @returns GraphBuilder object
     */
    public setMinInterval(minInterval: number) {
        this.#minInterval = minInterval;
        return this;
    }

    /**
     * Generate graph
     *
     * @returns FourGraphBox
     */
    public generateGraph(): FourGraphBox {
        // If there is only single metric and it is a line chart, set its color to primary if not forced and not aggregated
        if (this.#metrics.length === 1 && this.#metrics[0].type === 'line' && !this.#metrics[0].forceColor && !this.#aggregated) {
            this.#metrics[0].color = Color.metric.primary;
        }
        return {
            type: BOX_TYPE.FourGraphBox,
            metrics: this.#metrics,
            uuids: this.#itemIds,
            aggregated: this.#aggregated,
            parent: this.#parent ? this.#parent : undefined,
            label: this.#label ? this.#label : undefined,
            graphLabel: this.#graphLabel,
            overrideInterval: this.#overrideInterval ? this.#overrideInterval : undefined,
            minInterval: this.#minInterval ? this.#minInterval : undefined,
            properties: this.#properties.length > 0 ? this.#properties : undefined,
            withoutDeleted: this.getWithoutDeleted(),
            skipNull: this.#skipNull,
            custom: this.#custom
        } as FourGraphBox;
    }

    /**
     * Specify which property labels (from addProperty() / addParentAsProperty())
     * should render as sidebar filter panels in the PerformanceBox UI.
     * When empty, no sidebar filter panels are shown.
     *
     * @param props array of property labels to expose as filters
     * @returns GraphBuilder object
     */
    public setFilterProperties(props: string[]) {
        this.#filterProperties = props;
        return this;
    }

    /**
     * Set the selectable time ranges for the PerformanceBox time range selector.
     * Defaults to all four intervals when not set.
     *
     * @param ranges array of GraphInterval values ('day' | 'week' | 'month' | 'year')
     * @returns GraphBuilder object
     */
    public setTimeRanges(ranges: GraphInterval[]) {
        this.#timeRanges = ranges;
        return this;
    }

    /**
     * Override the default 'Name' column header in the item table.
     * @param label e.g. 'PID'
     */
    public setNameColumnLabel(label: string) {
        this.#nameColumnLabel = label;
        return this;
    }

    /**
     * Plural noun of the items (e.g. 'VMs') shown in the "Only X out of Y are displayed" footer of the PerformanceBox.
     *
     * @param itemLabel plural noun
     * @returns GraphBuilder object
     */
    public setItemLabel(itemLabel: string) {
        this.#itemLabel = itemLabel;
        return this;
    }

    /**
     * Tab of the page the PerformanceBox belongs to, so the filter endpoint can rebuild the right box when a page has several.
     *
     * @param tab tab title
     * @returns GraphBuilder object
     */
    public setTab(tab: string) {
        this.#tab = tab;
        return this;
    }

    /**
     * Make each item's name in the Performance Box table link to that item's own detail page.
     *
     * @returns GraphBuilder object
     */
    public addUrl() {
        this.#url = true;
        return this;
    }

    /**
     * Build a GraphTableProperty backed by ObjectItem.createdAt (first-seen timestamp).
     * @param label column header label, e.g. 'Start'
     * @param itemIds list of item_id values to look up
     */
    public static async addCreatedAtAsProperty(label: string, itemIds: string[]): Promise<GraphTableProperty> {
        const items = await getDataSource().getRepository(ObjectItem).findBy({ item_id: In(itemIds) });
        const values: ItemSingleProperty = {};
        for (const item of items) {
            values[item.item_id] = { value: item.createdAt ? item.createdAt.toISOString() : null };
        }
        return { label, values };
    }

    /**
     * Metrics the builder's own subsystem doesn't define can be OS agent metrics, which PerformanceBuilder
     * reads through the agent mapping. Takes their definitions from the OS agents' server metrics, so the
     * column is described even when none of the items has an agent mapped (its values are then empty).
     */
    private async resolveAgentMetricDefinitions(): Promise<void> {
        if (this.#undefinedMetrics.size === 0) {
            return;
        }
        const agentMetrics = await MetricsWrapper.getMetrics(OS_AGENT_HW_TYPES, 'server');
        for (const metric of this.#metrics.filter(m => m.metric && this.#undefinedMetrics.has(m.metric))) {
            const definition = agentMetrics.find(agentMetric => agentMetric.metric === metric.metric);
            if (definition) {
                // explicitly set properties of the builder's metric win over the definition, as in addMetric
                Object.assign(metric, { ...definition, ...Object.fromEntries(Object.entries(metric).filter(([, value]) => value !== undefined)) });
            }
        }
    }

    public async generatePerformanceBox(): Promise<PerformanceBox> {
        await this.resolveAgentMetricDefinitions();
        // For a single-item box, PerformanceBox renders one row/series per metric column, so the
        // semantic Color.metric.read/write pair (shared by all metrics) would collapse every column
        // to the same red or blue. Override with the indexed Color.colors palette instead, so each
        // metric column gets a visually distinct color. For multi-item boxes, clear metric.color
        // (dropping any semantic color inherited from the metric definition) so the frontend's
        // stable per-item colorMap (one color per device, shared across all metric panels) is used
        // instead - otherwise the same device would get a different color in each panel, since a
        // fixed metric.color is only based on the metric itself, not the device.
        const metrics = (this.#itemIds.length <= 1 || this.#aggregated)
            ? this.#metrics.map((m, i) => ({ ...m, color: Color.getIndexColor(i) }))
            : this.#metrics.map(m => ({ ...m, color: undefined }));

        let nameUrls: Record<string, string> | undefined = undefined;
        if (this.#url) {
            const items = await getDataSource().getRepository(ObjectItem).findBy({ item_id: In(this.#itemIds) });
            nameUrls = {};
            for (const item of items) {
                nameUrls[item.item_id] = URL.generate(item.hw_type, item.subsystem, item.item_id);
            }
        }

        return {
            type: BOX_TYPE.PerformanceBox,
            metrics: metrics,
            uuids: this.#itemIds,
            aggregated: this.#aggregated,
            parent: this.#parent ? this.#parent : undefined,
            label: this.#label ? this.#label : undefined,
            overrideInterval: this.#overrideInterval ? this.#overrideInterval : undefined,
            properties: this.#properties.length > 0 ? this.#properties : undefined,
            withoutDeleted: this.getWithoutDeleted(),
            columns: metrics.map(m => ({ metric: m.metric, label: m.longLabel ? m.longLabel : m.label, unit: m.unit, shortcut: m.shortcut, defaultPrefix: m.defaultPrefix, decimal: m.defaultPrecision, thermometer: m.thermometer } as PerformanceColumn)),
            filterProperties: this.#filterProperties.length > 0 ? this.#filterProperties : undefined,
            timeRanges: this.#timeRanges.length > 0 ? this.#timeRanges : undefined,
            nameColumnLabel: this.#nameColumnLabel ? this.#nameColumnLabel : undefined,
            nameUrls: nameUrls,
            itemLabel: this.#itemLabel,
            tab: this.#tab,
        } as PerformanceBox;
    }


    public generateSingleGraph(interval: 'day' | 'week' | 'month' | 'year'): SingleGraphBox {
        // If there is only single metric and it is a line chart, set its color to primary if not forced and not aggregated
        if (this.#metrics.length === 1 && this.#metrics[0].type === 'line' && !this.#metrics[0].forceColor && !this.#aggregated) {
            this.#metrics[0].color = Color.metric.primary;
        }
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
            skipNull: this.#skipNull,
            custom: this.#custom
        } as SingleGraphBox;
    }

    /**
     * Generate a single graph over an absolute time range (start/end), as opposed to the
     * interval-based generateSingleGraph.
     *
     * @param start range start (epoch seconds)
     * @param end range end (epoch seconds)
     * @returns SingleTimeRangeGraphBox
     */
    public generateTimeRangeGraph(start: number, end: number): SingleTimeRangeGraphBox {
        // If there is only single metric and it is a line chart, set its color to primary if not forced and not aggregated
        if (this.#metrics.length === 1 && this.#metrics[0].type === 'line' && !this.#metrics[0].forceColor && !this.#aggregated) {
            this.#metrics[0].color = Color.metric.primary;
        }
        return {
            type: BOX_TYPE.SingleTimeRangeGraphBox,
            metrics: this.#metrics,
            uuids: this.#itemIds,
            aggregated: this.#aggregated,
            parent: this.#parent ? this.#parent : undefined,
            label: this.#label ? this.#label : undefined,
            graphLabel: this.#graphLabel,
            start: start,
            end: end,
            overrideInterval: this.#overrideInterval ? this.#overrideInterval : undefined,
            properties: this.#properties.length > 0 ? this.#properties : undefined,
            withoutDeleted: this.getWithoutDeleted(),
            skipNull: this.#skipNull,
            custom: this.#custom
        } as SingleTimeRangeGraphBox;
    }

    /**
     * Generate a bare interval graph (no box `type`), for embedding inside a MultiGraphBox.graphs array
     *
     * @param interval graph interval (day/week/month/year)
     * @returns GraphBaseInterval
     */
    public generateIntervalGraph(interval: GraphInterval): GraphBaseInterval {
        if (this.#metrics.length === 1 && this.#metrics[0].type === 'line' && !this.#metrics[0].forceColor && !this.#aggregated) {
            this.#metrics[0].color = Color.metric.primary;
        }
        return {
            metrics: this.#metrics,
            uuids: this.#itemIds,
            aggregated: this.#aggregated,
            parent: this.#parent ? this.#parent : undefined,
            label: this.#label ? this.#label : undefined,
            graphLabel: this.#graphLabel,
            interval: interval,
            properties: this.#properties.length > 0 ? this.#properties : undefined,
            withoutDeleted: this.getWithoutDeleted(),
            skipNull: this.#skipNull,
            custom: this.#custom
        } as GraphBaseInterval;
    }

    /**
     * Generate a MultiGraphBox (multiple graphs at different intervals, e.g. month + year)
     *
     * @param intervals graph intervals to include
     * @returns MultiGraphBox
     */
    public generateMultiGraph(intervals: GraphInterval[]): MultiGraphBox<GraphBaseInterval> {
        return {
            type: BOX_TYPE.MultiGraphBox,
            graphs: intervals.map(interval => this.generateIntervalGraph(interval)),
        } as MultiGraphBox<GraphBaseInterval>;
    }

    /**
     * Resolve item ids from children of a parent item in a given subsystem, optionally
     * translating each child through a relation (e.g. child -> child.agent.agent_id)
     *
     * @param options.parentId parent item id
     * @param options.hwType hw_type filter for the children (optional)
     * @param options.subsystem subsystem of the children to look up
     * @param options.relations extra relations to join (e.g. { agent: true })
     * @param options.map maps a found item to an id, default item => item.item_id
     * @param options.postFilter optionally filters/transforms the raw items before mapping to ids
     *   (e.g. ACL filtering), applied after the query and before `map`
     * @returns resolved item ids
     */
    public static async resolveItemIds(options: {
        parentId: string;
        hwType?: string;
        subsystem: string;
        relations?: FindOptionsRelations<ObjectItem>;
        map?: (item: ObjectItem) => string | undefined;
        withDeleted?: boolean;
        postFilter?: (items: ObjectItem[]) => Promise<ObjectItem[]> | ObjectItem[];
    }): Promise<string[]> {
        const { parentId, hwType, subsystem, relations, map = (item: ObjectItem) => item.item_id, withDeleted, postFilter } = options;
        let items = await getDataSource().getRepository(ObjectItem).find({
            relations,
            where: {
                hw_type: hwType,
                subsystem,
                parents: {
                    parent: parentId
                }
            },
            withDeleted
        });
        if (postFilter) {
            items = await postFilter(items);
        }
        return items.map(map).filter((id): id is string => !!id);
    }

    public static async addParentAsProperty(label: string, itemIds: string[], parentSubsystem: string, groupId?: string): Promise<GraphTableProperty> {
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
                url: parent ? URL.generate(parent.hw_type, parent.subsystem, parent.item_id, undefined, undefined, groupId) : null
            };
        }

        return {
            label: label,
            values: parentValues,
            search: true
        };
    }

    public static async addPropertyAsProperty(label: string, itemIds: string[], propertyName: string, search: boolean = true, unitConfig?: Partial<IWithUnit> & { decimal?: number }): Promise<GraphTableProperty> {
        const values = await ItemPropertiesWrapper.getProperty(itemIds, propertyName);

        return {
            label,
            values,
            search,
            ...unitConfig
        };
    }
}