import { ClassKey } from '@const/class.constants';
import { HwTypeKey } from '@const/hwTypeKey.constants';
import { BOX_TYPE, GRAPH_INTERVAL, METRIC_AGGREGATE, TEXT_STYLE_CLASS } from "@const/pageResponse.constants";
import { MenuFolder, MenuLink, Newable } from "@dto/menuResponse.dto";
import { Box, ChartType, Metric, MetricAggregate, MultiGraphBox, Page, Tab, TextBox } from "@dto/pageResponse.dto";
import { Color } from "@const/color.constants";
import { MetricsWrapper } from "@xormon/service/metrics/MetricsWrapper";
import { AbstractFolder, AbstractPage } from "./AbstractMenu";
import { MPDefault, TabFactory } from "./TabFactory";
import { Table, getTableInfoFromJSON } from "./Table";
import { getDataSource } from "@xormon/config/dataSource";
import { CustomTable } from '@entity/customTable.entity';
import { HealthStatus } from './HealthStatus';
import { filterChildren } from '../utils';
import { ACLCheck } from "@xormon/service/acl/ACLCheck";
import { ConfigurationTable } from "@xormon/service/menu/menu/ConfigurationTable";
import { Overview } from "@xormon/service/menu/menu/Overview";
import { URL } from "@xormon/service/menu/menu/URL";
import { Summary } from './Summary';

const HWTYPE = HwTypeKey.NETBACKUP;


export class NetbackupFolder extends AbstractFolder {
    hwType: string = HWTYPE;
}

export class NetbackupPage extends AbstractPage {
    hwType: string = HWTYPE;
    rootFolder: Newable<AbstractFolder> = NetbackupRootFolder;
    withItemId: boolean = true;
}

export class NetbackupSubsystemFolder extends NetbackupFolder {
    subsystem: string;
    itemId: string;

    constructor(itemId?: string) {
        super();
        if (itemId !== null) {
            this.itemId = itemId;
        }
    }
}

export abstract class NetbackupSingleItemPage extends NetbackupPage {
    subsystem: string;
    withItemId: boolean = true;
}

export class NetbackupRootFolder extends NetbackupFolder {

    async _get() {
        let menuItems: MenuFolder[] = [];

        //menuItems.push(new MenuLink('Configuration', this.hwType + '/configuration', 'configuration'));
        menuItems.push(new MenuLink('Overview', this.hwType + '/overview', 'overview'));
        // menuItems.push(new MenuLink('Health status', this.hwType + '/healthstatus', 'healthstatus', this.itemId));
        menuItems.push(new MenuLink('Totals', this.hwType + '/totals', 'totals', this.itemId));
        let subsystem = 'device';
        let servers = await this.objectItemsRepository.findBy({
            hw_type: this.hwType, subsystem: subsystem,
        });

        servers.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
        for (let item of servers) {
            let path = this.hwType + '/' + subsystem + '?ids=' + item.item_id;
            menuItems.push(new MenuFolder(item.label, path, this.hwType, subsystem, item.item_id, NetbackupDeviceFolder));
        }

        this.children = menuItems;

        return menuItems;
    }

    async getChildren() {
        let menuItems = [];
        menuItems.push(...(await this._get()));

        return menuItems;
    }

    async getChildrenAcl() {
        return this._get();
    }
}

export class NetbackupDeviceFolder extends NetbackupSubsystemFolder {
    subsystem: string = 'device';

    async _get() {
        let menuItems = [];

        menuItems.push(new MenuLink('Summary', this.hwType + '/device-overviews?item_id=' + this.itemId, 'overviews', this.itemId));
        menuItems.push(new MenuLink('Configuration', this.hwType + '/device-configuration?item_id=' + this.itemId, 'configuration', this.itemId));
        menuItems.push(new MenuLink('Totals', this.hwType + '/device-totals?item_id=' + this.itemId, 'totals', this.itemId));
        menuItems.push(new MenuLink('Health status', this.hwType + '/device-healthstatus?item_id=' + this.itemId, 'healthstatus', this.itemId));
        menuItems.push(new MenuLink('Mapping', this.hwType + '/device-mapping?item_id=' + this.itemId, 'mapping', this.itemId));

        let subsystems = [{
            subsystem: 'Node', folder: NetbackupNodeFolder
        }, {
            subsystem: 'Pool', folder: NetbackupPoolFolder
        }, {
            subsystem: 'Volume', folder: NetbackupVolumeFolder
        }, {
            subsystem: 'Host', folder: NetbackupHostFolder
        }, {
            subsystem: 'MediaServer', folder: NetbackupMediaserverFolder
        }, {
            subsystem: 'STU', folder: NetbackupStuFolder
        }, {
            subsystem: 'Policy', folder: NetbackupPolicyFolder
        }, {
            subsystem: 'Tapepool', folder: NetbackupTapepoolFolder
        }, {
            subsystem: 'Tape', folder: NetbackupTapeFolder
        }, {
            subsystem: 'Tapelibrary', folder: NetbackupTapelibraryFolder
        }, {
            subsystem: 'Tapedrive', folder: NetbackupTapedriveFolder
        },
        {
            subsystem: 'Job', folder: NetbackupJobFolder
        },
        ];

        for (let subsystemDefinition of subsystems) {
            let path = this.hwType + `/${subsystemDefinition.subsystem.toLowerCase()}${(this.itemId !== null ? '?ids=' + `${this.itemId}` : '')}`;
            menuItems.push(new MenuFolder(subsystemDefinition.subsystem, path, this.hwType, subsystemDefinition.subsystem.toLowerCase(), `${this.itemId}`, subsystemDefinition.folder));
        }
        this.children = menuItems;

        return menuItems;
    }

    async getChildren() {
        let menuItems = [];
        menuItems.push(...(await this._get()));

        return menuItems;
    }

    async getChildrenAcl() {
        return this._get();
    }
}


export class NetbackupItemsFolder extends NetbackupSubsystemFolder {
    subsystem: string;
    itemId: string;

    constructor(itemId: string) {
        super(itemId);
        if (Array.isArray(itemId)) {
            this.itemId = itemId[0];
        }
    }

    // pages: items
    async _get() {
        let menuItems = [];
        let items = await this.objectItemsRepository.find({
            where: {
                hw_type: this.hwType, subsystem: this.subsystem, parents: {
                    parent: this.itemId
                }
            }, relations: {
                parents: {
                    _parent: true
                }
            }
        });
        for (const item of items) {
            menuItems.push(new MenuLink(item.label, this.hwType + `/${item.subsystem}-item?item_id=${item.item_id}`, `${item.subsystem}`, item.item_id));
        }

        this.children = menuItems;
        return menuItems;
    }

    async getChildren() {
        let menuItems = [];
        menuItems.push(...(await this._get()));

        return menuItems;
    }
}


export class NetbackupMetrics {
    static Metric = class extends Metric {
        constructor(subsystem: string, metric: string) {
            super();
            this.metric = metric;

            const definition = MetricsWrapper.getMetric(ClassKey.BACKUP, HWTYPE, subsystem, metric);
            if (definition) {
                Object.assign(this, definition);
            }
        }

        getGraph(type: ChartType, stacked?: boolean, order?: number, color?: string) {
            this.type = type;
            this.stacked = stacked ? stacked : false;
            this.order = order ? order : 0;
            this.color = color ? color : undefined;
            return this;
        }

        getAggrGraph(type: ChartType, stacked?: boolean, order?: number, aggregate?: MetricAggregate) {
            this.type = type;
            this.stacked = stacked ? stacked : false;
            this.order = order ? order : 0;
            this.aggregate = aggregate ? aggregate : METRIC_AGGREGATE.items;
            return this;
        }
    };
}

// CONFIGURATION
export class NetbackupDeviceconfigurationPage extends NetbackupPage {
    title: string = 'Configuration';

    async getPage() {
        let title = 'Configuration';
        let tabs: Tab[] = [];

        // DEVICE
        const deviceText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Device"
        };

        let device = await this.objectItemsRepository.findBy({ hw_type: 'netbackup', subsystem: 'device', item_id: this.itemId });
        // ACL filter
        device = await ACLCheck.filterObjectItemsWithRequest(this.request, device);
        let deviceTable = new ConfigurationTable(device.map(device => device.item_id), ["name"]);
        deviceTable.setItemLabel("Device");
        deviceTable.setAcl(this.request);

