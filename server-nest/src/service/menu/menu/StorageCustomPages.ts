import { BOX_TYPE, CHART_TYPE, TABLE_STYLE_CLASS, TEXT_STYLE_CLASS, UNIT_PREFIX } from "@const/pageResponse.constants";
import { SHORTCUT, UNIT } from "@const/subsystemMetricsResponse.constants";
import { FourGraphBox, IMetricType, Page, Tab, TextBox } from "@dto/pageResponse.dto";
import { metricTypes } from "@xormon/service/metrics/Definitions";
import { Storage } from '@xormon/service/metrics/class/Storage';
import { In } from "typeorm";
import { CapacityTable } from "./CapacityTable";
import { ConfigurationTable } from "./ConfigurationTable";
import { HealthStatus } from "./HealthStatus";
import { StorCopydataPage, StorHealthstatusPage, StorItemPage } from "./Menu";
import { StorCapacityPage, StorConfigurationPage, buildLogicalCapacityTable } from "./Stor";
import { buildCustomTableBox, getTableInfoFromJSON, Table } from "./Table";
import { URL } from './URL';
import { User } from '@xormon/service/users/User';
import { PerformanceTable } from "./PerformanceTable";
import { HwTypeKey } from "@const/hwTypeKey.constants";
import { CapacityTableBuilder } from "./CapacityTableBuilder";
import { Status } from "@dto/healthStatus.dto";
import { STATUS } from '@const/healthStatus.constants';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import { MetricsWrapper } from '@xormon/service/metrics/MetricsWrapper';
import { databaseConfiguration, getDataSource } from "@xormon/config/dataSource";
import { ItemProperty } from "@entity/itemProperty.entity";
import { ClassKey } from "@const/class.constants";
import { TableHeaderGroup } from "./TableHeaderGroup";
import { CustomTable } from '@entity/customTable.entity';
import { ConsoleLogger } from "@nestjs/common";




export class CompellentHealthstatusPage extends StorHealthstatusPage {

    async getPage() {
        let title = 'Health Status';
        let tabs: Tab[] = [];

        const hs = new HealthStatus().setAcl(this.request);
        let healthStatusBox = await hs.getGlobalStatusHsBox('all', await hs.getGlobalStatus(undefined, undefined, undefined, [this.itemId])); // health status table with device status
        const itemProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'alerts' } });

        const alertsText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Alerts"
        };

        // custom table
        let hsTable = new Table()
            .addHeader({ value: 'Severity' })
            .addHeader({ value: 'Date' })
            .addHeader({ value: 'Storage Center' })
            .addHeader({ value: 'Category' })
            .addHeader({ value: 'Object' })
            .addHeader({ value: 'Type' })
            .addHeader({ value: 'Message' })
            .addHeader({ value: 'Support url' });
        if (itemProperties) {
            for (const items of itemProperties) {
                //console.log(items);
                const data = (JSON.parse(items.property_value));
                for (const row of data) {
                    hsTable.addRow([
                        { order: 0, value: row.severity },
                        { order: 1, value: new Date(row.date * 1000) },
                        { order: 2, value: row.storage_center },
                        { order: 3, value: row.category },
                        { order: 4, value: row.object },
                        { order: 5, value: row.type },
                        { order: 6, value: row.message },
                        { order: 7, value: row.support_url },
                    ]);
                }
            }
        }
        else {
            hsTable.addRow([
                { order: 0, value: '' },
                { order: 1, value: '' },
                { order: 2, value: '' },
                { order: 3, value: '' },
                { order: 4, value: '' },
                { order: 5, value: '' },
                { order: 6, value: '' },
                { order: 7, value: '' },
            ]);
        }
        tabs.push({
            title: 'Health Status',
            content: [
                healthStatusBox,
                alertsText,
                hsTable.generateBox()
            ],
        });

        this.page = new Page(title, tabs);
        return this.page;
    }
}
export class VspgHealthstatusPage extends StorHealthstatusPage {

    async getPage() {
        let title = 'Health Status';
        let tabs: Tab[] = [];

        const hs = new HealthStatus().setAcl(this.request);
        let healthStatusBox = await hs.getGlobalStatusHsBox('all', await hs.getGlobalStatus(undefined, undefined, undefined, [this.itemId])); // health status table with device status
        const itemProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'alerts' } });

        const alertsText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Components"
        };


        // custom table
        let hsTable = new Table()
            .addHeader({ value: 'Section' })
            .addHeader({ value: 'Component_name' })
            .addHeader({ value: 'Status' });
        if (itemProperties) {
            for (const items of itemProperties) {
                //console.log(items);
                const data = (JSON.parse(items.property_value));
                for (const row of data) {
                    hsTable.addRow([
                        { order: 0, value: row.section },
                        { order: 1, value: row.component_unit },
                        { order: 2, value: row.status }
                    ]);
                }
            }
        }
        else {
            hsTable.addRow([
                { order: 0, value: '' },
                { order: 1, value: '' },
                { order: 2, value: '' },
                { order: 3, value: '' },
                { order: 4, value: '' },
                { order: 5, value: '' },
                { order: 6, value: '' },
                { order: 7, value: '' },
            ]);
        }
        tabs.push({
            title: 'Health Status',
            content: [
                healthStatusBox,
                alertsText,
                hsTable.generateBox()
            ],
        });
        // custom table local mirror
        const itemsPropertiesRepository = getDataSource().getRepository(CustomTable);
        const confDefinitions = MetricsWrapper.getConfiguration(ClassKey.STORAGE, "vspg", "device");
        let tableLocalMirror = new Table();
        let jsonBodyLocalMirror = await itemsPropertiesRepository.findOneBy({ item_id: this.itemId, table_name: "localmirror" });
        if (jsonBodyLocalMirror && jsonBodyLocalMirror.table_contents) {
            let bodyLocalMirror = await getTableInfoFromJSON(JSON.parse(jsonBodyLocalMirror.table_contents), ['source_volume', 'target_volume', 'status', 'transition_status', 'consistency_group_id', 'copy_mode', 'replication_type'], confDefinitions);
            tableLocalMirror.fillTableAtOnce(bodyLocalMirror.header, bodyLocalMirror.rows);
            tabs.push({
                title: 'Local Mirrors',
                content: [tableLocalMirror.generateBox()]
            });
        }
        //
        // custom table journal
        const journal = await itemsPropertiesRepository.findOneBy({ item_id: this.itemId, table_name: "journal" });
        if (journal && journal.table_contents) {
            let tableJournal = new Table();
            let body = await getTableInfoFromJSON(JSON.parse(journal.table_contents), ['journal_id', 'consistency_group_id', 'mirror_unit', 'status', 'capacity_used_percent', 'queue_depth', 'count_active_paths', 'capacity_total', 'volume_count', 'first_volume_id', 'queue_marker'], confDefinitions);
            tableJournal.fillTableAtOnce(body.header, body.rows);
            tabs.push({
                title: 'Journals',
                content: [tableJournal.generateBox()]
            });
        }
        // custom table quorum
        const quorumDisk = await itemsPropertiesRepository.findOneBy({ item_id: this.itemId, table_name: "quorum_disk" });
        if (quorumDisk && quorumDisk.table_contents) {
            let tableQuorumDisk = new Table();
            let body = await getTableInfoFromJSON(JSON.parse(quorumDisk.table_contents), ['quorum_disk_id', 'volume_id', 'remote_storage', 'remote_storage_serial_number', 'resp_t_r_sla', 'status'], confDefinitions);
            tableQuorumDisk.fillTableAtOnce(body.header, body.rows);
            tabs.push({
                title: 'Quorum Disks',
                content: [tableQuorumDisk.generateBox()]
            });
        }
        //
        // custom remote path group
        const remotePathGroup = await itemsPropertiesRepository.findOneBy({ item_id: this.itemId, table_name: "remote_path_group" });
        if (remotePathGroup && remotePathGroup.table_contents) {
            let tableRemotePathGroup = new Table();
            let body = await getTableInfoFromJSON(JSON.parse(remotePathGroup.table_contents), ['remote_storage', 'remote_storage_serial_number', 'path_group_id', 'port_type', 'status', 'num_of_paths', 'min_num_of_paths', 'round_trip_time_ms', 'remote_io_timeout_sec'], confDefinitions);
            tableRemotePathGroup.fillTableAtOnce(body.header, body.rows);
            tabs.push({
                title: 'Remote Path Group',
                content: [tableRemotePathGroup.generateBox()]
            });
        }
        //


        const snapshotBox = await new HealthStatus().setAcl(this.request).getSnapshotsById(this.itemId);
        if (snapshotBox) {
            tabs.push({
                title: 'Snapshots',
                content: [await snapshotBox],
            });
        }

        this.page = new Page(title, tabs);
        return this.page;
    }
}
export class PureHealthstatusPage extends StorHealthstatusPage {

    async getPage() {
        let title = 'Health Status';
        let tabs: Tab[] = [];

        const hs = new HealthStatus().setAcl(this.request);
        let healthStatusBox = await hs.getGlobalStatusHsBox('all', await hs.getGlobalStatus(undefined, undefined, undefined, [this.itemId])); // health status table with device status
        const itemProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'alerts' } });
        const itemProperties2 = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'hardware' } });

        const alertsText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Alerts"
        };
        const hardwareText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Hardware"
        };

        // custom table
        let hsTable = new Table()
            .addHeader({ value: 'Id' })
            .addHeader({ value: 'Severity' })
            .addHeader({ value: 'Created' })
            .addHeader({ value: 'Code' })
            .addHeader({ value: 'Summary' })
            .addHeader({ value: 'Issue' })
            .addHeader({ value: 'Details' });
        if (itemProperties) {
            for (const items of itemProperties) {
                //console.log(items);
                const data = (JSON.parse(items.property_value));
                for (const row of data) {
                    hsTable.addRow([
                        { order: 0, value: row.id },
                        { order: 1, value: row.severity },
                        { order: 2, value: new Date(row.created * 1000) },
                        { order: 3, value: row.code },
                        { order: 4, value: row.summary },
                        { order: 5, value: row.issue },
                        { order: 6, value: row.details },
                    ]);
                }
            }
        }
        else {
            hsTable.addRow([
                { order: 0, value: '' },
                { order: 1, value: '' },
                { order: 2, value: '' },
                { order: 3, value: '' },
                { order: 4, value: '' },
                { order: 5, value: '' },
                { order: 6, value: '' },
            ]);
        }


        // custom table
        let hardwareTable = new Table()
            .addHeader({ value: 'Name' })
            .addHeader({ value: 'Status' })
            .addHeader({ value: 'Identify' })
            .addHeader({ value: 'Details' })
            .addHeader({ value: 'Slot' })
            .addHeader({ value: 'Speed' })
            .addHeader({ value: 'Temperature' })
            .addHeader({ value: 'Voltage' });

        if (itemProperties2) {
            for (const items of itemProperties2) {
                //console.log(items);
                const data = (JSON.parse(items.property_value));
                for (const row of data) {
                    hardwareTable.addRow([
                        { order: 0, value: row.name },
                        { order: 1, value: row.status },
                        { order: 2, value: row.identify },
                        { order: 3, value: row.details },
                        { order: 4, value: row.slot },
                        { order: 5, value: row.speed },
                        { order: 6, value: row.temperature },
                        { order: 7, value: row.voltage },
                    ]);
                }
            }
        }
        else {
            hardwareTable.addRow([
                { order: 0, value: '' },
                { order: 1, value: '' },
                { order: 2, value: '' },
                { order: 3, value: '' },
                { order: 4, value: '' },
                { order: 5, value: '' },
                { order: 6, value: '' },
                { order: 7, value: '' },

            ]);
        }


        tabs.push({
            title: 'Health Status',
            content: [
                healthStatusBox,
                alertsText,
                hsTable.generateBox(),
                hardwareText,
                hardwareTable.generateBox()
            ],
        });

        this.page = new Page(title, tabs);
        return this.page;
    }
}
export class IsilonHealthstatusPage extends StorHealthstatusPage {

    async getPage() {
        let title = 'Health Status';
        let tabs: Tab[] = [];

        const hs = new HealthStatus().setAcl(this.request);
        let healthStatusBox = await hs.getGlobalStatusHsBox('all', await hs.getGlobalStatus(undefined, undefined, undefined, [this.itemId])); // health status table with device status
        const itemProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'events' } });
        const alertsText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Events"
        };

        // custom table
        let hsTable = new Table()
            .addHeader({ value: 'Date' })
            .addHeader({ value: 'ID' })
            .addHeader({ value: 'Severity' })
            .addHeader({ value: 'message' })
            .addHeader({ value: 'Node' });
        if (itemProperties) {
            for (const items of itemProperties) {
                const data = (JSON.parse(items.property_value));
                for (const row of data) {
                    hsTable.addRow([
                        { order: 0, value: new Date(row.time * 1000) },
                        { order: 1, value: row.id },
                        { order: 2, value: row.severity },
                        { order: 3, value: row.message },
                        { order: 4, value: row.devid },
                    ]);
                }
            }
        }
        else {
            hsTable.addRow([
                { order: 0, value: '' },
                { order: 1, value: '' },
                { order: 2, value: '' },
                { order: 3, value: '' },
                { order: 4, value: '' }
            ]);
        }
        tabs.push({
            title: 'Health Status',
            content: [
                healthStatusBox,
                alertsText,
                hsTable.generateBox()
            ],
        });

        this.page = new Page(title, tabs);
        return this.page;
    }
}

export class IsilonConfigurationPage extends StorConfigurationPage {
    private formatBytes(bytes: number, decimals = 2): string {
        if (typeof bytes !== 'number' || isNaN(bytes) || bytes < 0) {
            return '';
        }
        if (bytes === 0) return '0 B';

        const k = 1024;
        const prefixes = ['', 'Ki', 'Mi', 'Gi', 'Ti', 'Pi', 'Ei', 'Zi', 'Yi'];

        const i = Math.floor(Math.log(bytes) / Math.log(k));
        const value = parseFloat((bytes / Math.pow(k, i)).toFixed(decimals));

        return `${value} ${prefixes[i]}B`;
    }
    async getPage(): Promise<Page> {
        //let title = 'Configuration';
        //let tabs: Tab[] = [];
        const nodeText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Node"
        };
        const page = await super.getPage();
        //const page = await (new StorConfigurationPage(this.itemId, this.request));

        const items = await this.objectItemsRepository.find({
            where: {
                hw_type: HwTypeKey.ISILON,
                subsystem: 'node',
                parents: {
                    parent: this.itemId
                }
            },
            relations: {
                parents: true
            }
        });

        let item_ids = [];
        for (let item of items) {
            //console.log(item);
            item_ids = [...item_ids, item['item_id']];
        }

        //console.log("ITEM IDS: " + item_ids);
        const configurationTable = new ConfigurationTable(item_ids, ['model', 'product', 'configuration', 'serial']);
        //const configurationTableDevice = new ConfigurationTable([this.itemId], ['cluster_name', 'apiVersion', 'cluster_guid', 'version']);
        //configurationTableDevice.setItemLabel("Name");
        configurationTable.setItemLabel("Name");
        //configurationTable.setAcl(this.request);
        page.tabs[0].content.push(nodeText);
        page.tabs[0].content.push(await configurationTable.generate());


        /// quota table
        let quotas = await this.objectItemsRepository.find({
            where: {
                subsystem: 'quota',
                parents: {
                    parent: this.itemId
                }
            },
            relations: {
                parents: true
            }
        });
        const quotaItemIds = quotas.map(item => item.item_id);
        let itemPropertiesQouta = await this.itemPropertiesRepository.find({ where: { item_id: In(quotaItemIds) } });
        let itemPropertiesObj: Record<string, Record<string, string>> = {};
        for (const itemProperty of itemPropertiesQouta) {
            if (itemPropertiesObj[itemProperty.item_id]) {
                itemPropertiesObj[itemProperty.item_id][itemProperty.property_name] = itemProperty.property_value;
            } else {
                itemPropertiesObj[itemProperty.item_id] = {
                    [itemProperty.property_name]: itemProperty.property_value,
                };
            }
        }
        //console.log(itemPropertiesObj);
        const quotaText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Quota"
        };

        const table = new TableHeaderGroup();
        table.addHeader({ value: "Path" });
        table.addHeader({ value: "Type" });
        table.addHeader({ value: "Physical", group: "Usage" });
        table.addHeader({ value: "Logical", group: "Usage" });
        table.addGroup({
            group: "Usage",
            number: true,
            trim: false,
            unit: UNIT.bytes,
            shortcut: SHORTCUT.bytes,
            prefix: UNIT_PREFIX.tebi,
            decimal: 3
        });
        table.addHeader({ value: "Reduction" });
        table.addHeader({ value: "Efficiency" });
        table.addHeader({ value: "Physical", group: "Hard Limits" });
        table.addHeader({ value: "Logical", group: "Hard Limits" });
        table.addGroup({
            group: "Hard Limits",
            number: false,
            trim: false,
        });
        table.addHeader({ value: "Physical", group: "Soft Limits" });
        table.addHeader({ value: "Logical", group: "Soft Limits" });
        table.addGroup({
            group: "Soft Limits",
            number: false,
            trim: false,
        });
        table.addHeader({ value: "Physical", group: "Advisory Limits" });
        table.addHeader({ value: "Logical", group: "Advisory Limits" });
        table.addGroup({
            group: "Advisory Limits",
            number: false,
            trim: false,
        });
        const sortedKeys = Object.keys(itemPropertiesObj).sort((a, b) => {
            const pathCompare = (itemPropertiesObj[a]?.['path'] ?? '').localeCompare(itemPropertiesObj[b]?.['path'] ?? '');
            if (pathCompare !== 0) return pathCompare;
            return (itemPropertiesObj[a]?.['type'] ?? '').localeCompare(itemPropertiesObj[b]?.['type'] ?? '');
        });
        for (const key of sortedKeys) {
            const physUsage = Number(itemPropertiesObj[key]?.['physical_capacity_used']);
            const logicalUsage = Number(itemPropertiesObj[key]?.['logical_capacity_used']);
            const reductionRatio = itemPropertiesObj[key]?.['data_reduction_ratio'];
            const efficiencyRatio = itemPropertiesObj[key]?.['efficiency_ratio'];
            table.addRow([
                { order: 0, value: itemPropertiesObj[key]?.['path'] ?? ' ', url: URL.generate('isilon', 'quota', key) },
                { order: 1, value: itemPropertiesObj[key]?.['type'] ?? ' ' },
                { order: 2, value: physUsage },
                { order: 3, value: logicalUsage },
                { order: 4, value: reductionRatio ? `${parseFloat(reductionRatio).toFixed(2)} : 1` : '' },
                { order: 5, value: efficiencyRatio ? `${parseFloat(efficiencyRatio).toFixed(2)} : 1` : '' },
                {
                    order: 6, value: [this.formatBytes(Number(itemPropertiesObj[key]?.['hard_quota'])),
                    `${itemPropertiesObj[key]?.['hard_physical_capacity_used_percent'] ?? '-'}% used`
                    ].join(' | ')
                },
                {
                    order: 7, value: [this.formatBytes(Number(itemPropertiesObj[key]?.['hard_quota'])),
                    `${itemPropertiesObj[key]?.['hard_logical_capacity_used_percent'] ?? '-'}% used`
                    ].join(' | ')
                },
                {
                    order: 8, value: [this.formatBytes(Number(itemPropertiesObj[key]?.['soft_quota'])),
                    `${itemPropertiesObj[key]?.['soft_physical_capacity_used_percent'] ?? '-'}% used`
                    ].join(' | ')
                },
                {
                    order: 9, value: [this.formatBytes(Number(itemPropertiesObj[key]?.['soft_quota'])),
                    `${itemPropertiesObj[key]?.['soft_logical_capacity_used_percent'] ?? '-'}% used`
                    ].join(' | ')
                },
                {
                    order: 10, value: [this.formatBytes(Number(itemPropertiesObj[key]?.['advisory_quota'])),
                    `${itemPropertiesObj[key]?.['advisory_physical_capacity_used_percent'] ?? '-'}% used`
                    ].join(' | ')
                },
                {
                    order: 11, value: [this.formatBytes(Number(itemPropertiesObj[key]?.['advisory_quota'])),
                    `${itemPropertiesObj[key]?.['advisory_logical_capacity_used_percent'] ?? '-'}% used`
                    ].join(' | ')
                },
            ]);
        }
        page.tabs.push({
            title: 'Quota',
            content: [
                quotaText,
                await table.generateBox()
            ]
        });
        return page;
    }
}

export class IsilonCapacityPage extends StorCapacityPage {
    title: string = 'Capacity';

    async getPage() {
        let tabs: Tab[] = [];
        const user = await User.getUserByRequest(this.request);
        const timezone = user ? user.timezone : 'Etc/UTC';
        const pools = await this.objectItemsRepository.find({
            relations: {
                parents: true
            },
            where: {
                subsystem: 'pool',
                parents: {
                    parent: this.itemId
                }
            }
        });
        const poolsIds = pools.map((pool) => pool.item_id);
        tabs.push({
            title: 'Capacity',
            content: await new CapacityTableBuilder(`isilon-pool`, "pool", this.request)
                .setItemLabel("Pool")
                .addItems(poolsIds)
                .addDefaultMetrics()
                .addMetric("spare_capacity_total", "Spare")
                .addGrowth()
                .addPrediction()
                .addUsed()
                .addTotal()
                .setSumPredictionId(this.itemId)
                .generateContentWithPredictions(),
        });
        let page = new Page(this.title, tabs);
        return page;
    }
}

export class DothillHealthstatusPage extends StorHealthstatusPage {

    async getPage() {
        let title = 'Health Status';
        let tabs: Tab[] = [];

        const hs = new HealthStatus().setAcl(this.request);
        let healthStatusBox = await hs.getGlobalStatusHsBox('all', await hs.getGlobalStatus(undefined, undefined, undefined, [this.itemId])); // health status table with device status
        const itemProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'events' } });
        const itemPropertiesHs = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'hs' } });


        const eventLogText: TextBox = {
            type: BOX_TYPE.TextBox,
            text: "Event log",
            styleClass: TEXT_STYLE_CLASS.h2
        };

        // custom table
        let eventLogTable = new Table()
            .addHeader({ value: 'Date/Time' })
            .addHeader({ value: 'Id' })
            .addHeader({ value: 'Name' })
            .addHeader({ value: 'Description' })
            .addHeader({ value: 'Event Code' })
            .addHeader({ value: 'Error code' });
        if (itemProperties) {
            for (const items of itemProperties) {
                //console.log(items);
                const data = (JSON.parse(items.property_value));
                for (const row of data) {
                    eventLogTable.addRow([
                        { order: 0, value: new Date(row.date * 1000) },
                        { order: 1, value: row.id },
                        { order: 2, value: row.name },
                        { order: 3, value: row.description },
                        { order: 4, value: row.event_code },
                        { order: 5, value: row.error_code },

                    ]);
                }
            }
        }
        else {
            eventLogTable.addRow([
                { order: 0, value: '' },
                { order: 1, value: '' },
                { order: 2, value: '' },
                { order: 3, value: '' },
                { order: 4, value: '' },
                { order: 5, value: '' },
            ]);
        }
        const componentsText: TextBox = {
            type: BOX_TYPE.TextBox,
            text: "Components",
            styleClass: TEXT_STYLE_CLASS.h2
        };

        let subsystemsHealthStatusBox = await (new HealthStatus()).getDeviceSubsystems(this.itemId); // health status table with device status

        tabs.push({
            title: 'Health Status',
            content: [
                healthStatusBox,
                componentsText,
                subsystemsHealthStatusBox,
                eventLogText,
                eventLogTable.generateBox()
            ],
        });

        // tab system per nodes
        //const systemContent: any[] = [healthStatusBox, systemText];
        const systemContent: any[] = [];

        if (itemPropertiesHs) {

            for (const items of itemPropertiesHs) {
                const parsed = JSON.parse(items.property_value);
                for (const [nodeIp, components] of Object.entries(parsed)) {
                    systemContent.push({
                        type: BOX_TYPE.TextBox,
                        styleClass: TEXT_STYLE_CLASS.h3,
                        text: `Node ${nodeIp}`
                    });
                    const nodeTable = new Table()
                        .addHeader({ value: 'Health' })
                        .addHeader({ value: 'Type' })
                        .addHeader({ value: 'Enclosure' })
                        .addHeader({ value: 'Location' })
                        .addHeader({ value: 'Information' })
                        .addHeader({ value: 'Status' })
                        .addHeader({ value: 'Health reason' });

                    for (const component of components as any[]) {
                        nodeTable.addRow([
                            { order: 0, value: component.health_status },
                            { order: 1, value: component.type },
                            { order: 2, value: component.enclosure },
                            { order: 3, value: component.location },
                            { order: 4, value: component.information },
                            { order: 5, value: component.status },
                            { order: 6, value: component.health_reason },
                        ]);
                    }
                    nodeTable.sortByIndex(0);
                    systemContent.push(nodeTable.generateBox());
                }
            }
        }
        tabs.push({
            title: 'System',
            content: systemContent
        });

        this.page = new Page(title, tabs);
        return this.page;
    }
}

export class DatadomainHealthstatusPage extends StorHealthstatusPage {

    async getPage() {
        let title = 'Health Status';
        let tabs: Tab[] = [];

        const hs = new HealthStatus().setAcl(this.request);
        let healthStatusBox = await hs.getGlobalStatusHsBox('all', await hs.getGlobalStatus(undefined, undefined, undefined, [this.itemId])); // health status table with device status
        const itemProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'alerts' } });

        const alertsText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Alerts"
        };

        // custom table
        let hsTable = new Table()
            .addHeader({ value: 'ID' })
            .addHeader({ value: 'Post Time' })
            .addHeader({ value: 'Clear Time' })
            .addHeader({ value: 'Severity' })
            .addHeader({ value: 'Class' })
            .addHeader({ value: 'Object' })
            .addHeader({ value: 'Message' });
        if (itemProperties) {
            for (const items of itemProperties) {
                //console.log(items);
                const data = (JSON.parse(items.property_value));
                for (const row of data) {
                    let post_time = row.post_time;
                    let clear_time = row.clear_time;
                    if (post_time) {
                        post_time = new Date(post_time * 1000);
                    }
                    else {
                        post_time = "-";
                    }
                    if (clear_time) {
                        clear_time = new Date(clear_time * 1000);
                    }
                    else {
                        clear_time = "";
                    }
                    hsTable.addRow([
                        { order: 0, value: row.id },
                        { order: 1, value: post_time },
                        { order: 2, value: clear_time },
                        { order: 3, value: row.severity },
                        { order: 4, value: row.class },
                        { order: 5, value: row.object },
                        { order: 6, value: row.message },
                    ]);
                }
            }
        }
        else {
            hsTable.addRow([
                { order: 0, value: '' },
                { order: 1, value: '' },
                { order: 2, value: '' },
                { order: 3, value: '' },
                { order: 4, value: '' },
                { order: 5, value: '' },
                { order: 6, value: '' },
            ]);
        }
        tabs.push({
            title: 'Health Status',
            content: [
                healthStatusBox,
                alertsText,
                hsTable.generateBox()
            ],
        });

        this.page = new Page(title, tabs);
        return this.page;
    }
}

