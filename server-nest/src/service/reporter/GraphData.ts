import { Item } from "@xormon/common/architecture.dto";
import { TimeseriesItem } from "@xormon/common/timeseriesResponse.dto";
import { ObjectItem } from "@xormon/entity/objectItem.entity";
import { IMetric } from "@xormon/service/metrics/Classes";
import { ClassKey } from "@const/class.constants";;
import { MetricItems } from "../metrics/metrics.controller";
import { IMetricItem, MetricsWrapper } from "../metrics/MetricsWrapper";
import { TimeDataPoint } from "./Vega";
import { AnomalyResponse } from "@xormon/common/elements/alert.elements";
import { createHash } from "@xormon/util/crypto";
import { IMultiSpecification } from "./Reporter";
import { GraphDataFactory } from "./GraphData.factory";


export class GraphData {
    metrics: string[];
    itemIds: string[];
    start: number;
    end: number;
    stacked: boolean = false;
    includeLegend: boolean = false;
    alertLimit?: number;
    timezone: string = "Etc/Utc";
    graphTitle: string = undefined;
    width: number;
    height: number;
    format: 'svg' | 'png' = 'png';

    private objectItems: ObjectItem[] = undefined;
    private objectItemsById: Map<string, ObjectItem> = new Map();

    private metricSpecification?: Partial<IMetric> = {};
    private metricSpecifications?: IMultiSpecification;
    private labelsById: Map<string, string> = new Map();
    private labels: string[];
    private startsAndEnds: Map<string, { uuid: string, start: number; end: number; }>
    private rootParents: Map<string, { uuid: string, label:string}> = new Map();
    private metricItems: MetricItems;
    private timeserieItems: TimeseriesItem[];
    private timeDataPoints: TimeDataPoint[] = [];
    private max: number;
    private min: number;
    public alertingOptions: { legendTitle: string, limitText: string, daysToThreshold?: string; };
    public anomalousTimestamps:Map<string, { mostRecent: number, leastRecent:number}[]> = new Map();
    public overrideInterval: 1 | 5 | 60 | 360 | 1440 = undefined;
    public propertyKeys: string[];
    public dataOverride: IMetricItem = {};
    public prediction: TimeDataPoint[] = [];

    public interval: number;
    public rawData: object;

    constructor(metrics: string[], itemIds: string[], start: number, end: number, timezone: string) {
        this.metrics = metrics;
        this.itemIds = itemIds;
        this.start = Math.floor(start/1000);
        this.end = Math.floor(end/1000);
        this.timezone = timezone;
    }

    getItemIds() {
        return this.itemIds;
    }

    resetTimeDataPoints() {
        this.timeDataPoints = [];
        this.prediction = [];
    }

    getClone() {
        this.resetTimeDataPoints();
        return Object.assign(Object.create(Object.getPrototypeOf(this)), this);
    }

    setDataOverride(dataOverride: IMetricItem) {
        this.dataOverride = dataOverride;

        return this;
    }

    findAnomalies(anomaliesResponse: AnomalyResponse) {
        //{
        //    "result": { "Value": { "1741264200000": 1.2948460102, "1741265400000": 1.2847649813, "1741266600000": 1.3242139697, "1741267800000": 1.277046001 },
        //    "labels": { "1741264200000": true, "1741265400000": true, "1741266600000": true, "1741267800000": true } },
        //    "msg": "OK"
        //}

        if (anomaliesResponse.error_code) {
            return;
        }

        for (const body of anomaliesResponse.body) {

            let date = new Date();
            let baseline = new Date((date.toLocaleString("en-US", {timeZone: "Etc/Utc"}))).valueOf();
            let userTime = new Date((date.toLocaleString("en-US", {timeZone: this.timezone}))).valueOf();
            let offset = baseline - userTime;

            let timestamps = [];
            for (const timestamp of Object.keys(body.result.labels)) {
                if (!body.result.labels[timestamp]) {
                    continue;
                }
                timestamps.push({mostRecent: new Date(timestamp).getTime() - offset, leastRecent: new Date(timestamp).getTime() - offset - 1200000}) //1200000 === 20 minute window
                //this.anomalousTimestamps.push({end: new Date(), start: new Date().getTime() - 14400*1000 + (15000*60)});
            }
            this.anomalousTimestamps.set(body.item_id, timestamps);
        }
    }

    isAnomaly(number: number,item_id: string): boolean {
        if (!this.anomalousTimestamps.get(item_id)) {
            return false;
        }

        for (const interval of this.anomalousTimestamps.get(item_id)) {
            if (number < interval.mostRecent && number > interval.leastRecent) {
                return true;
            };
        }

        return false;
    }

    haveData(): boolean {
        return (this.timeDataPoints.length) ? true : false;
    }

    haveObjectItemsLoaded(): boolean {
        return (this.objectItems) ? true : false;
    }

    haveNonEmptyObjectItems(): boolean {
        return Array.isArray(this.objectItems) && (this.objectItems.length > 0);
    }

