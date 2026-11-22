import { IMetric } from "@dto/architecture.dto";
import { CapacityTableBox, CapacityTableColumn, CapacityTableHeader, HtmlTextBox, Metric, PredictionGraphBox, TextBox } from "@dto/pageResponse.dto";
import { getDataSource } from "@xormon/config/dataSource";
import { HwType } from "@entity/hwType.entity";
import { ObjectItem } from "@entity/objectItem.entity";
import { ILastMetricItem, MetricsWrapper } from "@xormon/service/metrics/MetricsWrapper";
import { In } from "typeorm";
import { CapacityTable } from "./CapacityTable";
import { CHART_TYPE, UNIT_PREFIX } from "@const/pageResponse.constants";
import { Request } from 'express';
import { User } from "@xormon/service/users/User";
import { ACLCheck } from "@xormon/service/acl/ACLCheck";
import { User as UserEntity } from "@entity/user.entity";
import { AnalyzerPredictCapacityResponse, Prediction } from "@xormon/service/metrics/Prediction";
import { URL } from "./URL";
import { StorageGroup } from "@entity/storageGroup.entity";
import { ClassKey } from "@const/class.constants";
import { SHORTCUT, UNIT } from "@const/subsystemMetricsResponse.constants";

type GrowthRateItem = Record<string, {
    growthRate: number;
    fillRate: number;
}>;
interface ICapacityMetric {
    metric: string;
    label?: string;
    thermometer?: boolean;
}
// Capacity metrics for predictions and capacity table generation
type DefaultMetrics = {
    used: string;
    free: string;
    total: string;
    tabName?: string; // optional tab name with item capacity for URL generation
};
interface CustomCapacityTableHeader {
    label: string;
    getValue: (item: ObjectItem) => string | number;
}

type UsedMetrics = { used: string, total: string; };

export class CapacityTableBuilder {
    #subsystem: string;
    #itemIds: string[] = [];
    #items: ObjectItem[] = [];
    #metricsDefinitions: IMetric[] = [];
    #metrics: ICapacityMetric[] = [];
    #itemLabel: string;
    #request: Request;
    #user: UserEntity;
    #total: boolean = false;
    #rows: CapacityTableColumn[][] = [];
    #headers: Partial<CapacityTableHeader>[] = [];
    #capacityTable: CapacityTable;
    #lastVirtualMetrics: ILastMetricItem | {} = {};
    #predictionData: AnalyzerPredictCapacityResponse;
    #capTabLabelPerHwType: { [hwType: string]: string; } = {};
    #prediction = false;
    #used = false;
    #isAnalyzerActive = false;
    #lastMetrics: ILastMetricItem | {} = {};
    #url = false;
    #hideParentColumn = false;
    #withoutPerPool = false;
    #storageGroups: StorageGroup[];
    #customHeaders: CustomCapacityTableHeader[] = [];
    #usedMetrics: UsedMetrics;
    #predictionMetric: string;
    #predictionMaxMetric: string;
    #totalRow: CapacityTableColumn[];
    #sumPredictionId: string;
    #getVirtual: boolean = false;
    #useDedupe: boolean = false;
    #useGrowth: boolean = false;
    #defaults: DefaultMetrics = { used: 'capacity_used', free: 'capacity_free', total: 'capacity_total' };
    #weekAgoMetrics: ILastMetricItem | {} = {};
    #growthRates: GrowthRateItem = {};
    #sortIndex: number = 0;
    #classKey: ClassKey = ClassKey.STORAGE;
    #hwType: string;
    #classKeyPromise: Promise<void>;
    #urlParentSubsystem: string | null = null;
    #parentColumnHeader: string = "Device";
    #deviceSubsystem: string = 'device';

    constructor(private id: string, subsystem: string, request: Request) {
        this.#subsystem = subsystem;
        if (subsystem !== "device") {
            this.setSortIndex(1);
        }
        this.#request = request;
        this.#hwType = this.#request?.query?.hw_type as string;
        this.#classKeyPromise = this.#initClassKey();

        if (subsystem === "pool") {
            this.#getVirtual = true;
        }
    }

