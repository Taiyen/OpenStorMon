import { BOX_TYPE } from "@const/pageResponse.constants";
import { CapacityTableBox, CapacityTableColumn, CapacityTableHeader, Export } from "@dto/pageResponse.dto";
import { getDataSource } from "@xormon/config/dataSource";
import { ObjectItem } from "@entity/objectItem.entity";
import { Subsystem } from "@entity/subsystem.entity";
import { MetricsWrapper } from "@xormon/service/metrics/MetricsWrapper";
import { In } from "typeorm";

export class GenerateRow {
    order: number;
    value?: number | string;
    url?: string;
    metric?: string;
    itemId?: string;
}

export class CapacityTable {
    private header: CapacityTableHeader[] = [];
    private rows: CapacityTableColumn[][] = [];
    private generatedRows: GenerateRow[][] = [];
    private lastIndex = 0;
    private itemIds: string[] = [];
    private metrics: string[] = [];
    private summaryRow: CapacityTableColumn[];
    private disableImport?: boolean;

    constructor(
        private id: string
    ) { }

    addHeader(header: Partial<CapacityTableHeader>) {
        this.header.push({
            order: this.lastIndex,
            value: header.value,
            wrappedValue: header.wrappedValue ? header.wrappedValue : undefined,
            prefix: header.prefix ? header.prefix : undefined,
            thermometer: typeof header.thermometer !== 'undefined' ? header.thermometer : undefined,
            number: header.number ? header.number : undefined,
            decimal: typeof header.decimal !== 'undefined' ? header.decimal : undefined,
            shortcut: header.shortcut ? header.shortcut : undefined,
            parentHeader: header.parentHeader ? header.parentHeader : undefined,
        });
        this.lastIndex++;
        return this;
    }

    addHeaders(headers: Partial<CapacityTableHeader>[]) {
        for(const header of headers){
            this.header.push({
                order: this.lastIndex,
                value: header.value,
                wrappedValue: header.wrappedValue ? header.wrappedValue : undefined,
                prefix: header.prefix ? header.prefix : undefined,
                thermometer: typeof header.thermometer !== 'undefined' ? header.thermometer : undefined,
                number: header.number ? header.number : undefined,
                decimal: typeof header.decimal !== 'undefined' ? header.decimal : undefined,
                shortcut: header.shortcut ? header.shortcut : undefined,
                parentHeader: header.parentHeader ? header.parentHeader : undefined,
            });
            this.lastIndex++;
        }
        return this;
    }

    addRow(columns: CapacityTableColumn[]) {
        if (columns.length === this.header.length) {
            this.rows.push(columns);
        }
        return this;
    }

    addRows(rows: CapacityTableColumn[][]) {
        for(const columns of rows){
            if (columns.length === this.header.length) {
                this.rows.push(columns);
            }
        }
        return this;
    }

    addGenerateRows(columns: GenerateRow[]) {
        const tmpColumns = [];
        for (const column of columns) {
            if (column.itemId) {
                this.itemIds.push(column.itemId);
            }
            if (column.metric) {
                this.metrics.push(column.metric);
            }
            tmpColumns.push(column)
        }
        if (tmpColumns.length === this.header.length) {
            this.generatedRows.push(tmpColumns);
        }
        return this;
    }

    addSummaryRow(row: CapacityTableColumn[]){
        this.summaryRow = row;
    }

    async generateRows() {
        const lastValues = await new MetricsWrapper(this.metrics, this.itemIds).getLastValuesFromTable();

        for (const generatedRow of this.generatedRows) {
            let row: CapacityTableColumn[] = [];
            for (const generatedColumn of generatedRow) {
                if (generatedColumn.metric && generatedColumn.itemId) {
                    row.push({
                        order: generatedColumn.order,
                        value: lastValues[generatedColumn.itemId] ? lastValues[generatedColumn.itemId][generatedColumn.metric] : null
                    })
                } else if (generatedColumn.value) {
                    row.push({
                        order: generatedColumn.order,
                        value: generatedColumn.value,
                        url: generatedColumn.url ? generatedColumn.url : undefined
                    })
                }
            }
            if (row.length === this.header.length) {
                this.rows.push(row);
            }
        }

        return this;
    }

