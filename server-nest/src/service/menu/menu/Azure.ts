import { MenuFolder, MenuItem, MenuLink, Newable } from "@xormon/common/menuResponse.dto";
import { ChartType, FourGraphBox, MetricAggregate, Page, Tab, Metric } from "@xormon/common/pageResponse.dto";
import { getDataSource } from "@xormon/config/dataSource";
import { ItemProperty } from "@xormon/entity/itemProperty.entity";
import { ItemRelation } from "@xormon/entity/itemRelation.entity";
import { ObjectItem } from "@xormon/entity/objectItem.entity";
import { ConfigurationTable } from "./ConfigurationTable";
import { ACLCheck } from "@xormon/service/acl/ACLCheck";
import { BOX_TYPE, CHART_TYPE, METRIC_AGGREGATE } from "@xormon/common/constants/pageResponse.constants";
import { MetricsWrapper } from "@xormon/service/metrics/MetricsWrapper";
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { ClassKey } from '@xormon/common/constants/class.constants';
import { Heatmap } from "./Heatmap";
import { Table } from "./Table";
import { UNIT } from "@xormon/common/constants/subsystemMetricsResponse.constants";
import { URL } from './URL';
import { AbstractFolder, AbstractPage } from "./AbstractMenu";
import { Color } from "@const/color.constants";
import { MPDefault, TabFactory } from "./TabFactory";
import { filterChildren } from '../utils';
import { Summary } from "./Summary";


export class AzureFolder extends AbstractFolder {
    hwType: string = 'azure';
}

export class AzurePage extends AbstractPage {
    hwType: string = 'azure';
    rootFolder: Newable<AbstractFolder> = AzureRootFolder;
}

export class AzureSubsystemFolder extends AzureFolder {
    subsystem: string;
    itemId: string;

    constructor(itemId?: string) {
        super();
        if (itemId !== null) {
            this.itemId = itemId;
        }
    }
}

export abstract class AzureSingleItemPage extends AzurePage {
    subsystem: string;
}

export class AzureRootFolder extends AzureFolder {