export class IbmcossHealthstatusPage extends StorHealthstatusPage {

    async getPage() {
        let title = 'Health Status';
        let tabs: Tab[] = [];

        const hs = new HealthStatus().setAcl(this.request);
        let healthStatusBox = await hs.getGlobalStatusHsBox('all', await hs.getGlobalStatus(undefined, undefined, undefined, [this.itemId])); // health status table with device status
        const itemProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'health_status_data' } });

        const devicesText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Devices"
        };
        const vaultsText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Vaults"
        };
        const drivesText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Drives"
        };
        const eventsText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Events"
        };
        // device header
        let devicesTable = new Table()
            .addHeader({ value: 'Device' })
            .addHeader({ value: 'Type' })
            .addHeader({ value: 'Health' });
        // device header
        let vaultsTable = new Table()
            .addHeader({ value: 'Vault' })
            .addHeader({ value: 'Storage health' })
            .addHeader({ value: 'Access health' });
        // drive header
        let drivesTable = new Table()
            .addHeader({ value: 'Drive' })
            .addHeader({ value: 'Device' })
            .addHeader({ value: 'Usage' })
            .addHeader({ value: 'Status' });
        // events table
        let eventsTable = new Table()
            .addHeader({ value: 'Id' })
            .addHeader({ value: 'Type' })
            .addHeader({ value: 'Severity' })
            .addHeader({ value: 'Source' })
            .addHeader({ value: 'Object' })
            .addHeader({ value: 'Message    ' })
            .addHeader({ value: 'Time' });
        if (itemProperties) {
            for (const items of itemProperties) {
                const data = (JSON.parse(items.property_value));
                if (data.devices) {
                    for (const row of data.devices) {
                        devicesTable.addRow([
                            { order: 0, value: row.dev_name },
                            { order: 1, value: row.dev_type },
                            { order: 2, value: row.status },
                        ]);
                    }
                }
                else {
                    devicesTable.addRow([
                        { order: 0, value: '' },
                        { order: 1, value: '' },
                        { order: 2, value: '' },
                    ]);
                }
                if (data.vaults) {
                    for (const row of data.vaults) {
                        vaultsTable.addRow([
                            { order: 0, value: row.name },
                            { order: 1, value: row.st_health },
                            { order: 2, value: row.ac_health },
                        ]);
                    }
                }
                else {
                    vaultsTable.addRow([
                        { order: 0, value: '' },
                        { order: 1, value: '' },
                        { order: 2, value: '' },
                    ]);
                }
                if (data.drives) {
                    for (const row of data.drives) {
                        drivesTable.addRow([
                            { order: 0, value: row.name },
                            { order: 1, value: row.dev_name },
                            { order: 2, value: row.usage },
                            { order: 3, value: row.status },
                        ]);
                    }
                }
                else {
                    drivesTable.addRow([
                        { order: 0, value: '' },
                        { order: 1, value: '' },
                        { order: 2, value: '' },
                        { order: 3, value: '' },
                    ]);
                }
                if (data.events) {
                    for (const row of data.events) {
                        eventsTable.addRow([
                            { order: 0, value: row.id },
                            { order: 1, value: row.type },
                            { order: 2, value: row.severity },
                            { order: 3, value: row.source },
                            { order: 4, value: row.object },
                            { order: 5, value: row.message },
                            { order: 6, value: new Date(row.time) },
                        ]);
                    }
                }
                else {
                    eventsTable.addRow([
                        { order: 0, value: '' },
                        { order: 1, value: '' },
                        { order: 2, value: '' },
                        { order: 3, value: '' },
                        { order: 4, value: '' },
                        { order: 5, value: '' },
                        { order: 6, value: '' },
                    ]);
                }
            }
        }
        tabs.push({
            title: 'Health Status',
            content: [
                healthStatusBox,
                devicesText,
                devicesTable.generateBox(),
                vaultsText,
                vaultsTable.generateBox(),
                drivesText,
                drivesTable.generateBox(),
                eventsText,
                eventsTable.generateBox()
            ],
        });

        this.page = new Page(title, tabs);
        return this.page;
    }
}

export class PowerflexHealthstatusPage extends StorHealthstatusPage {

    async getPage() {
        let title = 'Health Status';
        let tabs: Tab[] = [];

        const hs = new HealthStatus().setAcl(this.request);
        let healthStatusBox = await hs.getGlobalStatusHsBox('all', await hs.getGlobalStatus(undefined, undefined, undefined, [this.itemId])); // health status table with device status
        const itemProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'health_status_data' } });

        const alertsText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Alerts (last 7 days)"
        };
        const mdmText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "MDM cluster"
        };
        const pdText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Protection Domain"
        };
        const sdsText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "SDS"
        };
        const drivesText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Drives"
        };

        // mdm header
        let mdmTable = new Table()
            .addHeader({ value: 'Name' })
            .addHeader({ value: 'Role' })
            .addHeader({ value: 'Mode' })
            .addHeader({ value: 'IP' })
            .addHeader({ value: 'Status' });
        // protection domain header
        let pdTable = new Table()
            .addHeader({ value: 'Name' })
            .addHeader({ value: 'State' });
        // sds header
        let sdsTable = new Table()
            .addHeader({ value: 'Name' })
            .addHeader({ value: 'State' })
            .addHeader({ value: 'Membership' })
            .addHeader({ value: 'Connection' });
        // drive header
        let drivesTable = new Table()
            .addHeader({ value: 'Name' })
            .addHeader({ value: 'Path' })
            .addHeader({ value: 'SDS' })
            .addHeader({ value: 'State' })
            .addHeader({ value: 'Error' })
            .addHeader({ value: 'Aggregate' });
        // alerts header
        let alertsTable = new Table()
            .addHeader({ value: 'Severity' })
            .addHeader({ value: 'Object' })
            .addHeader({ value: 'Name' })
            .addHeader({ value: 'Type' })
            .addHeader({ value: 'Message' })
            .addHeader({ value: 'Start time' })
            .addHeader({ value: 'Last time' });
        if (itemProperties) {
            for (const items of itemProperties) {
                const data = (JSON.parse(items.property_value));
                if (data.mdm) {
                    for (const row of data.mdm) {
                        mdmTable.addRow([
                            { order: 0, value: row.name },
                            { order: 1, value: row.role },
                            { order: 2, value: row.mode },
                            { order: 3, value: row.ips },
                            { order: 4, value: row.status },
                        ]);
                    }
                }
                else {
                    mdmTable.addRow([
                        { order: 0, value: '' },
                        { order: 1, value: '' },
                        { order: 2, value: '' },
                        { order: 3, value: '' },
                        { order: 4, value: '' },
                    ]);
                }
                if (data.protection_domain) {
                    for (const row of data.protection_domain) {
                        pdTable.addRow([
                            { order: 0, value: row.name, url: URL.generate('powerflex', 'protection_domain', row.hash_id) },
                            { order: 1, value: row.state },
                        ]);
                    }
                }
                else {
                    pdTable.addRow([
                        { order: 0, value: '' },
                        { order: 1, value: '' },
                    ]);
                }
                if (data.sds) {
                    for (const row of data.sds) {
                        sdsTable.addRow([
                            { order: 0, value: row.name, url: URL.generate('powerflex', 'sds', row.hash_id) },
                            { order: 1, value: row.state },
                            { order: 2, value: row.membership },
                            { order: 3, value: row.connection },
                        ]);
                    }
                }
                else {
                    sdsTable.addRow([
                        { order: 0, value: '' },
                        { order: 1, value: '' },
                        { order: 2, value: '' },
                        { order: 3, value: '' },
                    ]);
                }
                if (data.drives) {
                    for (const row of data.drives) {
                        drivesTable.addRow([
                            { order: 0, value: row.name, url: URL.generate('powerflex', 'drive', row.hash_id) },
                            { order: 1, value: row.path },
                            { order: 2, value: row.sds },
                            { order: 3, value: row.state },
                            { order: 4, value: row.error },
                            { order: 5, value: row.aggregate },
                        ]);
                    }
                }
                else {
                    drivesTable.addRow([
                        { order: 0, value: '' },
                        { order: 1, value: '' },
                        { order: 2, value: '' },
                        { order: 3, value: '' },
                        { order: 4, value: '' },
                        { order: 5, value: '' },
                    ]);
                }
                if (data.alerts) {
                    for (const row of data.alerts) {
                        alertsTable.addRow([
                            { order: 0, value: row.severity },
                            { order: 1, value: row.object },
                            { order: 2, value: row.name },
                            { order: 3, value: row.type },
                            { order: 4, value: row.message },
                            { order: 5, value: row.starttime },
                            { order: 6, value: row.lasttime },
                        ]);
                    }
                }
                else {
                    alertsTable.addRow([
                        { order: 0, value: '' },
                        { order: 1, value: '' },
                        { order: 2, value: '' },
                        { order: 3, value: '' },
                        { order: 4, value: '' },
                        { order: 5, value: '' },
                        { order: 6, value: '' },
                    ]);
                }
            }
        }

        tabs.push({
            title: 'Health Status',
            content: [
                healthStatusBox,
                mdmText,
                mdmTable.generateBox(),
                pdText,
                pdTable.generateBox(),
                sdsText,
                sdsTable.generateBox(),
                drivesText,
                drivesTable.generateBox(),
                alertsText,
                alertsTable.generateBox()
            ],
        });

        this.page = new Page(title, tabs);
        return this.page;
    }
}

export class CohesityHealthstatusPage extends StorHealthstatusPage {

    async getPage() {
        let title = 'Health Status';
        let tabs: Tab[] = [];

        const hs = new HealthStatus().setAcl(this.request);
        let healthStatusBox = await hs.getGlobalStatusHsBox('all', await hs.getGlobalStatus(undefined, undefined, undefined, [this.itemId])); // health status table with device status

        const eventProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'events' } });
        const healthProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'health_summary' } });
        const healthOrderProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'health_summary_order' } });
        /*
        healthProperties = data
        healthOrderProperties = information about order of data
        + sorting
        possibility: remove sorting by restructuring JSON generated in perl

        */
        const healthText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Health (last 7 days)"
        };

        let saver;
        // TO ADD: what if there is not specified order?
        //let cohe_headers = ['Name', 'Critical Count', 'Warning Count'];
        //let cohe_names = ['Name', 'Critical Count', 'Warning Count'];
        if (healthProperties) {
            saver = [];
            //console.log("HEALTH ORDER Properties: " + JSON.stringify(healthOrderProperties));
            let cohe_common;
            for (let items of healthOrderProperties) {
                cohe_common = (JSON.parse(items.property_value));
            }

            //console.log("Items: " + JSON.stringify(cohe_common));
            for (let items of healthProperties) {
                //console.log("Items: " + JSON.stringify(items));
                let data = (JSON.parse(items.property_value));
                for (let group_name of Object.keys(data).sort()) {
                    let localTable = new Table();

                    let cohe_names = cohe_common[group_name];
                    let cohe_headers = cohe_common[group_name];
                    //console.log("Group NAME "+group_name );
                    let localText: TextBox = {
                        type: BOX_TYPE.TextBox,
                        styleClass: TEXT_STYLE_CLASS.h2,
                        text: group_name
                    };

                    for (let cohe_header of Object.keys(cohe_headers)) {
                        localTable.addHeader({ value: cohe_headers[cohe_header] });
                    }

                    let row_body;
                    for (let row_name of Object.keys(data[group_name]).sort()) {
                        let counter = 0;
                        row_body = [];
                        for (let cohe_name of Object.keys(cohe_names)) {
                            let cohe_actual_name = cohe_names[cohe_name];
                            let local_value = data[group_name][row_name][cohe_actual_name];
                            row_body = [...row_body, ...[{ order: counter, value: local_value.toString() }]];
                            counter++;
                        }
                        localTable.addRow(row_body);
                    }

                    // SAVE INDIVIDUAL TABLE
                    saver = [...saver, ...[localText], ...[localTable.generateBox()]];
                }
            }
        }
        // ELSE: nothing happens

        // EVENTS TABLE
        const eventsText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Events (last 7 days)"
        };

        let eventTable = new Table();

        let cohe_names = ['Severity', 'Id', 'Time', 'Alert Name', 'Alert Category', 'Alert Code', 'Alert Description'];

        for (let cohe_header of cohe_names) {
            eventTable.addHeader({ value: cohe_header });
        }
        let row_body;
        if (eventProperties) {
            for (const items of eventProperties) {
                const data = (JSON.parse(items.property_value));
                for (const row of data) {
                    let counter = 0;
                    row_body = [];
                    for (let cohe_row of cohe_names) {
                        row_body = [...row_body, ...[{ order: counter, value: row[cohe_row] }]];
                        counter++;
                    }
                    eventTable.addRow(row_body);
                }
            }
        }
        else {
            let counter = 0;
            row_body = [];
            for (let cohe_row of cohe_names) {
                row_body = [...row_body, ...[{ order: counter, value: '' }]];
                counter++;
            }
            eventTable.addRow(row_body);
        }
        saver = [...saver, ...[eventsText], ...[eventTable.generateBox()]];


        tabs.push({
            title: 'Health Status',
            content: [
                ...[healthStatusBox],
                ...saver
            ],
        });
        //console.log(JSON.stringify(tabs));

        this.page = new Page(title, tabs);
        return this.page;
    }
}

export class RubrikHealthstatusPage extends StorHealthstatusPage {

    async getPage() {
        let title = 'Health Status';
        let tabs: Tab[] = [];

        const hs = new HealthStatus().setAcl(this.request);
        let healthStatusBox = await hs.getGlobalStatusHsBox('all', await hs.getGlobalStatus(undefined, undefined, undefined, [this.itemId])); // health status table with device status
        const itemProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'health_status_data' } });

        const nodesText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Nodes"
        };
        const disksText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Disks"
        };
        const eventsText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Events (last 7 days)"
        };

        // node table
        let nodesTable = new Table()
            .addHeader({ value: 'Name' })
            .addHeader({ value: 'Status' });
        // disk table
        let disksTable = new Table()
            .addHeader({ value: 'Node' })
            .addHeader({ value: 'Type' })
            .addHeader({ value: 'ID' })
            .addHeader({ value: 'Status' })
            .addHeader({ value: 'Degraded' });
        // events table
        let eventsTable = new Table()
            .addHeader({ value: 'ID' })
            .addHeader({ value: 'Severity' })
            .addHeader({ value: 'Type' })
            .addHeader({ value: 'Name' })
            .addHeader({ value: 'Object type' })
            .addHeader({ value: 'Object name' })
            .addHeader({ value: 'Message' })
            .addHeader({ value: 'Time' });
        if (itemProperties) {
            for (const items of itemProperties) {
                const data = (JSON.parse(items.property_value));
                if (data.nodes) {
                    for (const row of data.nodes) {
                        nodesTable.addRow([
                            { order: 0, value: row.name },
                            { order: 1, value: row.status },
                        ]);
                    }
                }
                else {
                    nodesTable.addRow([
                        { order: 0, value: '' },
                        { order: 1, value: '' },
                    ]);
                }
                if (data.disks) {
                    for (const row of data.disks) {
                        disksTable.addRow([
                            { order: 0, value: row.node },
                            { order: 1, value: row.type },
                            { order: 2, value: row.id },
                            { order: 3, value: row.status },
                            { order: 4, value: row.degraded },

                        ]);
                    }
                }
                else {
                    disksTable.addRow([
                        { order: 0, value: '' },
                        { order: 1, value: '' },
                        { order: 2, value: '' },
                        { order: 3, value: '' },
                        { order: 4, value: '' },
                    ]);
                }
                if (data.events) {
                    for (const row of data.events) {
                        eventsTable.addRow([
                            { order: 0, value: row.id },
                            { order: 1, value: row.severity },
                            { order: 2, value: row.type },
                            { order: 3, value: row.name },
                            { order: 4, value: row.objecttype },
                            { order: 5, value: row.objectname },
                            { order: 6, value: row.message },
                            { order: 7, value: new Date(row.time) },
                        ]);
                    }
                }
                else {
                    eventsTable.addRow([
                        { order: 0, value: '' },
                        { order: 1, value: '' },
                        { order: 2, value: '' },
                        { order: 3, value: '' },
                        { order: 4, value: '' },
                        { order: 5, value: '' },
                        { order: 6, value: '' },
                        { order: 7, value: '' },
                    ]);
                }
            }
        }
        tabs.push({
            title: 'Health Status',
            content: [
                healthStatusBox,
                nodesText,
                nodesTable.generateBox(),
                disksText,
                disksTable.generateBox(),
                eventsText,
                eventsTable.generateBox()
            ],
        });

        this.page = new Page(title, tabs);
        return this.page;
    }
}

export class StoreonceHealthstatusPage extends StorHealthstatusPage {

    async getPage() {
        let title = 'Health Status';
        let tabs: Tab[] = [];

        const hs = new HealthStatus().setAcl(this.request);
        let healthStatusBox = await hs.getGlobalStatusHsBox('all', await hs.getGlobalStatus(undefined, undefined, undefined, [this.itemId])); // health status table with device status
        const itemProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'health_status_data' } });

        const statusinfoText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Status Info"
        };
        const servicesText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Services"
        };
        const alertsText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Alerts"
        };

        let statusinfoTable = new Table()
            .addHeader({ value: 'Name' })
            .addHeader({ value: 'Status', styleClass: TABLE_STYLE_CLASS.healthStatus });
        let alertTable = new Table()
            .addHeader({ value: 'Level' })
            .addHeader({ value: 'Time', number: true, unit: UNIT.timestamp })
            .addHeader({ value: 'Event ID' })
            .addHeader({ value: 'Event Type' })
            .addHeader({ value: 'Event Code' })
            .addHeader({ value: 'Message' });
        let serviceTable = new Table()
            .addHeader({ value: 'Service' })
            .addHeader({ value: 'Status', styleClass: TABLE_STYLE_CLASS.healthStatus });
        if (itemProperties) {
            for (const items of itemProperties) {
                const data = (JSON.parse(items.property_value));
                if (data.dash) {
                    for (const row of data.dash) {
                        const bgStatusValue: Status = Object.values(STATUS).includes(row.status as Status) ? (row.status as Status) : STATUS.UNDEFINED;
                        statusinfoTable.addRow([
                            { order: 0, value: row.service },
                            { order: 1, value: row.status, bgStatus: bgStatusValue },
                        ]);
                    }
                }
                else {
                    statusinfoTable.addRow([
                        { order: 0, value: '' },
                        { order: 1, value: '' },
                    ]);
                }
                if (data.services) {
                    for (const row of data.services) {
                        const bgStatusValue: Status = Object.values(STATUS).includes(row.status as Status) ? (row.status as Status) : STATUS.UNDEFINED;
                        serviceTable.addRow([
                            { order: 0, value: row.service },
                            { order: 1, value: row.status, bgStatus: bgStatusValue },
                        ]);
                    }
                }
                else {
                    serviceTable.addRow([
                        { order: 0, value: '' },
                        { order: 1, value: '' },
                    ]);
                }
                if (data.alerts) {
                    for (const row of data.alerts) {
                        alertTable.addRow([
                            { order: 0, value: row.level },
                            { order: 1, value: row.time },
                            { order: 2, value: row.id },
                            { order: 3, value: row.type },
                            { order: 4, value: row.code },
                            { order: 5, value: row.message },
                        ]);
                    }
                }
                else {
                    alertTable.addRow([
                        { order: 0, value: '' },
                        { order: 1, value: '' },
                        { order: 2, value: '' },
                        { order: 3, value: '' },
                        { order: 4, value: '' },
                        { order: 5, value: '' },
                    ]);
                }
            }
        }

        alertTable.sortByIndex(1);

        tabs.push({
            title: 'Health Status',
            content: [
                healthStatusBox,
                statusinfoText,
                statusinfoTable.generateBox(),
                servicesText,
                serviceTable.generateBox(),
                alertsText,
                alertTable.generateBox()
            ],
        });

        this.page = new Page(title, tabs);
        return this.page;
    }
}

export class VmaxHealthstatusPage extends StorHealthstatusPage {

    async getPage() {
        let title = 'Health Status';
        let tabs: Tab[] = [];

        const hs = new HealthStatus().setAcl(this.request);
        let healthStatusBox = await hs.getGlobalStatusHsBox('all', await hs.getGlobalStatus(undefined, undefined, undefined, [this.itemId])); // health status table with device status
        const itemProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'health_status_data' } });

        const alertsText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "HW config events"
        };

        const alertsNoteText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h4,
            text: "NOTE: RED status for this device is set only if this table contains some HardWare config event with severity level \"Fatal\"."
        };

        // custom table
        let hsTable = new Table()
            .addHeader({ value: 'Time' })
            .addHeader({ value: 'Severity' })
            .addHeader({ value: 'Type' })
            .addHeader({ value: 'Category' })
            .addHeader({ value: 'Description' });
        if (itemProperties) {
            for (const items of itemProperties) {
                const data = (JSON.parse(items.property_value));
                for (const row of data) {
                    hsTable.addRow([
                        { order: 0, value: row.time },
                        { order: 1, value: row.severity },
                        { order: 2, value: row.type },
                        { order: 3, value: row.category },
                        { order: 4, value: row.description },
                    ]);
                }
            }
        }
        else {
            hsTable.addRow([
                { order: 0, value: '' },
                { order: 1, value: '' },
                { order: 2, value: '' },
                { order: 3, value: '' },
                { order: 4, value: '' },
            ]);
        }

        // Events
        const eventProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'events' } });

        const eventsText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Alerts/Events"
        };

        // custom table
        let eventsTable = new Table()
            .addHeader({ value: 'Date' })
            .addHeader({ value: 'Alert ID' })
            .addHeader({ value: 'Severity' })
            .addHeader({ value: 'State' })
            .addHeader({ value: 'Type' })
            .addHeader({ value: 'Description' });
        if (eventProperties) {
            for (const events of eventProperties) {
                const data = (JSON.parse(events.property_value));
                for (const row of data) {
                    eventsTable.addRow([
                        { order: 0, value: row.created_date },
                        { order: 1, value: row.alertId },
                        { order: 2, value: row.severity },
                        { order: 3, value: row.state },
                        { order: 4, value: row.type },
                        { order: 5, value: row.description },
                    ]);
                }
            }
        }
        else {
            eventsTable.addRow([
                { order: 0, value: '' },
                { order: 1, value: '' },
                { order: 2, value: '' },
                { order: 3, value: '' },
                { order: 4, value: '' },
                { order: 5, value: '' },
            ]);
        }
        eventsTable.sortByIndex(0, false, true);

        tabs.push({
            title: 'Health Status',
            content: [
                healthStatusBox,
                alertsText,
                alertsNoteText,
                hsTable.generateBox(),
                eventsText,
                eventsTable.generateBox(),
            ],
        });

        this.page = new Page(title, tabs);
        return this.page;
    }
}

export class VmaxConfigurationPage extends StorConfigurationPage {

    async getPage(): Promise<Page> {
        const page = await super.getPage();

        const customTables = await getDataSource().getRepository(CustomTable).find({ where: { item_id: this.itemId, table_name: In(["tdev", "volume"]) } });
        const tdevs = customTables.find(t => t.table_name === "tdev");
        const storageGroups = customTables.find(t => t.table_name === "volume");

        if (tdevs?.table_contents) {
            page.tabs.push({ title: 'TDEV', content: [await buildCustomTableBox('vmax', 'tdev', JSON.parse(tdevs.table_contents))] });
        }
        if (storageGroups?.table_contents) {
            page.tabs.push({ title: 'Detail volume', content: [await buildCustomTableBox('vmax', 'volume', JSON.parse(storageGroups.table_contents))] });
        }

        return page;
    }
}

export class XtremioHealthstatusPage extends StorHealthstatusPage {

    async getPage() {
        let title = 'Health Status';
        let tabs: Tab[] = [];

        const hs = new HealthStatus().setAcl(this.request);
        let healthStatusBox = await hs.getGlobalStatusHsBox('all', await hs.getGlobalStatus(undefined, undefined, undefined, [this.itemId])); // health status table with device status
        const itemProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'health_status_events' } });
        const hsdata = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'health_status_data' } });

        //
        // Storage system status text
        //
        const storageStatusText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Storage system status"
        };

        //
        // Storage system status table
        //
        let statusTable = new Table()
            .addHeader({ value: 'sys-health-state' })
            .addHeader({ value: 'sys-state' });
        if (hsdata) {
            for (const items of hsdata) {
                const data = (JSON.parse(items.property_value));
                for (const row of data) {
                    statusTable.addRow([
                        { order: 0, value: row.sys_health_state },
                        { order: 1, value: row.sys_state },
                    ]);
                }
            }
        }

        //
        // Events
        //
        const storageEventsText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Events"
        };
        const alertsNoteText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h4,
            text: "NOTE: last 90 days, critical severity only"
        };

        // custom table
        let hsTable = new Table()
            .addHeader({ value: 'Time' })
            .addHeader({ value: 'Severity' })
            .addHeader({ value: 'Event code' })
            .addHeader({ value: 'Entity' })
            .addHeader({ value: 'Entity details' })
            .addHeader({ value: 'Description' });
        if (itemProperties) {
            for (const items of itemProperties) {
                const data = (JSON.parse(items.property_value));
                for (const row of data) {
                    hsTable.addRow([
                        { order: 0, value: row.timestamp },
                        { order: 1, value: row.severity },
                        { order: 2, value: row.event_code },
                        { order: 3, value: row.entity },
                        { order: 4, value: row.entity_details },
                        { order: 5, value: row.description },
                    ]);
                }
            }
        }
        else {
            hsTable.addRow([
                { order: 0, value: '' },
                { order: 1, value: '' },
                { order: 2, value: '' },
                { order: 3, value: '' },
                { order: 4, value: '' },
                { order: 5, value: '' },
            ]);
        }



        tabs.push({
            title: 'Health Status',
            content: [
                healthStatusBox,
                storageStatusText,
                statusTable.generateBox(),
                storageEventsText,
                hsTable.generateBox(),
            ],
        });

        this.page = new Page(title, tabs);
        return this.page;
    }
}

