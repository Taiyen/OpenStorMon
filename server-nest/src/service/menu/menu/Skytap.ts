import { MenuFolder, MenuItem, MenuLink, Newable } from '@xormon/common/menuResponse.dto';
import { FourGraphBox, HeatmapBox, Page, Tab, TableBox, TextBox } from '@xormon/common/pageResponse.dto';
import { AbstractFolder, AbstractPage } from './AbstractMenu'
import { ConfigurationTable } from './ConfigurationTable';
import { Table } from './Table';
import { HealthStatus } from './HealthStatus';
import { URL } from './URL';
import { LinuxMetrics, LinuxServerPage } from './Linux';
import { BOX_TYPE, CHART_TYPE, GRAPH_INTERVAL, METRIC_AGGREGATE } from '@xormon/common/constants/pageResponse.constants';
import { ILike, IsNull, Like, Repository } from 'typeorm';
import { AgentMapping } from '@xormon/entity/agentMapping.entity';
import { getDataSource } from '@xormon/config/dataSource';
import { UNIT } from '@xormon/common/constants/subsystemMetricsResponse.constants';
import { Heatmap } from './Heatmap';
import { Top } from './Top';
import { ClassKey } from '@xormon/common/constants/class.constants';
import { Summary } from './Summary';
import { LogWrapper } from './LogWrapper';
import { LsDiskLineT, Multilin, PowerMetrics } from './Menu';
import { Color } from '@const/color.constants';
import { ItemPropertiesWrapper } from '@xormon/service/configuration/ItemPropertiesWrapper';

export class SkytapFolder extends AbstractFolder {
    hwType: string = 'skytap';
}

interface SkytapDiskInterface {
    id: string;
    size: string;
    type: string;
    controller: string;
    lun: string;
}

interface SkytapPublicIP {
    id: string;
    address: string;
}

interface SkytapNetworkInterface {
    id: string;
    ip: string;
    hostname: string;
    mac: string;
    services_count: number;
    services: any[];
    public_ips_count: number;
    public_ips: SkytapPublicIP[];
    vm_id: string;
    vm_name: string;
    status: string;
    network_id: string;
    network_name: string;
    network_url: string;
    network_type: string;
    network_subnet: string;
    nic_type: string;
}

export class SkytapRootFolder extends SkytapFolder {

    subRootFolders: Newable<AbstractFolder>[] = [SkytapLparFolder];

    async _get(isAcl: boolean = false) {
        let menuItems: MenuFolder[] = [];

        //menuItems.push(new MenuLink('Heatmap', this.hwType + '/heatmap', 'heatmap'));
        menuItems.push(new MenuLink('Totals', this.hwType + '/totals', 'totals'));
        menuItems.push(new MenuLink('Heatmap', this.hwType + '/heatmap', 'heatmap'));
        menuItems.push(new MenuLink('TOP', this.hwType + '/top', 'top'));
        menuItems.push(new MenuLink('ErrLog', this.hwType + '/errlog', 'errlog'));
        menuItems.push(new MenuLink('Multipath', this.hwType + '/multipath', 'multipath'));
        menuItems.push(new MenuLink('Filesystem', this.hwType + '/filesystem', 'filesystem'));
        //menuItems.push(new MenuLink('Health Status', this.hwType + '/health-status', 'health-status'));

        //menuItems.push(new MenuLink('Compute TOP', this.hwType + '/compute-top', 'compute-top'));

        const agent_items = await this.objectItemsRepository.find({
            where: {
                hw_type: "linux",
                subsystem: 'server',
                item_id: Like('skytap_%')
            }
        })

        const accounts = await this.objectItemsRepository.find({
            where: {
                hw_type: this.hwType,
                subsystem: 'account'
            },
            relations: {
                children: true
            }
        });

        if (agent_items.length && !isAcl) {
            menuItems.push(new MenuFolder('LPAR', this.hwType + '/lpar', 'skytap', 'server', 'linux', SkytapLparFolder));
        }

        for (const account of accounts) {
            if (account.children.length >= 1) {
                let path = this.hwType + '/account?ids=' + account.item_id;
                menuItems.push(new MenuFolder(account.label, path, this.hwType, 'account', account.item_id, SkytapAccountFolder));
            }
        }

        this.children = menuItems;

        return menuItems
    }

    async getChildren() {
        let menuItems = [];

        menuItems.push(...(await this._get()));
        return menuItems;
    }