    getObjectItems(): ObjectItem[] {
        return this.objectItems;
    }

    getFirstObjectItem(): ObjectItem {
        return Array.isArray(this.objectItems) ? this.objectItems[0] : undefined;
    }

    getMetricSpecification(): Partial<IMetric> | null {
        return this.metricSpecification;
    }

    getLabels() {
        return this.labels;
    }

    getSortedLabels(singleItem: { uuid: string, label: string, metric?: string } = undefined) {
        if (singleItem) {
            return [{ uuid: singleItem.uuid, label: singleItem.label + ` [${this.getRootParentLabel(singleItem.uuid)}]`, metric: singleItem.metric, internalId: this.hashItem(`${singleItem.uuid}-${singleItem.metric}`) }];
        }

        this.timeserieItems.sort(function (a, b) {
            return b.metadata.avg - a.metadata.avg;
        })

        const sortedItems = [];
        for (const item of this.timeserieItems) {
            if (item.metadata.metric.includes("alert_predicted")) {
                continue;
            }
            sortedItems.push({ uuid: item.metadata.uuid, label: item.metadata.name + ` [${this.getRootParentLabel(item.metadata.uuid)}]`, metric: item.metadata.metric, internalId: this.hashItem(`${item.metadata.uuid}-${item.metadata.metric}`) });
        }
        return sortedItems;
    }

    getTimeDataPoints(singleItem: { uuid: string, label: string, metric?: string } = undefined) {
        if (singleItem) {
            return {
                data: this.timeDataPoints.filter(tdPoint => tdPoint.item === singleItem.uuid),
                prediction: this.prediction.filter(tdPoint => tdPoint.item === singleItem.uuid)
            }
        }

        return {
            data: this.timeDataPoints,
            prediction: this.prediction
        }
    }

    getTimeserieItems() {
        return this.timeserieItems;
    }

    getSpecificTimeserieItem(itemToFind: string) {
        return this.timeserieItems.find(item => item.metadata.uuid === itemToFind);
    }

    getMax() {
        return this.max;
    }

    setObjectItems(objectItems: ObjectItem[]) {
        this.objectItems = objectItems;
        this.labels = [];
        for (const objectItem of objectItems) {
            this.objectItemsById.set(objectItem.item_id, objectItem);
            this.labelsById.set(objectItem.item_id, objectItem.label);
            this.labels.push(objectItem.label);
        }
    }

    setRootParents(itemsWithParents: { [item_id: string]: ObjectItem; }) {
        for (const item_id in itemsWithParents) {
            if (itemsWithParents[item_id] && 'label' in itemsWithParents[item_id]) {
                this.rootParents.set(item_id, {
                    uuid: itemsWithParents[item_id].item_id,
                    label: itemsWithParents[item_id].label
                });
            }
        }
    }

    getRootParentLabel(itemId: string) {
        let parentInfo = this.rootParents.get(itemId);
        return parentInfo && 'label' in parentInfo ? parentInfo.label : "";
    }

    async fillAndProcessData(rawData: object, interval: number) {
        this.rawData = rawData;
        this.interval = interval;
        this.processRawData();
    }

    async processRawData() {
        this.calculateStartAndEndForItems();
        const firstObjectItem = this.getFirstObjectItem();
        if (!this.metricSpecification) {
            if (firstObjectItem && 'hw_type_entity' in firstObjectItem && firstObjectItem['hw_type_entity'].class) {
                this.setMetricSpecification(MetricsWrapper.getMetric(firstObjectItem['hw_type_entity'].class as ClassKey, firstObjectItem.hw_type, firstObjectItem.subsystem, this.metrics[0]));
            } else if (firstObjectItem) {
                this.setMetricSpecification(await MetricsWrapper.getMetricFindClass(firstObjectItem.hw_type, firstObjectItem.subsystem, this.metrics[0]));
            }
        }
        this.makeTimeserieItems();
        this.makeTimeDataPoints();
        this.calculateMaxAndMin();
    }

    public setMetricSpecification(metricSpecification: Partial<IMetric> | {} | undefined) {
        if (
            metricSpecification
            && ('metric' in metricSpecification)
            && (typeof (metricSpecification.metric) === "string")
        ) {
            this.metricSpecification = metricSpecification;
            if (this.stacked && this.metricSpecification?.stackable === false) {
                this.stacked = false;
            }
        }
    }

    public setMetricSpecifications(metricSpecifications: IMultiSpecification) {
        this.metricSpecifications = metricSpecifications;
    }

    public getMetricSpecifications(): IMultiSpecification {
        return this.metricSpecifications;
    }