        // NODE
        const nodeText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Node"
        };
        let node = await this.objectItemsRepository.findBy({
            hw_type: 'netbackup',
            subsystem: 'node',
            parents: {
                parent: this.itemId
            }
        });
        // ACL filter
        node = await ACLCheck.filterObjectItemsWithRequest(this.request, node);
        let nodeTable = new ConfigurationTable(node.map(node => node.item_id), ["version", "ip_address"]);
        nodeTable.setItemLabel("Node");
        nodeTable.setAcl(this.request);

        // HOST (storage server with MSDP attributes)
        const hostText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Host (Storage Server)"
        }
        let host = await this.objectItemsRepository.findBy({
            hw_type: 'netbackup',
            subsystem: 'host',
            parents: { parent: this.itemId }
        });
        host = await ACLCheck.filterObjectItemsWithRequest(this.request, host);
        let hostTable = new ConfigurationTable(host.map(h => h.item_id), [
            "status", "version", "s_type", "storage_category",
            "capacity_total", "capacity_used", "capacity_free",
            "encryption_enabled", "is_worm_supported", "is_air_supported", "is_accelerator",
            "msdp_dedup_ratio", "msdp_catalog_size", "msdp_catalog_files",
        ]);
        hostTable.setItemLabel("Host");
        hostTable.setAcl(this.request);

        // POOL
        const poolText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Pool"
        };
        let pool = await this.objectItemsRepository.findBy({
            hw_type: 'netbackup',
            subsystem: 'pool',
            parents: {
                parent: this.itemId
            }
        });
        // ACL filter
        pool = await ACLCheck.filterObjectItemsWithRequest(this.request, pool);
        let poolTable = new ConfigurationTable(pool.map(pool => pool.item_id), [
            "status", "s_type", "storage_category",
            "capacity_used", "capacity_free", "capacity_total",
            "high_water_mark", "low_water_mark", "max_io_streams",
            "worm_capable", "read_only", "media_servers_count",
        ]);
        poolTable.setItemLabel("Pool");
        poolTable.setAcl(this.request);

        // VOLUME
        const volumeText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Volume"
        };
        let volume = await this.objectItemsRepository.findBy({
            hw_type: 'netbackup',
            subsystem: 'volume',
            parents: {
                parent: this.itemId
            }
        });
        // ACL filter
        volume = await ACLCheck.filterObjectItemsWithRequest(this.request, volume);
        let volumeTable = new ConfigurationTable(volume.map(volume => volume.item_id), ["status", "capacity_used", "capacity_free", "capacity_total"]);
        volumeTable.setItemLabel("Volume");
        volumeTable.setAcl(this.request);

        // STU (Storage Unit)
        const stuText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "STU (Storage Unit)"
        }
        let stu = await this.objectItemsRepository.findBy({
            hw_type: 'netbackup',
            subsystem: 'stu',
            parents: { parent: this.itemId }
        });
        stu = await ACLCheck.filterObjectItemsWithRequest(this.request, stu);
        let stuTable = new ConfigurationTable(stu.map(s => s.item_id), [
            "status", "storage_type", "storage_sub_type", "storage_category",
            "capacity_total", "capacity_used", "capacity_free",
            "max_concurrent_drives", "max_fragment_size_mb", "multiplexing",
            "accelerator", "snapshot", "worm_capable", "is_cloud",
            "robot_type", "robot_number", "density",
        ]);
        stuTable.setItemLabel("STU");
        stuTable.setAcl(this.request);

        // MEDIA SERVER
        const mediaserverText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Media Server"
        }
        let mediaserver = await this.objectItemsRepository.findBy({
            hw_type: 'netbackup',
            subsystem: 'mediaserver',
            parents: { parent: this.itemId }
        });
        mediaserver = await ACLCheck.filterObjectItemsWithRequest(this.request, mediaserver);
        let mediaserverTable = new ConfigurationTable(mediaserver.map(m => m.item_id), [
            "status", "status_raw",
            "version", "machine_type", "emm_server", "dte_mode", "storage_categories",
            "os", "os_version", "os_release",
            "uuid",
        ]);
        mediaserverTable.setItemLabel("Media Server");
        mediaserverTable.setAcl(this.request);

        // POLICY (and SLPs — both live under subsystem=policy, kind tells them apart)
        const policyText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Policy / SLP"
        }
        let policy = await this.objectItemsRepository.findBy({
            hw_type: 'netbackup',
            subsystem: 'policy',
            parents: { parent: this.itemId }
        });
        policy = await ACLCheck.filterObjectItemsWithRequest(this.request, policy);
        // Match the per-policy Configuration tab ordering (identity → state →
        // destination → features → scope → limits). "name" is dropped since
        // it's already the row label.
        let policyTable = new ConfigurationTable(policy.map(p => p.item_id), [
            // Identity
            "kind", "policy_type", "slp_type",
            // Operational state
            "active", "state", "priority",
            // Destination
            "storage", "volume_pool", "media_owner",
            // Classification & features
            "data_classification", "encryption", "compression",
            "accelerator", "snapshot", "block_incremental", "granular_recovery",
            // Scope
            "clients_count", "schedules_count",
            "includes_count", "excludes_count", "operations_count",
            // Limits & metadata
            "job_limit", "keyword", "effective_date", "version",
        ]);
        policyTable.setItemLabel("Policy");
        policyTable.setAcl(this.request);


        tabs.push({
            title: 'Device & Node', content: [
                deviceText,
                await deviceTable.generate(),
                nodeText,
                await nodeTable.generate(),
            ],
        });
        tabs.push({
            title: 'Media Server', content: [
                mediaserverText,
                await mediaserverTable.generate(),
            ],
        });
        tabs.push({
            title: 'Host', content: [
                hostText,
                await hostTable.generate(),
            ],
        });
        tabs.push({
            title: 'STU', content: [
                stuText,
                await stuTable.generate(),
            ],
        });
        tabs.push({
            title: 'Pool', content: [
                poolText,
                await poolTable.generate(),
            ],
        });
        tabs.push({
            title: 'Volume', content: [
                volumeText,
                await volumeTable.generate(),
            ],
        });
        tabs.push({
            title: 'Policy', content: [
                policyText,
                await policyTable.generate(),
            ],
        });


        this.page = new Page(title, tabs);
        return this.page;
    }
}


// DEVICE - TOTALS
export class NetbackupDevicetotalsPage extends NetbackupSingleItemPage {
    subsystem: string = 'device';

    async getPage() {
        const tabFactory = new TabFactory(ClassKey.BACKUP, HwTypeKey.NETBACKUP, this.subsystem, [this.itemId]);
        tabFactory.addTab("Total", [
            { metric: "read", default: MPDefault.READ_LINE },
            { metric: "write", default: MPDefault.WRITE_LINE }
        ]);
        tabFactory.addTab("Sum", { metric: "data_rate", default: MPDefault.LINE }, { label: 'Sum', setAggregated: true });
        tabFactory.addTab("Read", { metric: "read", default: MPDefault.READ_LINE }, { label: 'Read', setAggregated: true });
        tabFactory.addTab("Write", { metric: "write", default: MPDefault.WRITE_LINE }, { label: 'Write', setAggregated: true });
        tabFactory.addTab("Job Success", { metric: "jobs_success", default: MPDefault.LINE }, { label: 'Jobs Success', setAggregated: true });
        tabFactory.addTab("Job Fail", { metric: "jobs_fail", default: MPDefault.LINE }, { label: 'Jobs Fail', setAggregated: true });
        tabFactory.addTab("Capacity Free", { metric: "capacity_free", color: Color.metric.free, default: MPDefault.AREA_STACKED }, { label: "Capacity Free", setAggregated: true });
        tabFactory.addTab("Capacity Used", { metric: "capacity_used", color: Color.metric.used, default: MPDefault.AREA_STACKED }, { label: "Capacity Used", setAggregated: true });
        tabFactory.addTab("Capacity Total", { metric: "capacity_total", color: Color.metric.total, default: MPDefault.AREA_STACKED }, { label: "Capacity Total", setAggregated: true });
        this.page = new Page("Totals", tabFactory.getTabs());
        return this.page;
    }
}

export class NetbackupDeviceoverviewsPage extends NetbackupSingleItemPage {
    subsystem: string = 'device';

    async getPage() {
        let title = "this.title";
        let tabs: Tab[] = [];

        const summary = await (new Summary(this.itemId, this.request)).gen();
        if (summary) {
            tabs.push(summary);
        }

        this.page = new Page(title, tabs);

        return this.page;
    }
}

//OVERVIEW
export class NetbackupOverviewPage extends NetbackupPage {
    title: string = 'Overview';

    async getPage() {
        let title = 'Overview';
        let tabs: Tab[] = [];

        const overview = new Overview('netbackup');
        let device = await this.objectItemsRepository.findBy({ hw_type: HwTypeKey.NETBACKUP, subsystem: 'device' });

        // ACL filter
        device = await ACLCheck.filterObjectItemsWithRequest(this.request, device);

        overview.addCategory('Device', device.map(item => {
            return {
                label: item.label,
                item_id: item.item_id
            };
        }));

        tabs.push({
            title: 'Device',
            content: [
                overview.form()
            ],
        });

        this.page = new Page(title, tabs);
        return this.page;
    }
}

// export class NetbackupHealthstatusPage extends NetbackupPage {
export class NetbackupHealthstatusPage extends NetbackupPage {
    title: string = 'Health Status';

    async getPage() {
        let title = 'Health Status';
        let tabs = [];
        // hs per device
        //let healthStatusHost = await new HealthStatus().setAcl(this.request).useLinkToItem(true).getStatusByParameters("host", "backup", "Host", "netbackup", "true", this.itemId);
        const HostText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Host"
        };
        let healthStatusHost = await new HealthStatus().setAcl(this.request).useClickableAlias(false).useLinkToItem(true).useDeviceAliasColumn(true).getStatusByParameters("host", "backup", "Host", "netbackup", "device");

        const MediaServerText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Media Server"
        };
        let healthStatusMediaServer = await new HealthStatus().setAcl(this.request).useClickableAlias(false).useLinkToItem(true).getStatusByParameters("mediaserver", "backup", "Media Server", "netbackup");

        const PoolText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Pool"
        };
        let healthStatusPool = await new HealthStatus().setAcl(this.request).useClickableAlias(false).useLinkToItem(true).getStatusByParameters("pool", "backup", "Pool", "netbackup");

        const StuText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Stu"
        };
        let healthStatusStu = await new HealthStatus().setAcl(this.request).useClickableAlias(false).useLinkToItem(true).getStatusByParameters("stu", "backup", "Stu", "netbackup");

        const VolumeText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Volume"
        };
        let healthStatusMediaVolume = await new HealthStatus().setAcl(this.request).useClickableAlias(false).useLinkToItem(true).getStatusByParameters("volume", "backup", "Volume", "netbackup");

        tabs.push({
            title: 'Health Status',
            content: [
                HostText,
                healthStatusHost,
                MediaServerText,
                healthStatusMediaServer,
                PoolText,
                healthStatusPool,
                StuText,
                healthStatusStu,
                VolumeText,
                healthStatusMediaVolume
            ],
        });

        this.page = new Page(title, tabs);
        return this.page;
    }
}

// DEVICE - TOTALS
export class NetbackupTotalsPage extends NetbackupSingleItemPage {
    subsystem: string = 'device';

    async getPage() {
        let items = await this.objectItemsRepository.find({
            where: {
                hw_type: this.hwType,
                subsystem: this.subsystem
            }, relations: {
                parents: {
                    _parent: true
                }
            }
        });


        const tabFactory = new TabFactory(ClassKey.BACKUP, HwTypeKey.NETBACKUP, this.subsystem, items.map(item => item.item_id));

        // tabFactory.addTab("Total", [
        //     {metric: "read", default: MPDefault.READ_LINE},
        //     {metric: "write", default: MPDefault.WRITE_LINE}
        // ]);
        tabFactory.addTab("Sum", { metric: "data_rate", default: MPDefault.LINE_STACKED }, { label: 'Sum', setAggregated: true });
        tabFactory.addTab("Read", { metric: "read", default: MPDefault.LINE_STACKED }, { label: 'Read', setAggregated: true });
        tabFactory.addTab("Write", { metric: "write", default: MPDefault.LINE_STACKED }, { label: 'Write', setAggregated: true });
        tabFactory.addTab("Job Success", { metric: "jobs_success", default: MPDefault.LINE_STACKED }, { label: 'Jobs Success', setAggregated: true });
        tabFactory.addTab("Job Fail", { metric: "jobs_fail", default: MPDefault.LINE_STACKED }, { label: 'Jobs Fail', setAggregated: true });
        tabFactory.addTab("Capacity Free", { metric: "capacity_free", color: Color.metric.free, default: MPDefault.AREA_STACKED }, { label: "Capacity Free", setAggregated: true });
        tabFactory.addTab("Capacity Used", { metric: "capacity_used", color: Color.metric.used, default: MPDefault.AREA_STACKED }, { label: "Capacity Used", setAggregated: true });
        tabFactory.addTab("Capacity Total", { metric: "capacity_total", color: Color.metric.total, default: MPDefault.AREA_STACKED }, { label: "Capacity Total", setAggregated: true });
        this.page = new Page("Totals", tabFactory.getTabs());
        return this.page;
    }
}


