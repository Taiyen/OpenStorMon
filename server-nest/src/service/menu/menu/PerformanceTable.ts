import { UNIT } from "@xormon/common/constants/subsystemMetricsResponse.constants";
import { StartEnd, TableCell, TableHeaderGroupBox } from "@xormon/common/pageResponse.dto";
import { getDataSource } from "@xormon/config/dataSource";
import { ObjectItem } from "@xormon/entity/objectItem.entity";
import { IMetricType } from "@xormon/service/metrics/Classes";
import { MetricsWrapper } from "@xormon/service/metrics/MetricsWrapper";
import { In } from "typeorm";
import { TableHeaderGroup } from "./TableHeaderGroup";
import { HeatmapTierInterval } from "@xormon/common/elements/heatmapTier.elements";
import { Color } from "@const/color.constants";
import { metricTypes } from "@xormon/service/metrics/Definitions";
import { ITableColumn } from "./Table";
import { TableBase } from "./TableBase";
import { URL } from "./URL";

type TabWithMetric = Omit<TabDefinition, 'metric'> & {
    metric: string;
};

interface TabDefinition {
    label: string;
    wrappedLabel?: string;
    metric?: string;

}

export interface PerformanceTableHeaderTemplate {
    label: string;
    wrappedLabel?: string;
    metric?: string;
    metricType?: IMetricType; // default capacity
    subheader?: TabWithMetric[];
}
export interface PTGroup {
    group: string;
    id?: string;
    metric: string;
    metricType: IMetricType;
}

export interface LazyContentRequest {
    itemIds: string[];
    start: number;
    end: number;
    groups: PTGroup[];
    itemLabel: string;
}

export class PerformanceTable extends TableBase {

    private groups:PTGroup[] = [];
    private itemIds:string[] = [];
    private startEnd: StartEnd;
    private itemLabel: string;
    private isHeated: boolean = false;
    private stretch: boolean = false;

    constructor(pTGroups: PTGroup[], startEnd: StartEnd, itemLabel?:string) {
        super();
        this.groups = pTGroups;
        this.startEnd = startEnd;
        if (itemLabel) {
            this.itemLabel = itemLabel;
        }
    }

    static async getLazyContent(request: LazyContentRequest): Promise<TableCell[][]> {
        const table = new PerformanceTable(request.groups, { start: request.start, end: request.end }, request.itemLabel);
        table.addItemIds(request.itemIds);
        const box = await table.genTable();
        const rows = box.rows;
        this.sortRows(rows, 1);
        return rows;
    }

    static async sortRows(rows: TableCell[][], i: number, rev: boolean = false) {
        rows.sort((a, b) => {
            const reverseOrderMultiplier = rev ? -1 : 1;

            return (a[i].value[0] === null || Number.isNaN(a[i].value[0])) ? 1 :
                (b[i].value[0] === null || Number.isNaN(b[i].value[0])) ? -1 :
                (a[i].value[0] < b[i].value[0]) ? 1 * reverseOrderMultiplier :
                (a[i].value[0] > b[i].value[0]) ? -1 * reverseOrderMultiplier :
                0;
        })
    }