export class EseriesHealthstatusPage extends StorHealthstatusPage {

    async getPage() {
        let title = 'Health Status';
        let tabs: Tab[] = [];

        const hs = new HealthStatus().setAcl(this.request);
        let healthStatusBox = await hs.getGlobalStatusHsBox('all', await hs.getGlobalStatus(undefined, undefined, undefined, [this.itemId])); // health status table with device status
        const itemProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'health_status_data' } });

        //
        // Storage system status text
        //
        const storageStatusText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Storage system status"
        };

        //
        // Failures text
        //
        const failuresText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Failures"
        };

        //
        // Storage system status table
        //
        let statusTable = new Table()
            .addHeader({ value: 'Status' })
            .addHeader({ value: 'Last status update' });

        //
        // Failures table
        //
        let failuresTable = new Table()
            .addHeader({ value: 'Key' })
            .addHeader({ value: 'Value' });

        if (itemProperties) {
            for (const items of itemProperties) {
                const data = (JSON.parse(items.property_value));
                //
                // Storage system status table
                //
                if (data.status && data.last_update_time) {
                    statusTable.addRow([
                        { order: 0, value: data.status },
                        { order: 1, value: data.last_update_time },
                    ]);
                }
                else {
                    statusTable.addRow([
                        { order: 0, value: '' },
                        { order: 1, value: '' },
                    ]);
                }
                //
                // Failures table
                //
                if (data.failures) {
                    //console.log('data.failures', data.failures);
                    for (const row of data.failures) {
                        //console.log('row', row);
                        failuresTable.addRow([
                            { order: 0, value: row.key },
                            { order: 1, value: row.value },
                        ]);
                    }
                }
            }
        }

        const snapshotBox = await new HealthStatus().setAcl(this.request).getSnapshotsById(this.itemId);
        if (snapshotBox) {
            tabs.push({
                title: 'Snapshots',
                content: [await snapshotBox],
            });
        }

        tabs.push({
            title: 'Health Status',
            content: [
                healthStatusBox,
                storageStatusText,
                statusTable.generateBox(),
                failuresText,
                failuresTable.generateBox()
            ],
        });

        this.page = new Page(title, tabs);
        return this.page;
    }
}

export class SwizHealthstatusPage extends StorHealthstatusPage {

    async getPage() {
        let title = 'Health Status';
        let tabs: Tab[] = [];

        const hs = new HealthStatus().setAcl(this.request);
        let healthStatusBox = await hs.getGlobalStatusHsBox('all', await hs.getGlobalStatus(undefined, undefined, undefined, [this.itemId])); // health status table with device status
        const itemProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'health_status_data' } });
        const itemSubsystems = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'health_status_subsystem' } });


        //
        // Storage system status text
        //
        const storageStatusText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Storage system status"
        };

        //
        // Events text
        //
        const eventsText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Events"
        };

        //
        // Storage system status table
        //
        let statusTable = new Table()
            .addHeader({ value: 'Last status update' })
            .addHeader({ value: 'Status' })
            .addHeader({ value: 'Reason' });

        //
        // Events table
        //
        let eventsTable = new Table()
            .addHeader({ value: 'Date/Time' })
            .addHeader({ value: 'Event ID' })
            .addHeader({ value: 'Object type' })
            .addHeader({ value: 'Object name' })
            .addHeader({ value: 'Description' })
            .addHeader({ value: 'Status' })
            .addHeader({ value: 'Fixed' })
            .addHeader({ value: 'Sequence number' })
            .addHeader({ value: 'Object ID' })
            .addHeader({ value: 'Copy ID' })
            .addHeader({ value: 'Error code' });

        if (itemProperties) {
            for (const items of itemProperties) {
                const data = (JSON.parse(items.property_value));
                //
                // Storage system status table
                //
                if (data.reason && data.status && data.time) {
                    statusTable.addRow([
                        { order: 1, value: data.time },
                        { order: 0, value: data.status },
                        { order: 0, value: data.reason },
                    ]);
                }
                else {
                    statusTable.addRow([
                        { order: 0, value: '' },
                        { order: 1, value: '' },
                    ]);
                }
                //
                // Events table
                //
                if (data.events) {
                    //console.log('data.events', data.events);
                    for (const row of data.events) {
                        //console.log('row', row);
                        eventsTable.addRow([
                            { order: 0, value: row.time },
                            { order: 1, value: row.event_id },
                            { order: 2, value: row.object_type },
                            { order: 3, value: row.object_name },
                            { order: 4, value: row.description },
                            { order: 5, value: row.status },
                            { order: 6, value: row.fixed },
                            { order: 7, value: row.sequence_number },
                            { order: 8, value: row.object_id },
                            { order: 9, value: row.copy_id },
                            { order: 10, value: row.error_code }
                        ]);
                    }
                }
            }
        }
        const componentText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Components"
        };

        // custom table
        let hsComponentTableContent = 0;
        let hsComponentTable = new Table()
            .addHeader({ value: 'Section' })
            .addHeader({ value: 'ID' })
            .addHeader({ value: 'Name' })
            .addHeader({ value: 'Status' })
            .addHeader({ value: 'Description' });
        if (itemSubsystems) {
            for (const items of itemSubsystems) {
                const data = (JSON.parse(items.property_value));
                for (const row of data) {
                    hsComponentTableContent = 1;  //show components table if has some lines
                    hsComponentTable.addRow([
                        { order: 0, value: row.section },
                        { order: 1, value: row.id },
                        { order: 2, value: row.name },
                        { order: 3, value: row.status },
                        { order: 4, value: row.description },
                    ]);
                }
            }
        }
        else {
            hsComponentTable.addRow([
                { order: 0, value: '' },
                { order: 1, value: '' },
                { order: 2, value: '' },
                { order: 3, value: '' },
                { order: 4, value: '' }
            ]);
        }
        if (hsComponentTableContent) {
            tabs.push({
                title: 'Health Status',
                content: [
                    healthStatusBox,
                    storageStatusText,
                    statusTable.generateBox(),
                    componentText,
                    hsComponentTable.generateBox(),
                    eventsText,
                    eventsTable.generateBox(),
                ],
            });
        }
        else {
            tabs.push({
                title: 'Health Status',
                content: [
                    healthStatusBox,
                    storageStatusText,
                    statusTable.generateBox(),
                    eventsText,
                    eventsTable.generateBox()
                ],
            });
        }
        const mirrorBox = await new HealthStatus().setAcl(this.request).getMirrorsById(this.itemId);
        if (mirrorBox) {
            tabs.push({
                title: 'Mirrors',
                content: [mirrorBox],
            });
        }
        this.page = new Page(title, tabs);
        return this.page;
    }
}

export class SwizCopydataPage extends StorCopydataPage {

    async getPage() {
        let title = 'Copy Data';
        let tabs: Tab[] = [];

        // storage_partition
        let storage_partitionTable = new Table()
            .addHeader({ value: 'Name' })
            .addHeader({ value: 'Status' })
            .addHeader({ value: 'Link Status' })
            .addHeader({ value: 'Replication Policy Name' })
            .addHeader({ value: 'Location 1 System' })
            .addHeader({ value: 'Location 1 Status' })
            .addHeader({ value: 'Location 2 System' })
            .addHeader({ value: 'Location 2 Status' })
            .addHeader({ value: 'Volume Groups' });
        //'host_count' => '8',
        //'id' => '2',
        //'active_management_system_name' => 'emsc1v7k1',
        //'uuid' => '038AE5E0-AC5F-5E9C-9E8E-C1BE51964D4F',
        //'draft_host_count' => '0',
        //'draft_volume_group_count' => '0',
        //'preferred_management_system_name' => 'emsc1v7k1',
        //'draft' => 'no',
        //'replication_policy_id' => '2',

        const storage_partitionProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'storage_partition_cfg' } });

        let storage_partitioncount = 0;
        if (storage_partitionProperties) {

            for (const items of storage_partitionProperties) {
                for (const data of (JSON.parse(items.property_value))) {
                    storage_partitioncount++;
                    storage_partitionTable.addRow([
                        { order: 0, value: data.name ? data.name : '' },
                        { order: 1, value: data.ha_status ? data.ha_status : '' },
                        { order: 2, value: data.link_status ? data.link_status : '' },
                        { order: 3, value: data.replication_policy_name ? data.replication_policy_name : '' },
                        { order: 4, value: data.location1_system_name ? data.location1_system_name : '' },
                        { order: 5, value: data.location1_status ? data.location1_status : '' },
                        { order: 6, value: data.location2_system_name ? data.location2_system_name : '' },
                        { order: 7, value: data.location2_status ? data.location2_status : '' },
                        { order: 8, value: data.volume_group_count },
                    ]);
                }
            }
        }
        //storage_partitionTable.sortByIndex(2, false, true);

        const storage_partitionText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: 'Storage Partitions' + ' (' + storage_partitioncount + ')'
        };

        tabs.push({
            title: 'Storage Partitions' + ' (' + storage_partitioncount + ')',
            content: [
                storage_partitionText,
                storage_partitionTable.generateBox(),
            ],
        });

        // replication_policy
        let replication_policyTable = new Table()
            .addHeader({ value: 'Name' })
            .addHeader({ value: 'ID' })
            .addHeader({ value: 'Location 1 System' })
            .addHeader({ value: 'Replication Topology' })
            .addHeader({ value: 'Location 2 System' })
            .addHeader({ value: 'Volume Groups' });

        const replication_policyProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'replication_policy_cfg' } });

        let replication_policycount = 0;
        if (replication_policyProperties) {

            for (const items of replication_policyProperties) {
                for (const data of (JSON.parse(items.property_value))) {
                    replication_policycount++;
                    replication_policyTable.addRow([
                        { order: 0, value: data.name ? data.name : '' },
                        { order: 1, value: data.id ? data.id : '' },
                        { order: 2, value: data.location1_system_name ? data.location1_system_name : '' },
                        { order: 3, value: data.topology ? data.topology : '' },
                        { order: 4, value: data.location2_system_name ? data.location2_system_name : '' },
                        { order: 5, value: data.volume_group_count },
                    ]);
                }
            }
        }
        //replication_policyTable.sortByIndex(2, false, true);

        const replication_policyText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: 'Replication Policies' + ' (' + replication_policycount + ')'
        };

        tabs.push({
            title: 'Replication Policies' + ' (' + replication_policycount + ')',
            content: [
                replication_policyText,
                replication_policyTable.generateBox(),
            ],
        });

        // volume_group_replication
        let volume_group_replicationTable = new Table()
            .addHeader({ value: 'Name' })
            .addHeader({ value: 'Replication Policy Name' })
            .addHeader({ value: 'Partition Name' })
            .addHeader({ value: 'Location 1 System' })
            .addHeader({ value: 'Status' })
            .addHeader({ value: 'Location 2 System' })
            .addHeader({ value: 'Replication Mode' });

        const volume_group_replicationProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'volume_group_replication_cfg' } });

        let volume_group_replicationcount = 0;
        if (volume_group_replicationProperties) {

            for (const items of volume_group_replicationProperties) {
                for (const data of (JSON.parse(items.property_value))) {
                    volume_group_replicationcount++;
                    volume_group_replicationTable.addRow([
                        { order: 0, value: data.name ? data.name : '', url: data.volume_group_item_id ? URL.generate('swiz', 'volume_group', data.volume_group_item_id) : undefined },
                        { order: 1, value: data.ha_replication_policy_name ? data.ha_replication_policy_name : '' },
                        { order: 2, value: data.partition_name ? data.partition_name : '' },
                        { order: 3, value: data.location1_system_name ? data.location1_system_name : '' },
                        { order: 4, value: data.link1_status ? data.link1_status : '' },
                        { order: 5, value: data.location2_system_name ? data.location2_system_name : '' },
                        { order: 6, value: data.location2_replication_mode ? data.location2_replication_mode : '' },
                    ]);
                }
            }
        }
        //volume_group_replicationTable.sortByIndex(2, false, true);

        const volume_group_replicationText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: 'Volume Group Replications' + ' (' + volume_group_replicationcount + ')'
        };

        tabs.push({
            title: 'Volume Group Replications' + ' (' + volume_group_replicationcount + ')',
            content: [
                volume_group_replicationText,
                volume_group_replicationTable.generateBox(),
            ],
        });

        // volume snapshot
        let volumesnapshotTable = new Table()
            .addHeader({ value: 'Name' })
            .addHeader({ value: 'State' })
            .addHeader({ value: 'Volume' })
            .addHeader({ value: 'Volume Group' })
            .addHeader({ value: 'Safeguarded' })
            .addHeader({ value: 'Time Created' })
            .addHeader({ value: 'Expiring In' })
            .addHeader({ value: 'Snapshot Written Capacity [GiB]' })
            //.addHeader({ value: 'Security Status' })
            .addHeader({ value: 'Volume Size Mismatch' })
            .addHeader({ value: 'Mirrored' });

        const volumesnapshotProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'volume_snapshot_cfg' } });

        let volumesnapshotcount = 0;
        if (volumesnapshotProperties) {

            for (const items of volumesnapshotProperties) {
                for (const data of (JSON.parse(items.property_value))) {
                    volumesnapshotcount++;
                    volumesnapshotTable.addRow([
                        { order: 0, value: data.snapshot_name ? data.snapshot_name : '' },
                        { order: 1, value: data.state ? data.state : '' },
                        { order: 2, value: data.volume_name ? data.volume_name : '', url: data.volume_item_id ? URL.generate('swiz', 'volume', data.volume_item_id) : undefined },
                        { order: 3, value: data.volume_group_name ? data.volume_group_name : '', url: data.volume_group_item_id ? URL.generate('swiz', 'volume_group', data.volume_group_item_id) : undefined },
                        { order: 4, value: data.safeguarded ? data.safeguarded : '' },
                        { order: 5, value: data.time ? data.time : '' },
                        { order: 6, value: data.expiration_time ? data.expiration_time : '' },
                        { order: 7, value: data.written_capacity },
                        { order: 8, value: data.volume_size_mismatch ? data.volume_size_mismatch : '' },
                        { order: 9, value: data.mirrored ? data.mirrored : '' },
                    ]);
                }
            }
        }
        volumesnapshotTable.sortByIndex(2, false, true);

        const volumesnapshotText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: 'Volume Snapshots' + ' (' + volumesnapshotcount + ')'
        };

        tabs.push({
            title: 'Volume Snapshots' + ' (' + volumesnapshotcount + ')',
            content: [
                volumesnapshotText,
                volumesnapshotTable.generateBox(),
            ],
        });

        // volume group snapshot
        let volumegroupsnapshotTable = new Table()
            .addHeader({ value: 'Name' })
            .addHeader({ value: 'State' })
            .addHeader({ value: 'Volume Group' })
            .addHeader({ value: 'Safeguarded' })
            .addHeader({ value: 'Time Created' })
            .addHeader({ value: 'Expiring In' })
            .addHeader({ value: 'Snapshot Provisioned Capacity [GiB]' })
            .addHeader({ value: 'Snapshot Written Capacity [GiB]' })
            .addHeader({ value: 'Auto Snapshot' })
            .addHeader({ value: 'Matches Group' });

        const volumegroupsnapshotProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'volume_group_snapshot_cfg' } });

        let volumegroupsnapshotcount = 0;
        if (volumegroupsnapshotProperties) {

            for (const items of volumegroupsnapshotProperties) {
                for (const data of (JSON.parse(items.property_value))) {
                    volumegroupsnapshotcount++;
                    volumegroupsnapshotTable.addRow([
                        { order: 0, value: data.name ? data.name : '' },
                        { order: 1, value: data.state ? data.state : '' },
                        { order: 2, value: data.volume_group_name ? data.volume_group_name : '', url: data.volume_group_item_id ? URL.generate('swiz', 'volume_group', data.volume_group_item_id) : undefined },
                        { order: 3, value: data.safeguarded ? data.safeguarded : '' },
                        { order: 4, value: data.time ? data.time : '' },
                        { order: 5, value: data.expiration_time ? data.expiration_time : '' },
                        { order: 6, value: data.protection_provisioned_capacity },
                        { order: 7, value: data.protection_written_capacity },
                        { order: 8, value: data.auto_snapshot ? data.auto_snapshot : '' },
                        { order: 9, value: data.matches_group ? data.matches_group : '' },
                    ]);
                }
            }
        }
        volumegroupsnapshotTable.sortByIndex(2, false, true);

        const volumegroupsnapshotText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: 'Volume Group Snapshots' + ' (' + volumegroupsnapshotcount + ')'
        };

        tabs.push({
            title: 'Volume Group Snapshots' + ' (' + volumegroupsnapshotcount + ')',
            content: [
                volumegroupsnapshotText,
                volumegroupsnapshotTable.generateBox(),
            ],
        });

        // flashcopy
        let flashcopyTable = new Table()
            .addHeader({ value: 'Name' })
            .addHeader({ value: 'Source Volume' })
            .addHeader({ value: 'Target Volume' })
            .addHeader({ value: 'Consistency Group' })
            .addHeader({ value: 'Status' })
            .addHeader({ value: 'Progress %' })
            .addHeader({ value: 'Start Time' })
            .addHeader({ value: 'Written Capacity [GiB]' });

        const flashcopyProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'flashcopy_cfg' } });

        let flashcopycount = 0;
        if (flashcopyProperties) {

            for (const items of flashcopyProperties) {
                for (const data of (JSON.parse(items.property_value))) {
                    flashcopycount++;
                    flashcopyTable.addRow([
                        { order: 0, value: data.name ? data.name : '' },
                        { order: 1, value: data.source_vdisk_name ? data.source_vdisk_name : '', url: data.source_volume_item_id ? URL.generate('swiz', 'volume', data.source_volume_item_id) : undefined },
                        { order: 2, value: data.target_vdisk_name ? data.target_vdisk_name : '', url: data.target_volume_item_id ? URL.generate('swiz', 'volume', data.target_volume_item_id) : undefined },
                        { order: 3, value: data.group_name ? data.group_name : '' },
                        { order: 4, value: data.status ? data.status : '' },
                        { order: 4, value: data.progress },
                        { order: 5, value: data.start_time ? data.start_time : '' },
                        { order: 6, value: data.written_capacity },
                    ]);
                }
            }
        }
        //flashcopyTable.sortByIndex(2, false, true);

        const flashcopyText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: 'FlashCopy' + ' (' + flashcopycount + ')'
        };

        tabs.push({
            title: 'FlashCopy' + ' (' + flashcopycount + ')',
            content: [
                flashcopyText,
                flashcopyTable.generateBox(),
            ],
        });

        // flashcopy_group
        let flashcopy_groupTable = new Table()
            .addHeader({ value: 'Name' })
            .addHeader({ value: 'Status' })
            .addHeader({ value: 'Progress %' })
            .addHeader({ value: 'Start Time' })
            .addHeader({ value: 'Written Capacity [GiB]' });

        const flashcopy_groupProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'flashcopy_group_cfg' } });

        let flashcopy_groupcount = 0;
        if (flashcopy_groupProperties) {

            for (const items of flashcopy_groupProperties) {
                for (const data of (JSON.parse(items.property_value))) {
                    flashcopy_groupcount++;
                    flashcopy_groupTable.addRow([
                        { order: 0, value: data.name ? data.name : '' },
                        { order: 1, value: data.status ? data.status : '' },
                        { order: 2, value: data.progress },
                        { order: 3, value: data.start_time ? data.start_time : '' },
                        { order: 4, value: data.written_capacity },
                    ]);
                }
            }
        }
        //flashcopy_groupTable.sortByIndex(2, false, true);

        const flashcopy_groupText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: 'FlashCopy Group' + ' (' + flashcopy_groupcount + ')'
        };

        tabs.push({
            title: 'FlashCopy Group' + ' (' + flashcopy_groupcount + ')',
            content: [
                flashcopy_groupText,
                flashcopy_groupTable.generateBox(),
            ],
        });

        this.page = new Page(title, tabs);
        return this.page;
    }
}

export class SwizCapacityPage extends StorCapacityPage {
    title: string = 'Capacity';

