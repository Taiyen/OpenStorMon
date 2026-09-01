import { BOX_TYPE } from "@xormon/common/constants/pageResponse.constants";
import { Box, CustomTopBox, TextBox } from "@xormon/common/pageResponse.dto";
import { getDataSource } from "@xormon/config/dataSource";
import { ObjectItem } from "@xormon/entity/objectItem.entity";
import { Subsystem } from "@xormon/entity/subsystem.entity";
import { ClassKey } from "@const/class.constants";;
import { IAvgMaxMetricItem, MetricsWrapper } from "@xormon/service/metrics/MetricsWrapper";
import { In } from "typeorm";
import * as _Class from '../../metrics/Classes';
import { ITableColumn, Table } from "./Table";
import { URL } from './URL';
import { Request } from "express";
import { User } from "@xormon/service/users/User";
import { ACLCheck } from "@xormon/service/acl/ACLCheck";
import { ExporterValuesEnum } from "@xormon/common/constants/exporter.constants";
import { PerformanceBuilder } from "@xormon/service/metrics/PerformanceBuilder";
    import { Item } from '@xormon/service/configuration/Item'

export class CustomTop {

    private _class: ClassKey;
    private items:ObjectItem[] = [];
    private itemLabel:string;
    private data:IAvgMaxMetricItem = {};
    private metricsMetadata: _Class.IMetric[] = [];

    // parameter properties
    constructor(
        private hwType:string,
        private subsystem:string,
        private metrics: string[],
        private start: number,
        private end: number,
        private type: 'avg' | 'max',
        private parentsSubsystem?: string[],
        private request?: Request,
        private itemIds?: string[],
        private longLabelMetrics?: boolean
    ) {}

    private async loadItems(): Promise<void> {
        const where: any = {
            subsystem: this.subsystem,
        };

        if (![ClassKey.STORAGE as string, ClassKey.SAN as string, ClassKey.LAN as string].includes(this.hwType)) {
            where.hw_type = this.hwType;
        } else {
            where.hw_type_entity = { class: this.hwType };
        }

        if (this.itemIds && this.itemIds.length > 0) {
            where.item_id = In(this.itemIds);
        }

        if (this.parentsSubsystem) {
            this.items = await getDataSource().getRepository(ObjectItem).find({
                where,
                relations: {
                    hw_type_entity: true,
                    parents: {
                        _parent: true,
                    },
                },
            });
        } else {
            this.items = await getDataSource().getRepository(ObjectItem).find({
                where,
                relations: {
                    hw_type_entity: true,
                },
            });
        }

        // ACL filter
        if (this.request) {
            const user = await User.getUserByRequest(this.request, true);
            const ids = await ACLCheck.filterItems(user.groups.map(group => group.group_id), this.items.map(item => item.item_id));

            this.items = this.items.filter(item => ids.includes(item.item_id));
        }
    }

    private async loadMetricsData(): Promise<void>{
        if (this.items.length === 0) {
            await this.loadItems();
        }

        const itemIds = this.items.map(item => item.item_id);

        this.metricsMetadata = await Item.getMetrics(itemIds);

        const perfBuilder = new PerformanceBuilder(this.metrics, itemIds);
        await perfBuilder.aggregates(this.start, this.end, [ExporterValuesEnum.avg, ExporterValuesEnum.max]);
        this.data = perfBuilder.getAvgMaxPerMetric();
    }

    public async fetchMetricsData() {
        if (Object.keys(this.data).length === 0) {
            await this.loadMetricsData();
        }
    }

    public getData() {
        return this.data;
    }

    public async genTable(): Promise<Box> {
        await this.loadMetricsData();

        if (this.items.length === 0) {
            return ({
                type: BOX_TYPE.TextBox,
                text: 'No items found'
            } as TextBox)
        }

        const itemSubsystem = MetricsWrapper.getSubsystemDefinition(this.items[0].hw_type_entity.class as ClassKey, this.items[0].hw_type, this.items[0].subsystem);

        let table = new Table()
            .addHeader({ value: itemSubsystem && itemSubsystem.label ? itemSubsystem.label : this.items[0].subsystem });

        if (this.parentsSubsystem || this.hwType === 'linux') {

            if ([ClassKey.STORAGE as string, ClassKey.SAN as string, ClassKey.LAN as string].includes(this.hwType)) {
                this._class = this.hwType as ClassKey;
            }

            const parentSubsystemsDb = await getDataSource().getRepository(Subsystem).find({
                where: {
                    subsystem: In(this.parentsSubsystem),
                    hw_type: !this._class ? this.hwType : undefined,
                    hw_type_entity: this._class ? {
                        class: this._class
                    } : undefined
                }, relations: this._class ? {
                    hw_type_entity: true
                } : undefined
            });

            for (const subsystem of this.parentsSubsystem) {
                const subsys = parentSubsystemsDb.find(sub => sub.subsystem === subsystem);
                table.addHeader({ value: subsys.label });
            }


            let firstMetric = true;
            for (const metric of this.metrics) {
                const definition = this.metricsMetadata.find(row => row.metric === metric);
                table.addHeader({
                    value: this.longLabelMetrics
                        ? (definition ? definition.longLabel : metric)
                        : (definition ? definition.label : metric),
                    number: true,
                    unit: definition ? definition.unit : undefined,
                    shortcut: definition ? definition.shortcut : undefined,
                    decimal: definition ? definition.defaultPrecision : undefined,
                    prefix: definition ? definition.defaultPrefix : undefined,
                    sort: firstMetric ? 'desc' : undefined
                });

                if (firstMetric) {
                    firstMetric = false;
                }
            }
        }

        for (const item of this.items) {

            const row: ITableColumn[] = [{
                order: 0,
                value: item.label,
                url: URL.generate(item.hw_type, item.subsystem, item.item_id)
            }];

            let i = 1;


            if (this.parentsSubsystem) {
                for (const parentSubsystem of this.parentsSubsystem) {

                    const parent = item.parents.find(parent => parent._parent && parent._parent.subsystem === parentSubsystem);

                    row.push({
                        order: i,
                        value: parent ? parent._parent.label : '',
                        url: parent ? URL.generate(parent._parent.hw_type, parent._parent.subsystem, parent._parent.item_id) : undefined
                    })
                    i++;
                }
            }

            for (const metric of this.metrics) {
                row.push({
                    order: i,
                    value: this.data[item.item_id] && this.data[item.item_id][metric]
                        ? this.data[item.item_id][metric][this.type]
                        : null,
                })
                i++;
            }
            table.addRow(row);
        }

        table.sortByIndex((this.parentsSubsystem?.length ?? 0) + 1, true);
        table.setBoxExport(this.subsystem + "-top");

        return table.generateBox();
    }

    static generateRequestBox(hw_type: string, subsystem: string, metrics?: string[], parentsSubsystem?: string[],
        pageLabel?: string, showItemGroupSelect?: boolean, showMetricsSelect?: boolean): CustomTopBox {

        return {
            type: BOX_TYPE.CustomTopBox,
            hw_type: hw_type,
            subsystem: subsystem,
            metrics: metrics,
            parentsSubsystem: parentsSubsystem
                ? parentsSubsystem
                : undefined,
            pageLabel: pageLabel
                ? pageLabel
                : undefined,
            showItemGroupSelect,
            showMetricsSelect
        }
    }
}