    noDashboard() {
        this.disableImport = true;
    }

    sortByIndex(i: number, rev: boolean = false, isString: boolean = false): void {
        if (rev) {
          if (isString) {
            this.rows.sort((a, b) => (b[i].value as string).localeCompare((a[i].value as string), undefined, { numeric: true, sensitivity: 'base' }));
          } else {
            this.rows.sort((a, b) => (a[i].value > b[i].value) ? 1 : ((b[i].value > a[i].value) ? -1 : 0))
          }
        } else {
          if (isString) {
            this.rows.sort((a, b) => (a[i].value as string).localeCompare((b[i].value as string), undefined, { numeric: true, sensitivity: 'base' }));
          } else {
            this.rows.sort((a, b) => (a[i].value < b[i].value) ? 1 : ((b[i].value < a[i].value) ? -1 : 0))
          }
        }
      }

    generateBox(): CapacityTableBox {
        let exportBody:{headers: string[], values: Array<string|number>[]} = {
            headers: this.header.map(h => `${h.value}${h.shortcut ? " [" + h.shortcut + "]" : ""}`),
            values: this.rows.map(r => r.map(c => c.value ? c.value.toString() : ""))
        }
        return {
            type: BOX_TYPE.CapacityTableBox,
            header: this.header,
            rows: this.rows,
            export: {
                fileName: 'Capacity',
                method: 'POST',
                url: '/api/exporter/v1/values',
                body: exportBody
            },
            summaryRow: this.summaryRow,
            id: this.id,
            disableImport: this.disableImport
        };
    }

    static async createSimpleCapacityTable(id: string, itemIds: string[], metrics: string[], hwType: string, subsystem: string): Promise<CapacityTableBox> {
        const items = await getDataSource().getRepository(ObjectItem).findBy({item_id: In(itemIds)});
        const subsystemDefinition = await getDataSource().getRepository(Subsystem).findOneBy({hw_type: hwType, subsystem: subsystem})
        if (!subsystemDefinition) {
            throw new Error("[createSimpleCapacityTable] Error: subsystem " + subsystem + " not found");
        }
        const metricDefinitions = await MetricsWrapper.getMetrics(hwType, subsystem)


        let capacityTable = new CapacityTable(id)
            .addHeader({ value: subsystemDefinition.label });

        for (const metric of metrics) {
            const definition = metricDefinitions.find(m => m.metric === metric);
            if (definition) {
                capacityTable.addHeader({ value: definition.label, wrappedValue: definition.wrappedLabel ? definition.wrappedLabel : undefined, number: true, prefix: definition.defaultPrefix, decimal: definition.defaultPrecision });
            } else {
                capacityTable.addHeader({ value: metric, number: true });
            }
        }

        const lastMetrics = await new MetricsWrapper(metrics, itemIds).getLastValuesFromTable();

        for (const item of items) {
            let row:CapacityTableColumn[] = [{ order: 0, value: item.label }];

            let i = 1;
            for (const metric of metrics) {
                row.push({ order: i, value: lastMetrics[item.item_id] ? lastMetrics[item.item_id][metric] : null });
                i++;
            }

            capacityTable.addRow(row);
        }

        capacityTable.sortByIndex(0, false, true);

        let totalRow:CapacityTableColumn[] = [{ order: 0, value: 'Total' }];
        let i = 1;
        for (const metric of metrics) {
            totalRow.push({
                order: i, value: Object.keys(lastMetrics).map(id => lastMetrics[id][metric]).reduce(
                    (previous, current) => previous + current,
                    0
                )
            });
        }
        capacityTable.addRow(totalRow);

        return capacityTable.generateBox();
    }
}