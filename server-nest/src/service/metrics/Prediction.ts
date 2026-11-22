import { HtmlTextBox, Metric, PredictionGraphBox, PredictionMetadata, TextBox } from "@dto/pageResponse.dto";
import { escapeHtml } from "@common/util/util";
import { PM } from "../configuration/PM";
import { BOX_TYPE } from "@const/pageResponse.constants";
import { ObjectItem } from "@entity/objectItem.entity";
import { MetricsWrapper } from "./MetricsWrapper";
import { Virtualization } from "./class/Virtualization";
import { getDataSource } from "@xormon/config/dataSource";
import { In } from "typeorm";
import { AgentMapping } from "@entity/agentMapping.entity";
import { RequestBuilder, RequestMethod } from "@xormon/request/request.builder";
import { PROTO } from "@common/hostcfgs/hostcfgData.types";

export type command = 'predict_cpu' | 'predict_capacity' | 'predict_vm' | 'predict_memory'; // add others
export type frequency = '5m' | '20m' | '1h' | '6h' | '1d';
export type action = 'load_prediction' | 'load_times_to_fill' | 'add_requests_and_calculate_all' | 'calculate_now';
/**
 * Represents the data structure for a prediction metric.
 *
 * @property name - The name of the device, or null if not specified.
 * @property show - Indicates whether the prediction should be displayed.
 * @property data_age - The age of the data in a numeric format.
 */
type predictionData = {
    name: string | null;
    show: boolean;
    data_age: number;
};

interface PredictionItem {
    itemId: string;
    hwType: string;
    subsystem: string;
    metric: string;
    max?: number;
}

interface AnalyzerRequest {
    command: command;
    frequency: frequency;
    schema: string;
    table: string;
    column: string;
    id: string;
    max: number;
}

export interface AnalyzerResponse {
    [model: string]: {
        name: string;
        start_time: number;
        prediction: number[];
        description?: string;
        days_to_100_percent_fill?: number;
        days_to_90_percent_fill?: number; // capacity
        days_to_70_percent_fill?: number; // cpu
        slope?: number;
        std?: number;
        max_dif?: number;
        min_dif?: number;
        display?: boolean;
    };
}

export interface AnalyzerPredictCapacityResponse {
    [itemId: string]: {
        time_to_less: string;
        time_to_full: string;
    };
}

interface PredictionBoxProperties {
    item_id: string;
    graphLabel?: string;
    metric: Metric;
    other_metrics: Metric[];
    command: command;
    frequency: frequency;
    interval: 'year' | 'month';
    max: number;
}

interface CapacityTableStructure {
    [hwType: string]: {
        [subsystem: string]: ObjectItem[];
    };
}

export class Prediction {

    private static ANALYZER_ENDPOINT = "http://127.0.0.1:3020/analyzer";
    private static PREDICTION_TIMEOUT = 5000;

    public static TO_SKIP = ['original'];

    static async predict(item: PredictionItem | PredictionItem[], command: command, frequency?: frequency, action?: action): Promise<AnalyzerResponse> {
        if (!await this.isAnalyzerActive()) {
            return null;
        }

        const interval = frequency ? frequency : this.getInterval(command);

        if (!action && command == 'predict_capacity') {
            action = 'load_prediction';
        }

        let request: AnalyzerRequest | AnalyzerRequest[];

        if (Array.isArray(item)) {
            request = [];

            for (const requestItem of item) {
                const table = `metrics_${requestItem.hwType}_${requestItem.subsystem}_${interval}`;
                request.push({
                    command: command,
                    frequency: interval,
                    schema: 'metrics',
                    table: table,
                    column: requestItem.metric,
                    id: requestItem.itemId,
                    max: requestItem.max
                });
            }

        } else {
            const table = `metrics_${item.hwType}_${item.subsystem}_${interval}`;
            request = {
                command: command,
                frequency: interval,
                schema: 'metrics',
                table: table,
                column: item.metric,
                id: item.itemId,
                max: item.max
            };
        }

        try {
            const data = await this.requestData<AnalyzerResponse>(request, action);

            return data;
        } catch (e) {
            console.error(`[Analyzer] [Request] Error: ${typeof e === 'object' ? JSON.stringify(e, Object.getOwnPropertyNames(e)) : e}`);
            return {};
        }
    }