// export class NetbackupHealthstatusPage extends NetbackupPage {
export class NetbackupDevicehealthstatusPage extends NetbackupPage {
    title: string = 'Health Status';

    async getPage() {
        let title = 'Health Status';
        let tabs = [];
        // hs per device
        //let healthStatusHost = await new HealthStatus().setAcl(this.request).useLinkToItem(true).getStatusByParameters("host", "backup", "Host", "netbackup", "true", this.itemId);
        const HostText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Host"
        };
        let healthStatusHost = await new HealthStatus().setAcl(this.request).useClickableAlias(false).useLinkToItem(true).getStatusByParametersParent("host", "backup", "Host", "netbackup", this.itemId);

        const MediaServerText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Media Server"
        };
        let healthStatusMediaServer = await new HealthStatus().setAcl(this.request).useClickableAlias(false).useLinkToItem(true).getStatusByParametersParent("mediaserver", "backup", "Media Server", "netbackup", this.itemId);

        const PoolText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Pool"
        };
        let healthStatusPool = await new HealthStatus().setAcl(this.request).useClickableAlias(false).useLinkToItem(true).getStatusByParametersParent("pool", "backup", "Pool", "netbackup", this.itemId);

        const StuText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Stu"
        };
        let healthStatusStu = await new HealthStatus().setAcl(this.request).useClickableAlias(false).useLinkToItem(true).getStatusByParametersParent("stu", "backup", "Stu", "netbackup", this.itemId);

        const VolumeText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Volume"
        };
        let healthStatusMediaVolume = await new HealthStatus().setAcl(this.request).useClickableAlias(false).useLinkToItem(true).getStatusByParametersParent("volume", "backup", "Volume", "netbackup", this.itemId);

        //Events
        const eventsText: TextBox = {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h2,
            text: "Events"
        };


        const items = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'events' } });

        let eventsTable = new Table()
            .addHeader({ value: 'Severity' })
            .addHeader({ value: 'Time' })
            .addHeader({ value: 'Description', trimLength: 200 })
            .addHeader({ value: 'ID' });

        for (const item of items) {
            const data = (JSON.parse(item.property_value));
            console.log(data);
            if (data) {
                for (const row of data) {
                    eventsTable.addRow([
                        { order: 0, value: row.level },
                        { order: 1, value: new Date(row.time * 1000) },
                        { order: 2, value: row.message },
                        { order: 3, value: row.id },
                    ]);
                }
            } else {
                eventsTable.addRow([
                    { order: 0, value: '' },
                    { order: 1, value: '' },
                    { order: 2, value: '' },
                    { order: 3, value: '' },
                ]);
            }
        }

        tabs.push({
            title: 'Health Status',
            content: [
                HostText,
                healthStatusHost,
                MediaServerText,
                healthStatusMediaServer,
                PoolText,
                healthStatusPool,
                StuText,
                healthStatusStu,
                VolumeText,
                healthStatusMediaVolume,
                eventsText,
                eventsTable.generateBox()
            ],
        });

        this.page = new Page(title, tabs);
        return this.page;
    }
}


// NODE

export class NetbackupNodeFolder extends NetbackupSubsystemFolder {
    subsystem: string = 'Node';
    itemId: string;

    // pages: items
    async _get() {
        let menuItems = [];

        menuItems.push(new MenuLink('Data', this.hwType + '/node-data?item_id=' + this.itemId, 'data', this.itemId));
        // menuItems.push(new MenuLink('Capacity', this.hwType + '/node-capacity?item_id=' + this.itemId, 'capacity', this.itemId));
        // menuItems.push(new MenuLink('Activity', this.hwType + '/node-activity?item_id=' + this.itemId, 'activity', this.itemId));

        let path = this.hwType + `/${this.subsystem}-items` + (this.itemId !== null ? '?ids=' + this.itemId : '');
        menuItems.push(new MenuFolder("Items", path, this.hwType, this.subsystem + "-items", this.itemId, NetbackupNodeitemsFolder));

        this.children = menuItems;

        return menuItems;
    }

    async getChildren() {
        let menuItems = [];
        menuItems.push(...(await this._get()));

        return menuItems;
    }

    async getChildrenAcl() {
        return await filterChildren(this, NetbackupNodeitemsFolder);
    }
}

export class NetbackupNodeitemsFolder extends NetbackupItemsFolder {
    subsystem: string = 'node';
}

export class NetbackupNodecapacityPage extends NetbackupSingleItemPage {
    subsystem: string = 'node';

    async getPage() {
        let items = await this.objectItemsRepository.find({
            where: {
                hw_type: this.hwType, subsystem: this.subsystem, parents: {
                    parent: this.itemId
                }
            }, relations: {
                parents: {
                    _parent: true
                }
            }
        });

        const tabFactory = new TabFactory(ClassKey.BACKUP, HwTypeKey.NETBACKUP, this.subsystem, items.map(item => item.item_id));
        tabFactory.addTab("Free", {
            metric: "capacity_free", color: Color.metric.free, default: MPDefault.AREA_STACKED
        }, { setAggregated: true });
        tabFactory.addTab("Used", {
            metric: "capacity_used", color: Color.metric.used, default: MPDefault.AREA_STACKED
        }, { setAggregated: true });
        tabFactory.addTab("Total", {
            metric: "capacity_total", color: Color.metric.total, default: MPDefault.AREA_STACKED
        }, { label: 'Total', setAggregated: true });
        this.page = new Page("Capacity", tabFactory.getTabs());
        return this.page;
    }
}

export class NetbackupNodedataPage extends NetbackupSingleItemPage {
    subsystem: string = 'node';

    async getPage() {
        let items = await this.objectItemsRepository.find({
            where: {
                hw_type: this.hwType, subsystem: this.subsystem, parents: {
                    parent: this.itemId
                }
            }, relations: {
                parents: {
                    _parent: true
                }
            }
        });

        const tabFactory = new TabFactory(ClassKey.BACKUP, HwTypeKey.NETBACKUP, this.subsystem, items.map(item => item.item_id));

        tabFactory.addTab("Total", [
            { metric: "read", default: MPDefault.READ_LINE },
            { metric: "write", default: MPDefault.WRITE_LINE }
        ]);
        tabFactory.addTab("Sum", { metric: "data_rate", default: MPDefault.AREA_STACKED }, { label: 'Sum', setAggregated: true });
        tabFactory.addTab("Read", { metric: "read", default: MPDefault.AREA_STACKED }, { label: 'Read', setAggregated: true });
        tabFactory.addTab("Write", { metric: "write", default: MPDefault.AREA_STACKED }, { label: 'Write', setAggregated: true });
        this.page = new Page("Data", tabFactory.getTabs());
        return this.page;
    }
}

export class NetbackupNodeactivityPage extends NetbackupSingleItemPage {
    subsystem: string = 'node';

    async getPage() {
        let items = await this.objectItemsRepository.find({
            where: {
                hw_type: this.hwType, subsystem: this.subsystem, parents: {
                    parent: this.itemId
                }
            }, relations: {
                parents: {
                    _parent: true
                }
            }
        });

        const tabFactory = new TabFactory(ClassKey.BACKUP, HwTypeKey.NETBACKUP, this.subsystem, items.map(item => item.item_id));
        // tabFactory.addTab("Sum", { metric: "data_rate", default: MPDefault.LINE }, { label: 'Sum', setAggregated: true });
        tabFactory.addTab("Job Success", {
            metric: "jobs_success", default: MPDefault.LINE
        }, { label: 'Jobs Success', setAggregated: true });
        tabFactory.addTab("Job Fail", { metric: "jobs_fail", default: MPDefault.LINE }, { label: 'Jobs Fail', setAggregated: true });
        this.page = new Page("Activity", tabFactory.getTabs());
        return this.page;
    }
}

export class NetbackupNodeitemPage extends NetbackupSingleItemPage {
    subsystem: string = 'node';

    async getPage() {
        let item = await this.objectItemsRepository.findOneBy({
            hw_type: this.hwType, subsystem: this.subsystem, item_id: this.itemId,
        });
        let title = this.subsystem + (item !== null ? item.label : this.itemId);

        const tabFactory = new TabFactory(ClassKey.BACKUP, HwTypeKey.NETBACKUP, this.subsystem, [item.item_id]);
        // tabFactory.addTab("Activity", [{metric: "jobs_success", color: Color.palette.green, default: MPDefault.LINE}, {metric: "jobs_fail", color: Color.palette.red, default: MPDefault.LINE},]);
        tabFactory.addTab("Total", [
            { metric: "read", default: MPDefault.READ_LINE },
            { metric: "write", default: MPDefault.WRITE_LINE },
        ]);
        tabFactory.addTab("Sum", { metric: "data_rate", default: MPDefault.LINE });
        tabFactory.addTab("Read", { metric: "read", default: MPDefault.READ_LINE });
        tabFactory.addTab("Write", { metric: "write", default: MPDefault.WRITE_LINE });
        // tabFactory.addTab("Capacity", [{metric: "capacity_free", color: Color.palette.green, default: MPDefault.AREA_STACKED}, {metric: "capacity_used", color: Color.palette.red, default: MPDefault.AREA_STACKED}]);

        this.page = new Page(title, tabFactory.getTabs());
        return this.page;
    }
}

// POOL

export class NetbackupPoolFolder extends NetbackupSubsystemFolder {
    subsystem: string = 'Pool';
    itemId: string;

    // pages: items
    async _get() {
        let menuItems = [];

        menuItems.push(new MenuLink('Data', this.hwType + '/pool-data?item_id=' + this.itemId, 'data', this.itemId));
        menuItems.push(new MenuLink('Capacity', this.hwType + '/pool-capacity?item_id=' + this.itemId, 'capacity', this.itemId));
        menuItems.push(new MenuLink('Activity', this.hwType + '/pool-activity?item_id=' + this.itemId, 'activity', this.itemId));

        let path = this.hwType + `/${this.subsystem.toLowerCase()}-items` + (this.itemId !== null ? '?ids=' + this.itemId : '');
        menuItems.push(new MenuFolder("Items", path, this.hwType, this.subsystem.toLowerCase() + "-items", this.itemId, NetbackupPoolitemsFolder));

        this.children = menuItems;

        return menuItems;
    }

    async getChildren() {
        let menuItems = [];
        menuItems.push(...(await this._get()));

        return menuItems;
    }

    async getChildrenAcl() {
        return await filterChildren(this, NetbackupPoolitemsFolder);
    }
}

export class NetbackupPoolitemsFolder extends NetbackupItemsFolder {
    subsystem: string = 'pool';
}

export class NetbackupPoolcapacityPage extends NetbackupSingleItemPage {
    subsystem: string = 'pool';

