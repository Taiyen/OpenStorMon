import { EXPORT_FORMAT, ExporterValuesEnum } from "@const/exporter.constants";
import { ExportFormat, JsonResponse, ExporterPartialPropTable } from "@dto/exporter.dto";
import { Response } from 'express';
import { ExporterTimeseriesData } from "./Exporter";
import { Item } from "../configuration/Item";
import { StartEnd } from "@dto/pageResponse.dto";
import { Settings } from "../configuration/Settings";
import { SettingKey } from "../../common/settings.dto";

export class ExporterFormatter {
    private metrics: string[] = [];
    private data: ExporterTimeseriesData;
    private start: number;
    private end: number;
    private valuesSeparator: string;
    private decimalSeparator: string;

    constructor(data: ExporterTimeseriesData) {
        this.data = data;

        // find metrics array
        for (const item of data.items) {
            if (data.metricsItems[item.item_id]) {
                for (const metric in this.data.metricsItems[item.item_id]) {
                    this.metrics.push(metric);
                }
                if (Object.keys(data.metricsItems[item.item_id]).length >= 1) {
                    break;
                }
            }
        }
    }

    setStartEnd(data: StartEnd) {
        this.start = data.start;
        this.end = data.end;
    }

    setValuesSeparator(char: string) {
        this.valuesSeparator = char;
    }

    setDecimalSeparator(char: string) {
        this.decimalSeparator = char;
    }

    private formatNumber(num: number | string): number | string {
        if (num === null || num === undefined) {
            return null;
        }
        // If it's a string, return as is (for string metrics like drive_cartridge_name)
        if (typeof num === 'string') {
            return num;
        }
        // If it's a number, format it
        if (this.decimalSeparator && this.decimalSeparator !== '.') {
            // Convert number to string with dot as decimal separator
            num = Math.round(num * (100)) / 100;
            let numStr = num.toString();
            // Replace dot with the desired decimal separator
            numStr = numStr.replace('.', this.decimalSeparator);
            return numStr;
        }
        return Math.round(num * (100)) / 100;
    }