    static async getCapacityTableData(items: ObjectItem[], metric: string, maxMetric: string | undefined, command: command = 'predict_capacity', maxValue?: number): Promise<AnalyzerPredictCapacityResponse> {
        const data = await this.getCapacityTableRequest(items, metric, maxMetric, false, command, maxValue);
        for (const itemId in data) {
            if (+data[itemId]['time_to_less'] === 365) {
                data[itemId]['time_to_less'] = ">Year";
            }
            if (+data[itemId]['time_to_full'] === 365) {
                data[itemId]['time_to_full'] = ">Year";
            }
        }
        return data;
    }

    static async reloadCpuTrendsTable() {
        await this.reloadTrendsTableFromDefinitions(await this.getTrendItems(), 'predict_cpu');
    }

    static async reloadMemoryTrendsTable() {
        await this.reloadTrendsTableFromDefinitions(await this.getTrendItems(), 'predict_memory');
    }

    // Swaps items for their mapped OS agent items (agent_mappings). Returns the agent items plus
    // agent item_id -> mapped item_id(s), so agent-keyed results can be reported for the mapped items.
    static async resolveMappedAgents(items: ObjectItem[]): Promise<{ agentItems: ObjectItem[]; itemIdsByAgentId: Map<string, string[]>; }> {
        const itemIdsByAgentId = new Map<string, string[]>();
        if (items.length === 0) {
            return { agentItems: [], itemIdsByAgentId };
        }
        const mappings = await getDataSource().getRepository(AgentMapping).find({
            where: { item_id: In(items.map(item => item.item_id)) },
        });
        for (const mapping of mappings) {
            itemIdsByAgentId.set(mapping.agent_id, [...(itemIdsByAgentId.get(mapping.agent_id) ?? []), mapping.item_id]);
        }
        const agentItems = itemIdsByAgentId.size > 0
            ? await getDataSource().getRepository(ObjectItem).find({ where: { item_id: In([...itemIdsByAgentId.keys()]) } })
            : [];
        return { agentItems, itemIdsByAgentId };
    }

    // Items with CPU/memory Trends data - scope comes from IVirtualizationSubsystem.prediction.trendLevel,
    // the same source the Trends page uses, so the two cannot drift apart.
    private static async getTrendItems(): Promise<ObjectItem[]> {
        const where = Virtualization.getTrendSubsystems().map(({ subsystem, hwTypes }) => ({
            subsystem,
            hw_type: In(hwTypes),
        }));
        return getDataSource().getRepository(ObjectItem).find({ where });
    }

    // items are batched in chunks to avoid oversized single requests to the Analyzer
    // for large-cardinality tiers (e.g. tens of thousands of VMs/LPARs).
    private static async reloadTrendsTableFromDefinitions(items: ObjectItem[], command: 'predict_cpu' | 'predict_memory'): Promise<void> {
        const BATCH_SIZE = 500;
        const field = command === 'predict_cpu' ? 'cpu' : 'memory';

        const groups: Map<string, { hwType: string; subsystem: string; items: ObjectItem[]; }> = new Map();
        for (const item of items) {
            const key = `${item.hw_type}::${item.subsystem}`;
            if (!groups.has(key)) {
                groups.set(key, { hwType: item.hw_type, subsystem: item.subsystem, items: [] });
            }
            groups.get(key)!.items.push(item);
        }

        for (const { hwType, subsystem, items: groupItems } of groups.values()) {
            const classKey = await MetricsWrapper.findClassKey(hwType);
            const definition = classKey
                ? (MetricsWrapper.getSubsystemDefinition(classKey, hwType, subsystem) as any)?.prediction?.[field]
                : undefined;
            // no known metric mapping for this hw_type/subsystem - skip rather than guess a metric name
            if (!definition?.metric || (!definition?.maxMetric && definition?.maxValue === undefined)) {
                continue;
            }

            const requestItems = definition.viaAgent ? (await this.resolveMappedAgents(groupItems)).agentItems : groupItems;
            for (let i = 0; i < requestItems.length; i += BATCH_SIZE) {
                await this.getCapacityTableRequest(requestItems.slice(i, i + BATCH_SIZE), definition.metric, definition.maxMetric, true, command, definition.maxValue);
            }
        }
    }

    static async reloadStorageCapacityTable() {
        const items = await getDataSource().getRepository(ObjectItem).find({
            where: {
                subsystem: In(['pool', 'site', 'vdc', 'device', 'bucket', 'namespace', 'tenant']),
                hw_type_entity: {
                    class: 'storage'
                }
            }, relations: {
                hw_type_entity: true
            }
        });
        await this.reloadCapacityTableFromDefinitions(items);
    }