    async _get() {
        let menuItems: MenuFolder[] = [];

        menuItems.push(new MenuLink('Heatmap', this.hwType + '/heatmap', 'heatmap'));
        menuItems.push(new MenuLink('Configuration', this.hwType + '/configuration', 'configuration'));
        menuItems.push(new MenuLink('Statuses', this.hwType + '/statuses', 'statuses'));
        menuItems.push(new MenuLink('VM Totals', this.hwType + '/vm-totals', 'vm-totals'));
        //menuItems.push(new MenuLink('Overview', this.hwType + '/overview', 'overview'));

        let managementGroups = await this.objectItemsRepository.find({
            where: {
                hw_type: this.hwType,
                subsystem: 'mgroup'
            },
            relations: {
                children: true
            }
        });

        for (let mgroup of managementGroups) {
            if (mgroup.children.length >= 1) {
                let path = this.hwType + '/mgroup?ids=' + mgroup.item_id;
                menuItems.push(new MenuFolder(mgroup.label, path, this.hwType, 'mgroup', mgroup.item_id, AzureMgroupFolder));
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
        return this._get();
    }
}

export class AzureConfigurationPage extends AzurePage {
    title: string = 'Configuration';

    async getPage() {
        let title = 'Configuration';
        let tabs: Tab[] = [];

        let vms = await this.objectItemsRepository.findBy({ hw_type: 'azure', subsystem: 'vm' });
        // ACL filter
        vms = await ACLCheck.filterObjectItemsWithRequest(this.request, vms);
        let vmTable = new ConfigurationTable(vms.map(vm => vm.item_id), ["location", "ip_address", "instance_size", "disk_size", "os", "state"], ['mgroup', 'subscription', "rgroup"]);
        vmTable.setItemLabel("VM");
        vmTable.setAcl(this.request);

        tabs.push({
            title: 'Azure VM Configuration',
            content: [await vmTable.generate()],
        });

        this.page = new Page(title, tabs);
        return this.page;
    }
}

export class AzureMgroupFolder extends AzureSubsystemFolder {

    subsystem: string = "mgroup";

    async getChildren() {
        let menuItems = [];

        menuItems.push(new MenuLink('VM Totals', this.hwType + '/vm-mgroup-totals?item_id=' + this.itemId, 'vm-mgroup-totals', undefined, true));

        const items = await this.objectItemsRepository.find({
            where: {
                subsystem: 'subscription',
                parents: {
                    parent: this.itemId
                }
            }, relations: {
                parents: true
            }
        })

        for (let item of items) {
            let path = this.hwType + '/subscription?ids=' + item.item_id;
            menuItems.push(new MenuFolder(item.label, path, 'azure', 'subscription', item.item_id, AzureSubscriptionFolder));
        }

        this.children = menuItems;

        return menuItems;
    }

}


export class AzureSubscriptionFolder extends AzureSubsystemFolder {

    subsystem: string = "subscription";

    async getChildren() {
        let menuItems = [];

        menuItems.push(new MenuLink('VM Totals', this.hwType + '/vm-subscription-totals?item_id=' + this.itemId, 'vm-subscription-totals', undefined, true));

        const items = await this.objectItemsRepository.find({
            where: {
                subsystem: 'rgroup',
                parents: {
                    parent: this.itemId
                }
            }, relations: {
                parents: true,
                children: true
            }
        })

        for (let item of items) {
            if (item.children && item.children.length > 0) {
                let path = this.hwType + '/rgroup?ids=' + item.item_id;
                menuItems.push(new MenuFolder(item.label, path, 'azure', 'rgroup', item.item_id, AzureRgroupFolder));
            }
        }

        this.children = menuItems;

        return menuItems;
    }

}

export class AzureRgroupFolder extends AzureSubsystemFolder {

    subsystem: string = "rgroup";

    async getChildren() {
        let menuItems = [];


        const vms = await this.objectItemsRepository.find({
            where: {
                subsystem: 'vm',
                parents: {
                    parent: this.itemId
                }
            }, relations: {
                parents: true
            }
        });
        if (vms.length > 0) {
            menuItems.push(new MenuLink('VM Totals', this.hwType + '/vm-rgroup-totals?item_id=' + this.itemId, 'vm-rgroup-totals', undefined, true));
            let path = this.hwType + '/vm?ids=' + this.itemId;
            menuItems.push(new MenuFolder("VM", path, this.hwType, this.subsystem, this.itemId, AzureVmFolder));
        }
        const accounts = await this.objectItemsRepository.find({
            where: {
                subsystem: 'account',
                parents: {
                    parent: this.itemId
                }
            }, relations: {
                parents: true
            }
        });
        if (accounts.length > 0) {
            let path = this.hwType + '/account?ids=' + this.itemId;
            menuItems.push(new MenuFolder("Storage Accounts", path, this.hwType, this.subsystem, this.itemId, AzureAccountFolder));
        }

        this.children = menuItems;

        return menuItems;
    }

    async getChildrenAcl() {
        return await filterChildren(this, AzureVmFolder);
    }
}

export class AzureVmFolder extends AzureSubsystemFolder {

    subsystem: string = "rgroup";

    async getChildren() {
        let menuItems = [];

        const items = await this.objectItemsRepository.find({
            where: {
                subsystem: 'vm',
                parents: {
                    parent: this.itemId
                }
            }, relations: {
                parents: true
            }
        })

        for (let item of items) {
            let path = this.hwType + '/vm?item_id=' + item.item_id;
            menuItems.push(new MenuLink(item.label, path, 'vm', item.item_id));
        }

        this.children = menuItems;

        return menuItems;
    }

}

export class AzureAccountFolder extends AzureSubsystemFolder {

    subsystem: string = "account";

    async getChildren() {
        let menuItems = [];

        const items = await this.objectItemsRepository.find({
            where: {
                subsystem: 'account',
                parents: {
                    parent: this.itemId
                }
            }, relations: {
                parents: true
            }
        })

        for (let item of items) {
            let path = this.hwType + '/account-folder?ids=' + item.item_id;
            menuItems.push(new MenuFolder(item.label, path, this.hwType, "account", item.item_id, AzureAccountfolderFolder));
        }

        this.children = menuItems;

        return menuItems;
    }

}

export class AzureMetrics {
    static Metric = class extends Metric {
        constructor(subsystem: string, metric: string) {
            super();
            this.metric = metric;

            const definition = MetricsWrapper.getMetric(ClassKey.CLOUD, HwTypeKey.AZURE, subsystem, metric);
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


export class AzureVmPage extends AzureSingleItemPage {
    subsystem: string = 'vm';

    async getPage() {
        let item = await this.objectItemsRepository.findOneBy({
            hw_type: this.hwType,
            subsystem: this.subsystem,
            item_id: this.itemId,
        });
        let title = 'VM ' + (item !== null ? item.label : this.itemId);

        const summary = await (new Summary(this.itemId, this.request)).gen();

        const tabFactory = new TabFactory(ClassKey.CLOUD, HwTypeKey.AZURE, "vm", [this.itemId]);
        tabFactory.addTab("CPU", { metric: "cpu_util", default: MPDefault.LINE });
        tabFactory.addTab("Disk", [
            { metric: "read_bytes", default: MPDefault.READ_LINE },
            { metric: "write_bytes", default: MPDefault.WRITE_LINE }
        ]);
        tabFactory.addTab("LAN", [
            { metric: "received_bytes", default: MPDefault.READ_LINE },
            { metric: "sent_bytes", default: MPDefault.WRITE_LINE }
        ]);
        tabFactory.addTab("IO", [
            { metric: "read_ops", default: MPDefault.READ_LINE },
            { metric: "write_ops", default: MPDefault.WRITE_LINE }
        ]);
        tabFactory.addTab("Memory", [
            { metric: "usedMemory", order: 0, color: Color.metric.memory.used, default: MPDefault.AREA_STACKED },
            { metric: "freeMemory", order: 1, color: Color.metric.memory.free, default: MPDefault.AREA_STACKED }
        ]);

        this.page = new Page(title, [summary, ...tabFactory.getTabs()]);
        return this.page;
    }
}

export class AzureAccountfolderFolder extends AzureSubsystemFolder {

    async getChildren() {
        let menuItems = [];

        let path = [
            this.hwType + '/account?item_id=' + this.itemId,
            this.hwType + '/blob?item_id=' + this.itemId,
            this.hwType + '/file?item_id=' + this.itemId,
            this.hwType + '/queue?item_id=' + this.itemId,
            this.hwType + '/table?item_id=' + this.itemId,
        ];
        menuItems.push(new MenuLink("Account", path[0], 'account', this.itemId));
        menuItems.push(new MenuLink("Blob", path[1], 'blob', this.itemId));
        menuItems.push(new MenuLink("File", path[2], 'file', this.itemId));
        menuItems.push(new MenuLink("Queue", path[3], 'queue', this.itemId));
        menuItems.push(new MenuLink("Table", path[4], 'table', this.itemId));

        this.children = menuItems;

        return menuItems;
    }

}

export class AbstractAzureAccountPage extends AzureSingleItemPage {
    subsystem: string = 'account';
    subPart: string = 'account';
    item: ObjectItem;
    withItemId: boolean = true;
    protected tabFactory: TabFactory;
    async getTabs() {
        this.item = await this.objectItemsRepository.findOneBy({
            item_id: this.itemId,
        });

        this.tabFactory = new TabFactory(ClassKey.CLOUD, HwTypeKey.AZURE, "account", [this.itemId]);
        let tabs: Tab[] = [];
        tabs.push(
            this.tabFactory.createTab("Ingress", { metric: this.subPart + "_ingress", default: MPDefault.LINE }),
            this.tabFactory.createTab("Egress", { metric: this.subPart + "_egress", default: MPDefault.LINE }),
            this.tabFactory.createTab("Transactions", { metric: this.subPart + "_transactions", default: MPDefault.LINE }),
            this.tabFactory.createTab("Success Server Latency", { metric: this.subPart + "_suc_server_lat", default: MPDefault.LINE }),
            this.tabFactory.createTab("Success E2E Latency", { metric: this.subPart + "_suc_e2e_lat", default: MPDefault.LINE }),
            this.tabFactory.createTab("Availability %", { metric: this.subPart + "_availibility", default: MPDefault.LINE }),
        );

        return tabs;
    }
}

export class AzureAccountPage extends AbstractAzureAccountPage {
    subPart: string = 'account';
    async getPage() {
        let tabs: Tab[] = await super.getTabs();

        tabs.push(this.tabFactory.createTab('Used Capacity', { metric: "used_capacity", default: MPDefault.AREA }));

        let title = 'Storage Account ' + (this.item !== null ? this.item.label : this.itemId);

        this.page = new Page(title, tabs);
        return this.page;
    }
}

export class AzureBlobPage extends AbstractAzureAccountPage {
    subPart: string = 'blob';
    async getPage() {
        let tabs: Tab[] = await super.getTabs();

        tabs.push(
            this.tabFactory.createTab('Blob Capacity', { metric: "blob_capacity", default: MPDefault.AREA }),
            this.tabFactory.createTab('Blob Count', { metric: "blob_count", default: MPDefault.LINE }),
            this.tabFactory.createTab('Blob Container Count', { metric: "container_count", default: MPDefault.LINE })
        );

        let title = 'Storage Account ' + (this.item !== null ? this.item.label : this.itemId);

        this.page = new Page(title, tabs);
        return this.page;
    }
}

export class AzureFilePage extends AbstractAzureAccountPage {
    subPart: string = 'file';
    async getPage() {
        let tabs: Tab[] = await super.getTabs();

        tabs.push(
            this.tabFactory.createTab('File Capacity', { metric: "file_capacity", default: MPDefault.AREA }),
            this.tabFactory.createTab('File Count', { metric: "file_count", default: MPDefault.LINE }),
            this.tabFactory.createTab('File Share Capacity Quota', { metric: "file_share_capacity_quota", default: MPDefault.LINE }),
            this.tabFactory.createTab('File Share Count', { metric: "file_share_count", default: MPDefault.LINE }),
            this.tabFactory.createTab('File Share Snapshot Count', { metric: "file_share_snapshot_count", default: MPDefault.LINE }),
            this.tabFactory.createTab('File Share Snapshot Size', { metric: "file_share_snapshot_size", default: MPDefault.LINE })
        );

        let title = 'Storage Account ' + (this.item !== null ? this.item.label : this.itemId);

        this.page = new Page(title, tabs);
        return this.page;
    }
}

export class AzureQueuePage extends AbstractAzureAccountPage {
    subPart: string = 'queue';
    async getPage() {
        let tabs: Tab[] = await super.getTabs();

        tabs.push(
            this.tabFactory.createTab('Queue Capacity', { metric: "queue_capacity", default: MPDefault.AREA }),
            this.tabFactory.createTab('Queue Count', { metric: "queue_count", default: MPDefault.LINE }),
            this.tabFactory.createTab('Queue Message Count', { metric: "queue_message_count", default: MPDefault.LINE })
        );

        let title = 'Storage Account ' + (this.item !== null ? this.item.label : this.itemId);

        this.page = new Page(title, tabs);
        return this.page;
    }
}

export class AzureTablePage extends AbstractAzureAccountPage {
    subPart: string = 'table';
    async getPage() {
        let tabs: Tab[] = await super.getTabs();

        tabs.push(
            this.tabFactory.createTab('Table Capacity', { metric: "table_capacity", default: MPDefault.AREA }),
            this.tabFactory.createTab('Table Count', { metric: "table_count", default: MPDefault.LINE }),
            this.tabFactory.createTab('Table Entity Count', { metric: "table_entity_count", default: MPDefault.LINE })
        );

        let title = 'Storage Account ' + (this.item !== null ? this.item.label : this.itemId);

        this.page = new Page(title, tabs);
        return this.page;
    }
}

const getVMTotalsTabs = (vms: string[]) => {
    const tabFactory = new TabFactory(ClassKey.CLOUD, HwTypeKey.AZURE, "vm", vms);
    tabFactory.addTab("CPU", { metric: "cpu_util", default: MPDefault.LINE, aggregate: METRIC_AGGREGATE.items }, undefined, undefined, true);
    tabFactory.addTab("Disk", [
        { metric: "read_bytes", default: MPDefault.READ_LINE, aggregate: METRIC_AGGREGATE.items },
        { metric: "write_bytes", default: MPDefault.WRITE_LINE, aggregate: METRIC_AGGREGATE.items }
    ], undefined, undefined, true);
    tabFactory.addTab("LAN", [
        { metric: "received_bytes", default: MPDefault.READ_LINE, aggregate: METRIC_AGGREGATE.items },
        { metric: "sent_bytes", default: MPDefault.WRITE_LINE, aggregate: METRIC_AGGREGATE.items }
    ], undefined, undefined, true);
    tabFactory.addTab("IO", [
        { metric: "read_ops", default: MPDefault.READ_LINE, aggregate: METRIC_AGGREGATE.items },
        { metric: "write_ops", default: MPDefault.WRITE_LINE, aggregate: METRIC_AGGREGATE.items }
    ], undefined, undefined, true);

    return tabFactory.getTabs();
}

export class AzureVmtotalsPage extends AzureSingleItemPage {
    subsystem: string = 'mgroup';

    async getPage() {

        let vms = (await this.objectItemsRepository.find({
            where: {
                hw_type: this.hwType,
                subsystem: 'vm',
            },
            relations: {
                parents: true
            }
        })).map(item => item.item_id);

        let title = 'VM';

        this.page = new Page(title, getVMTotalsTabs(vms));

        return this.page;
    }

}

export class AzureVmmgrouptotalsPage extends AzureSingleItemPage {
    subsystem: string = 'mgroup';
    withItemId: boolean = true;

    async getPage() {

        let vms = (await this.objectItemsRepository.find({
            where: {
                hw_type: this.hwType,
                subsystem: 'vm',
                parents: {
                    parent: this.itemId
                }
            }
        })).map(item => item.item_id);

        let title = 'VM';

        this.page = new Page(title, getVMTotalsTabs(vms));

        return this.page;
    }

}

export class AzureVmsubscriptiontotalsPage extends AzureSingleItemPage {
    subsystem: string = 'subscribe';
    withItemId: boolean = true;

    async getPage() {

        let vms = (await this.objectItemsRepository.find({
            where: {
                hw_type: this.hwType,
                subsystem: 'vm',
                parents: {
                    parent: this.itemId
                }
            }
        })).map(item => item.item_id);

        let title = 'VM';

        this.page = new Page(title, getVMTotalsTabs(vms));

        return this.page;
    }

}

export class AzureVmrgrouptotalsPage extends AzureSingleItemPage {
    subsystem: string = 'rgroup';
    withItemId: boolean = true;

    async getPage() {

        let vms = (await this.objectItemsRepository.find({
            where: {
                hw_type: this.hwType,
                subsystem: 'vm',
                parents: {
                    parent: this.itemId
                }
            }
        })).map(item => item.item_id);

        let title = 'VM';

        this.page = new Page(title, getVMTotalsTabs(vms));

        return this.page;
    }

}



export class AzureStatusesPage extends AzurePage {
    title: string = 'Statuses';

    async getPage() {

        let title = 'Statuses';

        let tabs: Tab[] = [];


        let vmStatuses = new Table()
            .addHeader({ value: 'VM' })
            .addHeader({ value: "Level" })
            .addHeader({ value: 'Code' })
            .addHeader({ value: 'Status' })


        const vms = await this.objectItemsRepository.find({
            where: {
                subsystem: "vm",
                hw_type: "azure"
            },
            relations: {
                properties: true
            }
        });

        for (const vm of vms) {

            const stateProperties = vm.properties.filter((property => property.property_name.includes("State")))

            if (stateProperties.find(property => property.property_name === "powerStateCode")) {
                vmStatuses.addRow([
                    { order: 0, value: vm.label, url: URL.generate('azure', 'vm', vm.item_id) },
                    { order: 1, value: stateProperties.find(property => property.property_name === "powerStateLevel").property_value },
                    { order: 2, value: stateProperties.find(property => property.property_name === "powerStateCode").property_value },
                    { order: 3, value: stateProperties.find(property => property.property_name === "powerStateMessage").property_value },
                ]);
            }

            if (stateProperties.find(property => property.property_name === "provisioningStateCode")) {
                vmStatuses.addRow([
                    { order: 0, value: vm.label, url: URL.generate('azure', 'vm', vm.item_id) },
                    { order: 1, value: stateProperties.find(property => property.property_name === "provisioningStateLevel").property_value },
                    { order: 2, value: stateProperties.find(property => property.property_name === "provisioningStateCode").property_value },
                    { order: 3, value: stateProperties.find(property => property.property_name === "provisioningStateMessage").property_value },
                ]);
            }

        }

        vmStatuses.sortByIndex(0);

        tabs.push({
            title: 'VM Statuses',
            content: [vmStatuses.generateBox()],
        });

        this.page = new Page(title, tabs);
        return this.page;
    }
}



export class AzureHeatmapPage extends AzurePage {
    title: string = 'Heatmap';

    async getPage() {
        let title = 'Heatmap';

        let tabs: Tab[] = [];

        // Compute heatmap
        tabs.push({
            title: 'VM',
            content:
                Object.values(await new Heatmap('azure', 'vm', true)
                    .computedHeatmapBox(ClassKey.CLOUD, this.request))
            ,
        });

        // Compute Table
        let computeTable = new Table()
            .addHeader({ value: "Managment Group" })
            .addHeader({ value: 'Subscription' })
            .addHeader({ value: 'Resource Group' })
            .addHeader({ value: 'VM' })
            .addHeader({ value: 'CPU', unit: UNIT.percent, number: true })

        let vms = await this.objectItemsRepository.find({
            where: {
                hw_type: 'azure',
                subsystem: 'vm',
            },
            relations: {
                heatmaps: true,
                parents: {
                    _parent: true
                },
            }
        });

        // ACL filter
        if (this.request) {
            const ids = await ACLCheck.filterItemsWithRequest(this.request, vms.map(item => item.item_id));
            vms = vms.filter(item => ids.includes(item.item_id));
        }

        for (const vm of vms) {
            const parent = vm.parents.find(parent => parent?._parent?.subsystem === 'mgroup');
            const subscription = vm.parents.find(parent => parent?._parent?.subsystem === 'subscription');
            const resourceGroup = vm.parents.find(parent => parent?._parent?.subsystem === 'rgroup');
            const cpu = vm.heatmaps.find(heatmap => heatmap.metric === 'cpu_util');
            computeTable.addRow([
                { order: 0, value: parent?._parent?.label ? parent._parent.label : null },
                { order: 1, value: subscription?._parent?.label ? subscription._parent.label : undefined },
                { order: 2, value: resourceGroup?._parent?.label ? resourceGroup._parent.label : undefined },
                { order: 3, value: vm.label, url: URL.generate('azure', 'vm', vm.item_id) },
                { order: 4, value: cpu ? cpu.value : null },
            ]);
        }

        computeTable.sortByIndex(4);
        computeTable.setBoxExport("azure_heatmap_vm_table")

        tabs.push({
            title: 'VM table',
            content: [computeTable.generateBox()],
        });

        this.page = new Page(title, tabs);
        return this.page;
    }
}