    async getChildrenAcl() {
        return this._get(true);
    }
}
export class SkytapPage extends AbstractPage {
    hwType: string = 'skytap';
    rootFolder: Newable<AbstractFolder> = SkytapRootFolder;
    agentMappingRepository: Repository<AgentMapping> = getDataSource().getRepository(AgentMapping);
}

export class SkytapSubsystemFolder extends SkytapFolder {
    subsystem: string;
    itemId: string;

    constructor(itemId?: string) {
        super();
        if (itemId !== null) {
            this.itemId = itemId;
        }
    }
}

export abstract class SkytapSingleItemPage extends SkytapPage {
    subsystem: string;
}

export class SkytapErrlogPage extends SkytapPage {
    title: string = 'ErrLog';

    async getPage() {
        let title = 'ErrLog';
        let tabs = [];

        const logTable = await LogWrapper.aixTable(this.request, this.hwType);
        if (logTable) {
            tabs.push({
                title: 'ErrLog',
                help: {
                    url: "https://xormon.com/error-log-monitoring.php",
                    text: "How it works?"
                },
                content: [logTable],
            });
        }

        this.page = new Page(title, tabs);
        return this.page;
    }
}

export class SkytapMultipathPage extends SkytapPage {
    title: string = 'Multipath';
    async getPage() {
        let tabs: Tab[] = [];

        let lsdiskTable = new Table()
            .addHeader({ value: 'System' })
            .addHeader({ value: 'Disk name' })
            .addHeader({ value: 'Disk size[MB]' })
            .addHeader({ value: 'Disk ID', trim: false })
            .addHeader({ value: 'Path properties', trim: false, newLines: true })
            .addHeader({ value: 'Path info', trim: false, newLines: true })
            .addHeader({ value: 'Path status', trim: false, newLines: true })
            .addHeader({ value: 'Status' });

        const items = await this.objectItemsRepository.find({
            relations: {
                properties: true
            }, where: {
                item_id: Like('skytap_%'),
                hw_type: 'linux',
                subsystem: 'server',
                properties: {
                    property_name: "LSDISK"
                }
            }
        })

        for (const item of items) {

            if (item.properties[0]) {
                let lsdiskLines: { [item_id: string]: LsDiskLineT } = JSON.parse(item.properties[0].property_value);

                let itemIdMultiLine: {
                    [key: string]: LsDiskLineT
                } = {};

                for (const itemId in lsdiskLines) {

                    const line = lsdiskLines[itemId];

                    itemIdMultiLine[line.label] = itemIdMultiLine[line.label] ? itemIdMultiLine[line.label] : {
                        path_info: "",
                        path_prop: "",
                        path_stat: "",
                        status: "",
                        statusColor: "",
                        disk_size: ""
                    };

                    if (line && line.status) {
                        if (line.status.includes('OK')) {
                            itemIdMultiLine[line.label].statusColor = Color.status.ok;
                        }
                        else if (line.status.includes('Critical')) {
                            itemIdMultiLine[line.label].statusColor = Color.status.critical;
                        }
                        else if (line.status.includes('Warning')) {
                            itemIdMultiLine[line.label].statusColor = Color.status.warning;
                        }
                    } else {
                        line.status = "";
                    }

                    itemIdMultiLine[line.label].path_prop = !itemIdMultiLine[line.label].path_prop ? line.path_prop : itemIdMultiLine[line.label].path_prop + "\n" + line.path_prop;
                    itemIdMultiLine[line.label].path_info = !itemIdMultiLine[line.label].path_info ? line.path_info : itemIdMultiLine[line.label].path_info + "\n" + line.path_info;
                    itemIdMultiLine[line.label].path_stat = !itemIdMultiLine[line.label].path_stat ? line.path_stat : itemIdMultiLine[line.label].path_stat + "\n" + line.path_stat;
                    itemIdMultiLine[line.label].status = line.status;
                    itemIdMultiLine[line.label].disk_size = line.disk_size;
                }

                for (const key in itemIdMultiLine) {
                    lsdiskTable.addRow([
                        { order: 0, value: item.label, url: URL.generate('skytap', 'vm', item.item_id.replace("skytap_", "")) },
                        { order: 1, value: key },
                        { order: 2, value: +itemIdMultiLine[key].disk_size },
                        { order: 3, value: null },
                        { order: 4, value: itemIdMultiLine[key].path_prop },
                        { order: 5, value: itemIdMultiLine[key].path_info },
                        { order: 6, value: itemIdMultiLine[key].path_stat },
                        { order: 7, value: itemIdMultiLine[key].status.trim(), bgColor: itemIdMultiLine[key].statusColor },
                    ]);
                }
            }
        }

        lsdiskTable.sortByValues(7, ['Critical', 'Warning', 'OK'], true);
        tabs.push({
            title: 'AIX',
            help: {
                url: "https://xormon.com/multipath.php",
                text: "How it works?"
            },
            content: [
                lsdiskTable.generateBox(),
            ],
        });


        this.page = new Page(this.title, tabs);
        return this.page;

    }
}