    async getPage() {
        let items = await this.objectItemsRepository.find({
            where: {
                hw_type: this.hwType, subsystem: this.subsystem, parents: {
                    parent: this.itemId
                }
            }, relations: {
                parents: {
                    _parent: true
                }
            }
        });

        const tabFactory = new TabFactory(ClassKey.BACKUP, HwTypeKey.NETBACKUP, this.subsystem, items.map(item => item.item_id));
        tabFactory.addTab("Free", {
            metric: "capacity_free", color: Color.metric.free, default: MPDefault.AREA_STACKED
        }, { setAggregated: true });
        tabFactory.addTab("Used", {
            metric: "capacity_used", color: Color.metric.used, default: MPDefault.AREA_STACKED
        }, { setAggregated: true });
        tabFactory.addTab("Total", {
            metric: "capacity_total", color: Color.metric.total, default: MPDefault.AREA_STACKED
        }, { label: 'Total', setAggregated: true });
        this.page = new Page("Capacity", tabFactory.getTabs());
        return this.page;
    }
}

export class NetbackupPooldataPage extends NetbackupSingleItemPage {
    subsystem: string = 'pool';

    async getPage() {
        let items = await this.objectItemsRepository.find({
            where: {
                hw_type: this.hwType, subsystem: this.subsystem, parents: {
                    parent: this.itemId
                }
            }, relations: {
                parents: {
                    _parent: true
                }
            }
        });

        const tabFactory = new TabFactory(ClassKey.BACKUP, HwTypeKey.NETBACKUP, this.subsystem, items.map(item => item.item_id));
        tabFactory.addTab("Total", [
            { metric: "read", default: MPDefault.READ_LINE },
            { metric: "write", default: MPDefault.WRITE_LINE }
        ]);
        tabFactory.addTab("Sum", { metric: "data_rate", default: MPDefault.AREA_STACKED }, { label: 'Sum', setAggregated: true });
        tabFactory.addTab("Read", { metric: "read", default: MPDefault.AREA_STACKED }, { label: 'Read', setAggregated: true });
        tabFactory.addTab("Write", { metric: "write", default: MPDefault.AREA_STACKED }, { label: 'Write', setAggregated: true });
        this.page = new Page("Data", tabFactory.getTabs());
        return this.page;
    }
}

export class NetbackupPoolactivityPage extends NetbackupSingleItemPage {
    subsystem: string = 'pool';

    async getPage() {
        let items = await this.objectItemsRepository.find({
            where: {
                hw_type: this.hwType, subsystem: this.subsystem, parents: {
                    parent: this.itemId
                }
            }, relations: {
                parents: {
                    _parent: true
                }
            }
        });

        const tabFactory = new TabFactory(ClassKey.BACKUP, HwTypeKey.NETBACKUP, this.subsystem, items.map(item => item.item_id));
        // tabFactory.addTab("Sum", { metric: "data_rate", default: MPDefault.LINE }, { label: 'Sum', setAggregated: true });
        tabFactory.addTab("Job Success", {
            metric: "jobs_success", default: MPDefault.LINE
        }, { label: 'Jobs Success', setAggregated: true });
        tabFactory.addTab("Job Fail", { metric: "jobs_fail", default: MPDefault.LINE }, { label: 'Jobs Fail', setAggregated: true });
        this.page = new Page("Activity", tabFactory.getTabs());
        return this.page;
    }
}

export class NetbackupPoolitemPage extends NetbackupSingleItemPage {
    subsystem: string = 'pool';

    async getPage() {
        let item = await this.objectItemsRepository.findOneBy({
            hw_type: this.hwType, subsystem: this.subsystem, item_id: this.itemId,
        });
        let title = this.subsystem + (item !== null ? item.label : this.itemId);

        const configKeys = [
            "name", "status", "s_type", "storage_category",
            "capacity_total", "capacity_used", "capacity_free",
            "high_water_mark", "low_water_mark", "max_io_streams",
            "worm_capable", "read_only", "media_servers_count", "volume_name",
        ];
        const configTable = new ConfigurationTable([item.item_id], configKeys);
        configTable.setItemLabel("Pool");
        configTable.setAcl(this.request);

        const tabFactory = new TabFactory(ClassKey.BACKUP, HwTypeKey.NETBACKUP, this.subsystem, [item.item_id]);
        tabFactory.addTab("Total", [
            { metric: "read", default: MPDefault.READ_LINE },
            { metric: "write", default: MPDefault.WRITE_LINE },
        ]);
        tabFactory.addTab("Sum", { metric: "data_rate", default: MPDefault.LINE });
        tabFactory.addTab("Read", { metric: "read", default: MPDefault.READ_LINE });
        tabFactory.addTab("Write", { metric: "write", default: MPDefault.WRITE_LINE });
        tabFactory.addTab("Capacity", [{ metric: "capacity_free", color: Color.metric.free, default: MPDefault.AREA_STACKED }, { metric: "capacity_used", color: Color.metric.used, default: MPDefault.AREA_STACKED }]);
        tabFactory.addTab("Activity", [{ metric: "jobs_success", color: Color.metric.success, default: MPDefault.LINE }, { metric: "jobs_fail", color: Color.metric.fail, default: MPDefault.LINE },]);

        const tabs = tabFactory.getTabs();
        tabs.push({
            title: 'Configuration',
            content: [await configTable.generate(true)],
        });

        this.page = new Page(title, tabs);
        return this.page;
    }
}

//HOST

export class NetbackupHostFolder extends NetbackupSubsystemFolder {
    subsystem: string = 'Host';
    itemId: string;

    // pages: items
    async _get() {
        let menuItems = [];

        menuItems.push(new MenuLink('Data', this.hwType + '/host-data?item_id=' + this.itemId, 'data', this.itemId));
        // menuItems.push(new MenuLink('Capacity', this.hwType + '/host-capacity?item_id=' + this.itemId, 'capacity', this.itemId));
        menuItems.push(new MenuLink('Activity', this.hwType + '/host-activity?item_id=' + this.itemId, 'activity', this.itemId));

        let path = this.hwType + `/${this.subsystem}-items` + (this.itemId !== null ? '?ids=' + this.itemId : '');
        menuItems.push(new MenuFolder("Items", path, this.hwType, this.subsystem + "-items", this.itemId, NetbackupHostitemsFolder));

        this.children = menuItems;

        return menuItems;
    }

    async getChildren() {
        let menuItems = [];
        menuItems.push(...(await this._get()));

        return menuItems;
    }

    async getChildrenAcl() {
        return await filterChildren(this, NetbackupHostitemsFolder);
    }
}

export class NetbackupHostitemsFolder extends NetbackupItemsFolder {
    subsystem: string = 'host';
}

export class NetbackupHostcapacityPage extends NetbackupSingleItemPage {
    subsystem: string = 'host';

    async getPage() {
        let items = await this.objectItemsRepository.find({
            where: {
                hw_type: this.hwType, subsystem: this.subsystem, parents: {
                    parent: this.itemId
                }
            }, relations: {
                parents: {
                    _parent: true
                }
            }
        });

        const tabFactory = new TabFactory(ClassKey.BACKUP, HwTypeKey.NETBACKUP, this.subsystem, items.map(item => item.item_id));
        tabFactory.addTab("Free", {
            metric: "capacity_free", color: Color.metric.free, default: MPDefault.AREA_STACKED
        }, { setAggregated: true });
        tabFactory.addTab("Used", {
            metric: "capacity_used", color: Color.metric.used, default: MPDefault.AREA_STACKED
        }, { setAggregated: true });
        tabFactory.addTab("Total", {
            metric: "capacity_total", color: Color.metric.total, default: MPDefault.AREA_STACKED
        }, { label: 'Total', setAggregated: true });
        this.page = new Page("Capacity", tabFactory.getTabs());
        return this.page;
    }
}

export class NetbackupHostdataPage extends NetbackupSingleItemPage {
    subsystem: string = 'host';

    async getPage() {
        let items = await this.objectItemsRepository.find({
            where: {
                hw_type: this.hwType, subsystem: this.subsystem, parents: {
                    parent: this.itemId
                }
            }, relations: {
                parents: {
                    _parent: true
                }
            }
        });

        const tabFactory = new TabFactory(ClassKey.BACKUP, HwTypeKey.NETBACKUP, this.subsystem, items.map(item => item.item_id));
        tabFactory.addTab("Total", [
            { metric: "read", default: MPDefault.READ_LINE },
            { metric: "write", default: MPDefault.WRITE_LINE },
        ]);
        tabFactory.addTab("Sum", { metric: "data_rate", default: MPDefault.AREA_STACKED }, { label: 'Sum', setAggregated: true });
        tabFactory.addTab("Read", { metric: "read", default: MPDefault.AREA_STACKED }, { label: 'Read', setAggregated: true });
        tabFactory.addTab("Write", { metric: "write", default: MPDefault.AREA_STACKED }, { label: 'Write', setAggregated: true });
        this.page = new Page("Data", tabFactory.getTabs());
        return this.page;
    }
}

export class NetbackupHostactivityPage extends NetbackupSingleItemPage {
    subsystem: string = 'host';

    async getPage() {
        let items = await this.objectItemsRepository.find({
            where: {
                hw_type: this.hwType, subsystem: this.subsystem, parents: {
                    parent: this.itemId
                }
            }, relations: {
                parents: {
                    _parent: true
                }
            }
        });

        const tabFactory = new TabFactory(ClassKey.BACKUP, HwTypeKey.NETBACKUP, this.subsystem, items.map(item => item.item_id));
        // tabFactory.addTab("Sum", { metric: "data_rate", default: MPDefault.LINE }, { label: 'Sum', setAggregated: true });
        tabFactory.addTab("Job Success", {
            metric: "jobs_success", default: MPDefault.LINE
        }, { label: 'Jobs Success', setAggregated: true });
        tabFactory.addTab("Job Fail", { metric: "jobs_fail", default: MPDefault.LINE }, { label: 'Jobs Fail', setAggregated: true });
        this.page = new Page("Activity", tabFactory.getTabs());
        return this.page;
    }
}

export class NetbackupHostitemPage extends NetbackupSingleItemPage {
    subsystem: string = 'host';