    async getPage() {
        let page = await super.getPage();

        const poolCapacityTab = page.tabs.find(tab => tab.title === 'Pool Capacity');
        if (poolCapacityTab) poolCapacityTab.title = 'Capacity';

        const pools = await this.objectItemsRepository.find({
            where: {
                hw_type: HwTypeKey.SWIZ,
                subsystem: 'pool',
                parents: { parent: this.itemId },
            },
            relations: { parents: true }
        });
        const filteredPools = await ACLCheck.filterObjectItemsWithRequest(this.request, pools);
        const filteredPoolsIds = filteredPools.map(pool => pool.item_id);

        const poolCapacityBox = await buildLogicalCapacityTable({
            id: 'swiz-pool-capacity',
            items: filteredPools,
            metricHwTypes: [HwTypeKey.SWIZ],
            metricSubsystem: 'pool',
            leadingColumns: [
                { header: { value: 'Pool' }, getCell: (pool) => ({ value: pool.label, url: URL.generate(HwTypeKey.SWIZ, 'pool', pool.item_id) }) }
            ],
            sort: { index: 1 }
        });

        const swizDeviceItem = await this.objectItemsRepository.findOne({
            where: {
                item_id: this.itemId,
                hw_type: HwTypeKey.SWIZ,
                subsystem: 'device',
            },
        });
        const filteredDevices = await ACLCheck.filterObjectItemsWithRequest(this.request, swizDeviceItem ? [swizDeviceItem] : []);
        const filteredDeviceIds = filteredDevices.map(d => d.item_id);

        const systemCapacityBox = await buildLogicalCapacityTable({
            id: 'swiz-system-capacity',
            items: filteredDevices,
            metricHwTypes: [HwTypeKey.SWIZ],
            metricSubsystem: 'device',
            leadingColumns: [
                { header: { value: 'System' }, getCell: (device) => ({ value: device.label, url: URL.generate(HwTypeKey.SWIZ, 'device', device.item_id) }) }
            ],
            sort: { index: 1 }
        });

        page.tabs.push({
            title: 'System',
            content: [systemCapacityBox]
        });

        page.tabs.push({
            title: 'Pool Detail',
            content: [poolCapacityBox]
        });

        const childPools = filteredPoolsIds.length > 0
            ? await this.objectItemsRepository.find({
                where: {
                    hw_type: HwTypeKey.SWIZ,
                    subsystem: 'child_pool',
                    parents: { parent: In(filteredPoolsIds) },
                },
                relations: { parents: true }
            })
            : [];
        const filteredChildPools = await ACLCheck.filterObjectItemsWithRequest(this.request, childPools);
        const filteredChildPoolsIds = filteredChildPools.map(cp => cp.item_id);

        const poolLabelById = Object.fromEntries(filteredPools.map(p => [p.item_id, p.label]));
        const childPoolLabelById = Object.fromEntries(filteredChildPools.map(cp => [cp.item_id, cp.label]));
        const parentPoolByChildId: { [itemId: string]: string; } = {};
        const parentPoolIdByChildId: { [itemId: string]: string; } = {};
        for (const cp of filteredChildPools) {
            const parentRel = cp.parents?.find(rel => poolLabelById[rel.parent]);
            if (parentRel) {
                parentPoolByChildId[cp.item_id] = poolLabelById[parentRel.parent];
                parentPoolIdByChildId[cp.item_id] = parentRel.parent;
            }
        }

        //const childPoolConfigProps = filteredChildPoolsIds.length > 0
        //    ? await this.itemPropertiesRepository.find({
        //        where: {
        //            item_id: In(filteredChildPoolsIds),
        //            property_name: In(['sw_compression_active', 'data_deduplication_active'])
        //        }
        //    })
        //    : [];

        //const swCompressionByChildPool: { [item_id: string]: string; } = {};
        //const deduplicationByChildPool: { [item_id: string]: string; } = {};
        //for (const prop of childPoolConfigProps) {
        //    if (prop.property_name === 'sw_compression_active') swCompressionByChildPool[prop.item_id] = prop.property_value;
        //    else if (prop.property_name === 'data_deduplication_active') deduplicationByChildPool[prop.item_id] = prop.property_value;
        //}

        const childPoolMetrics = [
            'logical_capacity_total', 'logical_capacity_free', 'logical_capacity_used',
            'logical_capacity_provisioned', 'logical_capacity_overprovisioned',
            'thin_saving', 'total_saving', 'capacity_overallocation_percent'
        ];

        const [childPoolMetricDefs, childPoolLastValues] = filteredChildPoolsIds.length > 0
            ? await Promise.all([
                MetricsWrapper.getMetrics(HwTypeKey.SWIZ, 'child_pool'),
                new MetricsWrapper(childPoolMetrics, filteredChildPoolsIds).getLastValuesFromTable()
            ])
            : [[], {} as Record<string, Record<string, number>>];

        const mhcp = (metric: string, label: string, parentHeader?: string): Partial<import('@dto/pageResponse.dto').CapacityTableHeader> => {
            const def = childPoolMetricDefs.find(m => m.metric === metric) ?? Storage.metrics[metric];
            return { value: label, shortcut: def?.shortcut, number: true, prefix: def?.unit === UNIT.percent ? undefined : (def ? def.defaultPrefix : UNIT_PREFIX.tebi), decimal: def?.defaultPrecision ?? 0, parentHeader };
        };

        const childPoolCapacityTable = new CapacityTable('swiz-child-pool-capacity');
        childPoolCapacityTable
            .addHeader({ value: 'Child Pool' })
            .addHeader({ value: 'Parent Pool' })
            .addHeader(mhcp('logical_capacity_total', 'Total', 'Logical'))
            .addHeader(mhcp('logical_capacity_free', 'Free', 'Logical'))
            .addHeader(mhcp('logical_capacity_used', 'Used', 'Logical'))
            .addHeader(mhcp('logical_capacity_provisioned', 'Provisioned', 'Logical'))
            .addHeader(mhcp('logical_capacity_overprovisioned', 'Overprovisioned', 'Logical'))
            .addHeader(mhcp('thin_saving', 'Thin savings'))
            .addHeader(mhcp('total_saving', 'Total savings'))
            .addHeader(mhcp('capacity_overallocation_percent', 'Overallocation'));

        for (const cp of filteredChildPools) {
            const v = childPoolLastValues[cp.item_id] ?? {};
            childPoolCapacityTable.addRow([
                { order: 0, value: cp.label, url: URL.generate(HwTypeKey.SWIZ, 'child_pool', cp.item_id) },
                { order: 1, value: parentPoolByChildId[cp.item_id] ?? null, url: parentPoolIdByChildId[cp.item_id] ? URL.generate(HwTypeKey.SWIZ, 'pool', parentPoolIdByChildId[cp.item_id]) : undefined },
                { order: 2, value: v['logical_capacity_total'] ?? null },
                { order: 3, value: v['logical_capacity_free'] ?? null },
                { order: 4, value: v['logical_capacity_used'] ?? null },
                { order: 5, value: v['logical_capacity_provisioned'] ?? null },
                { order: 6, value: v['logical_capacity_overprovisioned'] ?? null },
                { order: 7, value: v['thin_saving'] ?? null },
                { order: 8, value: v['total_saving'] ?? null },
                { order: 9, value: v['capacity_overallocation_percent'] ?? null },
            ]);
        }
        childPoolCapacityTable.sortByIndex(2, false, false);
        childPoolCapacityTable.noDashboard();

        page.tabs.push({
            title: 'Child Pool',
            content: [childPoolCapacityTable.generateBox()]
        });

        const swizTiers = await this.objectItemsRepository.find({
            where: {
                hw_type: HwTypeKey.SWIZ,
                subsystem: 'tier',
                parents: { parent: this.itemId },
            },
            relations: { parents: true }
        });
        const filteredTiers = await ACLCheck.filterObjectItemsWithRequest(this.request, swizTiers);
        const filteredTierIds = filteredTiers.map(t => t.item_id);

        const tierMetrics = ['logical_capacity_total', 'logical_capacity_free', 'logical_capacity_used'];

        const [tierMetricDefs, tierLastValues] = filteredTierIds.length > 0
            ? await Promise.all([
                MetricsWrapper.getMetrics(HwTypeKey.SWIZ, 'tier'),
                new MetricsWrapper(tierMetrics, filteredTierIds).getLastValuesFromTable()
            ])
            : [[], {} as Record<string, Record<string, number>>];

        const mht = (metric: string, label: string, parentHeader?: string): Partial<import('@dto/pageResponse.dto').CapacityTableHeader> => {
            const def = tierMetricDefs.find(m => m.metric === metric) ?? Storage.metrics[metric];
            return { value: label, shortcut: def?.shortcut, number: true, prefix: def?.unit === UNIT.percent ? undefined : (def ? def.defaultPrefix : UNIT_PREFIX.tebi), decimal: def?.defaultPrecision ?? 0, parentHeader };
        };

        const tierCapacityTable = new CapacityTable('swiz-tier-capacity');
        tierCapacityTable
            .addHeader({ value: 'Tier' })
            .addHeader(mht('logical_capacity_total', 'Total', 'Logical'))
            .addHeader(mht('logical_capacity_free', 'Free', 'Logical'))
            .addHeader(mht('logical_capacity_used', 'Used', 'Logical'));

        for (const tier of filteredTiers) {
            const v = tierLastValues[tier.item_id] ?? {};
            tierCapacityTable.addRow([
                { order: 0, value: tier.label, url: URL.generate(HwTypeKey.SWIZ, 'tier', tier.item_id) },
                { order: 1, value: v['logical_capacity_total'] ?? null },
                { order: 2, value: v['logical_capacity_free'] ?? null },
                { order: 3, value: v['logical_capacity_used'] ?? null },
            ]);
        }
        tierCapacityTable.sortByIndex(1, false, false);
        tierCapacityTable.noDashboard();

        page.tabs.push({
            title: 'Tier',
            content: [tierCapacityTable.generateBox()]
        });

        // Volume tab
        const volumeItemIds = (await this.objectItemsRepository.find({
            select: { item_id: true },
            where: {
                hw_type: HwTypeKey.SWIZ,
                subsystem: 'volume',
                parents: { parent: this.itemId },
            }
        })).map(v => v.item_id);
        const volumes = volumeItemIds.length > 0
            ? await this.objectItemsRepository.find({
                where: { item_id: In(volumeItemIds) },
                relations: { parents: true }
            })
            : [];
        const filteredVolumes = await ACLCheck.filterObjectItemsWithRequest(this.request, volumes);
        const filteredVolumeIds = filteredVolumes.map(v => v.item_id);

        const volumeMetricNames = ['capacity_total', 'capacity_free', 'capacity_used', 'capacity_used_percent', 'logical_capacity_provisioned', 'logical_capacity_total', 'logical_capacity_real', 'logical_capacity_free', 'logical_capacity_used', 'logical_capacity_used_percent', 'thin_saving_bytes', 'logical_capacity_used_before_reduction'];

        const [volumeMetricDefs, volumeLastValues, volumeCopyCountProps] = filteredVolumeIds.length > 0
            ? await Promise.all([
                MetricsWrapper.getMetrics(HwTypeKey.SWIZ, 'volume'),
                new MetricsWrapper(volumeMetricNames, filteredVolumeIds).getLastValuesFromTable(),
                this.itemPropertiesRepository.find({ where: { item_id: In(filteredVolumeIds), property_name: 'copy_count' } })
            ])
            : [[], {} as Record<string, Record<string, number>>, [] as ItemProperty[]];

        const copyCountByVolumeId: { [itemId: string]: string; } = {};
        for (const p of volumeCopyCountProps) copyCountByVolumeId[p.item_id] = p.property_value;

        const mhvol = (metric: string, label: string, parentHeader?: string): Partial<import('@xormon/common/pageResponse.dto').CapacityTableHeader> => {
            const def = volumeMetricDefs.find(m => m.metric === metric) ?? Storage.metrics[metric];
            return { value: label, shortcut: def?.shortcut, number: true, prefix: def?.unit === UNIT.percent ? undefined : (def ? def.defaultPrefix : UNIT_PREFIX.tebi), decimal: def?.defaultPrecision ?? 0, parentHeader };
        };

        const volumeCapacityTable = new CapacityTable('swiz-volume-capacity');
        volumeCapacityTable
            .addHeader({ value: 'Volume' })
            .addHeader({ value: 'Copy Count' })
            .addHeader({ value: 'Pool' })
            .addHeader({ value: 'Child Pool' })
            .addHeader(mhvol('capacity_total', 'Total', 'Capacity'))
            .addHeader(mhvol('capacity_free', 'Free', 'Capacity'))
            .addHeader(mhvol('capacity_used', 'Used', 'Capacity'))
            .addHeader(mhvol('capacity_used_percent', 'Used', 'Capacity'))
            .addHeader(mhvol('logical_capacity_provisioned', 'Provisioned', 'Logical'))
            .addHeader(mhvol('logical_capacity_total', 'Total', 'Logical'))
            .addHeader(mhvol('logical_capacity_real', 'Real', 'Logical'))
            .addHeader(mhvol('logical_capacity_free', 'Free', 'Logical'))
            .addHeader(mhvol('logical_capacity_used', 'Used', 'Logical'))
            .addHeader(mhvol('logical_capacity_used_percent', 'Used', 'Logical'))
            .addHeader(mhvol('thin_saving_bytes', 'Thin Savings', 'Logical'))
            .addHeader(mhvol('logical_capacity_used_before_reduction', 'Before Reduction', 'Logical'));

        for (const vol of filteredVolumes) {
            const v = volumeLastValues[vol.item_id] ?? {};
            const parentPoolRel = vol.parents?.find(rel => poolLabelById[rel.parent]);
            const parentChildPoolRel = vol.parents?.find(rel => childPoolLabelById[rel.parent]);
            volumeCapacityTable.addRow([
                { order: 0, value: vol.label, url: URL.generate(HwTypeKey.SWIZ, 'volume', vol.item_id) },
                { order: 1, value: copyCountByVolumeId[vol.item_id] !== undefined ? Number(copyCountByVolumeId[vol.item_id]) : null },
                { order: 2, value: parentPoolRel ? poolLabelById[parentPoolRel.parent] : null, url: parentPoolRel ? URL.generate(HwTypeKey.SWIZ, 'pool', parentPoolRel.parent) : undefined },
                { order: 3, value: parentChildPoolRel ? childPoolLabelById[parentChildPoolRel.parent] : null, url: parentChildPoolRel ? URL.generate(HwTypeKey.SWIZ, 'child_pool', parentChildPoolRel.parent) : undefined },
                { order: 4, value: v['capacity_total'] ?? null },
                { order: 5, value: v['capacity_free'] ?? null },
                { order: 6, value: v['capacity_used'] ?? null },
                { order: 7, value: v['capacity_used_percent'] ?? null },
                { order: 8, value: v['logical_capacity_provisioned'] ?? null },
                { order: 9, value: v['logical_capacity_total'] ?? null },
                { order: 10, value: v['logical_capacity_real'] ?? null },
                { order: 11, value: v['logical_capacity_free'] ?? null },
                { order: 12, value: v['logical_capacity_used'] ?? null },
                { order: 13, value: v['logical_capacity_used_percent'] ?? null },
                { order: 14, value: v['thin_saving_bytes'] ?? null },
                { order: 15, value: v['logical_capacity_used_before_reduction'] ?? null },
            ]);
        }
        volumeCapacityTable.sortByIndex(0, false, true);
        volumeCapacityTable.noDashboard();

        page.tabs.push({
            title: 'Volume',
            content: [volumeCapacityTable.generateBox()]
        });

        // volume_lsvdiskanalysis
        const bytesToGiB = (val: number | string | undefined): number | null => {
            if (val === undefined || val === null || val === '') return null;
            const n = Number(val);
            return isNaN(n) ? null : Math.round(n / (1024 ** 3) * 100) / 100;
        };

        let lsvdiskanalysisTable = new Table()
            .addHeader({ value: 'Volume' })
            .addHeader({ value: 'Volume ID' })
            .addHeader({ value: 'State' })
            .addHeader({ value: 'Capacity [GiB]' })
            .addHeader({ value: 'Margin of Error [%]' })
            .addHeader({ value: 'Compressed Size [GiB]' })
            .addHeader({ value: 'Compression Savings [GiB]' })
            .addHeader({ value: 'Compression Savings Ratio [%]' })
            .addHeader({ value: 'Thin Size [GiB]' })
            .addHeader({ value: 'Thin Savings [GiB]' })
            .addHeader({ value: 'Thin Savings Ratio [%]' })
            .addHeader({ value: 'Total Savings [GiB]' })
            .addHeader({ value: 'Total Savings Ratio [%]' });

        const lsvdiskanalysisProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'volume_lsvdiskanalysis_cfg' } });

        if (lsvdiskanalysisProperties) {
            for (const items of lsvdiskanalysisProperties) {
                for (const data of (JSON.parse(items.property_value))) {
                    lsvdiskanalysisTable.addRow([
                        { order: 0, value: data.name ? data.name : '', url: data.volume_item_id ? URL.generate('swiz', 'volume', data.volume_item_id) : undefined },
                        { order: 1, value: data.volume_id ? data.volume_id : '' },
                        { order: 2, value: data.state ? data.state : '' },
                        { order: 3, value: bytesToGiB(data.capacity) },
                        { order: 4, value: data.margin_of_error !== undefined ? Number(data.margin_of_error) : null },
                        { order: 5, value: bytesToGiB(data.compressed_size) },
                        { order: 6, value: bytesToGiB(data.compression_savings) },
                        { order: 7, value: data.compression_savings_ratio !== undefined ? Number(data.compression_savings_ratio) : null },
                        { order: 8, value: bytesToGiB(data.thin_size) },
                        { order: 9, value: bytesToGiB(data.thin_savings) },
                        { order: 10, value: data.thin_savings_ratio !== undefined ? Number(data.thin_savings_ratio) : null },
                        { order: 11, value: bytesToGiB(data.total_savings) },
                        { order: 12, value: data.total_savings_ratio !== undefined ? Number(data.total_savings_ratio) : null },
                    ]);
                }
            }
        }
        lsvdiskanalysisTable.sortByIndex(0, true, true);

        const lsvdiskanalysisText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: 'Volume Analysis'
        };

        page.tabs.push({
            title: 'Volume Analysis',
            content: [
                lsvdiskanalysisText,
                lsvdiskanalysisTable.generateBox(),
            ],
        });

        // Volume Copy tab
        const volumeCopyItemIds = (await this.objectItemsRepository.find({
            select: { item_id: true },
            where: {
                hw_type: HwTypeKey.SWIZ,
                subsystem: 'volume_copy',
                parents: { parent: this.itemId },
            }
        })).map(vc => vc.item_id);
        const volumeCopies = volumeCopyItemIds.length > 0
            ? await this.objectItemsRepository.find({
                where: { item_id: In(volumeCopyItemIds) },
                relations: { parents: true }
            })
            : [];
        const filteredVolumeCopies = await ACLCheck.filterObjectItemsWithRequest(this.request, volumeCopies);
        const filteredVolumeCopyIds = filteredVolumeCopies.map(vc => vc.item_id);

        const volumeCopyMetricNames = ['capacity_total', 'capacity_free', 'capacity_used', 'capacity_used_percent', 'logical_capacity_provisioned', 'logical_capacity_total', 'logical_capacity_real', 'logical_capacity_free', 'logical_capacity_used', 'logical_capacity_used_percent', 'thin_saving_bytes', 'logical_capacity_used_before_reduction'];

        const [volumeCopyMetricDefs, volumeCopyLastValues] = filteredVolumeCopyIds.length > 0
            ? await Promise.all([
                MetricsWrapper.getMetrics(HwTypeKey.SWIZ, 'volume_copy'),
                new MetricsWrapper(volumeCopyMetricNames, filteredVolumeCopyIds).getLastValuesFromTable(),
            ])
            : [[], {} as Record<string, Record<string, number>>];

        const mhvc = (metric: string, label: string, parentHeader?: string): Partial<import('@xormon/common/pageResponse.dto').CapacityTableHeader> => {
            const def = volumeCopyMetricDefs.find(m => m.metric === metric) ?? Storage.metrics[metric];
            return { value: label, shortcut: def?.shortcut, number: true, prefix: def?.unit === UNIT.percent ? undefined : (def ? def.defaultPrefix : UNIT_PREFIX.tebi), decimal: def?.defaultPrecision ?? 0, parentHeader };
        };

        const volumeLabelById = Object.fromEntries(filteredVolumes.map(v => [v.item_id, v.label]));

        const volumeCopyCapacityTable = new CapacityTable('swiz-volume-copy-capacity');
        volumeCopyCapacityTable
            .addHeader({ value: 'Volume Copy' })
            .addHeader({ value: 'Volume' })
            .addHeader({ value: 'Pool' })
            .addHeader({ value: 'Child Pool' })
            .addHeader(mhvc('capacity_total', 'Total', 'Capacity'))
            .addHeader(mhvc('capacity_free', 'Free', 'Capacity'))
            .addHeader(mhvc('capacity_used', 'Used', 'Capacity'))
            .addHeader(mhvc('capacity_used_percent', 'Used', 'Capacity'))
            .addHeader(mhvc('logical_capacity_provisioned', 'Provisioned', 'Logical'))
            .addHeader(mhvc('logical_capacity_total', 'Total', 'Logical'))
            .addHeader(mhvc('logical_capacity_real', 'Real', 'Logical'))
            .addHeader(mhvc('logical_capacity_free', 'Free', 'Logical'))
            .addHeader(mhvc('logical_capacity_used', 'Used', 'Logical'))
            .addHeader(mhvc('logical_capacity_used_percent', 'Used', 'Logical'))
            .addHeader(mhvc('thin_saving_bytes', 'Thin Savings', 'Logical'))
            .addHeader(mhvc('logical_capacity_used_before_reduction', 'Before Reduction', 'Logical'));

        for (const vc of filteredVolumeCopies) {
            const v = volumeCopyLastValues[vc.item_id] ?? {};
            const parentVolumeRel = vc.parents?.find(rel => volumeLabelById[rel.parent]);
            const parentPoolRel = vc.parents?.find(rel => poolLabelById[rel.parent]);
            const parentChildPoolRel = vc.parents?.find(rel => childPoolLabelById[rel.parent]);
            volumeCopyCapacityTable.addRow([
                { order: 0, value: vc.label, url: URL.generate(HwTypeKey.SWIZ, 'volume_copy', vc.item_id) },
                { order: 1, value: parentVolumeRel ? volumeLabelById[parentVolumeRel.parent] : null, url: parentVolumeRel ? URL.generate(HwTypeKey.SWIZ, 'volume', parentVolumeRel.parent) : undefined },
                { order: 2, value: parentPoolRel ? poolLabelById[parentPoolRel.parent] : null, url: parentPoolRel ? URL.generate(HwTypeKey.SWIZ, 'pool', parentPoolRel.parent) : undefined },
                { order: 3, value: parentChildPoolRel ? childPoolLabelById[parentChildPoolRel.parent] : null, url: parentChildPoolRel ? URL.generate(HwTypeKey.SWIZ, 'child_pool', parentChildPoolRel.parent) : undefined },
                { order: 4, value: v['capacity_total'] ?? null },
                { order: 5, value: v['capacity_free'] ?? null },
                { order: 6, value: v['capacity_used'] ?? null },
                { order: 7, value: v['capacity_used_percent'] ?? null },
                { order: 8, value: v['logical_capacity_provisioned'] ?? null },
                { order: 9, value: v['logical_capacity_total'] ?? null },
                { order: 10, value: v['logical_capacity_real'] ?? null },
                { order: 11, value: v['logical_capacity_free'] ?? null },
                { order: 12, value: v['logical_capacity_used'] ?? null },
                { order: 13, value: v['logical_capacity_used_percent'] ?? null },
                { order: 14, value: v['thin_saving_bytes'] ?? null },
                { order: 15, value: v['logical_capacity_used_before_reduction'] ?? null },
            ]);
        }
        volumeCopyCapacityTable.sortByIndex(0, false, true);
        volumeCopyCapacityTable.noDashboard();

        page.tabs.push({
            title: 'Volume Copy',
            content: [volumeCopyCapacityTable.generateBox()]
        });

        for (const tab of page.tabs) {
            tab.help = { text: 'IBM FlashSystem Capacity', url: 'https://xormon.com/IBM-FlashSystem-Capacity.php' };
        }
        return page;
    }
}

export class SwizflashHealthstatusPage extends StorHealthstatusPage {

    async getPage() {
        let title = 'Health Status';
        let tabs: Tab[] = [];

        const hs = new HealthStatus().setAcl(this.request);
        let healthStatusBox = await hs.getGlobalStatusHsBox('all', await hs.getGlobalStatus(undefined, undefined, undefined, [this.itemId])); // health status table with device status
        const itemProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'health_status_data' } });
        const itemSubsystems = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'health_status_subsystem' } });


        //
        // Storage system status text
        //
        const storageStatusText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Storage system status"
        };

        //
        // Events text
        //
        const eventsText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Events"
        };

        //
        // Storage system status table
        //
        let statusTable = new Table()
            .addHeader({ value: 'Last status update' })
            .addHeader({ value: 'Status' })
            .addHeader({ value: 'Reason' });

        //
        // Events table
        //
        let eventsTable = new Table()
            .addHeader({ value: 'Date/Time' })
            .addHeader({ value: 'Event ID' })
            .addHeader({ value: 'Object type' })
            .addHeader({ value: 'Object name' })
            .addHeader({ value: 'Description' })
            .addHeader({ value: 'Status' })
            .addHeader({ value: 'Fixed' })
            .addHeader({ value: 'Sequence number' })
            .addHeader({ value: 'Object ID' })
            .addHeader({ value: 'Copy ID' })
            .addHeader({ value: 'Error code' });

        if (itemProperties) {
            for (const items of itemProperties) {
                const data = (JSON.parse(items.property_value));
                //
                // Storage system status table
                //
                if (data.reason && data.status && data.time) {
                    statusTable.addRow([
                        { order: 1, value: data.time },
                        { order: 0, value: data.status },
                        { order: 0, value: data.reason },
                    ]);
                }
                else {
                    statusTable.addRow([
                        { order: 0, value: '' },
                        { order: 1, value: '' },
                    ]);
                }
                //
                // Events table
                //
                if (data.events) {
                    //console.log('data.events', data.events);
                    for (const row of data.events) {
                        //console.log('row', row);
                        eventsTable.addRow([
                            { order: 0, value: row.time },
                            { order: 1, value: row.event_id },
                            { order: 2, value: row.object_type },
                            { order: 3, value: row.object_name },
                            { order: 4, value: row.description },
                            { order: 5, value: row.status },
                            { order: 6, value: row.fixed },
                            { order: 7, value: row.sequence_number },
                            { order: 8, value: row.object_id },
                            { order: 9, value: row.copy_id },
                            { order: 10, value: row.error_code }
                        ]);
                    }
                }
            }
        }
        const componentText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Components"
        };

        // custom table
        let hsComponentTableContent = 0;
        let hsComponentTable = new Table()
            .addHeader({ value: 'Section' })
            .addHeader({ value: 'ID' })
            .addHeader({ value: 'Name' })
            .addHeader({ value: 'Status' })
            .addHeader({ value: 'Description' });
        if (itemSubsystems) {
            for (const items of itemSubsystems) {
                const data = (JSON.parse(items.property_value));
                for (const row of data) {
                    hsComponentTableContent = 1;  //show components table if has some lines
                    hsComponentTable.addRow([
                        { order: 0, value: row.section },
                        { order: 1, value: row.id },
                        { order: 2, value: row.name },
                        { order: 3, value: row.status },
                        { order: 4, value: row.description },
                    ]);
                }
            }
        }
        else {
            hsComponentTable.addRow([
                { order: 0, value: '' },
                { order: 1, value: '' },
                { order: 2, value: '' },
                { order: 3, value: '' },
                { order: 4, value: '' }
            ]);
        }
        if (hsComponentTableContent) {
            tabs.push({
                title: 'Health Status',
                content: [
                    healthStatusBox,
                    storageStatusText,
                    statusTable.generateBox(),
                    eventsText,
                    eventsTable.generateBox(),
                    componentText,
                    hsComponentTable.generateBox()
                ],
            });
        }
        else {
            tabs.push({
                title: 'Health Status',
                content: [
                    healthStatusBox,
                    storageStatusText,
                    statusTable.generateBox(),
                    eventsText,
                    eventsTable.generateBox()
                ],
            });
        }
        const mirrorBox = await new HealthStatus().setAcl(this.request).getMirrorsById(this.itemId);
        if (mirrorBox) {
            tabs.push({
                title: 'Mirrors',
                content: [mirrorBox],
            });
        }
        this.page = new Page(title, tabs);
        return this.page;
    }
}

export class CephHealthstatusPage extends StorHealthstatusPage {
    async getPage() {
        let title = 'Health Status';
        let tabs: Tab[] = [];
        const hs = new HealthStatus().setAcl(this.request);
        let healthStatusBox = await hs.getGlobalStatusHsBox('all', await hs.getGlobalStatus(undefined, undefined, undefined, [this.itemId])); // health status table with device status
        const itemProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'health_status_data' } });


        const OSDFlagStatusOverviewText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "OSD Flag Status Overview"
        };


        //OSDFlagStatusOverviewTable
        let OSDFlagStatusOverviewTable = new Table()
            .addHeader({ value: 'Name' })
            .addHeader({ value: 'Status', styleClass: TABLE_STYLE_CLASS.healthStatus });

        if (itemProperties) {
            for (const items of itemProperties) {
                const data = (JSON.parse(items.property_value));
                if (data.overview) {
                    for (const key in data.overview) {
                        const row = data.overview[key];
                        const bgStatusValue: Status = Object.values(STATUS).includes(row.status as Status) ? (row.status as Status) : STATUS.UNDEFINED;

                        OSDFlagStatusOverviewTable.addRow([
                            { order: 0, value: row.name },
                            { order: 1, value: row.status, bgStatus: bgStatusValue },
                        ]);
                    }
                } else {
                    OSDFlagStatusOverviewTable.addRow([
                        { order: 0, value: '' },
                        { order: 1, value: '' },
                    ]);
                }
            }
        }

        tabs.push({
            title: 'Health Status',
            content: [
                healthStatusBox,
                OSDFlagStatusOverviewText,
                OSDFlagStatusOverviewTable.generateBox(),

            ],
        });

        this.page = new Page(title, tabs);
        return this.page;

    }

}

export class CephCapacityPage extends StorCapacityPage {
    title: string = 'Capacity';

    async getPage() {
        // Get base page
        let page = await super.getPage();

        // Get osd capacity
        const osds = await this.objectItemsRepository.find({
            where: {
                hw_type: HwTypeKey.CEPH,
                subsystem: 'osd',
                parents: {
                    parent: this.itemId
                },
            },
            relations: {
                parents: true
            }
        });

        const osdsIds = osds.map(osd => osd.item_id);

        // Add tabs for OSD
        const cephOsdTab = {
            title: 'OSD Capacity',
            content: await new CapacityTableBuilder(`ceph-osd`, "osd", this.request)
                .setItemLabel("OSD")
                .addItems(osdsIds)
                .addMetric("capacity_total", "Total")
                .addMetric("capacity_used", "Used")
                .addMetric("capacity_free", "Free")
                .addPrediction()
                .addUsed()
                .addTotal()
                .addUrl()
                .setSumPredictionId(this.itemId)
                .generateContentWithPredictions(),
        };

        // add tabs to existing page
        page.tabs.push(cephOsdTab);

        return page;
    }
}

export class EternusCapacityPage extends StorCapacityPage {
    title: string = 'Capacity';

    async getPage() {
        // Get base page
        let page = await super.getPage();

        // Get raid_group capacity
        const rgs = await this.objectItemsRepository.find({
            where: {
                hw_type: HwTypeKey.ETERNUS,
                subsystem: 'raid_group',
                parents: {
                    parent: this.itemId
                },
            },
            relations: {
                parents: true
            }
        });

        const rgsIds = rgs.map(rg => rg.item_id);

        // Add tabs for Raid Group
        const eternusRgTab = {
            title: 'Raid Group Capacity',
            content: await new CapacityTableBuilder(`eternus-raid-group`, "raid_group", this.request)
                .setItemLabel("Raid Group")
                .addItems(rgsIds)
                .addMetric("capacity_total", "Total")
                .addMetric("capacity_used", "Used")
                .addMetric("capacity_free", "Free")
                .addPrediction()
                .addUsed()
                .addTotal()
                .addUrl()
                .setSumPredictionId(this.itemId)
                .generateContentWithPredictions(),
        };

        // add tabs to existing page
        page.tabs.push(eternusRgTab);

        return page;
    }
}