    static async reloadVmwareStorageCapacityTable() {
        const items = await getDataSource().getRepository(ObjectItem).find({
            where: {
                hw_type: 'vmware',
                subsystem: 'datastore',
            }
        });
        await this.reloadCapacityTableFromDefinitions(items);
    }

    static async reloadProxmoxStorageCapacityTable() {
        const items = await getDataSource().getRepository(ObjectItem).find({
            where: {
                hw_type: 'proxmox',
                subsystem: 'storage',
            }
        });
        await this.reloadCapacityTableFromDefinitions(items);
    }

    static async reloadOvirtStorageDomainCapacityTable() {
        const items = await getDataSource().getRepository(ObjectItem).find({
            where: {
                hw_type: 'ovirt',
                subsystem: 'storage_domain',
            }
        });
        await this.reloadCapacityTableFromDefinitions(items);
    }

    static async reloadXenserverStorageCapacityTable() {
        const items = await getDataSource().getRepository(ObjectItem).find({
            where: {
                hw_type: 'xenserver',
                subsystem: 'storage',
            }
        });
        await this.reloadCapacityTableFromDefinitions(items);
    }

    static async reloadNutanixStorageCapacityTable() {
        const items = await getDataSource().getRepository(ObjectItem).find({
            where: {
                hw_type: 'nutanix',
                subsystem: In(['cluster', 'host', 'disk', 'storage_pool', 'storage_container']),
            }
        });
        await this.reloadCapacityTableFromDefinitions(items);
    }

    private static async reloadCapacityTableFromDefinitions(items: ObjectItem[]): Promise<void> {
        const groups: Map<string, { hwType: string; subsystem: string; items: ObjectItem[]; }> = new Map();
        for (const item of items) {
            const key = `${item.hw_type}::${item.subsystem}`;
            if (!groups.has(key)) {
                groups.set(key, { hwType: item.hw_type, subsystem: item.subsystem, items: [] });
            }
            groups.get(key)!.items.push(item);
        }
        for (const { hwType, subsystem, items: groupItems } of groups.values()) {
            const classKey = await MetricsWrapper.findClassKey(hwType);
            const capacity = classKey
                ? (MetricsWrapper.getSubsystemDefinition(classKey, hwType, subsystem) as any)?.prediction?.capacity
                : undefined;
            const used: string = capacity?.used ?? 'capacity_used';
            const total: string = capacity?.total ?? 'capacity_total';
            await this.reloadCapacityTableItems(groupItems, used, total);
        }
    }

    static async reloadCapacityTableItems(items: ObjectItem[], metric: string, maxMetric: string) {
        return await this.getCapacityTableRequest(items, metric, maxMetric, true);
    }

    static async getCapacityTableRequest(items: ObjectItem[], metric: string, maxMetric: string | undefined, reload: boolean = false, command: command = 'predict_capacity', maxValue?: number): Promise<AnalyzerPredictCapacityResponse> {
        const structure: CapacityTableStructure = {};
        let request: AnalyzerRequest[] = [];

        // maxValue is a fixed constant (e.g. a percent-based metric capped at 100) for platforms
        // with no separate max-tracking metric - skip the last-value lookup entirely in that case.
        const metricsWrapper: Record<string, Record<string, number>> = maxValue === undefined
            ? await (new MetricsWrapper([maxMetric!], items.map(item => item.item_id))).getLastValuesFromTable()
            : {};

        for (const item of items) {
            if (!structure[item.hw_type]) {
                structure[item.hw_type] = {
                    [item.subsystem]: [item]
                };
            } else if (!structure[item.hw_type][item.subsystem]) {
                structure[item.hw_type][item.subsystem] = [item];
            } else {
                structure[item.hw_type][item.subsystem].push(item);
            }
        }

        // predict_capacity only supports the '1d' frequency on the Analyzer side; predict_cpu/predict_memory/predict_vm
        // only support '5m'/'20m'/'6h' - '6h' is the coarsest, best suited for a fleet-wide nightly batch.
        const requestFrequency: frequency = command === 'predict_capacity' ? '1d' : '6h';

        for (const hwType in structure) {
            for (const subsystem in structure[hwType]) {
                const table = `metrics_${hwType}_${subsystem}_${requestFrequency}`;

                for (const item of structure[hwType][subsystem]) {

                    const max = maxValue !== undefined
                        ? maxValue
                        : metricsWrapper[item.item_id] && metricsWrapper[item.item_id][maxMetric!] !== undefined
                            ? metricsWrapper[item.item_id][maxMetric!]
                            : undefined;

                    if (max != null) {
                        request.push({
                            command: command,
                            frequency: requestFrequency,
                            schema: 'metrics',
                            table: table,
                            column: metric,
                            id: item.item_id,
                            max: max
                        });
                    }
                }
            }
        }

        if (request.length >= 1) {
            try {
                const action = reload ? 'add_requests_and_calculate_all' : 'load_times_to_fill';
                const data = await this.requestData<AnalyzerPredictCapacityResponse>(request, action);

                return data;
            } catch (e) {
                console.error(`[Analyzer] [Request] Error: ${typeof e === 'object' ? JSON.stringify(e, Object.getOwnPropertyNames(e)) : e}`);
                return {};
            }
        } else {
            return {};
        }
    }