    async getPage() {
        let item = await this.objectItemsRepository.findOneBy({
            hw_type: this.hwType, subsystem: this.subsystem, item_id: this.itemId,
        });
        let title = this.subsystem + (item !== null ? item.label : this.itemId);

        // Configuration table — identity → state → capacity → security → MSDP
        const configKeys = [
            "name", "status", "version", "nbu_host_version",
            "s_type", "storage_category",
            "capacity_total", "capacity_used", "capacity_free", "capacity_reserved",
            "encryption_enabled", "kms_enabled", "kms_key_group",
            "is_accelerator", "is_air_supported", "is_worm_supported",
            "is_ushare_supported", "is_snapshot_supported", "is_kerberos_supported",
            "mvg_enabled", "storage_units", "capabilities_count", "extended_capabilities_count",
            "msdp_dedup_ratio",
            "msdp_storage_path", "msdp_dedup_db_path", "msdp_log_path",
            "msdp_network_iface", "msdp_log_retention", "msdp_verbose_level",
            "msdp_fips_enabled", "msdp_catalog_size", "msdp_catalog_files",
            "msdp_avail_disk", "msdp_cloud_cache_total", "msdp_cloud_cache_max",
            "msdp_replication_target",
        ];
        const configTable = new ConfigurationTable([item.item_id], configKeys);
        configTable.setItemLabel("Host");
        configTable.setAcl(this.request);

        const tabFactory = new TabFactory(ClassKey.BACKUP, HwTypeKey.NETBACKUP, this.subsystem, [item.item_id]);
        tabFactory.addTab("Total", [
            { metric: "read", default: MPDefault.READ_LINE },
            { metric: "write", default: MPDefault.WRITE_LINE },
        ]);
        tabFactory.addTab("Sum", { metric: "data_rate", default: MPDefault.LINE });
        tabFactory.addTab("Read", { metric: "read", default: MPDefault.READ_LINE });
        tabFactory.addTab("Write", { metric: "write", default: MPDefault.WRITE_LINE });
        tabFactory.addTab("Activity", [{ metric: "jobs_success", color: Color.metric.success, default: MPDefault.LINE }, { metric: "jobs_fail", color: Color.metric.fail, default: MPDefault.LINE },]);
        tabFactory.addTab("Capacity", [
            { metric: "capacity_used", color: Color.metric.used, default: MPDefault.AREA_STACKED },
            { metric: "capacity_free", color: Color.metric.free, default: MPDefault.AREA_STACKED },
        ]);
        tabFactory.addTab("Dedup Ratio", { metric: "dedup_ratio", default: MPDefault.LINE });

        const tabs = tabFactory.getTabs();
        tabs.push({
            title: 'Configuration',
            content: [await configTable.generate(true)],
        });

        this.page = new Page(title, tabs);
        return this.page;
    }
}

// MEDIA SERVER

export class NetbackupMediaserverFolder extends NetbackupSubsystemFolder {
    subsystem: string = 'Mediaserver';
    itemId: string;

    async _get() {
        let menuItems = [];

        menuItems.push(new MenuLink('Data', this.hwType + '/mediaserver-data?item_id=' + this.itemId, 'data', this.itemId));
        menuItems.push(new MenuLink('Activity', this.hwType + '/mediaserver-activity?item_id=' + this.itemId, 'activity', this.itemId));

        let path = this.hwType + `/${this.subsystem}-items` + (this.itemId !== null ? '?ids=' + this.itemId : '');
        menuItems.push(new MenuFolder("Items", path, this.hwType, this.subsystem + "-items", this.itemId, NetbackupMediaserveritemsFolder));

        this.children = menuItems;
        return menuItems;
    }

    async getChildren() {
        let menuItems = [];
        menuItems.push(...(await this._get()));
        return menuItems;
    }

    async getChildrenAcl() {
        return await filterChildren(this, NetbackupMediaserveritemsFolder);
    }
}

export class NetbackupMediaserveritemsFolder extends NetbackupItemsFolder {
    subsystem: string = 'mediaserver';
}

export class NetbackupMediaserverdataPage extends NetbackupSingleItemPage {
    subsystem: string = 'mediaserver';

    async getPage() {
        let items = await this.objectItemsRepository.find({
            where: {
                hw_type: this.hwType, subsystem: this.subsystem, parents: {
                    parent: this.itemId
                }
            }, relations: {
                parents: { _parent: true }
            }
        });

        const tabFactory = new TabFactory(ClassKey.BACKUP, HwTypeKey.NETBACKUP, this.subsystem, items.map(item => item.item_id));
        tabFactory.addTab("Total", [
            { metric: "read", default: MPDefault.READ_LINE },
            { metric: "write", default: MPDefault.WRITE_LINE },
        ]);
        tabFactory.addTab("Sum", { metric: "data_rate", default: MPDefault.AREA_STACKED }, { label: 'Sum', setAggregated: true });
        tabFactory.addTab("Read", { metric: "read", default: MPDefault.AREA_STACKED }, { label: 'Read', setAggregated: true });
        tabFactory.addTab("Write", { metric: "write", default: MPDefault.AREA_STACKED }, { label: 'Write', setAggregated: true });
        this.page = new Page("Data", tabFactory.getTabs());
        return this.page;
    }
}

export class NetbackupMediaserveractivityPage extends NetbackupSingleItemPage {
    subsystem: string = 'mediaserver';

    async getPage() {
        let items = await this.objectItemsRepository.find({
            where: {
                hw_type: this.hwType, subsystem: this.subsystem, parents: {
                    parent: this.itemId
                }
            }, relations: {
                parents: { _parent: true }
            }
        });

        const tabFactory = new TabFactory(ClassKey.BACKUP, HwTypeKey.NETBACKUP, this.subsystem, items.map(item => item.item_id));
        tabFactory.addTab("Job Success", { metric: "jobs_success", default: MPDefault.LINE }, { label: 'Jobs Success', setAggregated: true });
        tabFactory.addTab("Job Fail", { metric: "jobs_fail", default: MPDefault.LINE }, { label: 'Jobs Fail', setAggregated: true });
        this.page = new Page("Activity", tabFactory.getTabs());
        return this.page;
    }
}

export class NetbackupMediaserveritemPage extends NetbackupSingleItemPage {
    subsystem: string = 'mediaserver';

    async getPage() {
        let item = await this.objectItemsRepository.findOneBy({
            hw_type: this.hwType, subsystem: this.subsystem, item_id: this.itemId,
        });
        let title = this.subsystem + (item !== null ? item.label : this.itemId);

        // Configuration table — same identity → state → NBU attrs → OS layering
        // as Backup.ts. Empty rows stay so admin sees which fields the server
        // didn't return.
        const configKeys = [
            "name", "uuid",
            "status", "status_raw",
            "version", "machine_type", "emm_server", "dte_mode", "storage_categories",
            "os", "os_version", "os_release",
        ];
        const configTable = new ConfigurationTable([item.item_id], configKeys);
        configTable.setItemLabel("Media Server");
        configTable.setAcl(this.request);

        const tabFactory = new TabFactory(ClassKey.BACKUP, HwTypeKey.NETBACKUP, this.subsystem, [item.item_id]);
        tabFactory.addTab("Total", [
            { metric: "read", default: MPDefault.READ_LINE },
            { metric: "write", default: MPDefault.WRITE_LINE },
        ]);
        tabFactory.addTab("Sum", { metric: "data_rate", default: MPDefault.LINE });
        tabFactory.addTab("Read", { metric: "read", default: MPDefault.READ_LINE });
        tabFactory.addTab("Write", { metric: "write", default: MPDefault.WRITE_LINE });
        tabFactory.addTab("Activity", [
            { metric: "jobs_success", color: Color.metric.success, default: MPDefault.LINE },
            { metric: "jobs_fail", color: Color.metric.fail, default: MPDefault.LINE },
        ]);

        const tabs = tabFactory.getTabs();
        tabs.push({
            title: 'Configuration',
            content: [await configTable.generate(true)],
        });

        this.page = new Page(title, tabs);
        return this.page;
    }
}


//STU

export class NetbackupStuFolder extends NetbackupSubsystemFolder {
    subsystem: string = 'Stu';
    itemId: string;

    // pages: items
    async _get() {
        let menuItems = [];

        menuItems.push(new MenuLink('Data', this.hwType + '/stu-data?item_id=' + this.itemId, 'data', this.itemId));
        menuItems.push(new MenuLink('Capacity', this.hwType + '/stu-capacity?item_id=' + this.itemId, 'capacity', this.itemId));
        menuItems.push(new MenuLink('Activity', this.hwType + '/stu-activity?item_id=' + this.itemId, 'activity', this.itemId));

        let path = this.hwType + `/${this.subsystem}-items` + (this.itemId !== null ? '?ids=' + this.itemId : '');
        menuItems.push(new MenuFolder("Items", path, this.hwType, this.subsystem + "-items", this.itemId, NetbackupStuitemsFolder));

        this.children = menuItems;

        return menuItems;
    }

    async getChildren() {
        let menuItems = [];
        menuItems.push(...(await this._get()));

        return menuItems;
    }

    async getChildrenAcl() {
        return await filterChildren(this, NetbackupStuitemsFolder);
    }
}

export class NetbackupStuitemsFolder extends NetbackupItemsFolder {
    subsystem: string = 'stu';
}

export class NetbackupStucapacityPage extends NetbackupSingleItemPage {
    subsystem: string = 'stu';

    async getPage() {
        let items = await this.objectItemsRepository.find({
            where: {
                hw_type: this.hwType, subsystem: this.subsystem, parents: {
                    parent: this.itemId
                }
            }, relations: {
                parents: {
                    _parent: true
                }
            }
        });

        const tabFactory = new TabFactory(ClassKey.BACKUP, HwTypeKey.NETBACKUP, this.subsystem, items.map(item => item.item_id));
        tabFactory.addTab("Free", {
            metric: "capacity_free", color: Color.metric.free, default: MPDefault.AREA_STACKED
        }, { setAggregated: true });
        tabFactory.addTab("Used", {
            metric: "capacity_used", color: Color.metric.used, default: MPDefault.AREA_STACKED
        }, { setAggregated: true });
        tabFactory.addTab("Total", {
            metric: "capacity_total", color: Color.metric.total, default: MPDefault.AREA_STACKED
        }, { label: 'Total', setAggregated: true });
        this.page = new Page("Capacity", tabFactory.getTabs());
        return this.page;
    }
}

export class NetbackupStudataPage extends NetbackupSingleItemPage {
    subsystem: string = 'stu';

    async getPage() {
        let items = await this.objectItemsRepository.find({
            where: {
                hw_type: this.hwType, subsystem: this.subsystem, parents: {
                    parent: this.itemId
                }
            }, relations: {
                parents: {
                    _parent: true
                }
            }
        });

        const tabFactory = new TabFactory(ClassKey.BACKUP, HwTypeKey.NETBACKUP, this.subsystem, items.map(item => item.item_id));
        tabFactory.addTab("Total", [
            { metric: "read", default: MPDefault.READ_LINE },
            { metric: "write", default: MPDefault.WRITE_LINE },
        ]);
        tabFactory.addTab("Sum", { metric: "data_rate", default: MPDefault.AREA_STACKED }, { label: 'Sum', setAggregated: true });
        tabFactory.addTab("Read", { metric: "read", default: MPDefault.AREA_STACKED }, { label: 'Read', setAggregated: true });
        tabFactory.addTab("Write", { metric: "write", default: MPDefault.AREA_STACKED }, { label: 'Write', setAggregated: true });
        this.page = new Page("Data", tabFactory.getTabs());
        return this.page;
    }
}

export class NetbackupStuactivityPage extends NetbackupSingleItemPage {
    subsystem: string = 'stu';