export class DatadomainCapacityPage extends StorCapacityPage {
    title: string = 'Capacity';

    async getPage() {
        // Get base page
        let page = await super.getPage();
        const vtlpools = await this.objectItemsRepository.find({
            relations: {
                parents: true
            },
            where: {
                subsystem: 'vtl_pool',
                parents: {
                    parent: this.itemId
                }
            }
        });
        const vtlpoolsIds = vtlpools.map((pool) => pool.item_id);
        if (vtlpoolsIds.length > 0) {
            page.tabs.push({
                title: 'VTL Pool',
                content: [
                    await new CapacityTableBuilder(`datadomain-vtl-pool`, "vtl_pool", this.request)
                        .setItemLabel("Pool Name")
                        .addItems(vtlpoolsIds)
                        .addDefaultMetrics()
                        .addMetric("total_comp_factor", "Total")
                        .addUsed()
                        .addUrl()
                        .generateBox()
                ]
            });
        }

        const itemsPropertiesRepository = getDataSource().getRepository(CustomTable);
        const confDefinitions = MetricsWrapper.getConfiguration(ClassKey.STORAGE, "datadomain", "device");
        let table = new Table();
        let jsonBody = await itemsPropertiesRepository.findOneBy({ item_id: this.itemId, table_name: "tapeusagehour" });
        if (jsonBody && jsonBody.table_contents) {
            let body = await getTableInfoFromJSON(JSON.parse(jsonBody.table_contents), ["tape", "location", "status", "pool", "capacity_total", "capacity_used", "capacity_free", "total_comp_factor", "modification_time"], confDefinitions);
            table.fillTableAtOnce(body.header, body.rows);
            page.tabs.push({
                title: 'Tape',
                content: [table.generateBox()]
            });
        }
        const tiers = await this.objectItemsRepository.find({
            where: {
                hw_type: HwTypeKey.DATADOMAIN,
                subsystem: 'tier',
                parents: {
                    parent: this.itemId
                },

            },
            relations: {
                parents: true
            }
        });
        const tiersIds = tiers.map((tier) => tier.item_id);

        page.tabs.push({
            title: 'Tier',
            content: [
                await new CapacityTableBuilder(`datadomain-tier`, "tier", this.request)
                    .setItemLabel("Tier Name")
                    .addItems(tiersIds)
                    .addDefaultMetrics()
                    .addMetric("pre_compression_capacity_used", "Pre-Compression")
                    .addMetric("total_comp_factor", "Total")
                    .addMetric("data_reduction_percent", "Data reduction")
                    .addUsed()
                    .addTotal()
                    .addUrl()
                    .generateBox()
            ]
        });

        // Get tiers capacity
        /*
        const tiers_raw: { label: string; item_id: string; property_name: string; property_value: string }[] = await this.objectItemsRepository.query(`SELECT oi.label, ip.* from object_items oi inner join item_relations ir on oi.item_id = ir.child inner join item_properties ip on ip.item_id = oi.item_id where oi.subsystem = 'tier' and ir.parent = '${this.itemId}' and ir.updated_at >= NOW() - INTERVAL '1 hour'`);
        let tiers2 = {};
        if (tiers_raw) {
            for (const element of tiers_raw) {
                if (tiers2[element.item_id]) {
                    tiers2[element.item_id][element.property_name] = element.property_value;
                } else {
                    tiers2[element.item_id] = {
                        [element.property_name]: element.property_value
                    };
                }
            }
        }
        let tierTable = new Table()
            .addHeader({ value: 'Tier Name' })
            .addHeader({ value: 'Total', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.tebi, decimal: 2 })
            .addHeader({ value: 'Used', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.tebi, decimal: 2 })
            .addHeader({ value: 'Free', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.tebi, decimal: 2 })
            .addHeader({ value: 'Pre-Compression', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.tebi, decimal: 2 })
            .addHeader({ value: 'Total Compression Factor' })
            .addHeader({ value: 'Data Reduction %' })

        if (tiers2) {
                for (const items of Object.keys(tiers2)) {
                    //console.log(items);
                    tierTable.addRow([
                        { order: 0, value: tiers2[items].label },
                        { order: 1, value: tiers2[items].capacity_total },
                        { order: 2, value: tiers2[items].capacity_used },
                        { order: 3, value: tiers2[items].capacity_free },
                        { order: 4, value: tiers2[items].pre_compression_capacity_used },
                        { order: 5, value: tiers2[items].total_comp_factor },
                        { order: 5, value: tiers2[items].data_reduction_percent }

                    ]);
                }
        }
        page.tabs.push({
            title: 'Tier',
            content: [
                tierTable.generateBox()
            ]
        })
        */
        return page;
    }
}


export class SynologyHealthstatusPage extends StorHealthstatusPage {

    async getPage() {
        let title = 'Health Status';
        let tabs: Tab[] = [];
        const hs = new HealthStatus().setAcl(this.request);
        let healthStatusBox = await hs.getGlobalStatusHsBox('all', await hs.getGlobalStatus(undefined, undefined, undefined, [this.itemId])); // health status table with device status
        const itemProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'health_status_data' } });

        const systemText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "System status"
        };

        const componentsText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Components"
        };

        //System Status Table
        let systemStatusTable = new Table()
            .addHeader({ value: 'System Status' })
            .addHeader({ value: 'Power Status' })
            .addHeader({ value: 'CPU FAN Status' })
            .addHeader({ value: 'System FAN Status' });

        //Components Table
        let componentsTable = new Table()
            .addHeader({ value: 'Section' })
            .addHeader({ value: 'Name' })
            .addHeader({ value: 'Status' });

        if (itemProperties) {
            for (const items of itemProperties) {
                const data = (JSON.parse(items.property_value));
                if (data.system) {
                    for (const row of data.system) {
                        systemStatusTable.addRow([
                            { order: 0, value: row.systemstatus },
                            { order: 1, value: row.powerstatus },
                            { order: 2, value: row.cpufanstatus },
                            { order: 3, value: row.systemfanstatus },
                        ]);
                    }
                } else {
                    systemStatusTable.addRow([
                        { order: 0, value: '' },
                        { order: 1, value: '' },
                        { order: 2, value: '' },
                        { order: 3, value: '' },
                    ]);
                }

                if (data.components) {
                    for (const row of data.components) {
                        componentsTable.addRow([
                            { order: 0, value: row.section },
                            { order: 1, value: row.name },
                            { order: 2, value: row.status },
                        ]);
                    }
                }
                else {
                    componentsTable.addRow([
                        { order: 0, value: '' },
                        { order: 1, value: '' },
                        { order: 2, value: '' },
                    ]);
                }
            }
        }

        tabs.push({
            title: 'Health Status',
            content: [
                healthStatusBox,
                systemText,
                systemStatusTable.generateBox(),
                componentsText,
                componentsTable.generateBox(),

            ],
        });

        this.page = new Page(title, tabs);
        return this.page;

    }
}
export class _3parHealthstatusPage extends StorHealthstatusPage {

    async getPage() {
        let title = 'Health Status';
        let tabs: Tab[] = [];

        const hs = new HealthStatus().setAcl(this.request);
        let healthStatusBox = await hs.getGlobalStatusHsBox('all', await hs.getGlobalStatus(undefined, undefined, undefined, [this.itemId])); // health status table with device status
        const itemProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'health_status_data' } });

        const remotecopyText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Remote Copy"
        };
        const poolText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Pool"
        };
        const volumesText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Volume"
        };
        const portsText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Ports"
        };
        const disksText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Disks"
        };

        let remotecopyTable = new Table()
            .addHeader({ value: 'Mode' })
            .addHeader({ value: 'Status' });
        let poolTable = new Table()
            .addHeader({ value: 'ID' })
            .addHeader({ value: 'Name' })
            .addHeader({ value: 'State' });
        let volumeTable = new Table()
            .addHeader({ value: 'ID' })
            .addHeader({ value: 'Name' })
            .addHeader({ value: 'State' })
            .addHeader({ value: 'Dstate' });
        let portTable = new Table()
            .addHeader({ value: 'N:S:P' })
            .addHeader({ value: 'Type' })
            .addHeader({ value: 'State' })
            .addHeader({ value: 'Failover state' });
        let diskTable = new Table()
            .addHeader({ value: 'ID' })
            .addHeader({ value: 'Position' })
            .addHeader({ value: 'State' });

        if (itemProperties) {
            for (const items of itemProperties) {
                const data = (JSON.parse(items.property_value));
                if (data.epar_remotecopy) {
                    for (const row of data.epar_remotecopy) {
                        remotecopyTable.addRow([
                            { order: 0, value: row.mode },
                            { order: 1, value: row.status },
                        ]);
                    }
                }
                else {
                    remotecopyTable.addRow([
                        { order: 0, value: '' },
                        { order: 1, value: '' },
                    ]);
                }

                if (data.epar_pool) {
                    for (const row of data.epar_pool) {
                        poolTable.addRow([
                            { order: 0, value: row.id },
                            { order: 1, value: row.name },
                            { order: 2, value: row.state },
                        ]);
                    }
                }
                else {
                    poolTable.addRow([
                        { order: 0, value: '' },
                        { order: 1, value: '' },
                        { order: 2, value: '' },
                    ]);
                }

                if (data.epar_volumes) {
                    for (const row of data.epar_volumes) {
                        volumeTable.addRow([
                            { order: 0, value: row.id },
                            { order: 1, value: row.name },
                            { order: 2, value: row.state },
                            { order: 3, value: row.dstate },
                        ]);
                    }
                }
                else {
                    volumeTable.addRow([
                        { order: 0, value: '' },
                        { order: 1, value: '' },
                        { order: 2, value: '' },
                        { order: 3, value: '' },
                    ]);
                }

                if (data.epar_ports) {
                    for (const row of data.epar_ports) {
                        portTable.addRow([
                            { order: 0, value: row.nsp },
                            { order: 1, value: row.type },
                            { order: 2, value: row.state },
                            { order: 3, value: row.failover },
                        ]);
                    }
                }
                else {
                    portTable.addRow([
                        { order: 0, value: '' },
                        { order: 1, value: '' },
                        { order: 2, value: '' },
                        { order: 3, value: '' },
                    ]);
                }

                if (data.epar_disks) {
                    for (const row of data.epar_disks) {
                        diskTable.addRow([
                            { order: 0, value: row.id },
                            { order: 1, value: row.position },
                            { order: 2, value: row.state },
                        ]);
                    }
                }
                else {
                    diskTable.addRow([
                        { order: 0, value: '' },
                        { order: 1, value: '' },
                        { order: 2, value: '' },
                    ]);
                }
            }
        }
        tabs.push({
            title: 'Health Status',
            content: [
                healthStatusBox,
                remotecopyText,
                remotecopyTable.generateBox(),
                poolText,
                poolTable.generateBox(),
                portsText,
                portTable.generateBox(),
                volumesText,
                volumeTable.generateBox(),
                disksText,
                diskTable.generateBox(),
            ],
        });

        const mirrorBox = await new HealthStatus().setAcl(this.request).getMirrorsById(this.itemId);
        if (mirrorBox) {
            tabs.push({
                title: 'Mirrors',
                content: [mirrorBox],
            });
        }

        this.page = new Page(title, tabs);
        return this.page;
    }
}

export class NimbleHealthstatusPage extends StorHealthstatusPage {

    async getPage() {
        let title = 'Health Status';
        let tabs: Tab[] = [];

        const hs = new HealthStatus().setAcl(this.request);
        let healthStatusBox = await hs.getGlobalStatusHsBox('all', await hs.getGlobalStatus(undefined, undefined, undefined, [this.itemId])); // health status table with device status
        const itemProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'health_status_data' } });
        const eventProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'events' } });

        const arrayText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Array"
        };
        const ctrlrText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Controllers"
        };
        const drivesText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Drives"
        };
        const eventsText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Events (last 90 days)"
        };

        // array header
        let arrayTable = new Table()
            .addHeader({ value: 'Array name' })
            .addHeader({ value: 'Status' });
        // ctrlr header
        let ctrlrTable = new Table()
            .addHeader({ value: 'Controller' })
            .addHeader({ value: 'Serial' })
            .addHeader({ value: 'State' })
            .addHeader({ value: 'Power supply' })
            .addHeader({ value: 'Cooling fans' })
            .addHeader({ value: 'System partition status' })
            .addHeader({ value: 'Temperature sensors' });
        // drive header
        let drivesTable = new Table()
            .addHeader({ value: 'Disk' })
            .addHeader({ value: 'Controller' })
            .addHeader({ value: 'Serial' })
            .addHeader({ value: 'HW status' })
            .addHeader({ value: 'RAID status' });
        if (itemProperties) {
            for (const items of itemProperties) {
                const data = (JSON.parse(items.property_value));
                if (data.hs_array) {
                    for (const row of data.hs_array) {
                        arrayTable.addRow([
                            { order: 0, value: row.array_name },
                            { order: 1, value: row.array_status },
                        ]);
                    }
                }
                else {
                    arrayTable.addRow([
                        { order: 0, value: '' },
                        { order: 1, value: '' },
                    ]);
                }
                // ctrlr rows
                if (data.hs_ctrlrs) {
                    for (const row of data.hs_ctrlrs) {
                        ctrlrTable.addRow([
                            { order: 0, value: row.id },
                            { order: 1, value: row.serial },
                            { order: 2, value: row.state },
                            { order: 3, value: row.power_supply },
                            { order: 4, value: row.cooling_fans },
                            { order: 5, value: row.system_partition },
                            { order: 6, value: row.temperature_sensors },
                        ]);
                    }
                }
                else {
                    ctrlrTable.addRow([
                        { order: 0, value: '' },
                        { order: 1, value: '' },
                        { order: 2, value: '' },
                        { order: 3, value: '' },
                        { order: 4, value: '' },
                        { order: 5, value: '' },
                        { order: 6, value: '' },

                    ]);
                }
                // drive rows
                if (data.hs_drives) {
                    for (const row of data.hs_drives) {
                        drivesTable.addRow([
                            { order: 0, value: row.id, url: URL.generate('nimble', 'drive', row.hash_id) },
                            { order: 1, value: row.ctrlr },
                            { order: 2, value: row.serial },
                            { order: 3, value: row.hw_state },
                            { order: 4, value: row.raid_state },
                        ]);
                    }
                }
                else {
                    drivesTable.addRow([
                        { order: 0, value: '' },
                        { order: 1, value: '' },
                        { order: 2, value: '' },
                        { order: 3, value: '' },
                        { order: 4, value: '' },
                        { order: 5, value: '' },
                    ]);
                }
            }
        }
        // events table
        let eventTable = new Table()
            .addHeader({ value: 'ID' })
            .addHeader({ value: 'Severity' })
            .addHeader({ value: 'Type' })
            .addHeader({ value: 'Category' })
            .addHeader({ value: 'Array' })
            .addHeader({ value: 'Detail' })
            .addHeader({ value: 'Date' });
        if (eventProperties) {
            for (const items of eventProperties) {
                //console.log(items);
                const data = (JSON.parse(items.property_value));
                for (const row of data) {
                    eventTable.addRow([
                        { order: 0, value: row.id },
                        { order: 1, value: row.severity },
                        { order: 2, value: row.type },
                        { order: 3, value: row.category },
                        { order: 4, value: row.array },
                        { order: 5, value: row.detail },
                        { order: 6, value: row.date },
                    ]);
                }
            }
        }
        else {
            eventTable.addRow([
                { order: 0, value: '' },
                { order: 1, value: '' },
                { order: 2, value: '' },
                { order: 3, value: '' },
                { order: 4, value: '' },
                { order: 5, value: '' },
                { order: 6, value: '' },
            ]);
        }

        tabs.push({
            title: 'Health Status',
            content: [
                healthStatusBox,
                arrayText,
                arrayTable.generateBox(),
                ctrlrText,
                ctrlrTable.generateBox(),
                drivesText,
                drivesTable.generateBox(),
                eventsText,
                eventTable.generateBox(),
            ],
        });

        this.page = new Page(title, tabs);
        return this.page;
    }
}

export class PowerstoreHealthstatusPage extends StorHealthstatusPage {

    async getPage() {
        let title = 'Health Status';
        let tabs: Tab[] = [];

        const hs = new HealthStatus().setAcl(this.request);
        let healthStatusBox = await hs.getGlobalStatusHsBox('all', await hs.getGlobalStatus(undefined, undefined, undefined, [this.itemId])); // health status table with device status
        const itemProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'health_status_data' } });

        const hwText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Hardware"
        };
        const alertsText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Alerts"
        };

        // hw table
        let hwTable = new Table()
            .addHeader({ value: 'State' })
            .addHeader({ value: 'Type' })
            .addHeader({ value: 'Name' })
            .addHeader({ value: 'Slot' })
            .addHeader({ value: 'Serial' })
            .addHeader({ value: 'ID' });
        // alerts table
        let alertsTable = new Table()
            .addHeader({ value: 'Severity' })
            .addHeader({ value: 'State' })
            .addHeader({ value: 'Acknowledged timestamp' })
            .addHeader({ value: 'Description' })
            .addHeader({ value: 'Resource name' })
            .addHeader({ value: 'Resource type' })
            .addHeader({ value: 'Event code' })
            .addHeader({ value: 'ID' });
        if (itemProperties) {
            for (const items of itemProperties) {
                const data = (JSON.parse(items.property_value));
                if (data.hw) {
                    for (const row of data.hw) {
                        hwTable.addRow([
                            { order: 0, value: row.state },
                            { order: 1, value: row.type },
                            { order: 2, value: row.name },
                            { order: 3, value: row.slot },
                            { order: 4, value: row.serial },
                            { order: 5, value: row.id },
                        ]);
                    }
                }
                else {
                    hwTable.addRow([
                        { order: 0, value: '' },
                        { order: 1, value: '' },
                        { order: 2, value: '' },
                        { order: 3, value: '' },
                        { order: 4, value: '' },
                        { order: 5, value: '' },
                    ]);
                }
                if (data.alerts) {
                    for (const row of data.alerts) {
                        alertsTable.addRow([
                            { order: 0, value: row.severity },
                            { order: 1, value: row.state },
                            { order: 2, value: row.acknowledged_timestamp },
                            { order: 3, value: row.description_l10n },
                            { order: 4, value: row.resource_name },
                            { order: 5, value: row.resource_type },
                            { order: 6, value: row.event_code },
                            { order: 7, value: row.id },
                        ]);
                    }
                }
                else {
                    alertsTable.addRow([
                        { order: 0, value: '' },
                        { order: 1, value: '' },
                        { order: 2, value: '' },
                        { order: 3, value: '' },
                        { order: 4, value: '' },
                        { order: 5, value: '' },
                        { order: 6, value: '' },
                        { order: 7, value: '' },
                    ]);
                }
            }
        }
        tabs.push({
            title: 'Health Status',
            content: [
                healthStatusBox,
                hwText,
                hwTable.generateBox(),
                alertsText,
                alertsTable.generateBox()
            ],
        });

        this.page = new Page(title, tabs);
        return this.page;
    }

}

export class StoragegridHealthstatusPage extends StorHealthstatusPage {

    async getPage() {
        let title = 'Health Status';
        let tabs: Tab[] = [];

        const hs = new HealthStatus().setAcl(this.request);
        let healthStatusBox = await hs.getGlobalStatusHsBox('all', await hs.getGlobalStatus(undefined, undefined, undefined, [this.itemId])); // health status table with device status
        const itemProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'health_status_data' } });


        const alarmsText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Alarms"
        };
        const alertsText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Alerts"
        };
        const gridText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Grid"
        };
        const nodesText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Nodes"
        };
        const sitesText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Sites"
        };
        const alertingText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Alerting"
        };

        // Alarm table
        let alarmTable = new Table()
            .addHeader({ value: 'Major' })
            .addHeader({ value: 'Crtical' })
            .addHeader({ value: 'Minor' })
            .addHeader({ value: 'Notice' });
        let alertTable = new Table()
            .addHeader({ value: 'Major' })
            .addHeader({ value: 'Crtical' })
            .addHeader({ value: 'Minor' });
        let gridTable = new Table()
            .addHeader({ value: 'Name' })
            .addHeader({ value: 'Status' });
        let siteTable = new Table()
            .addHeader({ value: 'Name' })
            .addHeader({ value: 'Status' });
        let nodecountTable = new Table()
            .addHeader({ value: 'Connected' })
            .addHeader({ value: 'Administratively down' })
            .addHeader({ value: 'Unknown' });
        let nodeTable = new Table()
            .addHeader({ value: 'Name' })
            .addHeader({ value: 'Site' })
            .addHeader({ value: 'Status' });
        let alertingTable = new Table()
            .addHeader({ value: 'ID' })
            .addHeader({ value: 'Site' })
            .addHeader({ value: 'Instance' })
            .addHeader({ value: 'Time' })
            .addHeader({ value: 'Severity' })
            .addHeader({ value: 'Name' });
        if (itemProperties) {
            for (const items of itemProperties) {
                const data = (JSON.parse(items.property_value));
                if (data.alarms) {
                    for (const row of data.alarms) {
                        alarmTable.addRow([
                            { order: 0, value: row.major },
                            { order: 1, value: row.critical },
                            { order: 2, value: row.minor },
                            { order: 3, value: row.notice },
                        ]);
                    }
                }
                else {
                    alarmTable.addRow([
                        { order: 0, value: '' },
                        { order: 1, value: '' },
                        { order: 2, value: '' },
                        { order: 3, value: '' },
                    ]);
                }
                if (data.alerts) {
                    for (const row of data.alerts) {
                        alertTable.addRow([
                            { order: 0, value: row.major },
                            { order: 1, value: row.critical },
                            { order: 2, value: row.minor },
                        ]);
                    }
                }
                else {
                    alertTable.addRow([
                        { order: 0, value: '' },
                        { order: 1, value: '' },
                        { order: 2, value: '' },
                    ]);
                }
                if (data.grid) {
                    for (const row of data.grid) {
                        gridTable.addRow([
                            { order: 0, value: row.name },
                            { order: 1, value: row.status },
                        ]);
                    }
                }
                else {
                    gridTable.addRow([
                        { order: 0, value: '' },
                        { order: 1, value: '' },
                    ]);
                }
                if (data.sites) {
                    for (const row of data.sites) {
                        siteTable.addRow([
                            { order: 0, value: row.name },
                            { order: 1, value: row.status },
                        ]);
                    }
                }
                else {
                    siteTable.addRow([
                        { order: 0, value: '' },
                        { order: 1, value: '' },
                    ]);
                }
                if (data.node_count) {
                    for (const row of data.node_count) {
                        nodecountTable.addRow([
                            { order: 0, value: row.connected },
                            { order: 1, value: row.administratively_down },
                            { order: 2, value: row.unknown },
                        ]);
                    }
                }
                else {
                    nodecountTable.addRow([
                        { order: 0, value: '' },
                        { order: 1, value: '' },
                        { order: 2, value: '' },
                    ]);
                }
                if (data.node) {
                    for (const row of data.node) {
                        nodeTable.addRow([
                            { order: 0, value: row.name },
                            { order: 1, value: row.site_name },
                            { order: 2, value: row.status },
                        ]);
                    }
                }
                else {
                    nodeTable.addRow([
                        { order: 0, value: '' },
                        { order: 1, value: '' },
                        { order: 2, value: '' },
                    ]);
                }
                if (data.alerting) {
                    for (const row of data.alerting) {
                        alertingTable.addRow([
                            { order: 0, value: row.id },
                            { order: 1, value: row.site },
                            { order: 2, value: row.instance },
                            { order: 3, value: row.time },
                            { order: 4, value: row.severity },
                            { order: 5, value: row.name },
                        ]);
                    }
                }
                else {
                    alertingTable.addRow([
                        { order: 0, value: '' },
                        { order: 1, value: '' },
                        { order: 2, value: '' },
                        { order: 3, value: '' },
                        { order: 4, value: '' },
                        { order: 5, value: '' },
                    ]);
                }
            }
        }

        tabs.push({
            title: 'Health Status',
            content: [
                healthStatusBox,
                alarmsText,
                alarmTable.generateBox(),
                alertsText,
                alertTable.generateBox(),
                gridText,
                gridTable.generateBox(),
                sitesText,
                siteTable.generateBox(),
                nodesText,
                nodecountTable.generateBox(),
                nodeTable.generateBox(),
                alertingText,
                alertingTable.generateBox()
            ],
        });

        this.page = new Page(title, tabs);
        return this.page;
    }
}

export class InfiniboxHealthstatusPage extends StorHealthstatusPage {

    async getPage() {
        let title = 'Health Status';
        let tabs: Tab[] = [];

        const hs = new HealthStatus().setAcl(this.request);
        let healthStatusBox = await hs.getGlobalStatusHsBox('all', await hs.getGlobalStatus(undefined, undefined, undefined, [this.itemId])); // health status table with device status
        const itemProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'health_status_data' } });

        const servicesText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Services"
        };
        const eventsText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Events"
        };
        // services table
        let deviceTable = new Table()
            .addHeader({ value: 'Operational state' })
            .addHeader({ value: 'Uptime' });
        // services table
        let servicesTable = new Table()
            .addHeader({ value: 'Name' })
            .addHeader({ value: 'Status' });
        // events table
        let eventsTable = new Table()
            .addHeader({ value: 'Time' })
            .addHeader({ value: 'Seq num' })
            .addHeader({ value: 'Level' })
            .addHeader({ value: 'Reporter' })
            .addHeader({ value: 'Username' })
            .addHeader({ value: 'Code' })
            .addHeader({ value: 'Description' });
        if (itemProperties) {
            for (const items of itemProperties) {
                const data = (JSON.parse(items.property_value));
                if (data.device && data.device) {
                    deviceTable.addRow([
                        { order: 0, value: data.device.op_state },
                        { order: 1, value: data.device.uptime },
                    ]);
                }
                else {
                    deviceTable.addRow([
                        { order: 0, value: '' },
                        { order: 1, value: '' },
                    ]);
                }
                if (data.services) {
                    for (const row of data.services) {
                        servicesTable.addRow([
                            { order: 0, value: row.name },
                            { order: 1, value: row.status },
                        ]);
                    }
                }
                else {
                    servicesTable.addRow([
                        { order: 0, value: '' },
                        { order: 1, value: '' },
                    ]);
                }
                if (data.events) {
                    for (const row of data.events) {
                        eventsTable.addRow([
                            { order: 0, value: new Date(row.time) },
                            { order: 1, value: row.seq },
                            { order: 2, value: row.level },
                            { order: 3, value: row.reporter },
                            { order: 4, value: row.user },
                            { order: 5, value: row.code },
                            { order: 6, value: row.description },
                        ]);
                    }
                }
                else {
                    eventsTable.addRow([
                        { order: 0, value: '' },
                        { order: 1, value: '' },
                        { order: 2, value: '' },
                        { order: 3, value: '' },
                        { order: 4, value: '' },
                        { order: 5, value: '' },
                        { order: 6, value: '' },
                    ]);
                }
            }
        }
        tabs.push({
            title: 'Health Status',
            content: [
                healthStatusBox,
                deviceTable.generateBox(),
                servicesText,
                servicesTable.generateBox(),
                eventsText,
                eventsTable.generateBox()
            ],
        });

        this.page = new Page(title, tabs);
        return this.page;
    }
}