export class SkytapFilesystemPage extends SkytapPage {
    title: string = 'Filesystem';

    async getPage() {
        let title = 'Filesystem';
        let tabs: Tab[] = [];

        let fs_usage = await this.objectItemsRepository.find({
            where: {
                hw_type: "linux",
                subsystem: 'fs',
                parents: {
                    parent: this.itemId
                }
            },
            relations: {
                parents: true
            }
        });

        // FS header
        let fsTable = new Table()
            .addHeader({ value: 'System' })
            .addHeader({ value: 'Filesystem' })
            .addHeader({ value: 'Total[GB]', number: true })
            .addHeader({ value: 'Used[GB]', number: true })
            .addHeader({ value: 'Available[GB]', number: true })
            .addHeader({ value: 'Usage[%]', number: true })
            .addHeader({ value: 'Mounted on' });

        const itemProperties = (await this.itemPropertiesRepository.find({
            where: {
                property_name: 'FS',
                item_id: ILike("skytap_%"),
                _item: {
                    deletedAt: IsNull()
                }
            },
            relations: {
                _item: true,
            }
        })).filter(ip => ip._item && ip._item.deletedAt === null);

        const items = await this.objectItemsRepository.find({
            where: {
                hw_type: 'skytap',
                subsystem: 'vm',
            }
        });

        for (const itemProperty of itemProperties) {
            let fsLines: { [item_id: string]: { total: string; used: string; label: string; available: string; usage: string; mounted_on: string } } = JSON.parse(itemProperty.property_value);
            for (const itemId in fsLines) {
                const line = fsLines[itemId];
                const skytapItemId = itemProperty.item_id.replace(/^skytap_/, '');
                const lpar = items.find(i => i.item_id === skytapItemId);
                const lparLabel = lpar ? lpar.label : itemProperty.item_id;
                fsTable.addRow([
                    { order: 0, value: lparLabel, url: URL.generate('skytap', 'vm', itemProperty.item_id.replace("skytap_", "")) },
                    { order: 1, value: line.label },
                    { order: 2, value: line.total ? +line.total.replace(/^(\d+\.\d).*$/, '$1') : "" },
                    { order: 3, value: line.used ? +line.used.replace(/^(\d+\.\d).*$/, '$1') : "" },
                    { order: 4, value: line.available ? +line.available.replace(/^(\d+\.\d).*$/, '$1') : "" },
                    { order: 5, value: line.usage ? +line.usage : "" },
                    { order: 6, value: line.mounted_on },
                ]);
            }
        }

        fsTable.sortByIndex(5);
        tabs.push({
            title: 'FS',
            help: {
                url: "https://xormon.com/filesystem-monitoring.php",
                text: "How it works?"
            },
            content: [
                fsTable.generateBox(),
            ],
        });

        const items_fs = await this.objectItemsRepository.find({
            where: {
                hw_type: 'linux',
                subsystem: 'server',
            }
        });

        if (fs_usage.length >= 1) {

            const itemIds = fs_usage.map(fs_usage_p => fs_usage_p.item_id);
            const skytapItemIds = itemIds.filter(id => id.startsWith("skytap_"));
            //const mountedOn = await ItemPropertiesWrapper.getProperty(skytapItemIds, 'mounted_on');
            const filesystem_label = await ItemPropertiesWrapper.getProperty(itemIds, 'filesystem');


            const lparLabels = skytapItemIds.map(itemId => {
                const fsItem = fs_usage.find(fs => fs.item_id === itemId);
                const parentId = fsItem?.parents?.[0]?.parent ?? null;
                const parentItem = items_fs.find(i => i.item_id === parentId);
                return {
                    label: parentItem ? parentItem.label : (parentId ?? "Unknown"),
                    itemId: parentItem ? parentItem.item_id : (parentId ?? "Unknown")
                };
            });

            tabs.push({
                title: 'Total',
                help: {
                    url: "https://xormon.com/filesystem-monitoring.php",
                    text: "How it works?"
                },
                content: [
                    {
                        type: BOX_TYPE.FourGraphBox,
                        metrics: [
                            await new PowerMetrics.FsTotal().init()
                        ],
                        uuids: skytapItemIds,
                        interval: GRAPH_INTERVAL.day,
                        aggregated: true,
                        label: 'Mounted on',
                        properties: [
                            {
                                label: "Filesystem",
                                search: true,
                                values: filesystem_label
                            },
                            {
                                label: "System",
                                values: Object.fromEntries(
                                    lparLabels.map((item, index) => {
                                        return [
                                            skytapItemIds[index],
                                            {
                                                value: item.label,
                                                url: item.itemId !== "Unknown" ? URL.generate('skytap', "vm", item.itemId.replace("skytap_", "")) : undefined
                                            }
                                        ];
                                    })
                                )
                            }
                        ]
                    } as unknown as FourGraphBox,
                ],
            });

            tabs.push({
                title: 'Used',
                help: {
                    url: "https://xormon.com/filesystem-monitoring.php",
                    text: "How it works?"
                },
                content: [
                    {
                        type: BOX_TYPE.FourGraphBox,
                        metrics: [
                            await new PowerMetrics.FsUsed().init()
                        ],
                        uuids: skytapItemIds,
                        interval: GRAPH_INTERVAL.day,
                        aggregated: true,
                        label: 'Mounted on',
                        properties: [
                            {
                                label: "Filesystem",
                                search: true,
                                values: filesystem_label
                            },
                            {
                                label: "System",
                                values: Object.fromEntries(
                                    lparLabels.map((item, index) => {
                                        return [
                                            skytapItemIds[index],
                                            {
                                                value: item.label,
                                                url: item.itemId !== "Unknown" ? URL.generate('skytap', "vm", item.itemId.replace("skytap_", "")) : undefined
                                            }
                                        ];
                                    })
                                )
                            }
                        ]
                    } as unknown as FourGraphBox,
                ],
            });

            tabs.push({
                title: 'Available',
                help: {
                    url: "https://xormon.com/filesystem-monitoring.php",
                    text: "How it works?"
                },
                content: [
                    {
                        type: BOX_TYPE.FourGraphBox,
                        metrics: [
                            await new PowerMetrics.FsAvailable().init()
                        ],
                        uuids: skytapItemIds,
                        interval: GRAPH_INTERVAL.day,
                        aggregated: true,
                        label: 'Mounted on',
                        properties: [
                            {
                                label: "Filesystem",
                                search: true,
                                values: filesystem_label
                            },
                            {
                                label: "System",
                                values: Object.fromEntries(
                                    lparLabels.map((item, index) => {
                                        return [
                                            skytapItemIds[index],
                                            {
                                                value: item.label,
                                                url: item.itemId !== "Unknown" ? URL.generate('skytap', "vm", item.itemId.replace("skytap_", "")) : undefined
                                            }
                                        ];
                                    })
                                )
                            }
                        ]
                    } as unknown as FourGraphBox,
                ],
            });

            tabs.push({
                title: 'Usage %',
                help: {
                    url: "https://xormon.com/filesystem-monitoring.php",
                    text: "How it works?"
                },
                content: [
                    {
                        type: BOX_TYPE.FourGraphBox,
                        metrics: [
                            await new PowerMetrics.FsUsage().init()
                        ],
                        uuids: skytapItemIds,
                        interval: GRAPH_INTERVAL.day,
                        aggregated: true,
                        label: 'Mounted on',
                        properties: [
                            {
                                label: "Filesystem",
                                search: true,
                                values: filesystem_label
                            },
                            {
                                label: "System",
                                values: Object.fromEntries(
                                    lparLabels.map((item, index) => {
                                        return [
                                            skytapItemIds[index],
                                            {
                                                value: item.label,
                                                url: item.itemId !== "Unknown" ? URL.generate('skytap', "vm", item.itemId.replace("skytap_", "")) : undefined
                                            }
                                        ];
                                    })
                                )
                            }
                        ]
                    } as unknown as FourGraphBox,
                ],
            });
        }

        this.page = new Page(title, tabs);
        return this.page;
    }
}