    async getPage() {
        let items = await this.objectItemsRepository.find({
            where: {
                hw_type: this.hwType, subsystem: this.subsystem, parents: {
                    parent: this.itemId
                }
            }, relations: {
                parents: {
                    _parent: true
                }
            }
        });

        const tabFactory = new TabFactory(ClassKey.BACKUP, HwTypeKey.NETBACKUP, this.subsystem, items.map(item => item.item_id));
        // tabFactory.addTab("Sum", { metric: "data_rate", default: MPDefault.LINE }, { label: 'Sum', setAggregated: true });
        tabFactory.addTab("Job Success", {
            metric: "jobs_success", color: Color.metric.success, default: MPDefault.LINE
        }, { label: 'Jobs Success', setAggregated: true });
        tabFactory.addTab("Job Fail", { metric: "jobs_fail", color: Color.metric.fail, default: MPDefault.LINE }, { label: 'Jobs Fail', setAggregated: true });
        this.page = new Page("Activity", tabFactory.getTabs());
        return this.page;
    }
}

export class NetbackupStuitemPage extends NetbackupSingleItemPage {
    subsystem: string = 'stu';

    async getPage() {
        let item = await this.objectItemsRepository.findOneBy({
            hw_type: this.hwType, subsystem: this.subsystem, item_id: this.itemId,
        });
        let title = this.subsystem + (item !== null ? item.label : this.itemId);

        // Identity → state → capacity → operational settings → features → tape
        const configKeys = [
            "name", "status",
            "storage_type", "storage_sub_type", "storage_category",
            "capacity_total", "capacity_used", "capacity_free",
            "high_water_mark", "low_water_mark",
            "max_concurrent_drives", "max_fragment_size_mb",
            "multiplexing", "transfer_throttle",
            "on_demand_only", "use_any_media_server",
            "accelerator",
            "replication_capable", "replication_source", "replication_target",
            "snapshot", "mirror", "instant_access", "is_cloud",
            "worm_capable", "use_worm",
            "enable_block_sharing", "file_system_export",
            // Tape-only
            "robot_type", "robot_number", "density",
        ];
        const configTable = new ConfigurationTable([item.item_id], configKeys);
        configTable.setItemLabel("STU");
        configTable.setAcl(this.request);

        const tabFactory = new TabFactory(ClassKey.BACKUP, HwTypeKey.NETBACKUP, this.subsystem, [item.item_id]);
        tabFactory.addTab("Total", [
            { metric: "read", default: MPDefault.READ_LINE },
            { metric: "write", default: MPDefault.WRITE_LINE },
        ]);
        tabFactory.addTab("Sum", { metric: "data_rate", default: MPDefault.LINE });
        tabFactory.addTab("Read", { metric: "read", default: MPDefault.READ_LINE });
        tabFactory.addTab("Write", { metric: "write", default: MPDefault.WRITE_LINE });
        tabFactory.addTab("Capacity", [{ metric: "capacity_free", color: Color.metric.free, default: MPDefault.AREA_STACKED }, { metric: "capacity_used", color: Color.metric.used, default: MPDefault.AREA_STACKED }]);
        tabFactory.addTab("Activity", [{ metric: "jobs_success", color: Color.metric.success, default: MPDefault.LINE }, { metric: "jobs_fail", color: Color.metric.fail, default: MPDefault.LINE },]);

        const tabs = tabFactory.getTabs();
        tabs.push({
            title: 'Configuration',
            content: [await configTable.generate(true)],
        });

        this.page = new Page(title, tabs);
        return this.page;
    }
}


//Policy

export class NetbackupPolicyFolder extends NetbackupSubsystemFolder {
    subsystem: string = 'Policy';
    itemId: string;

    // pages: items
    async _get() {
        let menuItems = [];

        menuItems.push(new MenuLink('Data', this.hwType + '/policy-data?item_id=' + this.itemId, 'data', this.itemId));
        // menuItems.push(new MenuLink('Capacity', this.hwType + '/policy-capacity?item_id=' + this.itemId, 'capacity', this.itemId));
        menuItems.push(new MenuLink('Activity', this.hwType + '/policy-activity?item_id=' + this.itemId, 'activity', this.itemId));

        let path = this.hwType + `/${this.subsystem}-items` + (this.itemId !== null ? '?ids=' + this.itemId : '');
        menuItems.push(new MenuFolder("Items", path, this.hwType, this.subsystem + "-items", this.itemId, NetbackupPolicyitemsFolder));

        this.children = menuItems;

        return menuItems;
    }

    async getChildren() {
        let menuItems = [];
        menuItems.push(...(await this._get()));

        return menuItems;
    }

    async getChildrenAcl() {
        return await filterChildren(this, NetbackupPolicyitemsFolder);
    }
}

export class NetbackupPolicyitemsFolder extends NetbackupItemsFolder {
    subsystem: string = 'policy';
}

export class NetbackupPolicycapacityPage extends NetbackupSingleItemPage {
    subsystem: string = 'policy';

    async getPage() {
        let items = await this.objectItemsRepository.find({
            where: {
                hw_type: this.hwType, subsystem: this.subsystem, parents: {
                    parent: this.itemId
                }
            }, relations: {
                parents: {
                    _parent: true
                }
            }
        });

        const tabFactory = new TabFactory(ClassKey.BACKUP, HwTypeKey.NETBACKUP, this.subsystem, items.map(item => item.item_id));
        tabFactory.addTab("Free", {
            metric: "capacity_free", color: Color.metric.free, default: MPDefault.AREA_STACKED
        }, { setAggregated: true });
        tabFactory.addTab("Used", {
            metric: "capacity_used", color: Color.metric.used, default: MPDefault.AREA_STACKED
        }, { setAggregated: true });
        tabFactory.addTab("Total", {
            metric: "capacity_total", color: Color.metric.total, default: MPDefault.AREA_STACKED
        }, { label: 'Total', setAggregated: true });
        this.page = new Page("Capacity", tabFactory.getTabs());
        return this.page;
    }
}

export class NetbackupPolicydataPage extends NetbackupSingleItemPage {
    subsystem: string = 'policy';

    async getPage() {
        let items = await this.objectItemsRepository.find({
            where: {
                hw_type: this.hwType, subsystem: this.subsystem, parents: {
                    parent: this.itemId
                }
            }, relations: {
                parents: {
                    _parent: true
                }
            }
        });

        const tabFactory = new TabFactory(ClassKey.BACKUP, HwTypeKey.NETBACKUP, this.subsystem, items.map(item => item.item_id));
        tabFactory.addTab("Total", [
            { metric: "read", default: MPDefault.READ_LINE },
            { metric: "write", default: MPDefault.WRITE_LINE },
        ]);
        tabFactory.addTab("Sum", { metric: "data_rate", default: MPDefault.AREA_STACKED }, { label: 'Sum', setAggregated: true });
        tabFactory.addTab("Read", { metric: "read", default: MPDefault.AREA_STACKED }, { label: 'Read', setAggregated: true });
        tabFactory.addTab("Write", { metric: "write", default: MPDefault.AREA_STACKED }, { label: 'Write', setAggregated: true });
        this.page = new Page("Data", tabFactory.getTabs());
        return this.page;
    }
}

export class NetbackupPolicyactivityPage extends NetbackupSingleItemPage {
    subsystem: string = 'policy';

    async getPage() {
        let items = await this.objectItemsRepository.find({
            where: {
                hw_type: this.hwType, subsystem: this.subsystem, parents: {
                    parent: this.itemId
                }
            }, relations: {
                parents: {
                    _parent: true
                }
            }
        });

        const tabFactory = new TabFactory(ClassKey.BACKUP, HwTypeKey.NETBACKUP, this.subsystem, items.map(item => item.item_id));
        // tabFactory.addTab("Sum", { metric: "data_rate", default: MPDefault.LINE }, { label: 'Sum', setAggregated: true });
        tabFactory.addTab("Job Success", {
            metric: "jobs_success", default: MPDefault.LINE
        }, { label: 'Jobs Success', setAggregated: true });
        tabFactory.addTab("Job Fail", { metric: "jobs_fail", default: MPDefault.LINE }, { label: 'Jobs Fail', setAggregated: true });
        this.page = new Page("Activity", tabFactory.getTabs());
        return this.page;
    }
}

export class NetbackupPolicyitemPage extends NetbackupSingleItemPage {
    subsystem: string = 'policy';

    async getPage() {
        let item = await this.objectItemsRepository.findOneBy({
            hw_type: this.hwType, subsystem: this.subsystem, item_id: this.itemId,
        });
        let title = this.subsystem + (item !== null ? item.label : this.itemId);

        // Configuration table — ordered the way a NetBackup admin reads a
        // policy: identity first (what is it?), then operational state
        // (is it active? what priority?), then destination (where does the
        // data go?), then security & feature flags, then scope counters,
        // then rarely-read limits and metadata. Empty rows are kept so the
        // admin can see which fields the server didn't return.
        const configKeys = [
            // Identity
            "name", "kind", "policy_type", "slp_type",

            // Operational state
            "active", "state", "priority",

            // Destination
            "storage", "volume_pool", "media_owner",

            // Classification & data-protection features
            "data_classification", "encryption", "compression",
            "accelerator", "snapshot", "block_incremental", "granular_recovery",

            // Scope
            "clients_count", "schedules_count",
            "includes_count", "excludes_count", "operations_count",

            // Limits & metadata (least interesting, but useful for audit)
            "job_limit", "keyword", "effective_date", "version",
        ];
        const configTable = new ConfigurationTable([item.item_id], configKeys);
        configTable.setItemLabel("Policy");
        configTable.setAcl(this.request);

        const tabFactory = new TabFactory(ClassKey.BACKUP, HwTypeKey.NETBACKUP, this.subsystem, [item.item_id]);
        tabFactory.addTab("Total", [
            { metric: "read", default: MPDefault.READ_LINE },
            { metric: "write", default: MPDefault.WRITE_LINE },
        ]);
        tabFactory.addTab("Sum", { metric: "data_rate", default: MPDefault.LINE });
        tabFactory.addTab("Read", { metric: "read", default: MPDefault.READ_LINE });
        tabFactory.addTab("Write", { metric: "write", default: MPDefault.WRITE_LINE });
        tabFactory.addTab("Activity", [{ metric: "jobs_success", color: Color.metric.success, default: MPDefault.LINE }, { metric: "jobs_fail", color: Color.metric.fail, default: MPDefault.LINE },]);

        const tabs = tabFactory.getTabs();
        // Single-item config — pivot orientation flips the table to label/value
        // pairs (one property per row) which is more readable than a one-row
        // wide horizontal table.
        tabs.push({
            title: 'Configuration',
            content: [await configTable.generate(true)],
        });

        this.page = new Page(title, tabs);
        return this.page;
    }
}


// VOLUME

export class NetbackupVolumeFolder extends NetbackupSubsystemFolder {
    subsystem: string = 'volume';
    itemId: string;