export class PureCapacityPage extends StorCapacityPage {
    title: string = 'Capacity';

    async getPage() {
        // Get base page
        //let page = await super.getPage();
        let tabs: Tab[] = [];
        const user = await User.getUserByRequest(this.request);
        const timezone = user ? user.timezone : 'Etc/UTC';
        const pools = await this.objectItemsRepository.find({
            relations: {
                parents: true
            },
            where: {
                subsystem: 'pool',
                parents: {
                    parent: this.itemId
                }
            }
        });
        const poolsIds = pools.map((pool) => pool.item_id);
        tabs.push({
            title: 'Capacity',
            content: await new CapacityTableBuilder(`pure-pool`, "pool", this.request)
                .setItemLabel("Pool")
                .addItems(poolsIds)
                .addDefaultMetrics()
                .addMetric("logical_capacity_used", "Logical used")
                .addMetric("data_reduction_ratio", "Data reduction")
                .addGrowth()
                .addPrediction()
                .addUsed()
                .addTotal()
                .setSumPredictionId(this.itemId)
                .addUrl()
                .generateContentWithPredictions(),
        });

        const subsystems = ['volume', 'volume_group', "pod"];
        for (const subsystem of subsystems) {
            const items = await this.objectItemsRepository.find({
                where: {
                    hw_type: HwTypeKey.PURE,
                    subsystem,
                    parents: { parent: this.itemId },
                },
                relations: { parents: true },
            });
            const Ids = items.map(item => item.item_id);
            //if (Ids.length === 0) {
            //    continue;
            //}
            let title: string = subsystem.charAt(0).toUpperCase() + subsystem.slice(1);
            if (subsystem === 'volume_group') {
                title = 'Volume group';
            }
            tabs.push({
                title: title,
                content: [
                    await new CapacityTableBuilder(`pure-${subsystem}`, subsystem, this.request)
                        .setItemLabel(title)
                        .addItems(Ids)
                        .addDefaultMetrics()
                        .addMetric("logical_capacity_used", "Logical used")
                        .addMetric("data_reduction_ratio", "Data reduction")
                        .addUsed()
                        .addUrl()
                        .generateBox()
                ]
            });
        }
        // add tabs to existing page
        //page.tabs.push(pureVolsTab);
        let page = new Page(this.title, tabs);
        return page;
    }
}

export class DatacoreHealthstatusPage extends StorHealthstatusPage {

    async getPage() {
        let title = 'Health Status';
        let tabs: Tab[] = [];

        const hs = new HealthStatus().setAcl(this.request);
        let healthStatusBox = await hs.getGlobalStatusHsBox('all', await hs.getGlobalStatus(undefined, undefined, undefined, [this.itemId])); // health status table with device status
        const itemProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'health_status_data' } });

        const alertsText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Alerts"
        };
        const componentsText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Components"
        };
        const monitorsText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Monitors"
        };
        let alertsTable = new Table()
            .addHeader({ value: 'Time', number: true, unit: UNIT.timestamp })
            .addHeader({ value: 'Seq num' })
            .addHeader({ value: 'Level' })
            .addHeader({ value: 'Machine name' })
            .addHeader({ value: 'Source type' })
            .addHeader({ value: 'Source' })
            .addHeader({ value: 'Message' });
        let componentsTable = new Table()
            .addHeader({ value: 'Section' })
            .addHeader({ value: 'Name' })
            .addHeader({ value: 'Status' });
        let monitorsTable = new Table()
            .addHeader({ value: 'Date', number: true, unit: UNIT.timestamp })
            .addHeader({ value: 'Seq num' })
            .addHeader({ value: 'Level' })
            .addHeader({ value: 'Caption' })
            .addHeader({ value: 'Message' })
            .addHeader({ value: 'Description' });
        if (itemProperties) {
            for (const items of itemProperties) {
                const data = (JSON.parse(items.property_value));
                if (data.alerts) {
                    for (const row of data.alerts) {
                        alertsTable.addRow([
                            { order: 0, value: row.time },
                            { order: 1, value: row.id },
                            { order: 2, value: row.level },
                            { order: 3, value: row.machine_name },
                            { order: 4, value: row.type },
                            { order: 5, value: row.source },
                            { order: 6, value: row.message },
                        ]);
                    }
                }
                // else {
                //     alertsTable.addRow([
                //         { order: 0, value: '' },
                //         { order: 1, value: '' },
                //         { order: 2, value: '' },
                //         { order: 3, value: '' },
                //         { order: 4, value: '' },
                //         { order: 5, value: '' },
                //         { order: 6, value: '' },
                //     ]);
                // }
                if (data.components) {
                    for (const row of data.components) {
                        componentsTable.addRow([
                            { order: 0, value: row.section },
                            { order: 1, value: row.name },
                            { order: 2, value: row.status },
                        ]);
                    }
                }
                else {
                    componentsTable.addRow([
                        { order: 0, value: '' },
                        { order: 1, value: '' },
                        { order: 2, value: '' },
                    ]);
                }
                if (data.monitors) {
                    for (const row of data.monitors) {
                        monitorsTable.addRow([
                            { order: 0, value: row.time },
                            { order: 1, value: row.id },
                            { order: 2, value: row.level },
                            { order: 3, value: row.caption },
                            { order: 4, value: row.message },
                            { order: 5, value: row.description },
                        ]);
                    }
                }
                else {
                    monitorsTable.addRow([
                        { order: 0, value: '' },
                        { order: 1, value: '' },
                        { order: 2, value: '' },
                        { order: 3, value: '' },
                        { order: 4, value: '' },
                        { order: 5, value: '' },
                    ]);
                }
            }
        }

        monitorsTable.sortByIndex(0);

        tabs.push({
            title: 'Health Status',
            content: [
                healthStatusBox,
                alertsText,
                alertsTable.generateBox(),
                componentsText,
                componentsTable.generateBox(),
                monitorsText,
                monitorsTable.generateBox(),
            ],
        });

        this.page = new Page(title, tabs);
        return this.page;
    }
}


export class VspgCpucpuPage extends StorItemPage {
    constructor(itemId: string) {
        // hwType, pageType, itemId
        //console.log(itemId);
        super('vspg', 'cpu', itemId);
    }
    async getPage() {
        let tabs: Tab[] = [];

        let item = await this.objectItemsRepository.findOneBy({
            item_id: this.itemId,
        });

        const cpus = await this.objectItemsRepository.find({
            where: {
                hw_type: HwTypeKey.VSPG,
                subsystem: 'cpu',
                parents: {
                    parent: item.item_id
                },

            },
            relations: {
                parents: true
            }
        });
        //console.log(cpus);
        for (const tabIndex in Storage.technology['vspg']['subsystems']['cpu']['totals']['cpu']['tabs']) {
            const subsys = Storage.technology['vspg']['subsystems']['cpu'];
            const tab = subsys['totals']['cpu']['tabs'][tabIndex];
            if (!tab) {
                console.warn("[VspgCpucpuPage] No tab definition found");
                continue;
            }

            tabs.push({
                title: tab.label,
                content: [
                    {
                        type: BOX_TYPE.FourGraphBox,
                        metrics: tab.metrics,
                        uuids: cpus.map(item => item.item_id),
                        aggregated: true,
                        label: subsys['label'] ? subsys['label'] : this.subsystem,
                        //label: this.subsystem,
                        parent: subsys['parent'] ? {
                            label: subsys['parent'],
                            subsystem: subsys['parent']
                        } : undefined
                    } as FourGraphBox,
                ],
            });
        }

        const cpuTypes = await this.objectItemsRepository.find({
            where: {
                hw_type: HwTypeKey.VSPG,
                subsystem: 'cpu_type',
                children: {
                    _child: {
                        subsystem: 'cache'
                    }
                },
                parents: {
                    parent: this.itemId
                }
            },
            relations: {
                children: {
                    _child: true
                },
                parents: true
            }
        });
        //console.log(cpuTypes);
        for (const cpuType of cpuTypes) {
            //console.log(cpuType);
            tabs.push({
                title: cpuType.label,
                content: [
                    {
                        type: BOX_TYPE.FourGraphBox,
                        metrics: [{
                            ...Storage.metrics['cpu_system'],
                            type: CHART_TYPE.line,
                            stacked: false,
                            order: 0,
                        }],
                        uuids: cpuType.children.map(child => child._child.item_id),
                        aggregated: true,
                        label: cpuType.label,
                    } as FourGraphBox,
                ],
            });
        }

        this.page = new Page("Totals", tabs);
        return this.page;
    }
}

export class VspgCachetotalPage extends StorItemPage {
    constructor(itemId: string) {
        // hwType, pageType, itemId
        super('vspg', 'cache', itemId);
    }

    async getPage() {
        let tabs: Tab[] = [];
        let device = await this.objectItemsRepository.findOneBy({
            item_id: this.itemId,
        });

        const caches = await this.objectItemsRepository.find({
            where: {
                hw_type: HwTypeKey.VSPG,
                subsystem: 'cache',
                parents: {
                    parent: device.item_id
                }
            },
            relations: {
                parents: true
            }
        });
        //console.log(Storage.technology['vspg']['subsystems']['cache']['totals']['total']);
        for (const tabIndex in Storage.technology['vspg']['subsystems']['cache']['totals']['total']['tabs']) {
            const subsys = Storage.technology['vspg']['subsystems']['cache'];
            const tab = subsys['totals']['total']['tabs'][tabIndex];
            if (!tab) {
                console.warn("[VspgCachetotalPage] No tab definition found");
                continue;
            }

            tabs.push({
                title: tab.label,
                content: [
                    {
                        type: BOX_TYPE.FourGraphBox,
                        metrics: tab.metrics,
                        uuids: caches.map(item => item.item_id),
                        aggregated: true,
                        label: subsys['label'] ? subsys['label'] : this.subsystem,
                        //label: this.subsystem,
                        parent: subsys['parent'] ? {
                            label: subsys['parent'],
                            subsystem: subsys['parent']
                        } : undefined
                    } as FourGraphBox,
                ],
            });
        }

        const cpuTypes = await this.objectItemsRepository.find({
            where: {
                hw_type: HwTypeKey.VSPG,
                subsystem: 'cpu_type',
                children: {
                    _child: {
                        subsystem: 'cache'
                    }
                },
                parents: {
                    parent: this.itemId
                }
            },
            relations: {
                children: {
                    _child: true
                },
                parents: true
            }
        });
        //console.log(cpuTypes);
        for (const cpuType of cpuTypes) {
            tabs.push({
                title: "Write Pending " + cpuType.label,
                content: [
                    {
                        type: BOX_TYPE.FourGraphBox,
                        metrics: [{
                            ...Storage.metrics['write_pending_percent'],
                            type: CHART_TYPE.line,
                            stacked: false,
                            order: 0,
                        }],
                        uuids: cpuType.children.map(child => child._child.item_id),
                        aggregated: true,
                        label: "Write Pending " + cpuType.label,
                    } as FourGraphBox,
                ],
            });
            tabs.push({
                title: "Cache usage " + cpuType.label,
                content: [
                    {
                        type: BOX_TYPE.FourGraphBox,
                        metrics: [{
                            ...Storage.metrics['cache_usage_percent'],
                            type: CHART_TYPE.line,
                            stacked: false,
                            order: 0,
                        }],
                        uuids: cpuType.children.map(child => child._child.item_id),
                        aggregated: true,
                        label: "Cache useage " + cpuType.label,
                    } as FourGraphBox,
                ],
            });
        }
        this.page = new Page("Totals", tabs);
        return this.page;
    }
}

export class _3parCapacityPage extends StorCapacityPage {
    title: string = 'Capacity';

    async getPage() {

        let page = await (new StorCapacityPage(this.itemId, this.request)).getPage();

        const parentDevice = await this.objectItemsRepository.findOne({
            where: {
                item_id: this.itemId,
                hw_type: HwTypeKey._3PAR
            }
        });

        const tiers = await this.objectItemsRepository.find({
            where: {
                hw_type: HwTypeKey._3PAR,
                subsystem: 'tier',
                parents: {
                    parent: this.itemId
                },

            },
            relations: {
                parents: true
            }
        });

        const pools = await this.objectItemsRepository.find({
            where: {
                hw_type: HwTypeKey._3PAR,
                subsystem: 'pool',
                parents: {
                    parent: this.itemId
                },

            },
            relations: {
                parents: true
            }
        });

        const volumes = await this.objectItemsRepository.find({
            where: {
                hw_type: HwTypeKey._3PAR,
                subsystem: 'volume',
                parents: {
                    parent: this.itemId
                },

            },
            relations: {
                parents: true
            }
        });

        const disks = await this.objectItemsRepository.find({
            where: {
                hw_type: HwTypeKey._3PAR,
                subsystem: 'drive',
                parents: {
                    parent: this.itemId
                },

            },
            relations: {
                parents: true
            }
        });

        page.tabs.push({
            title: "System",
            content: [
                await PerformanceTable.createPerformanceTableFromTemplate("Device", [
                    {
                        label: "Capacity",
                        subheader: [{
                            label: "Total",
                            metric: "capacity_total"
                        }, {
                            label: "Used",
                            metric: "capacity_used"
                        }, {
                            label: "Free",
                            metric: "capacity_free"
                        }]
                    },
                    {
                        label: "Efficiency",
                        metricType: {
                            ...metricTypes.ratio,
                        },
                        subheader: [{
                            label: "Reduction",
                            metric: "data_reduction_ratio"
                        }, {
                            label: "Compaction",
                            metric: "compaction_ratio"
                        }, {
                            label: "Compression",
                            metric: "compression_ratio"
                        }, {
                            label: "Deduplication",
                            metric: "dedupe_ratio",
                        }]
                    },
                ], [parentDevice])
            ]
        });

        page.tabs.push({
            title: "Tier",
            content: [
                await PerformanceTable.createPerformanceTableFromTemplate("Tier", [
                    {
                        label: "Size",
                        metric: "capacity_total",
                    },
                    {
                        label: "Failed",
                        metric: "capacity_failed",
                    },
                    {
                        label: "Free",
                        metric: "capacity_free",
                    },
                    // {
                    //     label: "Allocated %",
                    //     metric: "capacity_used_percent",
                    //     metricType: {
                    //         metricType: 'percent',
                    //         unit: UNIT.percent,
                    //         shortcut: SHORTCUT.percent,
                    //         defaultPrecision: 0,
                    //     },
                    // },
                    {
                        label: "Allocated",
                        subheader: [{
                            label: "Total",
                            metric: "capacity_used"
                        }, {
                            label: "Volumes",
                            metric: "volumes_capacity_used"
                        }, {
                            label: "System",
                            metric: "system_capacity_used",
                        }]
                    },
                    {
                        label: "Efficiency",
                        metricType: {
                            ...metricTypes.ratio,
                        },
                        subheader: [{
                            label: "Reduction",
                            metric: "data_reduction_ratio"
                        }, {
                            label: "Compaction",
                            metric: "compaction_ratio"
                        }, {
                            label: "Compression",
                            metric: "compression_ratio"
                        }, {
                            label: "Deduplication",
                            metric: "dedupe_ratio",
                        }]
                    },
                ], tiers)
            ]
        });

        page.tabs.push({
            title: "Pool",
            content: [
                await PerformanceTable.createPerformanceTableFromTemplate("CPG", [
                    // {
                    //     label: "Size",
                    //     metric: "capacity_total",
                    // },
                    {
                        label: "Allocated",
                        subheader: [{
                            label: "Total",
                            metric: "capacity_allocated"
                        }, {
                            label: "User",
                            metric: "user_capacity_allocated"
                        }, {
                            label: "Snapshot",
                            metric: "snapshot_capacity_allocated"
                        }, {
                            label: "Admin",
                            metric: "admin_capacity_allocated"
                        }]
                    },
                    {
                        label: "Used",
                        subheader: [{
                            label: "Total",
                            metric: "sum_capacity_used"
                        }, {
                            label: "User",
                            metric: "user_capacity_used"
                        }, {
                            label: "Snapshot",
                            metric: "snapshot_capacity_used"
                        }, {
                            label: "Admin",
                            metric: "admin_capacity_used"
                        }]
                    },
                    {
                        label: "Free",
                        subheader: [{
                            label: "Total",
                            metric: "capacity_free"
                        }, {
                            label: "User",
                            metric: "user_capacity_free"
                        }, {
                            label: "Snapshot",
                            metric: "snapshot_capacity_free"
                        }, {
                            label: "Admin",
                            metric: "admin_capacity_free"
                        }]
                    },
                    {
                        label: "Efficiency",
                        metricType: {
                            ...metricTypes.ratio,
                        },
                        subheader: [{
                            label: "Reduction",
                            metric: "data_reduction_ratio"
                        }, {
                            label: "Compaction",
                            metric: "compaction_ratio"
                        }, {
                            label: "Compression",
                            metric: "compression_ratio"
                        }, {
                            label: "Deduplication",
                            metric: "dedupe_ratio",
                        }]
                    },
                ], pools)
            ]
        });

        page.tabs.push({
            title: "Volume",
            content: [
                await PerformanceTable.createPerformanceTableFromTemplate("Volume", [
                    {
                        label: "Size",
                        metric: "capacity_total",
                    },
                    {
                        label: "Used",
                        subheader: [{
                            label: "User",
                            metric: "capacity_used"
                        }, {
                            //   label: "User %",
                            //   metric: "capacity_used_percent"
                            // }, {
                            label: "Snapshot",
                            metric: "snapshot_capacity_used"
                        }, {
                            label: "Total",
                            metric: "sum_capacity_used"
                        },
                            //  {
                            //   label: "Total %",
                            //   metric: "sum_capacity_used_percent"
                            // }
                        ]
                    },
                    {
                        label: "Efficiency",
                        metricType: {
                            ...metricTypes.ratio,
                        },
                        subheader: [{
                            label: "Compaction",
                            metric: "compaction_ratio"
                        }, {
                            label: "Compression",
                            metric: "compression_ratio"
                        }]
                    },
                ], volumes)
            ]
        });

        page.tabs.push({
            title: "Disk",
            content: [
                await PerformanceTable.createPerformanceTableFromTemplate("Disk", [
                    {
                        label: "Size",
                        metric: "capacity_total",
                    },
                    {
                        label: "Data",
                        subheader: [{
                            label: "Total",
                            metric: "user_capacity_total"
                        }, {
                            label: "Used",
                            metric: "user_capacity_used"
                        }, {
                            // label: "Used %",
                            // metric: "user_capacity_used_percent",
                            // }, {
                            label: "Available",
                            metric: "user_capacity_free"
                        }]
                    },
                    {
                        label: "Spare",
                        subheader: [{
                            label: "Total",
                            metric: "spare_capacity_total"
                        }, {
                            label: "Used",
                            metric: "spare_capacity_used"
                        }, {
                            //     label: "Used %",
                            //     metric: "spare_capacity_used_percent",
                            //     //   metricType: metricTypes.percent
                            // }, {
                            label: "Available",
                            metric: "spare_capacity_free"
                        }]
                    },
                ], disks)
            ]
        });

        return page;
    }

}

export class VspgCapacityPage extends StorCapacityPage {
    title: string = 'Capacity';

    async getPage() {
        let tabs: Tab[] = [];
        let title = "Totals";

        let page = await (new StorCapacityPage(this.itemId, this.request)).getPage();
        const poolCapacityTab = page.tabs.find(tab => tab.title === 'Pool Capacity');
        if (poolCapacityTab) poolCapacityTab.title = 'Capacity';


        const pools_raw: { label: string; item_id: string; property_name: string; property_value: string; }[] = await this.objectItemsRepository.query(`SELECT oi.label, ip.* from object_items oi inner join item_relations ir on oi.item_id = ir.child inner join item_properties ip on ip.item_id = oi.item_id where oi.subsystem = 'pool' and ir.parent = '${this.itemId}'`);
        //console.log(pools_raw);
        let pools = {};
        if (pools_raw) {
            for (const element of pools_raw) {
                if (pools[element.item_id]) {
                    pools[element.item_id][element.property_name] = element.property_value;
                } else {
                    pools[element.item_id] = {
                        [element.property_name]: element.property_value
                    };
                }
            }
        }

        let driveTable = new Table()
            .addHeader({ value: 'Location ID' })
            .addHeader({ value: 'Type' })
            .addHeader({ value: 'RPM' })
            .addHeader({ value: 'Code' })
            .addHeader({ value: 'Parity Group' })
            .addHeader({ value: 'Capacity', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.gibi, decimal: 0 })
            .addHeader({ value: 'Usage' });

        const drives = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'disks' } });

        //console.log(itemProperties);
        if (drives) {
            for (const items of drives) {
                //console.log(items);
                const data = (JSON.parse(items.property_value));
                for (const row of data) {
                    driveTable.addRow([
                        { order: 0, value: row.location_id },
                        { order: 1, value: row.type },
                        { order: 2, value: row.rpm },
                        { order: 3, value: row.code },
                        { order: 4, value: row.parity_group },
                        { order: 5, value: row.capacity_total },
                        { order: 6, value: row.usage }

                    ]);
                }
            }
        }
        // get json
        page.tabs.push({
            title: 'Drive',
            content: [
                driveTable.generateBox()
            ]
        });

        let drive_type_Table = new Table()
            .addHeader({ value: 'Drive Type' })
            .addHeader({ value: 'RPM' })
            .addHeader({ value: 'Drive Size', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.gibi, decimal: 0 })
            .addHeader({ value: 'Total', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.gibi, decimal: 0 })
            .addHeader({ value: 'Data', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.gibi, decimal: 0 })
            .addHeader({ value: 'Spare', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.gibi, decimal: 0 })
            .addHeader({ value: 'Free', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.gibi, decimal: 0 });



        const drive_type = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'drive_type' } });
        if (drive_type) {
            for (const items of drive_type) {
                //console.log(items);
                const data = (JSON.parse(items.property_value));
                for (const row of data) {
                    drive_type_Table.addRow([
                        { order: 0, value: row.drive_type },
                        { order: 1, value: row.rpm },
                        { order: 2, value: row.drive_size_capacity_total },
                        { order: 3, value: row.capacity_total },
                        { order: 4, value: row.data },
                        { order: 5, value: row.spare },
                        { order: 6, value: row.free }

                    ]);
                }
            }
        }

        page.tabs.push({
            title: 'Drive Type',
            content: [
                drive_type_Table.generateBox()
            ]
        });

        let raid_group_Table = new Table()
            .addHeader({ value: 'Parity Group' })
            .addHeader({ value: 'Drive Type' })
            .addHeader({ value: 'HW compression' })
            .addHeader({ value: 'RAID level' })
            .addHeader({ value: 'RAID type' })
            .addHeader({ value: 'Formatted Size', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.tebi, decimal: 0 })
            .addHeader({ value: 'Formatted Free', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.tebi, decimal: 0 })
            .addHeader({ value: 'Formatted Used', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.tebi, decimal: 0 })
            .addHeader({ value: 'Formatted  Phys Size', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.tebi, decimal: 0 })
            .addHeader({ value: 'Formatted  Phys Free', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.tebi, decimal: 0 })
            .addHeader({ value: 'Formatted  Phys Used', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.tebi, decimal: 0 });
        const raid_group = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'raid_group' } });
        if (raid_group) {
            for (const items of raid_group) {
                //console.log(items);
                const data = (JSON.parse(items.property_value));
                for (const row of data) {
                    raid_group_Table.addRow([
                        { order: 0, value: row.id },
                        { order: 1, value: row.drive_type },
                        { order: 2, value: row.hw_compression },
                        { order: 3, value: row.raid_level },
                        { order: 4, value: row.raid_type },
                        { order: 5, value: row.capacity_total },
                        { order: 6, value: row.capacity_free },
                        { order: 7, value: row.capacity_used },
                        { order: 8, value: row.physical_capacity_total },
                        { order: 9, value: row.physical_capacity_free },
                        { order: 10, value: row.physical_capacity_used },

                    ]);
                }
            }
        }

        page.tabs.push({
            title: 'Parity Group',
            content: [
                raid_group_Table.generateBox()
            ]
        });


        let pool_volume_Table = new Table()
            .addHeader({ value: 'LDEV' })
            .addHeader({ value: 'Name' })
            .addHeader({ value: 'Atributtes' })
            .addHeader({ value: 'Size', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.gibi, decimal: 0 })
            .addHeader({ value: 'Pool' })
            .addHeader({ value: 'Drive Type ID' })
            .addHeader({ value: 'RAID Level' })
            .addHeader({ value: 'RAID Type' })
            .addHeader({ value: 'Parity Groups' });
        const pool_volume = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'pool_volume' } });

        if (pool_volume) {
            for (const items of pool_volume) {
                //console.log(items);
                const data = (JSON.parse(items.property_value));
                for (const row of data) {
                    pool_volume_Table.addRow([
                        { order: 0, value: row.id },
                        { order: 1, value: row.label },
                        { order: 2, value: row.attributes },
                        { order: 3, value: row.capacity_total },
                        { order: 4, value: row.pool },
                        { order: 5, value: row.drive_type },
                        { order: 6, value: row.raid_level },
                        { order: 7, value: row.raid_type },
                        { order: 8, value: row.raid_groups },

                    ]);
                }
            }
        }

        page.tabs.push({
            title: 'Pool Volume',
            content: [
                pool_volume_Table.generateBox()
            ]
        });

        const pool_ids_object: { [key: string]: string; } = {};
        for (const pool of pools_raw) {
            if (pool.property_name === 'id') {
                pool_ids_object[pool.item_id] = pool.property_value;
            }
            //pool_ids_object[pool.item_id] = pool.item_id;
        }
        //console.log(pool_ids_object);

        page.tabs.push({
            title: 'Pool Capacity',
            content: [
                await new CapacityTableBuilder(`vspg-pool`, "pool", this.request)
                    .setItemLabel("Pool Name")
                    .addItems(pools_raw.map(p => p.item_id))
                    .addCustomHeader({ label: "Pool ID", getValue: (item) => pool_ids_object[item.item_id] })
                    .addMetric("capacity_total", "Size")
                    .addMetric("capacity_free", "Free")
                    .addMetric("capacity_used", "Used")
                    .addMetric("format_data_capacity_used", "Data")
                    .addMetric("format_snap_capacity_used", "Snap")
                    .addMetric("capacity_used_percent", "Used")
                    .addMetric("physical_capacity_total", "Phys Size")
                    .addMetric("physical_capacity_free", "Phys Free")
                    .addMetric("physical_capacity_used", "Phys Used")
                    .addMetric("physical_capacity_used_percent", "Phys Used")
                    .generateBox()
            ]
        });

        let pool_effectivity_Table = new Table()
            .addHeader({ value: 'Pool Name' })
            .addHeader({ value: 'Total', number: true })
            .addHeader({ value: 'Snapshot', number: true })
            .addHeader({ value: 'Compression', number: true })
            .addHeader({ value: 'Accelerated Compression Total', number: true })
            .addHeader({ value: 'Accelerated Compression', number: true })
            .addHeader({ value: 'Accelerated Compression Reclaim', number: true })
            .addHeader({ value: 'Dedupe & Compression Total', number: true })
            .addHeader({ value: 'Dedupe & Compression Dedupe', number: true })
            .addHeader({ value: 'Dedupe & Compression Compress', number: true })
            .addHeader({ value: 'Dedupe & Compression Reclaim', number: true });


        if (pools) {
            for (const items of Object.keys(pools)) {
                //console.log(items);
                if (pools[items].id == -1) { continue; } //gad unknown pool has not capacity
                pool_effectivity_Table.addRow([
                    { order: 0, value: pools[items].label },
                    { order: 2, value: pools[items].total_ratio },
                    { order: 3, value: pools[items].snapshot_ratio },
                    { order: 4, value: pools[items].compression_ratio },
                    { order: 5, value: pools[items].accelerated_compression_total_ratio },
                    { order: 6, value: pools[items].accelerated_compression_ratio },
                    { order: 7, value: pools[items].accelerated_compression_reclaim_ratio },
                    { order: 8, value: pools[items].dkc_total_ratio },
                    { order: 9, value: pools[items].dkc_dedupe_saving_ratio },
                    { order: 10, value: pools[items].dkc_compression_saving_ratio },
                    { order: 11, value: pools[items].dkc_zpr_saving_ratio },
                ]);
            }
        }

        page.tabs.push({
            title: 'Efficiency',
            content: [
                pool_effectivity_Table.generateBox()
            ]
        });


        let hdp_volume_Table = new CapacityTable("vspg-volume")
            .addHeader({ value: 'LDEV' })
            .addHeader({ value: 'Name' })
            .addHeader({ value: 'Pool' })
            .addHeader({ value: 'Snap Pool' })
            .addHeader({ value: 'Size', number: true, prefix: UNIT_PREFIX.gibi, decimal: 0 })
            .addHeader({ value: 'Free', number: true, prefix: UNIT_PREFIX.gibi, decimal: 0 })
            .addHeader({ value: 'Data Used', number: true, prefix: UNIT_PREFIX.gibi, decimal: 0 })
            .addHeader({ value: 'Data Used', number: true, thermometer: true })
            .addHeader({ value: 'Snap Used', number: true, prefix: UNIT_PREFIX.gibi, decimal: 0 })
            .addHeader({ value: 'Atributtes' })
            .addHeader({ value: 'Copy of' });

        const hdp_volume = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'hdp_volume' } });

        if (hdp_volume) {
            for (const items of hdp_volume) {
                //console.log(items);
                const data = (JSON.parse(items.property_value));
                for (const row of data) {
                    hdp_volume_Table.addRow([
                        { order: 0, value: row.id },
                        { order: 1, value: row.label },
                        { order: 2, value: row.pool },
                        { order: 3, value: row.snap_pool },
                        { order: 4, value: row.capacity_total },
                        { order: 5, value: row.capacity_free },
                        { order: 6, value: row.capacity_used },
                        { order: 7, value: row.capacity_used_percent },
                        { order: 8, value: row.snapshot_capacity_used },
                        { order: 9, value: row.attributes },
                        { order: 10, value: row.copy_of },
                    ]);
                }
            }
        }

        page.tabs.push({
            title: 'DP Volume',
            content: [
                hdp_volume_Table.generateBox()
            ]
        });


        //console.log(pools);

        // další taby
        //this.page = new Page(title, tabs);
        //return this.page;
        return page;
    }
}