    static async isAnalyzerActive(): Promise<boolean> {
        const service = await PM.describeService('analyzer');
        if (service && service.active) {
            return true;
        } else {
            return false;
        }
    }

    static getInterval(command: command): frequency {
        return command === 'predict_cpu' || command === 'predict_vm' || command === 'predict_memory'
            ? '5m'
            : '1d';
    }

    static async requestData<ResponseType>(data: AnalyzerRequest | AnalyzerRequest[], action: action = 'calculate_now'): Promise<ResponseType> {
        try {
            //console.log(`[Analyzer] [Request] Action: ${action}, Data: ${JSON.stringify(data, null, 2)}`);
            const response = await this.processRequestData(data, action);
            //console.log(`[Analyzer] [Request] Response: ${response}`);
            const parsed = this.parseJSON<ResponseType>(response);
            return parsed;
        } catch (e) {
            console.error(e);
            throw e;
        }
    }

    static async processRequestData(data: AnalyzerRequest | AnalyzerRequest[], action: action): Promise<string> {
        return (await RequestBuilder.simpleRequest({
            method: RequestMethod.POST,
            protocol: PROTO.HTTP,
            url: Prediction.ANALYZER_ENDPOINT + "?action=" + action,
            headers: { "content-type": "application/json" },
            timeout: Prediction.PREDICTION_TIMEOUT,
            body: JSON.stringify({
                "request": data
            }),
        }, false, undefined, undefined, 1)).body;
    }
    static parseJSON<Type>(json: string): Type {
        let parsed: Type;

        try {
            parsed = JSON.parse(json);
        } catch (e) {
            throw new Error("Invalid JSON");
        }

        return parsed;
    }

    static async generatePredictionBox(data: PredictionBoxProperties, isAnalyzerActive: boolean = false, showPrediction: boolean = false): Promise<PredictionGraphBox | HtmlTextBox | TextBox> {

        let intervalText: string;
        let minDays: number;
        switch (data.frequency) {
            case '1d':
                intervalText = 'Yearly predictions';
                minDays = 7;
                break;
            case '6h':
                intervalText = 'Yearly predictions';
                minDays = 7;
                break;
            case '20m':
                intervalText = 'Monthly predictions';
                minDays = 1;
                break;
            case '5m':
                intervalText = 'Monthly predictions';
                minDays = 1;
                break;
            default:
                intervalText = "Predictions";
                break;
        }

        const predictionInfo = showPrediction
            ? { show: true, data_age: minDays }
            : await this.showPrediction(data.interval, data.item_id);

        if (!isAnalyzerActive && !await this.isAnalyzerActive()) {
            return {
                type: BOX_TYPE.HtmlTextBox,
                html: `${intervalText} for <b>${escapeHtml(predictionInfo['name'])}</b> cannot be displayed. Analyzer is not active. <a href="https://xormon.com/Enhanced-Predictions-troubleshooting.php">Troubleshooting</a>`
            } as HtmlTextBox;
        }

        if (!predictionInfo.show
            || data.max === undefined
            || data.max === null) {
            return {
                type: BOX_TYPE.HtmlTextBox,
                html: `${intervalText} for <b>${escapeHtml(predictionInfo['name'])}</b> cannot be displayed. Not enough data to calculate. At least ${minDays} day${minDays !== 1 ? 's' : ''} of data is needed. Currently, only ${predictionInfo['data_age']} day${predictionInfo['data_age'] !== 1 ? 's' : ''} of data is available.`
            } as HtmlTextBox;
        }

        const metadata: PredictionMetadata[] = [
            //{
            //    label: 'Name',
            //    key: 'label',
            //    number: false
            //},
            {
                label: 'Description',
                key: 'description',
                number: false
            },
            data.command === 'predict_cpu' || data.command === 'predict_vm' || data.command === 'predict_memory'
                ? {
                    label: 'Days to 70%',
                    key: 'days_to_70_percent_fill',
                    number: true
                }
                : {
                    label: 'Days to 90%',
                    key: 'days_to_90_percent_fill',
                    number: true
                },
            {
                label: 'Days to 100%',
                key: 'days_to_100_percent_fill',
                number: true
            }
        ];
        return {
            type: BOX_TYPE.PredictionGraphBox,
            graphLabel: data.graphLabel ? data.graphLabel : `Prediction (${data.interval})`,
            item_id: data.item_id,
            other_metrics: data.other_metrics,
            metric: data.metric,
            command: data.command,
            frequency: data.frequency,
            interval: data.interval,
            max: data.max,
            lowerMax: data.command === 'predict_cpu' || data.command === 'predict_vm' || data.command === 'predict_memory'
                ? Math.round(((data.max / 100) * 70) * 10) / 10
                : Math.round(((data.max / 100) * 90) * 10) / 10,
            metadata: metadata,
            help: {
                text: 'How does it work?',
                url: 'https://xormon.com/Enhanced-Predictions.php'
            }
        } as PredictionGraphBox;
    }