export class SkytapTotalsPage extends SkytapPage {

    async getPage() {
        let servers = await this.objectItemsRepository.find({
            where: {
                hw_type: this.hwType,
                subsystem: "vm",
                parents: {
                    parent: this.itemId ? this.itemId : undefined
                }
            },
            relations: {
                agent: true
            }
        });

        servers = servers.filter((item) => item.agent);

        const ids = servers.map(i => i.agent.agent_id);

        let tabs: Tab[] = [];
        let title = "Totals"

        tabs.push({
            title: 'CPU Phys',
            help: {
                url: "https://xormon.com/IBM-Power-CPU-monitoring.php",
                text: "How it works?"
            },
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new LinuxMetrics.Metric('server', 'cpu_physical')
                            .getAggrGraph(CHART_TYPE.area, true, 0, METRIC_AGGREGATE.items)
                    ],
                    uuids: ids,
                    aggregated: true,
                } as FourGraphBox,
            ],
        });

        tabs.push({
            title: 'CPU Usage',
            help: {
                url: "https://xormon.com/IBM-Power-CPU-monitoring.php",
                text: "How it works?"
            },
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new LinuxMetrics.Metric('server', 'cpu_core')
                            .getGraph(CHART_TYPE.area, true, 1, Color.metric.primary),
                    ],
                    uuids: ids,
                    aggregated: true,
                    skipNull: true,
                } as FourGraphBox,
            ],
        });

        tabs.push({
            title: 'CPU %',
            help: {
                url: "https://xormon.com/IBM-Power-CPU-monitoring.php",
                text: "How it works?"
            },
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new LinuxMetrics.Metric('server', 'cpu_util')
                            .getAggrGraph(CHART_TYPE.line, false, 0, METRIC_AGGREGATE.items)
                    ],
                    uuids: ids,
                    aggregated: true,
                } as FourGraphBox,
            ],
        });

        tabs.push({
            title: 'Memory Used %',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new LinuxMetrics.Metric('server', 'mem_util')
                            .getAggrGraph(CHART_TYPE.line, false, 0, METRIC_AGGREGATE.items)
                    ],
                    uuids: ids,
                    aggregated: true,
                } as FourGraphBox,
            ],
        });

        tabs.push({
            title: 'Memory Used',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new LinuxMetrics.Metric('server', 'mem_used')
                            .getAggrGraph(CHART_TYPE.area, true, 0)
                    ],
                    uuids: ids,
                    aggregated: true,
                } as FourGraphBox,
            ],
        });

        tabs.push({
            title: 'Memory Free',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new LinuxMetrics.Metric('server', 'mem_free')
                            .getAggrGraph(CHART_TYPE.area, true, 0)
                    ],
                    uuids: ids,
                    aggregated: true,
                } as FourGraphBox,
            ],
        });

        this.page = new Page(title, tabs);
        return this.page;
    }

}