export class VspgConfigurationPage extends StorConfigurationPage {

    async getPage(): Promise<Page> {
        const page = await super.getPage();

        const itemsPropertiesRepository = getDataSource().getRepository(CustomTable);
        const confDefinitions = MetricsWrapper.getConfiguration(ClassKey.STORAGE, "vspg", "device");
        let table = new Table();
        let jsonBody = await itemsPropertiesRepository.findOneBy({ item_id: this.itemId, table_name: "localmirror" });
        if (jsonBody && jsonBody.table_contents) {
            let body = await getTableInfoFromJSON(JSON.parse(jsonBody.table_contents), ['source_volume', 'target_volume', 'status', 'transition_status', 'consistency_group_id', 'copy_mode', 'replication_type'], confDefinitions);
            table.fillTableAtOnce(body.header, body.rows);
            page.tabs.push({
                title: 'Local Mirrors',
                content: [table.generateBox()]
            });
        }
        const journal = await itemsPropertiesRepository.findOneBy({ item_id: this.itemId, table_name: "journal" });
        if (journal && journal.table_contents) {
            let tableJournal = new Table();
            let body = await getTableInfoFromJSON(JSON.parse(journal.table_contents), ['journal_id', 'consistency_group_id', 'mirror_unit', 'status', 'capacity_used_percent', 'queue_depth', 'count_active_paths', 'capacity_total', 'volume_count', 'first_volume_id', 'queue_marker'], confDefinitions);
            tableJournal.fillTableAtOnce(body.header, body.rows);
            page.tabs.push({
                title: 'Journals',
                content: [tableJournal.generateBox()]
            });
        }
        const quorumDisk = await itemsPropertiesRepository.findOneBy({ item_id: this.itemId, table_name: "quorum_disk" });
        if (quorumDisk && quorumDisk.table_contents) {
            let tableQuorumDisk = new Table();
            let body = await getTableInfoFromJSON(JSON.parse(quorumDisk.table_contents), ['quorum_disk_id', 'volume_id', 'remote_storage', 'remote_storage_serial_number', 'resp_t_r_sla', 'status'], confDefinitions);
            tableQuorumDisk.fillTableAtOnce(body.header, body.rows);
            page.tabs.push({
                title: 'Quorum Disks',
                content: [tableQuorumDisk.generateBox()]
            });
        }
        const remotePathGroup = await itemsPropertiesRepository.findOneBy({ item_id: this.itemId, table_name: "remote_path_group" });
        if (remotePathGroup && remotePathGroup.table_contents) {
            let tableRemotePathGroup = new Table();
            let body = await getTableInfoFromJSON(JSON.parse(remotePathGroup.table_contents), ['remote_storage', 'remote_storage_serial_number', 'path_group_id', 'port_type', 'status', 'num_of_paths', 'min_num_of_paths', 'round_trip_time_ms', 'remote_io_timeout_sec'], confDefinitions);
            //const statusIndex = body.header.findIndex(
            //    h => (h as any).property === 'Number of Paths'
            //);
            //if (statusIndex !== -1) {
            //    body.rows = body.rows.filter(row => {
            //        const cell = row[statusIndex] as any;
            //        return cell?.value === 4;
            //    });
            //}
            //console.log('HEADER:', body.header);
            //console.log('INDEX:', statusIndex);
            //console.log('ROW:', body.rows[0]);
            //console.log('CELL:', body.rows[0][statusIndex]);
            tableRemotePathGroup.fillTableAtOnce(body.header, body.rows);
            page.tabs.push({
                title: 'Remote Path Group',
                content: [tableRemotePathGroup.generateBox()]
            });
        }

        return page;
    }
}

export class OceanstorHealthstatusPage extends StorHealthstatusPage {

    async getPage() {
        let title = 'Health Status';
        let tabs: Tab[] = [];

        const hs = new HealthStatus().setAcl(this.request);
        let healthStatusBox = await hs.getGlobalStatusHsBox('all', await hs.getGlobalStatus(undefined, undefined, undefined, [this.itemId])); // health status table with device status
        const itemProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'events' } });

        const alertsText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Events"
        };

        // custom table
        let hsTable = new Table()
            .addHeader({ value: 'ID Event' })
            .addHeader({ value: 'Date' })
            .addHeader({ value: 'Name' })
            .addHeader({ value: 'Type' })
            .addHeader({ value: 'Level' })
            .addHeader({ value: 'Description' });
        if (itemProperties) {
            for (const items of itemProperties) {
                //console.log(items);
                const data = (JSON.parse(items.property_value));
                for (const row of data) {
                    hsTable.addRow([
                        { order: 0, value: row.event },
                        { order: 1, value: new Date(row.time * 1000) },
                        { order: 2, value: row.name },
                        { order: 3, value: row.type },
                        { order: 4, value: row.level },
                        { order: 5, value: row.description }

                    ]);
                }
            }
        }
        else {
            hsTable.addRow([
                { order: 0, value: '' },
                { order: 1, value: '' },
                { order: 2, value: '' },
                { order: 3, value: '' },
                { order: 4, value: '' },
                { order: 5, value: '' }
            ]);
        }
        tabs.push({
            title: 'Health Status',
            content: [
                healthStatusBox,
                alertsText,
                hsTable.generateBox()
            ],
        });

        this.page = new Page(title, tabs);
        return this.page;
    }
}

export class OceanstornasHealthstatusPage extends StorHealthstatusPage {

    async getPage() {
        let title = 'Health Status';
        let tabs: Tab[] = [];

        const hs = new HealthStatus().setAcl(this.request);
        let healthStatusBox = await hs.getGlobalStatusHsBox('all', await hs.getGlobalStatus(undefined, undefined, undefined, [this.itemId])); // health status table with device status
        const itemProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'events' } });

        const alertsText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Events"
        };

        // custom table
        let hsTable = new Table()
            .addHeader({ value: 'ID Event' })
            .addHeader({ value: 'Date' })
            .addHeader({ value: 'Name' })
            .addHeader({ value: 'Type' })
            .addHeader({ value: 'Level' })
            .addHeader({ value: 'Description' });
        if (itemProperties) {
            for (const items of itemProperties) {
                //console.log(items);
                const data = (JSON.parse(items.property_value));
                for (const row of data) {
                    hsTable.addRow([
                        { order: 0, value: row.event },
                        { order: 1, value: new Date(row.time * 1000) },
                        { order: 2, value: row.name },
                        { order: 3, value: row.type },
                        { order: 4, value: row.level },
                        { order: 5, value: row.description }

                    ]);
                }
            }
        }
        else {
            hsTable.addRow([
                { order: 0, value: '' },
                { order: 1, value: '' },
                { order: 2, value: '' },
                { order: 3, value: '' },
                { order: 4, value: '' },
                { order: 5, value: '' }
            ]);
        }
        tabs.push({
            title: 'Health Status',
            content: [
                healthStatusBox,
                alertsText,
                hsTable.generateBox()
            ],
        });

        this.page = new Page(title, tabs);
        return this.page;
    }
}
export class OceanstorpacificHealthstatusPage extends StorHealthstatusPage {

    async getPage() {
        let title = 'Health Status';
        let tabs: Tab[] = [];

        const hs = new HealthStatus().setAcl(this.request);
        let healthStatusBox = await hs.getGlobalStatusHsBox('all', await hs.getGlobalStatus(undefined, undefined, undefined, [this.itemId])); // health status table with device status
        const itemProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'events' } });

        const alertsText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Events"
        };

        // custom table
        let hsTable = new Table()
            .addHeader({ value: 'ID Alarm' })
            .addHeader({ value: 'Date' })
            .addHeader({ value: 'Name' })
            .addHeader({ value: 'Object type' })
            .addHeader({ value: 'Severity' })
            .addHeader({ value: 'Description' })
            .addHeader({ value: 'Suggestion' });
        if (itemProperties) {
            for (const items of itemProperties) {
                //console.log(items);
                const data = (JSON.parse(items.property_value));
                for (const row of data) {
                    hsTable.addRow([
                        { order: 0, value: row.event },
                        { order: 1, value: new Date(row.time * 1000) },
                        { order: 2, value: row.name },
                        { order: 3, value: row.type },
                        { order: 4, value: row.severity },
                        { order: 5, value: row.description },
                        { order: 6, value: row.suggestion }

                    ]);
                }
            }
        }
        else {
            hsTable.addRow([
                { order: 0, value: '' },
                { order: 1, value: '' },
                { order: 2, value: '' },
                { order: 3, value: '' },
                { order: 4, value: '' },
                { order: 5, value: '' },
                { order: 6, value: '' }
            ]);
        }
        tabs.push({
            title: 'Health Status',
            content: [
                healthStatusBox,
                alertsText,
                hsTable.generateBox()
            ],
        });

        this.page = new Page(title, tabs);
        return this.page;
    }
}
export class OceanstorpacificnasHealthstatusPage extends StorHealthstatusPage {

    async getPage() {
        let title = 'Health Status';
        let tabs: Tab[] = [];

        const hs = new HealthStatus().setAcl(this.request);
        let healthStatusBox = await hs.getGlobalStatusHsBox('all', await hs.getGlobalStatus(undefined, undefined, undefined, [this.itemId])); // health status table with device status
        const itemProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'events' } });

        const alertsText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Events"
        };

        // custom table
        let hsTable = new Table()
            .addHeader({ value: 'ID Alarm' })
            .addHeader({ value: 'Date' })
            .addHeader({ value: 'Name' })
            .addHeader({ value: 'Object type' })
            .addHeader({ value: 'Severity' })
            .addHeader({ value: 'Description' })
            .addHeader({ value: 'Suggestion' });
        if (itemProperties) {
            for (const items of itemProperties) {
                //console.log(items);
                const data = (JSON.parse(items.property_value));
                for (const row of data) {
                    hsTable.addRow([
                        { order: 0, value: row.event },
                        { order: 1, value: new Date(row.time * 1000) },
                        { order: 2, value: row.name },
                        { order: 3, value: row.type },
                        { order: 4, value: row.severity },
                        { order: 5, value: row.description },
                        { order: 6, value: row.suggestion }

                    ]);
                }
            }
        }
        else {
            hsTable.addRow([
                { order: 0, value: '' },
                { order: 1, value: '' },
                { order: 2, value: '' },
                { order: 3, value: '' },
                { order: 4, value: '' },
                { order: 5, value: '' },
                { order: 6, value: '' }
            ]);
        }
        tabs.push({
            title: 'Health Status',
            content: [
                healthStatusBox,
                alertsText,
                hsTable.generateBox()
            ],
        });

        this.page = new Page(title, tabs);
        return this.page;
    }
}
export class CompellentCapacityPage extends StorCapacityPage {
    title: string = 'Capacity';

    async getPage() {
        let tabs: Tab[] = [];
        const user = await User.getUserByRequest(this.request);
        const timezone = user ? user.timezone : 'Etc/UTC';
        const pools = await this.objectItemsRepository.find({
            relations: {
                parents: true
            },
            where: {
                subsystem: 'pool',
                parents: {
                    parent: this.itemId
                }
            }
        });
        const poolsIds = pools.map((pool) => pool.item_id);
        tabs.push({
            title: 'Capacity',
            content: await new CapacityTableBuilder(`compellent-pool`, "pool", this.request)
                .setItemLabel("Pool")
                .addItems(poolsIds)
                .addDefaultMetrics()
                .addMetric("unused_capacity_total", "Unused")
                .addMetric("spare_capacity_total", "Spare")
                .addGrowth()
                .addPrediction()
                .addUsed()
                .addTotal()
                .setSumPredictionId(this.itemId)
                .generateContentWithPredictions(),
        });
        let page = new Page(this.title, tabs);
        return page;
    }
}

export class TruenasHealthstatusPage extends StorHealthstatusPage {
    async getPage() {
        let title = 'Health Status';
        let tabs: Tab[] = [];

        const deviceText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Device"
        };
        const hs = new HealthStatus().setAcl(this.request);
        let healthStatusBox = await hs.getGlobalStatusHsBox('all', await hs.getGlobalStatus(undefined, undefined, undefined, [this.itemId])); // health status table with device status

        const poolText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Pool"
        };
        let poolStatusBox = await (new HealthStatus()).getDeviceSubsystems(this.itemId, ['pool']);

        // const driveText: TextBox = {
        //     type: BOX_TYPE.TextBox,
        //     styleClass: TEXT_STYLE_CLASS.h2,
        //     text: "Drive"
        // }
        // let driveStatusBox = await (new HealthStatus()).getDeviceSubsystems(this.itemId, ['drive']);

        const itemProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'events' } });
        const alertsText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Events"
        };

        // custom table
        let hsTable = new Table()
            .addHeader({ value: 'Date' })
            .addHeader({ value: 'Severity' })
            .addHeader({ value: 'Description' });
        if (itemProperties) {
            for (const items of itemProperties) {
                const data = (JSON.parse(items.property_value));
                if (data) {
                    data.sort((a, b) => b.datetime - a.datetime);
                    for (const row of data) {
                        console.log(row);
                        hsTable.addRow([
                            { order: 0, value: new Date(row.datetime) },
                            { order: 1, value: row.level },
                            { order: 2, value: row.formatted },
                        ]);
                    }
                }
            }
        }
        else {
            hsTable.addRow([
                { order: 0, value: '' },
                { order: 1, value: '' },
                { order: 2, value: '' },
            ]);
        }
        tabs.push({
            title: 'Health Status',
            content: [
                deviceText,
                healthStatusBox,
                poolText,
                poolStatusBox,
                // driveText,
                // driveStatusBox,
                alertsText,
                hsTable.generateBox()
            ],
        });

        this.page = new Page(title, tabs);
        return this.page;
    }
}

// TrueNAS SCALE collects the same per-pool + per-drive health and alert events as
// Core. It reuses Core's page layout but additionally renders the Drive section
// (Core leaves it disabled). The menu resolver picks the page class by name
// (`<Hwtype>HealthstatusPage`); without this the truenascale device would fall
// back to the device-only StorHealthstatusPage.
export class TruenascaleHealthstatusPage extends TruenasHealthstatusPage {
    async getPage() {
        let title = 'Health Status';
        let tabs: Tab[] = [];

        const deviceText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Device"
        };
        const hs = new HealthStatus().setAcl(this.request);
        let healthStatusBox = await hs.getGlobalStatusHsBox('all', await hs.getGlobalStatus(undefined, undefined, undefined, [this.itemId])); // health status table with device status

        const poolText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Pool"
        };
        let poolStatusBox = await (new HealthStatus()).getDeviceSubsystems(this.itemId, ['pool']);

        const driveText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Drive"
        };
        let driveStatusBox = await (new HealthStatus()).getDeviceSubsystems(this.itemId, ['drive']);

        const itemProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'events' } });
        const alertsText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Events"
        };

        // custom table
        let hsTable = new Table()
            .addHeader({ value: 'Date' })
            .addHeader({ value: 'Severity' })
            .addHeader({ value: 'Description' });
        if (itemProperties) {
            for (const items of itemProperties) {
                const data = (JSON.parse(items.property_value));
                if (data) {
                    data.sort((a, b) => b.datetime - a.datetime);
                    for (const row of data) {
                        hsTable.addRow([
                            { order: 0, value: new Date(row.datetime) },
                            { order: 1, value: row.level },
                            { order: 2, value: row.formatted },
                        ]);
                    }
                }
            }
        }
        else {
            hsTable.addRow([
                { order: 0, value: '' },
                { order: 1, value: '' },
                { order: 2, value: '' },
            ]);
        }
        tabs.push({
            title: 'Health Status',
            content: [
                deviceText,
                healthStatusBox,
                poolText,
                poolStatusBox,
                driveText,
                driveStatusBox,
                alertsText,
                hsTable.generateBox()
            ],
        });

        this.page = new Page(title, tabs);
        return this.page;
    }
}


export class UnityHealthstatusPage extends StorHealthstatusPage {

    async getPage() {
        let title = 'Health Status';
        let tabs: Tab[] = [];

        const deviceText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Device"
        };
        const hs = new HealthStatus().setAcl(this.request);
        let healthStatusBox = await hs.getGlobalStatusHsBox('all', await hs.getGlobalStatus(undefined, undefined, undefined, [this.itemId])); // health status table with device status

        const driveText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Drive"
        };
        let driveStatusBox = await (new HealthStatus()).getDeviceSubsystems(this.itemId, ['drive']);

        const ethportText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "ETH port"
        };
        let ethportStatusBox = await (new HealthStatus()).getDeviceSubsystems(this.itemId, ['ethport']);

        const fcportText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "FC port"
        };
        let fcportStatusBox = await (new HealthStatus()).getDeviceSubsystems(this.itemId, ['fcport']);

        const isciportText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "ISCI port"
        };
        let isciportStatusBox = await (new HealthStatus()).getDeviceSubsystems(this.itemId, ['isciport']);

        const filesystemText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Filesystem"
        };

        let filesystemStatusBox = await (new HealthStatus()).getDeviceSubsystems(this.itemId, ['fs']);

        const hostText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Host"
        };
        let hostStatusBox = await (new HealthStatus()).getDeviceSubsystems(this.itemId, ['host']);

        const nasText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "NAS"
        };
        let nasStatusBox = await (new HealthStatus()).getDeviceSubsystems(this.itemId, ['nas']);

        const nodeText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Node"
        };
        let nodeStatusBox = await (new HealthStatus()).getDeviceSubsystems(this.itemId, ['node']);

        const poolText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Pool"
        };
        let poolStatusBox = await (new HealthStatus()).getDeviceSubsystems(this.itemId, ['pool']);

        const volumeText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Volume"
        };
        let volumeStatusBox = await (new HealthStatus()).getDeviceSubsystems(this.itemId, ['volume']);






        const itemProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'events' } });

        const alertsText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Events"
        };

        // custom table
        let hsTable = new Table()
            .addHeader({ value: 'ID' })
            .addHeader({ value: 'Date' })
            .addHeader({ value: 'Message' })
            .addHeader({ value: 'Severity' })
            .addHeader({ value: 'Description' })
            .addHeader({ value: 'Acknowledged' });
        if (itemProperties) {
            for (const items of itemProperties) {
                //console.log(items);
                const data = (JSON.parse(items.property_value));
                for (const row of data) {
                    hsTable.addRow([
                        { order: 0, value: row.id },
                        { order: 1, value: new Date(row.time * 1000) },
                        { order: 2, value: row.message },
                        { order: 3, value: row.severity },
                        { order: 4, value: row.description },
                        { order: 5, value: row.acknowledged }

                    ]);
                }
            }
        }
        else {
            hsTable.addRow([
                { order: 0, value: '' },
                { order: 1, value: '' },
                { order: 2, value: '' },
                { order: 3, value: '' },
                { order: 4, value: '' },
                { order: 5, value: '' }
            ]);
        }
        tabs.push({
            title: 'Health Status',
            content: [
                deviceText,
                healthStatusBox,
                nodeText,
                nodeStatusBox,
                poolText,
                poolStatusBox,
                volumeText,
                volumeStatusBox,
                driveText,
                driveStatusBox,
                fcportText,
                fcportStatusBox,
                ethportText,
                ethportStatusBox,
                isciportText,
                isciportStatusBox,
                hostText,
                hostStatusBox,
                nasText,
                nasStatusBox,
                filesystemText,
                filesystemStatusBox,
                alertsText,
                hsTable.generateBox()
            ],
        });

        this.page = new Page(title, tabs);
        return this.page;
    }
}

export class Ds8kHealthstatusPage extends StorHealthstatusPage {

    async getPage() {
        let title = 'Health Status';
        let tabs: Tab[] = [];

        const hs = new HealthStatus().setAcl(this.request);
        let healthStatusBox = await hs.getGlobalStatusHsBox('all', await hs.getGlobalStatus(undefined, undefined, undefined, [this.itemId])); // health status table with device status
        const itemProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'components' } });
        const alertsText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Components"
        };

        // custom table
        let hsTable = new Table()
            .addHeader({ value: 'Id' })
            .addHeader({ value: 'Name' })
            .addHeader({ value: 'Component' })
            .addHeader({ value: 'State/Accstate (Level)' })
            .addHeader({ value: 'Description (State/Accstate)' })
            .addHeader({ value: 'Datastate (Level)' })
            .addHeader({ value: 'Description (Datastate)' });
        if (itemProperties) {
            for (const items of itemProperties) {
                //console.log(items);
                const data = (JSON.parse(items.property_value));
                for (const row of data) {
                    hsTable.addRow([
                        { order: 0, value: row.id },
                        { order: 1, value: row.name },
                        { order: 2, value: row.component },
                        { order: 3, value: row.level1 },
                        { order: 4, value: row.description1 },
                        { order: 5, value: row.level2 },
                        { order: 6, value: row.description2 },
                    ]);
                }
            }
        }
        else {
            hsTable.addRow([
                { order: 0, value: '' },
                { order: 1, value: '' },
                { order: 2, value: '' },
                { order: 3, value: '' },
                { order: 4, value: '' },
                { order: 5, value: '' },
                { order: 6, value: '' }
            ]);
        }
        tabs.push({
            title: 'Health Status',
            content: [
                healthStatusBox,
                alertsText,
                hsTable.generateBox()
            ],
        });

        this.page = new Page(title, tabs);
        return this.page;
    }
}

export class EternusHealthstatusPage extends StorHealthstatusPage {