    // pages: items
    async _get() {
        let menuItems = [];

        menuItems.push(new MenuLink('Data', this.hwType + '/volume-data?item_id=' + this.itemId, 'data', this.itemId));
        menuItems.push(new MenuLink('Capacity', this.hwType + '/volume-capacity?item_id=' + this.itemId, 'capacity', this.itemId));
        menuItems.push(new MenuLink('Activity', this.hwType + '/volume-activity?item_id=' + this.itemId, 'activity', this.itemId));

        let path = this.hwType + `/${this.subsystem.toLowerCase()}-items` + (this.itemId !== null ? '?ids=' + this.itemId : '');
        menuItems.push(new MenuFolder("Items", path, this.hwType, this.subsystem + "-items", this.itemId, NetbackupVolumeitemsFolder));

        this.children = menuItems;

        return menuItems;
    }

    async getChildren() {
        let menuItems = [];
        menuItems.push(...(await this._get()));

        return menuItems;
    }

    async getChildrenAcl() {
        return await filterChildren(this, NetbackupVolumeitemsFolder);
    }
}

export class NetbackupVolumeitemsFolder extends NetbackupItemsFolder {
    subsystem: string = 'volume';
}

export class NetbackupVolumecapacityPage extends NetbackupSingleItemPage {
    subsystem: string = 'volume';

    async getPage() {
        let items = await this.objectItemsRepository.find({
            where: {
                hw_type: this.hwType, subsystem: this.subsystem, parents: {
                    parent: this.itemId
                }
            }, relations: {
                parents: {
                    _parent: true
                }
            }
        });

        const tabFactory = new TabFactory(ClassKey.BACKUP, HwTypeKey.NETBACKUP, this.subsystem, items.map(item => item.item_id));
        tabFactory.addTab("Free", {
            metric: "capacity_free", color: Color.metric.free, default: MPDefault.AREA_STACKED
        }, { setAggregated: true });
        tabFactory.addTab("Used", {
            metric: "capacity_used", color: Color.metric.used, default: MPDefault.AREA_STACKED
        }, { setAggregated: true });
        tabFactory.addTab("Total", {
            metric: "capacity_total", color: Color.metric.total, default: MPDefault.AREA_STACKED
        }, { label: 'Total', setAggregated: true });
        this.page = new Page("Capacity", tabFactory.getTabs());
        return this.page;
    }
}

export class NetbackupVolumedataPage extends NetbackupSingleItemPage {
    subsystem: string = 'volume';

    async getPage() {
        let items = await this.objectItemsRepository.find({
            where: {
                hw_type: this.hwType, subsystem: this.subsystem, parents: {
                    parent: this.itemId
                }
            }, relations: {
                parents: {
                    _parent: true
                }
            }
        });

        const tabFactory = new TabFactory(ClassKey.BACKUP, HwTypeKey.NETBACKUP, this.subsystem, items.map(item => item.item_id));
        tabFactory.addTab("Total", [
            { metric: "read", default: MPDefault.READ_LINE },
            { metric: "write", default: MPDefault.WRITE_LINE },
        ]);
        tabFactory.addTab("Sum", { metric: "data_rate", default: MPDefault.AREA_STACKED }, { label: 'Sum', setAggregated: true });
        tabFactory.addTab("Read", { metric: "read", default: MPDefault.AREA_STACKED }, { label: 'Read', setAggregated: true });
        tabFactory.addTab("Write", { metric: "write", default: MPDefault.AREA_STACKED }, { label: 'Write', setAggregated: true });
        this.page = new Page("Data", tabFactory.getTabs());
        return this.page;
    }
}

export class NetbackupVolumeactivityPage extends NetbackupSingleItemPage {
    subsystem: string = 'volume';

    async getPage() {
        let items = await this.objectItemsRepository.find({
            where: {
                hw_type: this.hwType, subsystem: this.subsystem, parents: {
                    parent: this.itemId
                }
            }, relations: {
                parents: {
                    _parent: true
                }
            }
        });

        const tabFactory = new TabFactory(ClassKey.BACKUP, HwTypeKey.NETBACKUP, this.subsystem, items.map(item => item.item_id));
        // tabFactory.addTab("Sum", { metric: "data_rate", default: MPDefault.LINE }, { label: 'Sum', setAggregated: true });
        tabFactory.addTab("Job Success", {
            metric: "jobs_success", default: MPDefault.LINE
        }, { label: 'Jobs Success', setAggregated: true });
        tabFactory.addTab("Job Fail", { metric: "jobs_fail", default: MPDefault.LINE }, { label: 'Jobs Fail', setAggregated: true });
        this.page = new Page("Activity", tabFactory.getTabs());
        return this.page;
    }
}

export class NetbackupVolumeitemPage extends NetbackupSingleItemPage {
    subsystem: string = 'volume';

    async getPage() {
        let item = await this.objectItemsRepository.findOneBy({
            hw_type: this.hwType, subsystem: this.subsystem, item_id: this.itemId,
        });
        let title = this.subsystem + (item !== null ? item.label : this.itemId);

        const tabFactory = new TabFactory(ClassKey.BACKUP, HwTypeKey.NETBACKUP, this.subsystem, [item.item_id]);
        tabFactory.addTab("Total", [
            { metric: "read", default: MPDefault.READ_LINE },
            { metric: "write", default: MPDefault.WRITE_LINE },
        ]);
        tabFactory.addTab("Sum", { metric: "data_rate", default: MPDefault.LINE });
        tabFactory.addTab("Read", { metric: "read", default: MPDefault.AREA_STACKED });
        tabFactory.addTab("Write", { metric: "write", default: MPDefault.AREA_STACKED });
        tabFactory.addTab("Capacity", [{ metric: "capacity_free", color: Color.metric.free, default: MPDefault.LINE }, { metric: "capacity_used", color: Color.metric.used, default: MPDefault.LINE }]);
        tabFactory.addTab("Activity", [{ metric: "jobs_success", color: Color.metric.success, default: MPDefault.LINE }, { metric: "jobs_fail", color: Color.metric.fail, default: MPDefault.LINE },]);

        this.page = new Page(title, tabFactory.getTabs());
        return this.page;
    }
}

// JOB

export class NetbackupJobFolder extends NetbackupSubsystemFolder {
    subsystem: string = 'job';
    itemId: string;

    // pages: items
    async _get() {
        let menuItems = [];

        menuItems.push(new MenuLink('Activity', this.hwType + '/job-activity?item_id=' + this.itemId, 'activity', this.itemId));
        menuItems.push(new MenuLink('Jobs Table', this.hwType + '/job-table?item_id=' + this.itemId, 'job-table', this.itemId));

        // let path = this.hwType + `/${this.subsystem.toLowerCase()}-items` + (this.itemId !== null ? '?ids=' + this.itemId : '');
        // menuItems.push(new MenuFolder("Items", path, this.hwType, this.subsystem + "-items", this.itemId, NetbackupJobitemsFolder));

        this.children = menuItems;

        return menuItems;
    }

    async getChildren() {
        let menuItems = [];
        menuItems.push(...(await this._get()));

        return menuItems;
    }

    async getChildrenAcl() {
        return await filterChildren(this, NetbackupJobitemsFolder);
    }
}

export class NetbackupDevicemappingPage extends NetbackupSingleItemPage {
    title: string = 'Mapping';
    itemId: string;

    async getPage() {
        let title = 'Mapping';
        let tabs: Tab[] = [];

        // Category mapping
        const mappings = [
            { subsystem: 'host', childSubsystem: 'volume', title: 'Host2Volume', headers: ['Host', 'Volume'] },
            { subsystem: 'stu', childSubsystem: 'pool', title: 'STU2DiskPools', headers: ['STU', 'Pool'] },
            { subsystem: 'stu', childSubsystem: 'mediaserver', title: 'STU2MediaServers', headers: ['STU', 'Mediaserver'] },
            { subsystem: 'tapelibrary', childSubsystem: 'tapedrive', title: 'Library2Drives', headers: ['Library', 'Drive'] },
            { subsystem: 'tapepool', childSubsystem: 'tape', title: 'Pool2Tapes', headers: ['Pool', 'Tape'] },
            { subsystem: 'tapelibrary', childSubsystem: 'tape', title: 'Library2Tapes', headers: ['Library', 'Tape'] }
        ];

        for (const mappingConfig of mappings) {
            const tab = await this.createMappingTab(mappingConfig);
            if (tab) tabs.push(tab);
        }

        this.page = new Page(title, tabs);
        return this.page;
    }

    private async createMappingTab({ subsystem, childSubsystem, title, headers }: { subsystem: string, childSubsystem: string, title: string, headers: string[]; }) {
        // Loading data
        const items = await this.objectItemsRepository.find({
            relations: {
                children: { _child: true },
                parents: { _parent: true },
                hw_type_entity: true
            },
            where: {
                hw_type_entity: { class: ClassKey.BACKUP },
                subsystem,
                parents: {
                    _parent: {
                        subsystem: 'device',
                        item_id: this.itemId || undefined
                    }
                },
                children: {
                    _child: { subsystem: childSubsystem }
                }
            }
        });

        //Generating child item IDs
        let childIds: string[] = [];
        for (const item of items) {
            const children = item.children.filter(child => child._child.subsystem === childSubsystem);
            childIds = childIds.concat(children.map(child => child.child));
        }

        // Filtration via ACL
        childIds = await ACLCheck.filterItemsWithRequest(this.request, childIds);

        // Creating a table
        const table = new Table()
            .addHeader({ value: headers[0] })
            .addHeader({ value: headers[1], trim: false });

        for (const item of items) {
            const children = item.children.filter(child => child._child.subsystem === childSubsystem && childIds.includes(child.child));

            const childUrls = children.map(child => URL.generate(child._child.hw_type, childSubsystem, child._child.item_id));

            const childLabels = children.map(child => child._child.label);

            if (children.length > 0) {
                table.addRow([
                    { order: 0, value: item.label, url: URL.generate(item.hw_type, subsystem, item.item_id) },
                    { order: 1, value: childLabels, url: childUrls }
                ]);
            }
        }

        table.setOrientation('vertical');
        table.sortByIndex(0, false, true);
        table.setBoxExport("mapping");

        return {
            title,
            content: [table.generateBox()]
        };
    }
}


export class NetbackupJobitemsFolder extends NetbackupItemsFolder {
    subsystem: string = 'job';
}

export class NetbackupJobactivityPage extends NetbackupSingleItemPage {
    subsystem: string = 'job';