export class SkytapEnvironmenttotalsPage extends SkytapTotalsPage {
    withItemId: boolean = true;
}

export class SkytapHeatmapPage extends SkytapPage {


    async getPage() {
        let tabs: Tab[] = [];

        let servers = await this.objectItemsRepository.find({
            where: {
                hw_type: this.hwType,
                subsystem: "vm",
            },
            relations: {
                agent: true
            }
        });

        servers = servers.filter((item) => item.agent);
        const heatmapBox = await new Heatmap('skytap', 'vm', true).computedHeatmapBox(ClassKey.CLOUD, this.request);
        tabs.push({
            title: 'Heatmap',
            content:
                Object.values(heatmapBox)
            ,
        });

        let vmTable = new Table()
            .addHeader({ value: 'VM' })
            .addHeader({ value: 'CPU', unit: UNIT.percent, number: true, styleClass: 'heatmap' })
            .addHeader({ value: 'Memory', unit: UNIT.percent, number: true, styleClass: 'heatmap' });



        const cpuMetrics = (heatmapBox.heatmapBox as HeatmapBox).metrics.find(m => m.metric === 'cpu_util')?.items;
        const memMetrics = (heatmapBox.heatmapBox as HeatmapBox).metrics.find(m => m.metric === 'mem_util')?.items;

        if (cpuMetrics && memMetrics) {
            for (const vm of servers) {
                const cpu_utilization = cpuMetrics.find(i => i.url.includes(vm.item_id));
                const mem_utilization = memMetrics.find(i => i.url.includes(vm.item_id));

                vmTable.addRow([
                    { order: 0, value: vm.label ? vm.label : null, url: vm ? URL.generate(this.hwType, vm.subsystem, vm.item_id) : undefined },
                    { order: 2, value: cpu_utilization ? cpu_utilization.percent : null },
                    { order: 3, value: mem_utilization ? mem_utilization.percent : null },
                ]);
            }
        }

        vmTable.sortByIndex(1);
        vmTable.setBoxExport("skytap-vm-heatmap");
        tabs.push({
            title: 'VM table',
            content: [
                vmTable.generateBox(),
            ],
        });


        this.page = new Page("Heatmap", tabs);
        return this.page;
    }
}