    public setSumPredictionId(sumPredictionId: string) {
        this.#sumPredictionId = sumPredictionId;
        return this;
    }

    public addMetric(metric: string, label?: string, thermometer?: boolean) {
        this.#metrics.push({
            metric: metric,
            label: label,
            thermometer: thermometer
        });
        return this;
    }

    public addDefaultMetrics() {
        return this
            .addMetric(this.#defaults.total, "Total")
            .addMetric(this.#defaults.used, "Used")
            .addMetric(this.#defaults.free, "Free");
    }

    public setDefaultMetrics(used: string, free: string, total: string) {
        this.#defaults = { used, free, total };
        return this;
    }

    private addDedupeMetrics() {
        return this
            .addMetric("data_reduction_ratio", "Data Reduction")
            .addMetric("dedupe_ratio", "Data Reduction");
    }

    public useDedupe() {
        this.#useDedupe = true;
        return this;
    }

    public addGrowth() {
        this.#useGrowth = true;
        return this;
    }

    public addVirtualMetrics() {
        this.#getVirtual = true;
        return this;
    }

    public addUsed(metricsToUse?: UsedMetrics) {
        this.#used = true;
        this.#usedMetrics = metricsToUse ?? { used: this.#defaults.used, total: this.#defaults.total };
        return this;
    }

    public addPrediction(withoutPerPool: boolean = false, metric?: string, maxMetric?: string) {
        this.#prediction = true;
        this.#withoutPerPool = withoutPerPool;
        this.#predictionMetric = metric ?? this.#defaults.used;
        this.#predictionMaxMetric = maxMetric ?? this.#defaults.total;
        return this;
    }

    public addUrl() {
        this.#url = true;
        return this;
    }

    /** Keeps item links from addUrl() but omits the parent (Device) column. */
    public hideParentColumn() {
        this.#hideParentColumn = true;
        this.setSortIndex(0);
        return this;
    }

    public addItems(itemIds: string[]) {
        this.#itemIds = itemIds;
        return this;
    }

    public setItemLabel(label: string) {
        this.#itemLabel = label;
        return this;
    }

    public setUser(user: UserEntity) {
        if (user) {
            this.#user = user;
        }

        return this;
    }

    public addTotal() {
        this.#total = true;
        return this;
    }

    public addCustomHeader(header: CustomCapacityTableHeader) {
        this.#customHeaders.push(header);
        return this;
    }

    async #loadItems() {
        this.#items = await getDataSource().getRepository(ObjectItem).find({
            where: {
                item_id: In(this.#itemIds),
            },
            relations: this.#url && !this.#hideParentColumn ? {
                parents: {
                    _parent: true
                }
            } : undefined
        });
        await this.#aclFilter();
    }

    public setUrlParentSubsystem(subsystem: string, columnHeader?: string) {
        this.#urlParentSubsystem = subsystem;
        if (columnHeader) {
            this.#parentColumnHeader = columnHeader;
        }
        return this;
    }

    async #aclFilter() {
        this.#items = this.#user ? await ACLCheck.filterObjectItemsWithGroups(this.#user.groups.map(group => group.group_id), this.#items)
            : await ACLCheck.filterObjectItemsWithRequest(this.#request, this.#items);
        this.#itemIds = this.#items.map(item => item.item_id);
    }

    async #loadMetrics() {
        const hwTypes = [...new Set(this.#items.map(item => item.hw_type))];
        this.#metricsDefinitions = await MetricsWrapper.getMetrics(hwTypes, this.#subsystem);
    }

    private lastValuesHasValues(lastValues: ILastMetricItem, metrics: string[]) {
        for (const item_id in lastValues) {
            if (lastValues[item_id]) {
                for (const metric of metrics) {
                    if (lastValues[item_id][metric] !== null && lastValues[item_id][metric] !== undefined) {
                        return true;
                    }
                }
            }
        }
        return false;
    }

    private calculateGrowthRates(): GrowthRateItem {
        const usedMetric = this.#defaults.used;
        const totalMetric = this.#defaults.total;
        if (Object.keys(this.#weekAgoMetrics).length === 0 || Object.keys(this.#lastMetrics).length === 0) {
            return {};
        }
        const growthRates: GrowthRateItem = {};

        for (const itemId of Object.keys(this.#lastMetrics)) {
            const currentMetrics = this.#lastMetrics[itemId];
            const weekAgoMetrics = this.#weekAgoMetrics[itemId];
            const currentUsed = currentMetrics?.[usedMetric];
            const currentTotal = currentMetrics?.[totalMetric];
            const weekAgoUsedSeries = weekAgoMetrics?.[usedMetric];
            const weekAgoTotalSeries = weekAgoMetrics?.[totalMetric];

            if (currentMetrics && weekAgoMetrics && weekAgoUsedSeries && currentUsed !== null && currentUsed !== undefined) {

                const currentDate = currentMetrics.bucket;
                const weekAgoDate = Object.keys(weekAgoUsedSeries)[0];

                if (!currentDate || !weekAgoDate || (currentDate * 1000) < new Date(weekAgoDate).getTime()) {
                    growthRates[itemId] = {
                        growthRate: null,
                        fillRate: null
                    };
                    continue;
                }
                const usedCapacityNow = currentUsed;
                const usedCapacityWeekAgo = weekAgoUsedSeries[weekAgoDate];
                if (usedCapacityNow === null || usedCapacityWeekAgo === null || usedCapacityNow === undefined || usedCapacityWeekAgo === undefined) {
                    growthRates[itemId] = {
                        growthRate: null,
                        fillRate: null
                    };
                    continue;
                }
                //growthrate is change in used bytes capacity
                // fillrate is the same but in percentage
                const growthRate = usedCapacityNow - usedCapacityWeekAgo;
                let fillRate: number | null = null;

                if (weekAgoTotalSeries && currentTotal !== null && currentTotal !== undefined && currentTotal !== 0 && usedCapacityWeekAgo !== 0) {
                    const weekAgoTotalDate = Object.keys(weekAgoTotalSeries)[0] ?? weekAgoDate;
                    const capacityTotalWeekAgo = weekAgoTotalSeries[weekAgoDate] ?? weekAgoTotalSeries[weekAgoTotalDate];
                    if (capacityTotalWeekAgo !== null && capacityTotalWeekAgo !== undefined && capacityTotalWeekAgo !== 0) {
                        const percentUsedweekAgo = (usedCapacityWeekAgo / capacityTotalWeekAgo) * 100;
                        const percentUsedNow = (usedCapacityNow / currentTotal) * 100;
                        fillRate = +(percentUsedNow - percentUsedweekAgo).toFixed(1);
                    }
                }

                growthRates[itemId] = {
                    growthRate: growthRate,
                    fillRate: fillRate
                };

            }
        }

        return growthRates;
    }

    async #initClassKey() {
        if (this.#hwType) {
            const hwTypeEntity = await getDataSource().getRepository(HwType).findOneBy({ hw_type: this.#hwType });
            this.#classKey = (hwTypeEntity?.class as ClassKey) ?? ClassKey.STORAGE;
        }
    }

    #applyCapacityDefaults(): void {
        if (!this.#hwType) return;
        const subsystemDef = MetricsWrapper.getSubsystemDefinition(this.#classKey, this.#hwType, this.#subsystem);
        let capacity = (subsystemDef as any)?.prediction?.capacity as DefaultMetrics | undefined;
        if (!capacity) return;

        const tabName = capacity.tabName ? encodeURIComponent(capacity.tabName.replace(/\s/g, '')) : undefined;

        const old = this.#defaults;
        this.#defaults = { used: capacity.used, free: capacity.free ?? old.free, total: capacity.total, tabName: tabName ?? old.tabName };

        for (const m of this.#metrics) {
            if (m.metric === old.used) m.metric = this.#defaults.used;
            else if (m.metric === old.free) m.metric = this.#defaults.free;
            else if (m.metric === old.total) m.metric = this.#defaults.total;
        }
        if (this.#usedMetrics) {
            if (this.#usedMetrics.used === old.used) this.#usedMetrics.used = this.#defaults.used;
            if (this.#usedMetrics.total === old.total) this.#usedMetrics.total = this.#defaults.total;
        }
        if (this.#predictionMetric === old.used) this.#predictionMetric = this.#defaults.used;
        if (this.#predictionMaxMetric === old.total) this.#predictionMaxMetric = this.#defaults.total;
    }

    public async generateData() {
        await this.#classKeyPromise;
        // load items
        await this.#loadItems();
        // If hw_type wasn't available at construction time (not in request.query),
        // derive it from the loaded items and (re-)resolve classKey + capacity defaults.
        if (!this.#hwType && this.#items.length > 0) {
            this.#hwType = this.#items[0].hw_type;
            await this.#initClassKey();
        }
        this.#applyCapacityDefaults();
        if (this.#url && !this.#hideParentColumn && this.#urlParentSubsystem === null) {
            this.#urlParentSubsystem = 'device';
        }
        // load metrics
        await this.#loadMetrics();
        let prediction_await = null;
        if (this.#prediction) {
            prediction_await = this.addPredictionMetrics();
        }

        for (const customHeader of this.#customHeaders) {
            this.#headers.push({ value: customHeader.label });
        }

        const growthMetrics = this.#useGrowth
            ? [this.#defaults.used, this.#defaults.total]
            : [];
        const extraMetrics: string[] = [];
        if (this.#useDedupe) extraMetrics.push('data_reduction_ratio', 'dedupe_ratio');
        if (this.#getVirtual) extraMetrics.push('virtual_capacity_total', 'capacity_oversubscr');
        const metricsForLatestValues = [...new Set(this.#metrics.map(m => m.metric).concat(extraMetrics).concat(growthMetrics))];

        this.#lastMetrics = await new MetricsWrapper(metricsForLatestValues, this.#itemIds).getLastValuesFromTable();

        if (this.#useGrowth) {
            // get week ago
            const weekAgoTimestamp = Math.floor(Date.now() / 1000) - (7 * 24 * 60 * 60); // 7 days ago
            const sixHours = 6 * 60 * 60; // 6 hours in seconds
            const metricsForWeekAgo = [...new Set(this.#metrics.map(m => m.metric).concat(growthMetrics))];
            this.#weekAgoMetrics = await new MetricsWrapper(metricsForWeekAgo, this.#itemIds).getLastFromTable(weekAgoTimestamp - sixHours, weekAgoTimestamp + sixHours);
        }


        if (this.#useDedupe) {
            if (this.#lastMetrics && this.lastValuesHasValues(this.#lastMetrics, ['data_reduction_ratio', 'dedupe_ratio'])) {
                this.addDedupeMetrics();
            }
        }

        if (this.#getVirtual) {
            if (this.#lastMetrics && this.lastValuesHasValues(this.#lastMetrics, ['virtual_capacity_total', 'capacity_oversubscr'])) {
                this.getVirtualMetrics();
            }
        }

        prediction_await && await prediction_await;
        for (const metric of this.#metrics) {
            if (metric.metric === "dedupe_ratio") {
                continue;
            }
            const definition = this.#metricsDefinitions.find(m => m.metric === metric.metric);
            const isVirtualCapacityMetric = metric.metric === "virtual_capacity_total" || metric.metric === "capacity_oversubscr";
            const isRatioMetric = metric.metric === "data_reduction_ratio";
            const value = metric.label ?? definition?.label ?? metric.metric;
            const shortcut = definition ? definition.shortcut : isVirtualCapacityMetric ? SHORTCUT.bytes : isRatioMetric ? SHORTCUT.ratio : undefined;
            const prefix = definition ? definition.defaultPrefix : isRatioMetric ? undefined : UNIT_PREFIX.tebi;
            const decimal = definition ? definition.defaultPrecision : metric.metric === "capacity_oversubscr" ? 1 : metric.metric === "data_reduction_ratio" ? 1 : 0;
            this.#headers.push({ value: value, wrappedValue: definition?.wrappedLabel, shortcut: shortcut, number: true, prefix: prefix, decimal: decimal, thermometer: metric.thermometer ? metric.thermometer : undefined });
        }

        if (this.#predictionData) {
            this.#headers.push({ value: 'Days to 90%', wrappedValue: 'Days\nto 90%' });
            this.#headers.push({ value: 'Days to 100%', wrappedValue: 'Days\nto 100%' });
        }

        if (this.#useGrowth) {
            this.#headers.push({
                value: 'Weekly Growth\n',
                number: true,
                shortcut: SHORTCUT.bytes,
                decimal: 2,
                prefix: UNIT_PREFIX.tebi
            });
            this.#headers.push({ value: 'Weekly Fill Rate', wrappedValue: 'Weekly\nFill Rate ', number: true, shortcut: SHORTCUT[UNIT.percent], decimal: 1 });
        }

        if (this.#used) {
            this.#headers.push({ value: 'Usage', wrappedValue: 'Usage\n', number: true, thermometer: true, shortcut: SHORTCUT[UNIT.percent] });
        }

        if (this.#useGrowth) {
            this.#growthRates = this.calculateGrowthRates();
        }

        for (const item of this.#items) {
            if (item.hw_type === "vspg" && item.label === "GAD_unknown") continue;
            let row: CapacityTableColumn[] = [{
                order: 0,
                value: item.label,
            }];
            if (item.subsystem === this.#deviceSubsystem) {
                row[0]["url"] = URL.generate(item.hw_type, 'capacity', item.item_id);
            }
            let i = 1;
            if (this.#url) {
                const tabLabel = this.#capTabLabelPerHwType[item.hw_type] || this.#defaults.tabName;
                const itemUrl = tabLabel ? URL.generate(item.hw_type, item.subsystem, item.item_id + "#tab=" + tabLabel) : URL.generate(item.hw_type, item.subsystem, item.item_id);
                if (this.#hideParentColumn) {
                    row = [{
                        order: 0,
                        value: item.label,
                        url: itemUrl
                    }];
                } else {
                    i = 2;
                    const device = item.parents.find(parent => parent._parent.subsystem === this.#urlParentSubsystem);
                    row = [{
                        order: 0,
                        value: device ? device._parent.label : ' ',
                        url: device ? URL.generate(device._parent.hw_type, 'capacity', device._parent.item_id) : undefined
                    }, {
                        order: 1,
                        value: item.label,
                        url: itemUrl
                    }];
                }
            }

            for (const customHeader of this.#customHeaders) {
                row.push({
                    order: i++,
                    value: customHeader.getValue(item)
                });
            }

            for (const metric of this.#metrics) {
                if (metric.metric === "dedupe_ratio") {
                    i++;
                    continue;
                }
                let tooltip: string = undefined;
                if (metric.thermometer) {
                    if (!this.#user) {
                        this.#user = await User.getUserByRequest(this.#request);
                    }
                    const timezone = this.#user ? this.#user.timezone : 'Etc/UTC';
                    tooltip = this.#lastMetrics[item.item_id] && this.#lastMetrics[item.item_id][metric.metric] && this.#lastMetrics[item.item_id]['bucket']
                        ? `${this.#lastMetrics[item.item_id][metric.metric]}% of pool capacity used (${new Date(this.#lastMetrics[item.item_id]['bucket'] * 1000).toLocaleString(undefined, { timeZone: timezone })})`
                        : 'no data found';
                }
                if (metric.metric === "data_reduction_ratio") {
                    let x: number;
                    const value = this.#lastMetrics[item.item_id] ? (
                        x = this.#lastMetrics[item.item_id][metric.metric] !== null ? this.#lastMetrics[item.item_id][metric.metric] : this.#lastMetrics[item.item_id]['dedupe_ratio'],
                        x) : null;

                    row.push({
                        order: i,
                        value: value,
                        tooltip: tooltip
                    });
                } else {
                    row.push({
                        order: i,
                        value: this.#lastMetrics[item.item_id] ? this.#lastMetrics[item.item_id][metric.metric] : null,
                        tooltip: tooltip ? tooltip : undefined
                    });
                }
                i++;
            }
            if (this.#predictionData) {
                row.push({
                    order: i++,
                    value: this.#predictionData[item.item_id] ? this.#predictionData[item.item_id]['time_to_less'] : null,
                });
                row.push({
                    order: i++,
                    value: this.#predictionData[item.item_id] ? this.#predictionData[item.item_id]['time_to_full'] : null,
                });

            }

            if (this.#useGrowth) {
                row.push({
                    order: i++,
                    value: this.#growthRates[item.item_id] ? this.#growthRates[item.item_id].growthRate : null,
                    tooltip: this.#growthRates[item.item_id] ? `Used capacity growth in last 7 days: ${this.#growthRates[item.item_id].growthRate}` : 'No data found'
                });
                row.push({
                    order: i++,
                    value: this.#growthRates[item.item_id] ? this.#growthRates[item.item_id].fillRate : null,
                    tooltip: this.#growthRates[item.item_id] ? `Used capacity fill rate in last 7 days: ${this.#growthRates[item.item_id].fillRate}%` : 'No data found'
                });
            }

            if (this.#used) {
                const usedPercent = this.#lastMetrics[item.item_id] && this.#lastMetrics[item.item_id][this.#usedMetrics.total] && this.#lastMetrics[item.item_id][this.#usedMetrics.used]
                    ? Math.round(this.#lastMetrics[item.item_id][this.#usedMetrics.used] / (this.#lastMetrics[item.item_id][this.#usedMetrics.total] / 100))
                    : null;
                if (!this.#user) {
                    this.#user = await User.getUserByRequest(this.#request);
                }
                const timezone = this.#user ? this.#user.timezone : 'Etc/UTC';
                const tooltip = this.#lastMetrics[item.item_id] && this.#lastMetrics[item.item_id]['bucket']
                    ? `${usedPercent}% of storage capacity used (${new Date(this.#lastMetrics[item.item_id]['bucket'] * 1000).toLocaleString(undefined, { timeZone: timezone })})`
                    : 'no data found';
                row.push({
                    order: i++,
                    value: usedPercent,
                    tooltip: tooltip
                });
            }

            this.#rows.push(row);
        }

        if (this.#total) {
            let totalRow: CapacityTableColumn[] = [{
                order: 0,
                value: "Total"
            }];
            let i = 1;
            if (this.#url && !this.#hideParentColumn) {
                totalRow.push({
                    order: i++,
                    value: null
                });
            }
            for (const customHeader of this.#customHeaders) {
                totalRow.push({
                    order: i++,
                    value: null
                });
            }
            const metricTotalMap: Record<string, number> = {};
            for (const metric of this.#metrics) {
                if (metric.metric === "dedupe_ratio") {
                    continue;
                }
                let value = Object.keys(this.#lastMetrics).map(id => this.#lastMetrics[id][metric.metric]).reduce(
                    (previous, current) => previous + (typeof current === 'number' ? current : 0), 0);
                metricTotalMap[metric.metric] = value;
                if (metric.metric === "data_reduction_ratio") {
                    value = Object.keys(this.#lastMetrics).map(id => this.#lastMetrics[id]['data_reduction_ratio'] !== null ? this.#lastMetrics[id]['data_reduction_ratio'] : this.#lastMetrics[id]['dedupe_ratio']).reduce(
                        (previous, current) => previous + (typeof current === 'number' ? current : 0), 0);
                    const length = Object.keys(this.#lastMetrics).map(id => this.#lastMetrics[id]['data_reduction_ratio'] !== null ? this.#lastMetrics[id]['data_reduction_ratio'] : this.#lastMetrics[id]['dedupe_ratio']).filter(v => v !== null).length;
                    value = length > 0 ? +(value / length).toFixed(1) : null;
                }
                totalRow.push({
                    order: i,
                    value: value,
                    tooltip: metric.metric === "data_reduction_ratio" ? "Average of all items" : undefined
                });
            }
            if (this.#predictionData) {
                totalRow.push({
                    order: i++,
                    value: null
                });
                totalRow.push({
                    order: i++,
                    value: null
                });
            }

            if (this.#useGrowth) {
                const values = Object.keys(this.#growthRates).map(id => this.#growthRates[id].growthRate).filter(v => v !== null);
                totalRow.push({
                    order: i++,
                    value: values.length > 0 ? +(values.reduce((a, b) => a + b, 0)).toFixed(2) : null,
                });
                totalRow.push({
                    order: i++,
                    value: null
                });
            }

            if (this.#used && this.#usedMetrics?.total && this.#usedMetrics?.used) {
                let total = 0;
                let used = 0;
                for (const key of Object.keys(metricTotalMap)) {
                    if (key.toLowerCase() === this.#usedMetrics.total.toLowerCase()) {
                        total += metricTotalMap[key];
                    } else if (key.toLowerCase() === this.#usedMetrics.used.toLowerCase()) {
                        used += metricTotalMap[key];
                    }
                }
                const usedPercent = total !== 0 ? Math.round(used / (total / 100)) : null;
                totalRow.push({
                    order: i,
                    value: usedPercent
                });
            }
            this.#totalRow = totalRow;
        }

        return this;
    }

    public setSortIndex(index: number) {
        this.#sortIndex = index;
    }

    public setClassKey(classKey: ClassKey) {
        this.#classKey = classKey;
        return this;
    }

    public async generateBox() {
        await this.generateData();
        return this.generateTable().generateBox();
    }

    public setStorageGroups(storageGroups: StorageGroup[]) {
        this.#storageGroups = storageGroups;
        return this;
    }

    public async generateStorageGroupBox(id?: string) {
        if (!this.#capacityTable) {
            await this.generateData();
        }
        let summedMetrics: { [storage_group_id: string]: { [metric: string]: number; }; } = {};
        let headers: Partial<CapacityTableHeader>[] = [];
        let rows: CapacityTableColumn[][] = [];
        this.#metrics = this.#metrics.filter(metric => metric.metric !== "dedupe_ratio" && metric.metric !== "data_reduction_ratio");
        headers.push({ value: "Group" });
        for (const metric of this.#metrics) {
            const definition = this.#metricsDefinitions.find(m => m.metric === metric.metric);
            const isVirtualCapacityMetric = metric.metric === "virtual_capacity_total" || metric.metric === "capacity_oversubscr";
            headers.push({ value: metric.label ? metric.label : definition ? definition.label : metric.metric, shortcut: definition ? definition.shortcut : isVirtualCapacityMetric ? SHORTCUT.bytes : undefined, number: true, prefix: definition ? definition.defaultPrefix : UNIT_PREFIX.tebi, decimal: definition ? definition.defaultPrecision : metric.metric === "capacity_oversubscr" ? 1 : 0, thermometer: metric.thermometer ? metric.thermometer : undefined });
        }
        headers.push({ value: "Usage", number: true, thermometer: true });
        headers.push({ value: "Description" });

        for (const storageGroup of this.#storageGroups) {
            let row: CapacityTableColumn[] = [{ order: 0, value: storageGroup.label, url: URL.generate('sgroup', 'total', storageGroup.storage_group_id) }];
            summedMetrics[storageGroup.storage_group_id] = {};
            for (const groupDevice of storageGroup.storage_group_devices) {
                for (const metric of this.#metrics) {
                    const value: number = this.#lastMetrics[groupDevice.item_id] ? +this.#lastMetrics[groupDevice.item_id][metric.metric] : 0;
                    if (!summedMetrics[storageGroup.storage_group_id][metric.metric]) {
                        summedMetrics[storageGroup.storage_group_id][metric.metric] = 0;
                    }
                    summedMetrics[storageGroup.storage_group_id][metric.metric] = summedMetrics[storageGroup.storage_group_id][metric.metric] + value;
                }
            }
            let i = 1;
            for (const metric of this.#metrics) {
                row.push({ order: i++, value: summedMetrics[storageGroup.storage_group_id][metric.metric] });
            }

            const usedPercent = summedMetrics[storageGroup.storage_group_id][this.#defaults.total] !== 0 ? Math.round(summedMetrics[storageGroup.storage_group_id][this.#defaults.used] / (summedMetrics[storageGroup.storage_group_id][this.#defaults.total] / 100)) : null;
            row.push({ order: i++, value: usedPercent, tooltip: `${usedPercent} % of storage group used` });
            row.push({ order: i++, value: storageGroup.description ?? '' });

            rows.push(row);
        }

        const sgCapacityTable = new CapacityTable(id ? id : this.id);
        sgCapacityTable.addHeaders(headers);
        sgCapacityTable.addRows(rows);
        sgCapacityTable.sortByIndex(this.#sortIndex, false, true);

        return sgCapacityTable.generateBox();
    }

    public async generateContentWithPredictions(): Promise<(CapacityTableBox | TextBox | HtmlTextBox | PredictionGraphBox)[]> {

        await this.generateData();
        let content: (CapacityTableBox | TextBox | HtmlTextBox | PredictionGraphBox)[] = [this.generateTable().generateBox()];
        if (!this.#isAnalyzerActive) {
            content.push(
                Prediction.analyzerTextBox['not-active']
            );
        } else if (this.#isAnalyzerActive && Object.keys(this.#predictionData).length === 0) {
            content.push(
                Prediction.analyzerTextBox['no-data']
            );
        }
        // Prediction per pool
        let item = null;
        if (this.#isAnalyzerActive && !this.#withoutPerPool) {
            const capacityMetric = { ...MetricsWrapper.getMetric(this.#classKey, this.#hwType, this.#subsystem, this.#defaults.used), metric: this.#predictionMetric };
            if (this.#sumPredictionId) {
                item = await getDataSource().getRepository(ObjectItem).findOne({ where: { item_id: this.#sumPredictionId }, relations: { parents: { _parent: true } } });
                const lastValue = await new MetricsWrapper([this.#predictionMaxMetric], [this.#sumPredictionId]).getLastValuesFromTable();
                this.#lastMetrics[item.item_id] = lastValue[this.#sumPredictionId];
            }
            const items = item ? [item, ...this.#items] : this.#items;
            const showPredictionMap = await Prediction.showPredictions('year', items.map(item => item.item_id));
            for (const item of items) {
                if (this.#lastMetrics[item.item_id] && this.#lastMetrics[item.item_id][this.#predictionMaxMetric]) {
                    const device = item?.parents?.find(relation => relation._parent.subsystem === this.#urlParentSubsystem)?._parent;
                    content.push(await Prediction.generatePredictionBox({
                        graphLabel: `Capacity Prediction: ${device ? device.label + ":" : ""} ${item.label}${item.item_id === this.#sumPredictionId ? ": Total" : ""}`,
                        item_id: item.item_id,
                        metric: {
                            ...capacityMetric,
                            order: 0,
                            type: CHART_TYPE.line,
                            stacked: false,
                        } as Metric,
                        other_metrics: [],
                        frequency: '1d',
                        command: 'predict_capacity',
                        interval: 'year',
                        max: this.#lastMetrics[item.item_id][this.#predictionMaxMetric]
                    }, this.#isAnalyzerActive, showPredictionMap[item.item_id]));
                }
            }
        }


        return content;
    }

    private async addPredictionMetrics() {

        const uniqHwTypes = [...new Set(this.#items.map(item => item.hw_type))];
        for (const hwType of uniqHwTypes) {
            this.#capTabLabelPerHwType[hwType] = MetricsWrapper.findTabLabelByMetric(this.#classKey, hwType, this.#subsystem, this.#predictionMetric);
        }

        this.#isAnalyzerActive = await Prediction.isAnalyzerActive();
        this.#predictionData = this.#isAnalyzerActive
            ? await Prediction.getCapacityTableData(this.#items, this.#predictionMetric, this.#predictionMaxMetric)
            : {};
    }

    private getVirtualMetrics() {
        this.addMetric("virtual_capacity_total", "Virtual Total");
        this.addMetric("capacity_oversubscr", "Oversubscr");
    }

    private generateTable() {

        this.#capacityTable = new CapacityTable(this.id);
        if (this.#url && !this.#hideParentColumn) {
            this.#capacityTable.addHeader({ value: this.#parentColumnHeader });
        }
        this.#capacityTable.addHeader({ value: this.#itemLabel ? this.#itemLabel : "Item" });
        this.#capacityTable.addHeaders(this.#headers);
        this.#capacityTable.addRows(this.#rows);
        this.#capacityTable.sortByIndex(this.#sortIndex, false, this.#sortIndex === 0);
        if (this.#total && this.#rows.length > 1) {
            this.#capacityTable.addSummaryRow(this.#totalRow);
        }

        return this.#capacityTable;
    }
}