    /** `rowFields`: fields a JSON row adds after its own (the public door's object page); other formats ignore it. */
    async exportTimeseriesToResponse(format: ExportFormat, res: Response, type?: ExporterValuesEnum, aggregateItems: 'sum' | 'avg' = undefined,
                                     rowFields?: (item: ExporterTimeseriesData['items'][number]) => Record<string, unknown>): Promise<void> {

        // load metric def
        const metricDefinitions = await Item.getMetrics(this.data.items.map(item => item.item_id));

        // for grafana with aggregated items
        if (aggregateItems) {
            let aggregatedMetrics: { [metric: string]: { [time: string]: number } } = {};
            let i = 0;
            for (const itemId in this.data.metricsItems) {
                i++;
                for (const metric in this.data.metricsItems[itemId]) {
                    for (const time in this.data.metricsItems[itemId][metric]) {
                        if (!aggregatedMetrics[metric]) {
                            aggregatedMetrics[metric] = {};
                        }
                        if (!aggregatedMetrics[metric][time]) {
                            aggregatedMetrics[metric][time] = 0;
                        }
                        // Only aggregate numeric values, skip strings
                        const value = this.data.metricsItems[itemId][metric][time];
                        if (typeof value === 'number') {
                            aggregatedMetrics[metric][time] += value;
                        }
                    }
                }
            }

            this.data.metricsItems = {
                ['total']: aggregatedMetrics
            };

            if (aggregateItems === 'avg') {
                for (const metric in this.data.metricsItems['total']) {
                    for (const time in this.data.metricsItems['total'][metric]) {
                        const currentValue = this.data.metricsItems['total'][metric][time];
                        // Only calculate average for numeric values
                        if (typeof currentValue === 'number') {
                            this.data.metricsItems['total'][metric][time] = currentValue / i;
                        }
                    }
                }
            }

            this.data.items = [{
                item_id: 'total',
                label: 'Total',
                root_parent: undefined,
            }];
        }

        if (!format || format === EXPORT_FORMAT.json) {
            let response: JsonResponse = {
                metadata: {
                    total: this.data.items.length,
                    interval: this.data.interval,
                    ...(this.start != null && this.end != null ? { start: this.start, end: this.end } : {}),
                },
                items: [],
            };
            for (const item of this.data.items) {
                for (const metric in this.data.metricsItems[item.item_id]) {
                    const def = metricDefinitions.find(metricObj => metricObj.metric === metric);

                    response.items.push({
                        item_id: item.item_id,
                        label: item.label,
                        parent: item.root_parent ? item.root_parent.label : undefined,
                        metric: def && def.shortcut
                            ? `${metric} [${def.shortcut}]`
                            : metric,
                        ...(def?.label ? { metric_label: def.label } : {}),
                        ...(def?.unit ? { unit: def.unit, unit_shortcut: def.shortcut ?? null } : {}),
                        timeseries: this.data.metricsItems[item.item_id][metric],
                        ...(rowFields ? rowFields(item) : {}),
                    });
                }
            }
            res.send(response);
        } else if (format === EXPORT_FORMAT.csv) {
            if (!this.valuesSeparator && !this.decimalSeparator) {
                this.valuesSeparator = (await Settings.get({ keys: [SettingKey.GLOB.get('CSV_SEPARATOR')] })).GLOB_CSV_SEPARATOR || ',';
                this.decimalSeparator = (await Settings.get({ keys: [SettingKey.GLOB.get('DECIMAL_SEPARATOR')] })).GLOB_DECIMAL_SEPARATOR || '.';
            }

            // Grafana endpoint requires following separators:
            // decimalSeparator = '.'
            // valuesSeparator = ';'

            if (res.req.url === '/api/public/v1/exporter/dashboard_graph') {
                this.valuesSeparator = ';';
                this.decimalSeparator = '.';
            }

            let response = `${type ? "period" : "time"}${this.valuesSeparator}item${this.valuesSeparator}parent`;
            const isPartialTable = this.data?.partialTable && this.data?.partialTable?.headers?.length && Object.keys(this.data?.partialTable?.values || {}).length > 0;
            if (isPartialTable) {
                response += this.valuesSeparator + this.data.partialTable.headers.join(this.valuesSeparator);
            }
            this.metrics.forEach(metric => {
                response += `${this.valuesSeparator}${metric}`;

                const def = metricDefinitions.find(metricObj => metricObj.metric === metric);
                if (def && def.shortcut) {
                    response += ` [${def.shortcut}]`;
                }
            })
            response += "\n";

            for (const item of this.data.items) {
                const tmpData = {};
                for (const metric in this.data.metricsItems[item.item_id]) {
                    for (const time in this.data.metricsItems[item.item_id][metric]) {
                        if (!tmpData[time]) {
                            tmpData[time] = {};
                        }
                        tmpData[time][metric] = this.formatNumber(this.data.metricsItems[item.item_id][metric][time]);
                    }
                }
                for (const time in tmpData) {
                    response += `${time}${this.valuesSeparator}${item.label}${this.valuesSeparator}${item.root_parent ? item.root_parent.label : ''}`;
                    if (isPartialTable) {
                        const partialValues = this.data.partialTable.values[item.item_id] || Array(this.data.partialTable.headers.length).fill(null);
                        response += this.valuesSeparator + partialValues.map(v => v !== null && v !== undefined ? v : '').join(this.valuesSeparator);
                    }
                    for (const metric in tmpData[time]) {
                        response += `${this.valuesSeparator}${tmpData[time][metric]}`;
                    }
                    response += "\n";
                }
            }

            res.send(response);
        } else if (format === EXPORT_FORMAT.xlsx) {
            const ExcelJS = require('exceljs');
            const workbook = new ExcelJS.Workbook();

            const sheet = workbook.addWorksheet("Export");

            let header = [type ? "period" : "time", 'item', 'parent'];
            this.metrics.forEach(metric => {
                const def = metricDefinitions.find(metricObj => metricObj.metric === metric);
                if (def && def.shortcut) {
                    header.push(`${metric} [${def.shortcut}]`);
                } else {
                    header.push(metric);
                }
            })
            sheet.addRow(header);

            for (const item of this.data.items) {
                const tmpData = {};
                for (const metric in this.data.metricsItems[item.item_id]) {
                    for (const time in this.data.metricsItems[item.item_id][metric]) {
                        if (!tmpData[time]) {
                            tmpData[time] = {};
                        }
                        tmpData[time][metric] = this.formatNumber(this.data.metricsItems[item.item_id][metric][time]);
                    }
                }
                for (const time in tmpData) {
                    const row = [time, item.label, item.root_parent ? item.root_parent.label : ''];
                    for (const metric in tmpData[time]) {
                        row.push(tmpData[time][metric])
                    }
                    sheet.addRow(row);
                }
            }

            const fileName = 'export.xlsx';
            res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
            res.setHeader('Content-Disposition', 'attachment; filename=' + fileName);
            await workbook.xlsx.write(res);
            res.end();
        } else {
            res.send(null);
        }
    }