    private calculateStartAndEndForItems() {
        const data = this.rawData;
        this.startsAndEnds = new Map();
        for (const uuid in data) {
            for (const metric in data[uuid]) {
                let current = this.startsAndEnds.get(metric);
                if (!current) {
                    let start = Object.keys(data[uuid][metric])[0];// first datapoint from sorted object
                    let end   = Object.keys(data[uuid][metric])[Object.keys(data[uuid][metric]).length - 1]; // last datapoint from sorted object
                    this.startsAndEnds.set(metric, { uuid: uuid, start: new Date(start).valueOf(), end: new Date(end).valueOf() });
                }
            }
        }
    }

    private makeTimeserieItems() {
        this.timeserieItems = [];
        let newItemIds = [];
        for (const itemId of this.itemIds) {
            if (!this.rawData[itemId]) {
                continue;
            }
            for (const metric of this.metrics) {
                if (!this.rawData[itemId][metric]) {
                    continue;
                }

                newItemIds.push(itemId);
                let label = this.labelsById.get(itemId) ?? itemId;
                if (metric.includes("alert_predicted")) {
                    label = "Prediction";
                }
                const startAndEnd = this.startsAndEnds.get(metric);
                let start = null;
                let end = null;
                if (startAndEnd) {
                    start = startAndEnd.start;
                    end = startAndEnd.end;
                }
                const timeserie = [];
                for (const dataPoint in this.rawData[itemId][metric]) {
                    timeserie.push( this.itemIds.length > 1 ? +this.rawData[itemId][metric][dataPoint] : this.rawData[itemId][metric][dataPoint]);
                }

                const countNumbers = timeserie.filter((e): e is number => { return e !== null; }).length;
                let sum: number, avg: number, max: number;
                sum = timeserie.reduce((a, b) => Number(a) + Number(b), 0);
                avg = +(sum / countNumbers).toFixed(2) || 0;
                max = Math.max(...timeserie);

                this.timeserieItems.push({
                    metadata: {
                        metric: metric,
                        uuid: itemId,
                        name: label,
                        start: start,
                        end: end,
                        interval: this.interval,
                        avg: avg,
                        max: max,
                    },
                    timeseries: timeserie,
                });
            }
        }
        this.itemIds = newItemIds;
        this.setObjectItems((this.getObjectItems().filter(item => newItemIds.includes(item.item_id))));
        this.timeserieItems.sort((a, b) => (a.metadata.avg < b.metadata.avg ? 1 : -1));
    }

    private makeTimeDataPoints() {
        if (!this.timeserieItems.length) {
            return;
        }

        let date = new Date();
        let baseline = new Date((date.toLocaleString("en-US", {timeZone: "Etc/Utc"}))).valueOf();
        let userTime = new Date((date.toLocaleString("en-US", {timeZone: this.timezone}))).valueOf();
        let offset = baseline - userTime;

        for (const item of this.timeserieItems) {
            const series = this.rawData?.[item.metadata.uuid]?.[item.metadata.metric] ?? {};
            const times = Object.keys(series);
            (item.timeseries as number[]).forEach((value: number, index: number) => {
                const time = times[index];
                if (time === undefined) {
                    return;
                }
                const timestamp = new Date(time).valueOf() - offset;
                const isAnomaly = this.isAnomaly(timestamp, item.metadata.uuid)
                if (item.metadata.metric.includes("alert_predicted")) {
                    this.prediction.push(new TimeDataPoint(
                        new Date(timestamp).toISOString(),
                        value,
                        item.metadata.uuid,
                        item.metadata.metric,
                        this.hashItem(`${item.metadata.uuid}-${item.metadata.metric}`),
                        isAnomaly,
                        item.metadata.max,
                    ));
                } else {
                    this.timeDataPoints.push(new TimeDataPoint(
                        new Date(timestamp).toISOString(),
                        value,
                        item.metadata.uuid,
                        item.metadata.metric,
                        this.hashItem(`${item.metadata.uuid}-${item.metadata.metric}`),
                        isAnomaly,
                        item.metadata.max,
                    ))
                }
            });
        }
    }

    private hashItem(item: string) {
        return createHash('md5').update(item).digest('hex');
    }

    private calculateMaxAndMin() {
        if (this.stacked) {
            this.findSumMaxAndMin()
        } else {
            this.findItemsMaxAndMin();
        }
    }

    private findSumMaxAndMin() {
        let max = -Infinity;
        const sums = new Map();
        this.timeDataPoints.forEach(timeDataPoint => {
            let time = timeDataPoint.time;
            let sumSoFar = sums.get(time) ?? 0;
            sumSoFar += timeDataPoint.value;
            sums.set(time, sumSoFar);
            max = Math.max(max, sumSoFar);
        });
        this.max = max;
    }


    /**
     * https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Math/max
     *
     */
    private findItemsMaxAndMin() {
        let max = -Infinity;
        this.timeserieItems.forEach(item => {
            max = Math.max(max, item.metadata.max);
        });
        this.max = max;
    }

    public addImageProperties(config) {
        this.format = config.format;
        this.width  = (this.format === "png") ? config.pngWidth : config.width;
        this.height = (this.format === "png") ? config.pngHeight : config.height;

        return this;
    }
}