export class SkytapTopPage extends SkytapPage {
    title: string = 'VM TOP';
    withItemId: boolean = true;
    async getPage() {

        let servers = await this.objectItemsRepository.find({
            where: {
                hw_type: this.hwType,
                subsystem: "vm",
            },
            relations: {
                agent: true
            }
        });

        servers = servers.filter((item) => item.agent);

        const top = new Top();
        top.setItemIds(servers.map(i => i.agent.agent_id));
        top.setSubsystem('linux', 'server');
        top.setAcl(this.request);

        const tabs = await top.genTabs();
        this.page = new Page(this.title, tabs);
        return this.page;
    }
}
export class SkytapConfigurationPage extends SkytapPage {
    title: string = 'Configuration';

    async getPage() {
        let title = 'Configuration';
        let tabs: Tab[] = [];

        this.page = new Page(title, tabs);
        return this.page;
    }
}

export class SkytapAccountFolder extends SkytapSubsystemFolder {

    subsystem: string = "account";

    async getChildren() {
        let menuItems = [];
        const items = await this.fetchItemChildren("environment");

        let path = this.hwType + '/environments?ids=' + this.itemId;
        menuItems.push(new MenuFolder("Environments", path, 'skytap', 'environment', this.itemId, SkytapEnvironmentsFolder));
        this.children = menuItems;

        return menuItems;
    }

}

export class SkytapEnvironmentsFolder extends SkytapFolder {
    subsystem: string = "environment";

    async getChildren() {
        let menuItems = [];

        const children = await this.fetchItemChildren("environment")

        const items = [];
        for (const child of children) {
            items.push(child._child);
        }

        for (let item of items) {
            let path = this.hwType + '/environment?ids=' + item.item_id;
            menuItems.push(new MenuFolder(item.label, path, 'skytap', 'environment', item.item_id, SkytapEnvironmentFolder));
        }

        this.children = menuItems;

        return menuItems;
    }
}

export class SkytapEnvironmentFolder extends SkytapSubsystemFolder {
    async getChildren() {
        let menuItems = [];

        const children = await this.fetchItemChildren("vm");

        const items = [];
        for (const child of children) {
            items.push(child._child);
        }

        menuItems.push(new MenuLink("Totals", this.hwType + '/environment-totals?item_id=' + this.itemId, 'environment-totals', this.itemId));
        menuItems.push(new MenuLink("Configuration", this.hwType + '/environment-configuration?item_id=' + this.itemId, 'environment-configuration', this.itemId));

        if (children.length) {
            let path = this.hwType + '/vm?ids=' + this.itemId;
            menuItems.push(new MenuFolder("Skytap VMs", path, 'skytap', 'vmfolder', this.itemId, SkytapVmFolder));
        }

        return menuItems;
    }
}

export class SkytapVmFolder extends SkytapSubsystemFolder {
    async getChildren() {
        let menuItems = [];

        const children = await this.fetchItemChildren("vm");

        const items = [];
        for (const child of children) {
            items.push(child._child);
        }

        for (const item of items) {
            let path = this.hwType + '/vm?item_id=' + item.item_id;
            menuItems.push(new MenuLink(item.label, path, 'vm', item.item_id));
        }

        return menuItems;
    }
}

export class SkytapVmPage extends SkytapSingleItemPage {
    subsystem: string = 'vm';
    withItemId: boolean = true;