    static async createPerformanceTableFromTemplate(label: string, headers: PerformanceTableHeaderTemplate[], items: ObjectItem[]): Promise<TableHeaderGroupBox> {
        const table = new TableHeaderGroup()
        table.addHeader({ value: label });
        let metrics:string[] = [];

        for (const header of headers) {
            if(!header.subheader) {
                if (header.metricType === undefined) {
                    header.metricType = metricTypes.capacity;
                }
                if (header.metricType) {
                    table.addHeader({ value: header.label, wrappedValue: header.wrappedLabel ? header.wrappedLabel : undefined, number: true, ...header.metricType });
                } else {
                    table.addHeader({ value: header.label, wrappedValue: header.wrappedLabel ? header.wrappedLabel : undefined, number: true });
                }
                metrics.push(header.metric);
            }else {
                for (const subheader of header.subheader) {
                    table.addHeader({ value: subheader.label, wrappedValue: subheader.wrappedLabel ? subheader.wrappedLabel : undefined, group: header.label, number: true });
                    metrics.push(subheader.metric);
                }

                if (!header.metricType) {
                    header.metricType = metricTypes.capacity;
                }

                table.addGroup({
                    group: header.label,
                    unit: header.metricType ? header.metricType.unit : undefined,
                    shortcut: header.metricType ? header.metricType.shortcut : undefined,
                    prefix: header.metricType ? header.metricType.defaultPrefix : undefined,
                    number: true,
                    decimal: header.metricType ? header.metricType.defaultPrecision : undefined,
                    trim: false
                })
            }
        }

        const lastDailyValues = await (new MetricsWrapper(metrics, items.map(item => item.item_id))).getLastDailyValuesFromTable();

        for (const item of items) {
            const row: ITableColumn[] = [{ order: 0, value: item.label }];
            let i = 1;

            for (const header of headers) {
                if(!header.subheader) {
                    row.push({
                        order: i,
                        value:  lastDailyValues[item.item_id] && lastDailyValues[item.item_id][header.metric] !== undefined
                            ? lastDailyValues[item.item_id][header.metric]
                            : null
                    });
                    i++;
                }else {
                    for (const subheader of header.subheader) {
                        row.push({
                            order: i,
                            value:  lastDailyValues[item.item_id] && lastDailyValues[item.item_id][subheader.metric] !== undefined
                                ? lastDailyValues[item.item_id][subheader.metric]
                                : null
                        });
                        i++;
                    }
                }
            }
            table.addRow(row);
        }

        return table.generateBox();

    }

    setHeated() {
        this.isHeated = true;
    }

    addItemIds(itemIds: string[]) {
        this.itemIds = itemIds;
    }

    setStretch() {
        this.stretch = true;
    }


    async prepareTable(): Promise<TableHeaderGroup> {
        const table = new TableHeaderGroup()
        if (this.stretch) {
            table.setStretch();
        }

        if (!this.itemLabel) {
            const item = await getDataSource().getRepository(ObjectItem).findOneBy({
                item_id: In(this.itemIds)
            });
            this.itemLabel = item ? item.subsystem : 'Item';
        }

        let metrics = [];
        if (!this.groups?.[0].metricType) {
            const item = await getDataSource().getRepository(ObjectItem).findOneBy({
                item_id: In(this.itemIds)
            });
            if (item) {
                metrics = await MetricsWrapper.getMetrics(item.hw_type, item.subsystem);
            }
        }

        table.addHeader({ value: this.itemLabel });
        for (const group of this.groups) {
            const metric = metrics.find(metric => metric.metric === group.metric);

            const unit = group.metricType ? group.metricType.unit : metric ? metric.unit : undefined;
            const shortcut = group.metricType ? group.metricType.shortcut : metric ? metric.shortcut : undefined;
            const prefix = group.metricType ? group.metricType.defaultPrefix : metric ? metric.defaultPrefix : undefined;
            const decimal = group.metricType ? group.metricType.defaultPrecision : metric ? metric.defaultPrecision : undefined;

            table.addHeader({ value: 'avg', group: group.id ?? group.group, number: true, unit, shortcut, prefix, decimal })
                .addHeader({ value: 'max', group: group.id ?? group.group, number: true, unit, shortcut, prefix, decimal });

            table.addGroup({
                group: group.group,
                id: group.id
                    ? group.id
                    : undefined,
                unit,
                shortcut,
                prefix,
                number: true,
                decimal,
                trim: false
            })
        }

        if (this.label) {
            table.setLabel(this.label);
        }

        if (this.visibleRows) {
            table.setVisibleRows(this.visibleRows);
        }

        return table;
    }

    async genLazyTable(): Promise<TableHeaderGroupBox> {
        const table = await this.prepareTable();
        table.addLazyContentRequest({
            url: '/api/menu/v1/table',
            body: {
                itemIds: this.itemIds,
                start: this.startEnd.start,
                end: this.startEnd.end,
                groups: this.groups,
                itemLabel: this.itemLabel,
                type: 'performance-table'
            }
        });
        return table.generateBox();
    }