    static removeFile(file: string): void {
        const fs = require('fs');
        fs.unlink(file, (err) => {
            if (err) {
                console.error(`[ExporterFormatter] Error: ${err}`);
            }
        });
    }

    async exportTimeseriesToFile(format: ExportFormat, file: string, type?: ExporterValuesEnum): Promise<void> {
        const fs = require('fs');
        if (!this.valuesSeparator && !this.decimalSeparator) {
            this.valuesSeparator = (await Settings.get({ keys: [SettingKey.GLOB.get('CSV_SEPARATOR')] })).GLOB_CSV_SEPARATOR || ',';
            this.decimalSeparator = (await Settings.get({ keys: [SettingKey.GLOB.get('DECIMAL_SEPARATOR')] })).GLOB_DECIMAL_SEPARATOR || '.';
        }

        if (!format || format === EXPORT_FORMAT.csv) {

            let data = `${type ? "period" : "time"}time${this.valuesSeparator}item${this.valuesSeparator}parent`;
            this.metrics.forEach(metric => {
                data += `${this.valuesSeparator}${metric}`;
            })
            data += "\n";

            for (const item of this.data.items) {
                const tmpData = {};
                for (const metric in this.data.metricsItems[item.item_id]) {
                    for (const time in this.data.metricsItems[item.item_id][metric]) {
                        if (!tmpData[time]) {
                            tmpData[time] = {};
                        }
                        tmpData[time][metric] = this.formatNumber(this.data.metricsItems[item.item_id][metric][time]);
                    }
                }
                for (const time in tmpData) {
                    data += `${time}${this.valuesSeparator}${item.label}${this.valuesSeparator}${item.root_parent ? item.root_parent.label : ''}`;
                    for (const metric in tmpData[time]) {
                        data += `${this.valuesSeparator}${tmpData[time][metric]}`;
                    }
                    data += "\n";
                }
            }

            await fs.writeFileSync(file + '.csv', data);
        } else if (format === EXPORT_FORMAT.json) {

            let data = {
                metadata: {
                    total: this.data.items.length,
                    interval: this.data.interval,
                    ...(this.start != null && this.end != null ? { start: this.start, end: this.end } : {}),
                },
                items: [],
            };
            for (const item of this.data.items) {
                for (const metric in this.data.metricsItems[item.item_id]) {
                    data.items.push({
                        item_id: item.item_id,
                        label: item.label,
                        parent: item.root_parent ? item.root_parent.label : undefined,
                        metric: metric,
                        timeseries: this.data.metricsItems[item.item_id][metric],
                    });
                }
            }

            let json = JSON.stringify(data);
            await fs.writeFileSync(file + '.json', json);
        } else if (format === EXPORT_FORMAT.xlsx) {
            const ExcelJS = require('exceljs');
            const workbook = new ExcelJS.Workbook();

            const sheet = workbook.addWorksheet("Export");

            let header = [type ? "period" : "time", 'item', 'parent'];
            this.metrics.forEach(metric => {
                header.push(metric);
            })
            sheet.addRow(header);

            for (const item of this.data.items) {
                const tmpData = {};
                for (const metric in this.data.metricsItems[item.item_id]) {
                    for (const time in this.data.metricsItems[item.item_id][metric]) {
                        if (!tmpData[time]) {
                            tmpData[time] = {};
                        }
                        tmpData[time][metric] = this.formatNumber(this.data.metricsItems[item.item_id][metric][time]);
                    }
                }
                for (const time in tmpData) {
                    const row = [time, item.label, item.root_parent ? item.root_parent.label : undefined];
                    for (const metric in tmpData[time]) {
                        row.push(tmpData[time][metric])
                    }
                    sheet.addRow(row);
                }
            }

            await workbook.xlsx.writeFile(file + '.xlsx');

        }
    }
}