    async getPage() {
        let item = await this.objectItemsRepository.findOneBy({
            hw_type: this.hwType,
            subsystem: this.subsystem,
            item_id: this.itemId,
        });
        let title = 'Skytap VM ' + (item !== null ? item.label : this.itemId);
        let tabs: Tab[] = [];

        let vmTable = new ConfigurationTable([this.itemId], ['architecture', 'guestOS', 'guestOS_version', 'runstate', 'rate_limited', 'supports_multicore', 'cpus_per_socket'], ['environment']);

        const confTextBox = new TextBox();
        confTextBox.text = "Configuration";
        confTextBox.styleClass = "h2";

        let policyVmTable = new ConfigurationTable([this.itemId], [
            'policy_cpus_max',
            'policy_cpus_min',
            'policy_memory_max',
            'policy_memory_min',
            'policy_entitled_capacity_max',
            'policy_entitled_capacity_min',
        ], ['environment']);

        const policyTextBox = new TextBox();
        policyTextBox.text = "Policy";
        policyTextBox.styleClass = "h2";

        let settingsVmTable = new ConfigurationTable([this.itemId], [
            'settings_cpus_current',
            'settings_memory_current',
            'settings_memory_max',
            'settings_memory_min',
            'entitled_capacity_current',
            'entitled_capacity_max',
            'entitled_capacity_min',
        ], ['environment']);

        const settingsTextBox = new TextBox();
        settingsTextBox.text = "Settings";
        settingsTextBox.styleClass = "h2";

        let currentRunningConfigVmTable = new ConfigurationTable([this.itemId], [
            "cpus",
            "memory",
            "max_memory",
            "min_memory",
            "entitled_capacity_current",
            "entitled_capacity_max",
            "entitled_capacity_min",
        ], ['environment']);

        const currentRunningConfigTextBox = new TextBox();
        currentRunningConfigTextBox.text = "Running Configuration";
        currentRunningConfigTextBox.styleClass = "h2";

        vmTable.setItemLabel("VM");
        policyVmTable.setItemLabel("VM");
        settingsVmTable.setItemLabel("VM");
        currentRunningConfigVmTable.setItemLabel("VM");

        const agenTextBox = new TextBox();
        agenTextBox.text = "To see performance data for this Skytap VM, install our OS Agent on this VM from: https://xormon.com/";
        agenTextBox.styleClass = "st";

        tabs.push({
            title: 'Agent Info',
            content: [
                agenTextBox
            ],
        });

        tabs.push({
            title: 'VM Configuration',
            content: [
                confTextBox,
                await vmTable.generate(true),
                policyTextBox,
                await policyVmTable.generate(true),
                settingsTextBox,
                await settingsVmTable.generate(true),
                currentRunningConfigTextBox,
                await currentRunningConfigVmTable.generate(true)
            ],
        });

        const vm = await this.objectItemsRepository.findOne({
            where: {
                item_id: this.itemId,
            },
            relations: {
                properties: true,
            }
        });

        if (vm?.properties) {
            const diskProp = vm.properties.find(p => p.property_name === "disks");
            const interfacesProp = vm.properties.find(p => p.property_name === "interfaces");
            if (diskProp && diskProp.property_value) {
                const disks: SkytapDiskInterface[] = JSON.parse(diskProp.property_value);

                const diskTable = new Table()
                    .addHeader({ value: "VM" })
                    .addHeader({ value: "Disk ID" })
                    .addHeader({ value: "Size [GB]" })
                    .addHeader({ value: "Type" })
                    .addHeader({ value: "Controller" })
                    .addHeader({ value: "Lun" })

                for (const disk of disks) {
                    diskTable.addRow([
                        { order: 0, value: vm.label, url: URL.generate('skytap', "vm", vm.item_id) },
                        { order: 1, value: disk.id },
                        { order: 2, value: parseInt(disk.size) / 1024 },
                        { order: 3, value: disk.type },
                        { order: 4, value: disk.controller },
                        { order: 5, value: disk.lun },
                    ])
                }

                tabs.push({
                    title: "Disks",
                    content: [diskTable.generateBox()]
                })
            }
            if (interfacesProp && interfacesProp.property_value) {
                const interfaces: SkytapNetworkInterface[] = JSON.parse(interfacesProp.property_value);

                const networkTable = new Table()
                    .addHeader({ value: "VM" })
                    .addHeader({ value: "Network Name" })
                    .addHeader({ value: "Hostname" })
                    .addHeader({ value: "IP Address" })
                    .addHeader({ value: "Network Subnet" })
                    .addHeader({ value: "Mac Address" })
                    .addHeader({ value: "External IP" })
                    .addHeader({ value: "Type" })

                for (const network of interfaces) {
                    networkTable.addRow([
                        { order: 0, value: vm.label, url: URL.generate('skytap', "vm", vm.item_id) },
                        { order: 1, value: network.network_name },
                        { order: 2, value: network.hostname },
                        { order: 3, value: network.ip },
                        { order: 4, value: network.network_subnet },
                        { order: 5, value: network.mac },
                        { order: 6, value: network.public_ips ? network.public_ips.map(ip => ip.address).join(", ") : "" },
                        { order: 7, value: network.network_type },
                    ])
                }

                tabs.push({
                    title: "Network Interfaces",
                    content: [networkTable.generateBox()]
                })
            }
        }

        const summary = await (new Summary(this.itemId, this.request)).gen();


        this.page = new Page(title, [summary, ...tabs]);
        return this.page;
    }
}

export class SkytapEnvironmentconfigurationPage extends SkytapSingleItemPage {
    subsystem: string = 'vm';
    withItemId: boolean = true;