    static filterTimeseries(timeseries: number[]): number[] {
        // filter under 0
        const underZeroIndex = timeseries.findIndex(datapoint => datapoint < 0);
        if (underZeroIndex === -1) {
            return timeseries;
        } else {
            return timeseries.splice(0, underZeroIndex !== 0 ? underZeroIndex - 1 : underZeroIndex);
        }
    }

    static async showPrediction(interval: 'year' | 'month', itemId: string): Promise<predictionData> {
        const result: predictionData = { name: null, show: false, data_age: 0 };
        let time: number;
        switch (interval) {
            case 'month':
                time = 1 * 24 * 60 * 60 * 1000;
                break;
            case 'year':
                time = 7 * 24 * 60 * 60 * 1000;
                break;
            default:
                return { show: false, name: null, data_age: 0 };
        }

        const item = await getDataSource().getRepository(ObjectItem).findOneBy({ item_id: itemId });
        if (!item) {
            return result;
        }
        const timeData = Date.now() - new Date(item.createdAt).getTime();
        result.name = item.label;
        result.show = timeData > time;
        result.data_age = Math.floor(timeData / (1000 * 60 * 60 * 24)); // in days, rounded down
        return result;
    }

    static async showPredictions(interval: 'year' | 'month', item_ids: string[]): Promise<Record<string, boolean>> {
        const result: Record<string, boolean> = {};
        const items = await getDataSource().getRepository(ObjectItem).findBy({ item_id: In(item_ids) });
        let time: number;
        switch (interval) {
            case 'month':
                time = 1 * 24 * 60 * 60;
                break;
            case 'year':
                time = 7 * 24 * 60 * 60;
                break;
            default:
                return {};
        }
        time = time * 1000;
        const now = Date.now();
        for (const item of items) {
            result[item.item_id] = now - new Date(item.createdAt).getTime() > time;
        }
        return result;
    }

    static getCapacityPredictionTypes(): string[] {
        return ['trend', 'naive', 'ultra_clean', 'activity_checked', 'once_clean_trend', 'clean_trend', 'mean_splits', 'short_trend'];
    }

    static getCpuPredictionTypes(): string[] {
        return ['trend', 'short_trend', 'mean_splits'];
    }

    static isDefaultDisplayed(type: string, extended: boolean = false): boolean {
        return extended
            ? ['trend', 'short_trend', 'medium_trend', 'long_trend', 'trend_peaks', 'long_ext_daily_averages'].includes(type)
            : ['trend', 'short_trend', 'medium_trend', 'long_trend', 'trend_peaks'].includes(type);
    }

    static analyzerTextBox = {
        'not-active': {
            type: BOX_TYPE.HtmlTextBox,
            html: `Predictions cannot be displayed. Analyzer is not active. <br><a href="https://xormon.com/Enhanced-Predictions-troubleshooting.php">Troubleshooting</a>`
        } as HtmlTextBox,
        'no-data': {
            type: BOX_TYPE.TextBox,
            text: "Predictions cannot be displayed. No data available."
        } as TextBox
    };
}