    async genTable(): Promise<TableHeaderGroupBox> {
        const table = await this.prepareTable();

        let relations;
        if (this.isHeated) {
            relations = {
                heatmap_tier_item: {
                    _heatmap_tier: true
                }
            }
        }
        const items = await getDataSource().getRepository(ObjectItem).find({
            where: {
                item_id: In(this.itemIds)
            },
            relations: relations ? relations : undefined
        });

        const maxAvgMetrics = this.groups.map(group => group.metric);

        // for latency heatmap color
        if (maxAvgMetrics.find(metric => metric.includes("resp_t_r"))) {
            maxAvgMetrics.push('read_io')
        }
        if (maxAvgMetrics.find(metric => metric.includes("resp_t_w"))) {
            maxAvgMetrics.push('write_io')
        }
        if (maxAvgMetrics.find(metric => metric.includes("resp_t"))) {
            maxAvgMetrics.push('io_rate')
        }

        const maxAvgValues = await new MetricsWrapper(maxAvgMetrics, this.itemIds).getAvgAndMaxByTime(this.startEnd.start, this.startEnd.end);

        for (const item of items) {
            // const poolLimit = item.heatmap_tier_item?._heatmap_tier.limit_pool;

            const row: ITableColumn[] = [{ order: 0, value: item.label, url: new URL().generateFromObject(item) }];
            let i = 1;
            for (const group of this.groups) {

                let bgColor: string;
                if (['resp_t_r', 'resp_t_w', 'resp_t'].includes(group.metric) && item.heatmap_tier_item?._heatmap_tier && maxAvgValues[item.item_id][group.metric] && maxAvgValues[item.item_id][group.metric]['avg'] !== undefined) {

                    let intervals: HeatmapTierInterval[] | undefined;
                    let underLimit = false;

                    if (group.metric === 'resp_t' && (!maxAvgValues[item.item_id]['read_io'] && !maxAvgValues[item.item_id]['write_io'])) {
                        // Use read_intervals for 'resp_t' when there is no 'read_io' and 'write_io'
                        intervals = item.heatmap_tier_item?._heatmap_tier.read_intervals;
                        // check io rate limit
                        const limit = item.heatmap_tier_item?._heatmap_tier.limit_pool;
                        if (maxAvgValues[item.item_id]['io_rate'] && maxAvgValues[item.item_id]['io_rate']['avg'] < limit) {
                            underLimit = true;
                        }
                    } else if (group.metric === 'resp_t_r' && maxAvgValues[item.item_id]['read_io']) {
                        intervals = item.heatmap_tier_item?._heatmap_tier.read_intervals;
                        // check read limit io
                        const limit = item.heatmap_tier_item?._heatmap_tier.limit_pool;
                        if (maxAvgValues[item.item_id]['read_io']['avg'] !== undefined && maxAvgValues[item.item_id]['read_io']['avg'] < limit) {
                            underLimit = true;
                        }
                    } else if (group.metric === 'resp_t_w' && maxAvgValues[item.item_id]['write_io']) {
                        intervals = item.heatmap_tier_item?._heatmap_tier.write_intervals;
                        // check write limit io
                        const limit = item.heatmap_tier_item?._heatmap_tier.limit_pool;
                        if (maxAvgValues[item.item_id]['write_io']['avg'] !== undefined && maxAvgValues[item.item_id]['write_io']['avg'] < limit) {
                            underLimit = true;
                        }
                    }

                    if (underLimit) {
                        bgColor = Color.performance.default;

                    } else if (intervals !== undefined) {

                        intervals.sort((a,b) => a.limit - b.limit);

                        const greaterIndex = intervals.findIndex(interval => interval.limit > maxAvgValues[item.item_id][group.metric]['avg']);

                        if (greaterIndex !== undefined && greaterIndex !== -1) {
                            if (greaterIndex > 0) {
                                bgColor = intervals[greaterIndex].color;
                            }
                            else if (greaterIndex === 0) {
                                bgColor = intervals[0].color;
                            }
                        } else {
                            bgColor = intervals[intervals.length -1].color;
                        }

                    }

                }

                row.push({
                    order: i,
                    value: maxAvgValues[item.item_id]?.[group.metric]
                        ? group.metricType?.unit === UNIT.IOPS
                            ? Math.round(maxAvgValues[item.item_id][group.metric]['avg'])
                            : maxAvgValues[item.item_id][group.metric]['avg']
                        : null,
                    bgColor: bgColor ? bgColor : undefined
                });
                i++;

                row.push({
                    order: i,
                    value: maxAvgValues[item.item_id]?.[group.metric]
                        ? group.metricType?.unit === UNIT.IOPS
                            ? Math.round(maxAvgValues[item.item_id][group.metric]['max'])
                            : maxAvgValues[item.item_id][group.metric]['max']
                        : null
                });
                i++;
            }
            table.addRow(row);
        }

        return table.generateBox();
    }
}