    async getPage() {

        const title = 'Configuration';
        const tabs: Tab[] = [];

        const vms = await this.fetchChildrenBySubsystem("vm", true);

        const environmentTable = new ConfigurationTable([this.itemId],
            [
                "region",
                "region_backend",
                "runstate",
                "rate_limited",
                "suspend_on_idle",
                "suspend_at_time",
                "vm_count",
                "svms",
                "licensed_vm_count",
                "network_count",
                "shutdown_on_idle",
                "shutdown_at_time",
                "can_lock",
                "environment_lock",
            ]
        )

        const vmTable = new ConfigurationTable(vms.map(c => c.item_id),
            [
                "architecture",
                "guestOS",
                "guestOS_version",
                "runstate",
                "rate_limited",
                "cpus",
                "memory",
                "memory_max",
                "memory_min",
                "entitled_capacity_current",
                "entitled_capacity_max",
                "entitled_capacity_min",
                "supports_multicore",
                "cpus_per_socket",

            ],
            ["environment"]
        )

        const networkTable = new Table().addHeaderKeys([
            "VM",
            "Network Name",
            "Hostname",
            "IP Address",
            "Network Subnet",
            "Mac Address",
            "External IP",
            "Type"
        ]);

        const diskTable = new Table().addHeaderKeys([
            "VM",
            "Disk ID",
            "Size [GB]",
            "Type",
            "Controller",
            "Lun"
        ]);

        for (const vm of vms) {

            if (vm.properties) {
                const diskProp = vm.properties.find(p => p.property_name === "disks");
                const interfacesProp = vm.properties.find(p => p.property_name === "interfaces");
                if (diskProp && diskProp.property_value) {
                    const disks: SkytapDiskInterface[] = JSON.parse(diskProp.property_value);


                    for (const disk of disks) {
                        diskTable.addRow([
                            { order: 0, value: vm.label, url: URL.generate('skytap', "vm", vm.item_id) },
                            { order: 1, value: disk.id },
                            { order: 2, value: parseInt(disk.size) / 1024 },
                            { order: 3, value: disk.type },
                            { order: 4, value: disk.controller },
                            { order: 5, value: disk.lun },
                        ])
                    }
                }
                if (interfacesProp && interfacesProp.property_value) {
                    const interfaces: SkytapNetworkInterface[] = JSON.parse(interfacesProp.property_value);
                    for (const network of interfaces) {
                        networkTable.addRow([
                            { order: 0, value: vm.label, url: URL.generate('skytap', "vm", vm.item_id) },
                            { order: 1, value: network.network_name },
                            { order: 2, value: network.hostname },
                            { order: 3, value: network.ip },
                            { order: 4, value: network.network_subnet },
                            { order: 5, value: network.mac },
                            { order: 6, value: network.public_ips ? network.public_ips.map(ip => ip.address).join(", ") : "" },
                            { order: 7, value: network.network_type },
                        ])
                    }

                }
            }
        }


        vmTable.setItemLabel("Power VM");
        tabs.push({
            title: "Power Environment",
            content: [await environmentTable.generate()]
        })
        tabs.push({
            title: "Power VM",
            content: [await vmTable.generate()]
        })

        if (!diskTable.isEmpty()) {
            tabs.push({
                title: "Disks",
                content: [diskTable.generateBox()]
            })
        }

        if (!networkTable.isEmpty()) {
            tabs.push({
                title: "Network Interfaces",
                content: [networkTable.generateBox()]
            })
        }

        this.page = new Page(title, tabs);
        return this.page;
    }
}

export class SkytapEnvironmenthealthstatusPage extends SkytapErrlogPage {
    healthStatusSubsystem: string = "vm";
};


export class SkytapLparFolder extends SkytapFolder {
    async getChildren() {
        let menuItems = [];
        const agent_items = await this.objectItemsRepository.find({
            where: {
                hw_type: "linux",
                subsystem: 'server',
                item_id: Like('skytap_%')
            },
            order: {
                label: 'ASC'
            }

        });

        for (const agent of agent_items) {
            let path = this.hwType + '/lpar?item_id=' + agent.item_id;
            menuItems.push(new MenuLink(agent.label, path, 'lpar', agent.item_id));
        }
        return menuItems;
    }
}


export class SkytapLparPage extends SkytapSingleItemPage {
    subsystem: string = 'server';
    withItemId: boolean = true;

    async getPage() {
        return new LinuxServerPage(this.itemId, this.request).getPage();
    }
}