    async getPage() {
        let items = await this.objectItemsRepository.find({
            where: {
                hw_type: this.hwType, subsystem: this.subsystem, parents: {
                    parent: this.itemId
                }
            }, relations: {
                parents: {
                    _parent: true
                }
            }
        });

        const tabFactory = new TabFactory(ClassKey.BACKUP, HwTypeKey.NETBACKUP, this.subsystem, items.map(item => item.item_id));
        // tabFactory.addTab("Sum", { metric: "data_rate", default: MPDefault.LINE }, { label: 'Sum', setAggregated: true });
        tabFactory.addTab("Total", [
            { metric: "jobs_success", default: MPDefault.LINE },
            { metric: "jobs_fail", default: MPDefault.LINE },
            { metric: "jobs_active", default: MPDefault.LINE },
            { metric: "jobs_partial", default: MPDefault.LINE }
        ]
        );
        tabFactory.addTab("Job Success", { metric: "jobs_success", default: MPDefault.LINE }, { label: 'Jobs Success', setAggregated: true });
        tabFactory.addTab("Job Fail", { metric: "jobs_fail", default: MPDefault.LINE }, { label: 'Jobs Fail', setAggregated: true });
        tabFactory.addTab("Job Active", { metric: "jobs_active", default: MPDefault.LINE }, { label: 'Jobs Active', setAggregated: true });
        tabFactory.addTab("Job Partial", { metric: "jobs_partial", default: MPDefault.LINE }, { label: 'Jobs Partial', setAggregated: true });
        this.page = new Page("Activity", tabFactory.getTabs());
        return this.page;
    }
}

// TAPE POOL

export class NetbackupTapepoolFolder extends NetbackupSubsystemFolder {
    subsystem: string = 'Tapepool';
    itemId: string;

    async _get() {
        let menuItems = [];
        let path = this.hwType + `/${this.subsystem}-items` + (this.itemId !== null ? '?ids=' + this.itemId : '');
        menuItems.push(new MenuFolder("Items", path, this.hwType, this.subsystem + "-items", this.itemId, NetbackupTapepoolitemsFolder));
        this.children = menuItems;
        return menuItems;
    }
    async getChildren()    { return [...(await this._get())]; }
    async getChildrenAcl() { return await filterChildren(this, NetbackupTapepoolitemsFolder); }
}

export class NetbackupTapepoolitemsFolder extends NetbackupItemsFolder {
    subsystem: string = 'tapepool';
}

export class NetbackupTapepoolitemPage extends NetbackupSingleItemPage {
    subsystem: string = 'tapepool';

    async getPage() {
        let item = await this.objectItemsRepository.findOneBy({
            hw_type: this.hwType, subsystem: this.subsystem, item_id: this.itemId,
        });
        let title = this.subsystem + (item !== null ? item.label : this.itemId);
        const tabFactory = new TabFactory(ClassKey.BACKUP, HwTypeKey.NETBACKUP, this.subsystem, [item.item_id]);
        tabFactory.addTab("Tapes", [
            { metric: "tape_count", default: MPDefault.LINE },
            { metric: "tape_active", default: MPDefault.LINE },
        ]);
        this.page = new Page(title, tabFactory.getTabs());
        return this.page;
    }
}

// TAPE (single cartridge)

export class NetbackupTapeFolder extends NetbackupSubsystemFolder {
    subsystem: string = 'Tape';
    itemId: string;

    async _get() {
        let menuItems = [];
        let path = this.hwType + `/${this.subsystem}-items` + (this.itemId !== null ? '?ids=' + this.itemId : '');
        menuItems.push(new MenuFolder("Items", path, this.hwType, this.subsystem + "-items", this.itemId, NetbackupTapeitemsFolder));
        this.children = menuItems;
        return menuItems;
    }
    async getChildren()    { return [...(await this._get())]; }
    async getChildrenAcl() { return await filterChildren(this, NetbackupTapeitemsFolder); }
}

export class NetbackupTapeitemsFolder extends NetbackupItemsFolder {
    subsystem: string = 'tape';
}

export class NetbackupTapeitemPage extends NetbackupSingleItemPage {
    subsystem: string = 'tape';

    async getPage() {
        let item = await this.objectItemsRepository.findOneBy({
            hw_type: this.hwType, subsystem: this.subsystem, item_id: this.itemId,
        });
        let title = this.subsystem + (item !== null ? item.label : this.itemId);
        const tabFactory = new TabFactory(ClassKey.BACKUP, HwTypeKey.NETBACKUP, this.subsystem, [item.item_id]);
        // Real-time throughput (derived from jobs/catalog when this tape appears in a fragment)
        tabFactory.addTab("Total", [
            { metric: "read", default: MPDefault.READ_LINE },
            { metric: "write", default: MPDefault.WRITE_LINE },
        ]);
        tabFactory.addTab("Sum",   { metric: "data_rate", default: MPDefault.LINE });
        tabFactory.addTab("Read",  { metric: "read",  default: MPDefault.READ_LINE });
        tabFactory.addTab("Write", { metric: "write", default: MPDefault.WRITE_LINE });
        // Lifetime snapshots (the metric value is cumulative; UI can show abs or delta)
        tabFactory.addTab("Mounts",       { metric: "mounts",              default: MPDefault.LINE });
        tabFactory.addTab("Used",         { metric: "used",                default: MPDefault.LINE });
        tabFactory.addTab("Images",       { metric: "images",              default: MPDefault.LINE });
        tabFactory.addTab("Restores",     { metric: "restores",            default: MPDefault.LINE });
        tabFactory.addTab("Utilization",  { metric: "utilization",         default: MPDefault.LINE });
        this.page = new Page(title, tabFactory.getTabs());
        return this.page;
    }
}

// TAPE LIBRARY (robot)

export class NetbackupTapelibraryFolder extends NetbackupSubsystemFolder {
    subsystem: string = 'Tapelibrary';
    itemId: string;

    async _get() {
        let menuItems = [];
        let path = this.hwType + `/${this.subsystem}-items` + (this.itemId !== null ? '?ids=' + this.itemId : '');
        menuItems.push(new MenuFolder("Items", path, this.hwType, this.subsystem + "-items", this.itemId, NetbackupTapelibraryitemsFolder));
        this.children = menuItems;
        return menuItems;
    }
    async getChildren()    { return [...(await this._get())]; }
    async getChildrenAcl() { return await filterChildren(this, NetbackupTapelibraryitemsFolder); }
}

export class NetbackupTapelibraryitemsFolder extends NetbackupItemsFolder {
    subsystem: string = 'tapelibrary';
}

export class NetbackupTapelibraryitemPage extends NetbackupSingleItemPage {
    subsystem: string = 'tapelibrary';

    async getPage() {
        let item = await this.objectItemsRepository.findOneBy({
            hw_type: this.hwType, subsystem: this.subsystem, item_id: this.itemId,
        });
        let title = this.subsystem + (item !== null ? item.label : this.itemId);
        const tabFactory = new TabFactory(ClassKey.BACKUP, HwTypeKey.NETBACKUP, this.subsystem, [item.item_id]);
        tabFactory.addTab("Total", [
            { metric: "read", default: MPDefault.READ_LINE },
            { metric: "write", default: MPDefault.WRITE_LINE },
        ]);
        tabFactory.addTab("Sum",    { metric: "data_rate",    default: MPDefault.LINE });
        tabFactory.addTab("Drives", { metric: "drive_count",  default: MPDefault.LINE });
        tabFactory.addTab("Tapes",  { metric: "tape_count",   default: MPDefault.LINE });
        this.page = new Page(title, tabFactory.getTabs());
        return this.page;
    }
}

// TAPE DRIVE (LTO)

export class NetbackupTapedriveFolder extends NetbackupSubsystemFolder {
    subsystem: string = 'Tapedrive';
    itemId: string;

    async _get() {
        let menuItems = [];
        let path = this.hwType + `/${this.subsystem}-items` + (this.itemId !== null ? '?ids=' + this.itemId : '');
        menuItems.push(new MenuFolder("Items", path, this.hwType, this.subsystem + "-items", this.itemId, NetbackupTapedriveitemsFolder));
        this.children = menuItems;
        return menuItems;
    }
    async getChildren()    { return [...(await this._get())]; }
    async getChildrenAcl() { return await filterChildren(this, NetbackupTapedriveitemsFolder); }
}

export class NetbackupTapedriveitemsFolder extends NetbackupItemsFolder {
    subsystem: string = 'tapedrive';
}

export class NetbackupTapedriveitemPage extends NetbackupSingleItemPage {
    subsystem: string = 'tapedrive';

    async getPage() {
        let item = await this.objectItemsRepository.findOneBy({
            hw_type: this.hwType, subsystem: this.subsystem, item_id: this.itemId,
        });
        let title = this.subsystem + (item !== null ? item.label : this.itemId);
        const tabFactory = new TabFactory(ClassKey.BACKUP, HwTypeKey.NETBACKUP, this.subsystem, [item.item_id]);
        tabFactory.addTab("Total", [
            { metric: "read", default: MPDefault.READ_LINE },
            { metric: "write", default: MPDefault.WRITE_LINE },
        ]);
        tabFactory.addTab("Sum",   { metric: "data_rate", default: MPDefault.LINE });
        tabFactory.addTab("Mount Time", { metric: "mounts",   default: MPDefault.LINE });
        this.page = new Page(title, tabFactory.getTabs());
        return this.page;
    }
}

// JOB TABLE
export class NetbackupJobtablePage extends NetbackupSingleItemPage {
    subsystem: string = 'device';

    async getPage() {
        const itemsPropertiesRepository = getDataSource().getRepository(CustomTable);
        const customTableDefs = MetricsWrapper.getCustomTableDefinitions(ClassKey.BACKUP, HWTYPE, this.subsystem);
        const columns = ["client_name", "job_type", "policy_name", "lifecycle_policy", "schedule_type", "schedule_name", "start_time", "end_time", "duration"];

        const tableDefinitions: { [key: string]: string[] } = {
            jobtable_day:   columns,
            jobtable_week:  columns,
            jobtable_month: columns,
        };

        const tabTitles: { [key: string]: string } = {
            jobtable_day:   'Day',
            jobtable_week:  'Week',
            jobtable_month: 'Month',
        };

        let tabs: Tab[] = [];

        for (const tableName of Object.keys(tableDefinitions)) {
            let table = new Table();
            let jsonBody = await itemsPropertiesRepository.findOneBy({ item_id: this.itemId, table_name: tableName });
            if (jsonBody?.table_contents) {
                // Build flat metricDefinition from customTables properties for timestamp formatting
                const tableDef = customTableDefs?.[tableName];
                let metricDef: any = {};
                if (tableDef?.properties) {
                    for (const prop of tableDef.properties) {
                        const key = Object.keys(prop)[0];
                        metricDef[key] = prop[key];
                    }
                }
                let body = await getTableInfoFromJSON(JSON.parse(jsonBody.table_contents), tableDefinitions[tableName], metricDef);
                table.fillTableAtOnce(body.header, body.rows);
            }
            tabs.push({
                title: tabTitles[tableName],
                content: [table.generateBox()],
            });
        }

        this.page = new Page("Jobs Table", tabs);
        return this.page;
    }
}