    async getPage() {
        let title = 'Health Status';
        let tabs: Tab[] = [];

        const hs = new HealthStatus().setAcl(this.request);
        let healthStatusBox = await hs.getGlobalStatusHsBox('all', await hs.getGlobalStatus(undefined, undefined, undefined, [this.itemId])); // health status table with device status
        const itemProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'components' } });
        const alertsText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Components"
        };

        // custom table
        let hsTable = new Table()
            .addHeader({ value: 'Id' })
            .addHeader({ value: 'Component' })
            .addHeader({ value: 'Status' })
            .addHeader({ value: 'Error code' });
        if (itemProperties) {
            for (const items of itemProperties) {
                //console.log(items);
                const data = (JSON.parse(items.property_value));
                for (const row of data) {
                    hsTable.addRow([
                        { order: 0, value: row.id },
                        { order: 1, value: row.component },
                        { order: 2, value: row.status },
                        { order: 3, value: row.error_code },
                    ]);
                }
            }
        }
        else {
            hsTable.addRow([
                { order: 0, value: '' },
                { order: 1, value: '' },
                { order: 2, value: '' },
                { order: 3, value: '' },
                { order: 4, value: '' },
                { order: 5, value: '' },
                { order: 6, value: '' }
            ]);
        }
        tabs.push({
            title: 'Health Status',
            content: [
                healthStatusBox,
                alertsText,
                hsTable.generateBox()
            ],
        });

        this.page = new Page(title, tabs);
        return this.page;
    }
}
export class PurebladeHealthstatusPage extends StorHealthstatusPage {

    async getPage() {
        let title = 'Health Status';
        let tabs: Tab[] = [];

        const hs = new HealthStatus().setAcl(this.request);
        let healthStatusBox = await hs.getGlobalStatusHsBox('all', await hs.getGlobalStatus(undefined, undefined, undefined, [this.itemId])); // health status table with device status
        const itemProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'health_status_data' } });

        const hardwareText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Hardware"
        };
        const alertsText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Alerts"
        };

        // hardware header
        let hardwareTable = new Table()
            .addHeader({ value: 'Name' })
            .addHeader({ value: 'Status' })
            .addHeader({ value: 'Serial' })
            .addHeader({ value: 'Model' })
            .addHeader({ value: 'Identify' })
            .addHeader({ value: 'Details' })
            .addHeader({ value: 'Slot' })
            .addHeader({ value: 'Speed' })
            .addHeader({ value: 'Temperature' });
        // alerts header
        let alertsTable = new Table()
            .addHeader({ value: 'Time' })
            .addHeader({ value: 'Severity' })
            .addHeader({ value: 'Name' })
            .addHeader({ value: 'State' })
            .addHeader({ value: 'Summary' })
            .addHeader({ value: 'Component' })
            .addHeader({ value: 'Action' })
            .addHeader({ value: 'Description' })
            .addHeader({ value: 'Knowledge' });
        if (itemProperties) {
            for (const items of itemProperties) {
                const data = (JSON.parse(items.property_value));

                if (data.hardware) {
                    for (const row of data.hardware) {
                        hardwareTable.addRow([
                            { order: 0, value: row.name },
                            { order: 1, value: row.status },
                            { order: 2, value: row.serial },
                            { order: 3, value: row.model },
                            { order: 4, value: row.identify_enabled === true ? 'TRUE' : row.identify_enabled === false ? 'FALSE' : '' },
                            { order: 5, value: row.details },
                            { order: 6, value: row.slot },
                            { order: 7, value: row.speed },
                            { order: 8, value: row.temperature },
                        ]);
                    }
                }
                else {
                    hardwareTable.addRow([
                        { order: 0, value: '' },
                        { order: 1, value: '' },
                        { order: 2, value: '' },
                        { order: 3, value: '' },
                        { order: 4, value: '' },
                        { order: 5, value: '' },
                        { order: 6, value: '' },
                        { order: 7, value: '' },
                        { order: 8, value: '' },
                    ]);
                }
                if (data.alerts) {
                    for (const row of data.alerts) {
                        alertsTable.addRow([
                            { order: 0, value: new Date(row.time) },
                            { order: 1, value: row.severity },
                            { order: 2, value: row.name },
                            { order: 3, value: row.state },
                            { order: 4, value: row.summary },
                            { order: 5, value: row.component_name },
                            { order: 6, value: row.action },
                            { order: 7, value: row.description },
                            { order: 8, value: 'link', url: row.knowledge },
                        ]);
                    }
                }
                else {
                    alertsTable.addRow([
                        { order: 0, value: '' },
                        { order: 1, value: '' },
                        { order: 2, value: '' },
                        { order: 3, value: '' },
                        { order: 4, value: '' },
                        { order: 5, value: '' },
                        { order: 6, value: '' },
                        { order: 7, value: '' },
                        { order: 8, value: '' },
                    ]);
                }
            }
        }

        tabs.push({
            title: 'Health Status',
            content: [
                healthStatusBox,
                hardwareText,
                hardwareTable.generateBox(),
                alertsText,
                alertsTable.generateBox()
            ],
        });

        this.page = new Page(title, tabs);
        return this.page;
    }
}

export class PurebladeCapacityPage extends StorCapacityPage {
    title: string = 'Capacity';

    async getPage() {
        // Get base page
        let page = await super.getPage();

        // Get bucket capacity
        const buckets = await this.objectItemsRepository.find({
            where: {
                hw_type: HwTypeKey.PUREBLADE,
                subsystem: 'bucket',
                parents: {
                    parent: this.itemId
                },
            },
            relations: {
                parents: true
            }
        });

        const bucketIds = buckets.map(bucket => bucket.item_id);

        // Add tab for buckets - per-item predictions only, no summed total/prediction:
        // a bucket without its own quota falls back to the whole array's free capacity,
        // so summing across buckets would double-count/misrepresent the array's real capacity.
        const bucketTab = {
            title: 'Bucket',
            content: await new CapacityTableBuilder(`pureblade-bucket`, "bucket", this.request)
                .setItemLabel("Bucket")
                .addItems(bucketIds)
                .addDefaultMetrics()
                .addPrediction()
                .addUsed()
                .addUrl()
                .generateContentWithPredictions(),
        };

        // add tab to existing page
        page.tabs.push(bucketTab);

        return page;
    }
}

export class GpfsHealthstatusPage extends StorHealthstatusPage {
    async getPage() {
        let title = 'Health Status';
        let tabs: Tab[] = [];

        const deviceText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Device"
        };
        let healthStatusBox = await (new HealthStatus()).getStatusByIds([this.itemId], 'Device'); // health status table with device status

        const nodeText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Node"
        };
        let nodeStatusBox = await (new HealthStatus()).getDeviceSubsystems(this.itemId, ['node']);

        const driveText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Drive"
        };
        let driveStatusBox = await (new HealthStatus()).getDeviceSubsystems(this.itemId, ['drive']);


        const alertsText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Events"
        };

        const itemsPropertiesRepository = getDataSource().getRepository(ItemProperty);
        const confDefinitions = MetricsWrapper.getConfiguration(ClassKey.STORAGE, 'gpfs', 'node');

        let nodes = await this.objectItemsRepository.find({
            relations: {
                parents: { _parent: true }
            },
            where: {
                hw_type: 'gpfs',
                subsystem: 'node',
                parents: {
                    _parent: {
                        item_id: this.itemId
                    }
                }
            }
        });
        let nodeIds = nodes?.map(item => item.item_id) || [];
        let tableDefinitions = ['id', 'datetime', 'level', 'entity', 'msg'];

        let table = new Table();
        let jsonBodyArray = await itemsPropertiesRepository.find({ where: { item_id: In(nodeIds), property_name: In(['events']) } });
        let header;
        let rows = [];

        for (let jsonBody of jsonBodyArray) {
            let tableBody = await getTableInfoFromJSON(JSON.parse(jsonBody.property_value), tableDefinitions, confDefinitions);
            header = tableBody.header;
            rows.push(...tableBody.rows);
        }

        table.fillTableAtOnce(header, rows);

        tabs.push({
            title: 'Health Status',
            content: [
                deviceText,
                healthStatusBox,
                nodeText,
                nodeStatusBox,
                driveText,
                driveStatusBox,
                alertsText,
                table.generateBox()
            ],
        });

        this.page = new Page(title, tabs);
        return this.page;
    }
}

export class QumuloHealthstatusPage extends StorHealthstatusPage {
    async getPage() {
        let title = 'Health Status';
        let tabs: Tab[] = [];

        const deviceText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Device"
        };
        const hs = new HealthStatus().setAcl(this.request);
        let healthStatusBox = await hs.getGlobalStatusHsBox('all', await hs.getGlobalStatus(undefined, undefined, undefined, [this.itemId])); // health status table with device status

        const nodeText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Node"
        };
        let nodeStatusBox = await (new HealthStatus()).getDeviceSubsystems(this.itemId, ['node']);


        const portText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Port"
        };
        let portStatusBox = await (new HealthStatus()).getDeviceSubsystems(this.itemId, ['port']);

        const driveText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Drive"
        };
        let driveStatusBox = await (new HealthStatus()).getDeviceSubsystems(this.itemId, ['drive']);


        tabs.push({
            title: 'Health Status',
            content: [
                deviceText,
                healthStatusBox,
                nodeText,
                nodeStatusBox,
                portText,
                portStatusBox,
            ],
        });
        tabs.push({
            title: 'Drive',
            content: [
                driveText,
                driveStatusBox,
            ],
        });

        this.page = new Page(title, tabs);
        return this.page;
    }
}

export class QumuloCapacityPage extends StorCapacityPage {
    title: string = 'Capacity';

    async getPage() {
        // Get base page
        let page = await super.getPage();

        // Get osd capacity
        const quota = await this.objectItemsRepository.find({
            where: {
                hw_type: HwTypeKey.QUMULO,
                subsystem: 'quota',
                parents: {
                    parent: this.itemId
                },
            },
            relations: {
                parents: true
            }
        });

        const quotaIds = quota.map(quota => quota.item_id);

        // Add tabs for OSD
        const qumuloQuotaTab = {
            title: 'Quota',
            content: [
                await new CapacityTableBuilder("qumulo-quota", "quota", this.request)
                    .setItemLabel("Quota")
                    .addItems(quotaIds)
                    .addMetric("quota", "Quota")
                    .addMetric("capacity_used", "Used")
                    .addMetric("capacity_free", "Free")
                    .addUsed({ used: "capacity_used", total: "quota" })
                    .addTotal()
                    .addUrl()
                    .generateBox(),
            ]
        };

        page.tabs.push(qumuloQuotaTab);

        return page;
    }
}

export class ScalityringHealthstatusPage extends StorHealthstatusPage {

    async getPage() {
        let title = 'Health Status';
        let tabs: Tab[] = [];

        const hs = new HealthStatus().setAcl(this.request);
        let healthStatusBox = await hs.getGlobalStatusHsBox('all', await hs.getGlobalStatus(undefined, undefined, undefined, [this.itemId])); // health status table with device status
        const itemProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'health_status_data' } });

        const ringsText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Rings"
        };

        const serverText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Servers"
        };
        const volumeText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "SOFS Volumes"
        };
        const diskText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Disks"
        };
        const alertsText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Alerts"
        };

        // hardware header
        let ringsTable = new Table()
            .addHeader({ value: 'Status', styleClass: TABLE_STYLE_CLASS.healthStatus })
            .addHeader({ value: 'Ring' })
            .addHeader({ value: 'Type' })
            .addHeader({ value: 'State' });
        // server header
        let serverTable = new Table()
            .addHeader({ value: 'Status', styleClass: TABLE_STYLE_CLASS.healthStatus })
            .addHeader({ value: 'Server' })
            .addHeader({ value: 'IP' })
            .addHeader({ value: 'State' });
        // volume header
        let volumeTable = new Table()
            .addHeader({ value: 'Status', styleClass: TABLE_STYLE_CLASS.healthStatus })
            .addHeader({ value: 'SOFS Volume' });

        let diskTable = new Table()
            .addHeader({ value: 'Status', styleClass: TABLE_STYLE_CLASS.healthStatus })
            .addHeader({ value: 'Disk' })
            .addHeader({ value: 'Server' })
            .addHeader({ value: 'State' });

        let alertsTable = new Table()
            .addHeader({ value: 'Severity', styleClass: TABLE_STYLE_CLASS.healthStatus })
            .addHeader({ value: 'Time' })
            .addHeader({ value: 'AlertName' })
            .addHeader({ value: 'Data IP' })
            .addHeader({ value: 'Domain' })
            .addHeader({ value: 'Component' });

        if (itemProperties) {
            for (const items of itemProperties) {
                const data = (JSON.parse(items.property_value));

                if (data.ring) {
                    for (const row of data.ring) {
                        const bgStatusValue: Status = Object.values(STATUS).includes(row.status as Status) ? (row.status as Status) : STATUS.UNDEFINED;
                        ringsTable.addRow([
                            { order: 0, value: row.status, bgStatus: bgStatusValue },
                            { order: 1, value: row.name, url: URL.generate(HwTypeKey.SCALITYRING, 'pool', row.hash_id) },
                            { order: 2, value: row.type },
                            { order: 3, value: row.state },
                        ]);
                    }
                }
                else {
                    ringsTable.addRow([
                        { order: 0, value: '' },
                        { order: 1, value: '' },
                        { order: 2, value: '' },
                        { order: 3, value: '' },
                    ]);
                }
                if (data.server) {
                    for (const row of data.server) {
                        const bgStatusValue: Status = Object.values(STATUS).includes(row.status as Status) ? (row.status as Status) : STATUS.UNDEFINED;
                        serverTable.addRow([
                            { order: 0, value: row.status, bgStatus: bgStatusValue },
                            { order: 1, value: row.name, url: URL.generate(HwTypeKey.SCALITYRING, 'server', row.hash_id) },
                            { order: 2, value: row.ip },
                            { order: 3, value: row.state },
                        ]);
                    }
                }
                else {
                    serverTable.addRow([
                        { order: 0, value: '' },
                        { order: 1, value: '' },
                        { order: 2, value: '' },
                        { order: 3, value: '' },
                    ]);
                }

                if (data.volume) {
                    for (const row of data.volume) {
                        const bgStatusValue: Status = Object.values(STATUS).includes(row.status as Status) ? (row.status as Status) : STATUS.UNDEFINED;
                        volumeTable.addRow([
                            { order: 0, value: row.status, bgStatus: bgStatusValue },
                            { order: 1, value: row.name, url: URL.generate(HwTypeKey.SCALITYRING, 'volume', row.hash_id) },
                        ]);
                    }
                }
                else {
                    volumeTable.addRow([
                        { order: 0, value: '' },
                        { order: 1, value: '' },
                    ]);
                }
                if (data.disk) {
                    for (const row of data.disk) {
                        const bgStatusValue: Status = Object.values(STATUS).includes(row.status as Status) ? (row.status as Status) : STATUS.UNDEFINED;
                        diskTable.addRow([
                            { order: 0, value: row.status, bgStatus: bgStatusValue },
                            { order: 1, value: row.name },
                            { order: 2, value: row.server_label, url: URL.generate(HwTypeKey.SCALITYRING, 'server', row.server_id) },
                            { order: 3, value: row.state },
                        ]);
                    }
                }
                else {
                    diskTable.addRow([
                        { order: 0, value: '' },
                        { order: 1, value: '' },
                        { order: 2, value: '' },
                        { order: 3, value: '' },
                    ]);
                }

                if (data.alerts) {
                    for (const row of data.alerts) {
                        const bgStatusValue: Status = Object.values(STATUS).includes(row.severity as Status) ? (row.severity as Status) : STATUS.UNDEFINED;
                        alertsTable.addRow([
                            { order: 0, value: row.severity, bgStatus: bgStatusValue },
                            { order: 1, value: new Date(row.time * 1000) },
                            { order: 2, value: row.alertname },
                            { order: 3, value: row.data_ip },
                            { order: 4, value: row.domain },
                            { order: 5, value: row.component },
                        ]);
                    }
                }
                else {
                    alertsTable.addRow([
                        { order: 0, value: '' },
                        { order: 1, value: '' },
                        { order: 2, value: '' },
                        { order: 3, value: '' },
                        { order: 4, value: '' },
                        { order: 5, value: '' },
                    ]);
                }
            }
        }

        tabs.push({
            title: 'Health Status',
            content: [
                healthStatusBox,
                ringsText,
                ringsTable.generateBox(),
                serverText,
                serverTable.generateBox(),
                volumeText,
                volumeTable.generateBox(),
                diskText,
                diskTable.generateBox(),
            ],
        });

        tabs.push({
            title: 'Alerts',
            content: [
                alertsText,
                alertsTable.generateBox()
            ],
        });

        this.page = new Page(title, tabs);
        return this.page;
    }
}

export class ScalityringCapacityPage extends StorCapacityPage {
    title: string = 'Capacity';

    async getPage() {

        let page = await (new StorCapacityPage(this.itemId, this.request)).getPage();
        const itemProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'conf' } });

        let driveTable = new Table()
            .addHeader({ value: 'Disk' })
            .addHeader({ value: 'Server' })
            .addHeader({ value: 'Total', unit: UNIT.bytes, number: true, decimal: 1, prefix: UNIT_PREFIX.gibi, multiplier: 1024 })
            .addHeader({ value: 'Used', unit: UNIT.bytes, number: true, decimal: 1, prefix: UNIT_PREFIX.gibi, multiplier: 1024 })
            .addHeader({ value: 'Free', unit: UNIT.bytes, number: true, decimal: 1, prefix: UNIT_PREFIX.gibi, multiplier: 1024 })
            .addHeader({ value: 'Stored', unit: UNIT.bytes, number: true, decimal: 1, prefix: UNIT_PREFIX.gibi, multiplier: 1024 });

        if (itemProperties) {
            for (const items of itemProperties) {
                const data = (JSON.parse(items.property_value));
                if (data.disk) {
                    for (const row of data.disk) {
                        driveTable.addRow([
                            { order: 0, value: row.label },
                            { order: 1, value: row.server_label, url: URL.generate(HwTypeKey.SCALITYRING, 'server', row.server_id) },
                            { order: 2, value: row.diskspace_total },
                            { order: 3, value: row.diskspace_used },
                            { order: 4, value: row.diskspace_available },
                            { order: 5, value: row.diskspace_stored },
                        ]);
                    }
                }
                else {
                    driveTable.addRow([
                        { order: 0, value: '' },
                        { order: 1, value: '' },
                        { order: 2, value: '' },
                        { order: 3, value: '' },
                        { order: 4, value: '' },
                        { order: 5, value: '' },
                    ]);
                }
            }
        }

        page.tabs.push({
            title: 'Disks',
            content: [
                driveTable.generateBox()
            ]
        });
        return page;
    }
}

export class HnasHealthstatusPage extends StorHealthstatusPage {

    async getPage() {
        let title = 'Health Status';
        let tabs: Tab[] = [];

        const hs = new HealthStatus().setAcl(this.request);
        let healthStatusBox = await hs.getGlobalStatusHsBox('all', await hs.getGlobalStatus(undefined, undefined, undefined, [this.itemId])); // health status table with device status
        const itemProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'events' } });
        //console.log(itemProperties);

        const alertsText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Events"
        };

        // custom table
        let hsTable = new Table()
            .addHeader({ value: 'ID Event' })
            .addHeader({ value: 'NodeId' })
            .addHeader({ value: 'Date' })
            .addHeader({ value: 'Severity' })
            .addHeader({ value: 'Category' })
            .addHeader({ value: 'Description' });
        if (itemProperties) {
            for (const items of itemProperties) {
                //console.log(items);
                const data = (JSON.parse(items.property_value));
                for (const row of data) {
                    hsTable.addRow([
                        { order: 0, value: row.event },
                        { order: 1, value: row.NodeId },
                        { order: 2, value: new Date(row.time * 1000) },
                        { order: 3, value: row.severity },
                        { order: 4, value: row.category },
                        { order: 5, value: row.description }

                    ]);
                }
            }
        }
        else {
            hsTable.addRow([
                { order: 0, value: '' },
                { order: 1, value: '' },
                { order: 2, value: '' },
                { order: 3, value: '' },
                { order: 4, value: '' },
                { order: 5, value: '' }
            ]);
        }
        tabs.push({
            title: 'Health Status',
            content: [
                healthStatusBox,
                alertsText,
                hsTable.generateBox()
            ],
        });

        this.page = new Page(title, tabs);
        return this.page;
    }
}

export class VplexHealthstatusPage extends StorHealthstatusPage {

    async getPage() {
        let title = 'Health Status';
        let tabs: Tab[] = [];

        let healthStatusBox = HealthStatus.getGlobalStatusTable('all', await (new HealthStatus().setAcl(this.request)).getGlobalStatus(undefined, undefined, undefined, [this.itemId])); // health status table with device status
        const itemProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'health_status' } });
        // custom table
        let hsTable = new Table()
            .addHeader({ value: 'Cluster Name' })
            .addHeader({ value: 'Health Status' })
            .addHeader({ value: 'Operational Status' });

        if (itemProperties?.length) {
            const data = JSON.parse(itemProperties[0].property_value);

            hsTable.addRow([
                { order: 0, value: data.cluster_name ?? '' },
                { order: 1, value: data.health_status ?? '' },
                { order: 2, value: data.operational_status ?? '' },
            ]);
        } else {
            hsTable.addRow([
                { order: 0, value: '' },
                { order: 1, value: '' },
                { order: 2, value: '' },
            ]);
        }
        tabs.push({
            title: 'Health Status',
            content: [
                healthStatusBox,
                hsTable.generateBox()
            ],
        });

        this.page = new Page(title, tabs);
        return this.page;
    }
}
export class MetronodeHealthstatusPage extends StorHealthstatusPage {

    async getPage() {
        let title = 'Health Status';
        let tabs: Tab[] = [];

        let healthStatusBox = HealthStatus.getGlobalStatusTable('all', await (new HealthStatus().setAcl(this.request)).getGlobalStatus(undefined, undefined, undefined, [this.itemId])); // health status table with device status
        let subsystemsHealthStatusBox = await (new HealthStatus()).getDeviceSubsystems(this.itemId); // health status table with device status
        const componentsText: TextBox = {
            type: BOX_TYPE.TextBox,
            text: "Components",
            styleClass: TEXT_STYLE_CLASS.h2
        };
        const itemProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'health_status' } });
        // custom table
        let hsTable = new Table()
            .addHeader({ value: 'Cluster Name' })
            .addHeader({ value: 'Health Status' })
            .addHeader({ value: 'Operational Status' });

        if (itemProperties?.length) {
            const data = JSON.parse(itemProperties[0].property_value);

            hsTable.addRow([
                { order: 0, value: data.cluster_name ?? '' },
                { order: 1, value: data.health_status ?? '' },
                { order: 2, value: data.operational_status ?? '' },
            ]);
        } else {
            hsTable.addRow([
                { order: 0, value: '' },
                { order: 1, value: '' },
                { order: 2, value: '' },
            ]);
        }
        tabs.push({
            title: 'Health Status',
            content: [
                healthStatusBox,
                hsTable.generateBox(),
                componentsText,
                subsystemsHealthStatusBox
            ],
        });

        this.page = new Page(title, tabs);
        return this.page;
    }
}

export class Ds8kCapacityPage extends StorCapacityPage {
    title: string = 'Capacity';

    async getPage() {
        const page = await super.getPage();

        const pools = await this.objectItemsRepository.find({
            where: {
                hw_type: HwTypeKey.DS8K,
                subsystem: 'pool',
                parents: { parent: this.itemId },
            },
            relations: { parents: true }
        });
        const filteredPools = await ACLCheck.filterObjectItemsWithRequest(this.request, pools);

        const poolCapacityTemplate = [
            {
                label: 'Physical',
                subheader: [
                    { label: 'Total', metric: 'capacity_total' },
                    { label: 'Used',  metric: 'capacity_used' },
                    { label: 'Free',  metric: 'capacity_free' },
                ]
            },
            {
                label: 'Phys. Used',
                metric: 'capacity_used_percent',
                metricType: { ...metricTypes.percent },
            },
            {
                label: 'Logical',
                subheader: [
                    { label: 'Total', metric: 'logical_capacity_total' },
                    { label: 'Used',  metric: 'logical_capacity_used' },
                    { label: 'Free',  metric: 'logical_capacity_free' },
                ]
            },
            {
                label: 'Log. Used',
                metric: 'logical_capacity_used_percent',
                metricType: { ...metricTypes.percent },
            },
        ];
        const volumeCapacityTemplate = [
            {
                label: 'Physical',
                metricType: { ...metricTypes.capacity_volume },
                subheader: [
                    { label: 'Total', metric: 'capacity_total' },
                    { label: 'Used',  metric: 'capacity_used' },
                    { label: 'Free',  metric: 'capacity_free' },
                ]
            },
            {
                label: 'Phys. Used',
                metric: 'capacity_used_percent',
                metricType: { ...metricTypes.percent },
            },
            {
                label: 'Logical',
                metricType: { ...metricTypes.capacity_volume },
                subheader: [
                    { label: 'Total', metric: 'logical_capacity_total' },
                    { label: 'Used',  metric: 'logical_capacity_used' },
                    { label: 'Free',  metric: 'logical_capacity_free' },
                ]
            },
            {
                label: 'Log. Used',
                metric: 'logical_capacity_used_percent',
                metricType: { ...metricTypes.percent },
            },
        ];

        page.tabs.push({
            title: 'Pool Detail',
            content: [
                await PerformanceTable.createPerformanceTableFromTemplate('Pool', [
                    ...poolCapacityTemplate,
                    { label: 'Provisioned',      metric: 'virtual_capacity_total' },
                    { label: 'Oversubscr.',      metric: 'capacity_oversubscr' },
                    { label: 'Oversubscr.',       metric: 'capacity_oversubscr_percent', metricType: { ...metricTypes.percent } },
                    { label: 'Compression Ratio', metric: 'compression_ratio',          metricType: { ...metricTypes.ratio } },
                ], filteredPools)
            ]
        });

        const volumeGroups = await this.objectItemsRepository.find({
            where: {
                hw_type: HwTypeKey.DS8K,
                subsystem: 'volume_group',
                parents: { parent: this.itemId },
            },
            relations: { parents: true }
        });
        const filteredVolumeGroups = await ACLCheck.filterObjectItemsWithRequest(this.request, volumeGroups);

        if (filteredVolumeGroups.length > 0) {
            page.tabs.push({
                title: 'Volume Group',
                content: [
                    await PerformanceTable.createPerformanceTableFromTemplate('Volume Group', poolCapacityTemplate, filteredVolumeGroups)
                ]
            });
        }

        const volumes = await this.objectItemsRepository.find({
            where: {
                hw_type: HwTypeKey.DS8K,
                subsystem: 'volume',
                parents: { parent: this.itemId },
            },
            relations: { parents: true }
        });
        const filteredVolumes = await ACLCheck.filterObjectItemsWithRequest(this.request, volumes);

        if (filteredVolumes.length > 0) {
            page.tabs.push({
                title: 'Volume',
                content: [
                    await PerformanceTable.createPerformanceTableFromTemplate('Volume', volumeCapacityTemplate, filteredVolumes)
                ]
            });
        }

        return page;
    }
}
