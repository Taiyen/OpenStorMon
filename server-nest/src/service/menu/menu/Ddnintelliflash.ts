import { MenuFolder, MenuItem, MenuLink, Newable } from "@xormon/common/menuResponse.dto";
import { DefaultFolder, DefaultPage } from "./MenuDefinitions";
import { FourGraphBox, Page, Tab, TextBox } from "@xormon/common/pageResponse.dto";
import { IStorageSubsystem, Storage } from '@xormon/service/metrics/class/Storage';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';

import { BOX_TYPE, TABLE_STYLE_CLASS, TEXT_STYLE_CLASS, UNIT_PREFIX } from "@xormon/common/constants/pageResponse.constants";
import { StorCapacityPage, StorConfigurationPage, StorDevicePage, StorHealthstatusPage, StorRootFolder } from "./Stor";
import { Request } from 'express';
import { ConfigurationTable } from "./ConfigurationTable";
import { HealthStatus } from "./HealthStatus";
import { Status as StatusEntity } from '@xormon/entity/healthStatus.entity';
import { Table } from "./Table";
import { In } from "typeorm";
import { Status } from "@xormon/common/healthStatus.dto";
import { STATUS } from "@xormon/common/constants/healthStatus.constants";
import { CapacityTable } from "./CapacityTable";
import { MetricsWrapper } from "@xormon/service/metrics/MetricsWrapper";
import { User } from "@xormon/service/users/User";
import { CapacityTableBuilder } from "./CapacityTableBuilder";
import { ACLCheck } from "@xormon/service/acl/ACLCheck";
import { HealthStatusTimeLineTabFactory } from "./HealthStatusTimelineBuilder";

export namespace Ddnintelliflash {
    class Folder extends DefaultFolder {
        hwType: string = 'ddnintelliflash';
    }

    export class DeviceFolder extends Folder {
        async getChildren() {
            let menuItems = [];

            // Totals
            //menuItems.push(new MenuLink('Capacity', this.hwType + '/capacity?item_id=' + this.itemId, 'capacity', this.itemId));
            //menuItems.push(new MenuLink('Memory', this.hwType + '/memory?item_id=' + this.itemId, 'memory', this.itemId));
            //menuItems.push(new MenuLink('CPU', this.hwType + '/cpu?item_id=' + this.itemId, 'cpu', this.itemId));
            menuItems.push(new MenuLink('Total', this.hwType + '/device?item_id=' + this.itemId, 'device', this.itemId));
            menuItems.push(new MenuLink('Configuration', this.hwType + '/configuration?item_id=' + this.itemId, 'configuration', this.itemId));
            menuItems.push(new MenuLink('Capacity', this.hwType + '/capacity?item_id=' + this.itemId, 'capacity', this.itemId));
            menuItems.push(new MenuLink('Health Status', this.hwType + '/health-status?item_id=' + this.itemId, 'health-status', this.itemId));
            menuItems.push(new MenuFolder('Node', this.hwType + '/node?ids=' + this.itemId, this.hwType, 'node', this.itemId, NodeFolder));

            menuItems.push(new MenuFolder('SFA', this.hwType + '/sfa-systems?ids=' + this.itemId, this.hwType, 'sfa-systems', this.itemId, SfasystemsFolder));
            menuItems.push(new MenuFolder('EXAScaler', this.hwType + '/exascalers?ids=' + this.itemId, this.hwType, 'exascalers', this.itemId, ExascalersFolder));

            return menuItems;
        }
    }

    export class DeviceFolderRoot extends Folder {
        async getChildren() {
            let menuItems: MenuItem[] = [];

            let root_subsystem = 'device';
            let devices = await this.objectItemsRepository.findBy({
            hw_type: this.hwType,
            subsystem: root_subsystem,
            });

            // ACL filter
            if (this.request) {
            const user = await User.getUserByRequest(this.request, true);
            const ids = await ACLCheck.filterItems(user.groups.map(group => group.group_id), devices.map(device => device.item_id));

            devices = devices.filter(device => ids.includes(device.item_id));
            }

            devices.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));

            for (let item of devices) {
            let path = this.hwType.toLowerCase() + '/device?ids=' + item.item_id;
                menuItems.push(new MenuFolder(item.label, path, this.hwType.toLowerCase(), 'device', item.item_id, DeviceFolder));
            }

            return menuItems;
        }
    }

    export abstract class SubsystemItemsFolder extends Folder {
        subsystem: string;

        async getChildren() {
            let menuItems = [];

            const items = await this.objectItemsRepository.find({
                relations: {
                    parents: true
                },
                where: {
                    parents: {
                        parent: this.itemId.toString()
                    },
                    subsystem: this.subsystem,
                    hw_type: this.hwType
                }
            })

            items.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
            for (let item of items) {
                //console.log(item);
                menuItems.push(new MenuLink(item.label, `${this.hwType}/${this.subsystem}?item_id=${item.item_id}`, this.subsystem, item.item_id));
            }

            return menuItems;
        }
    }

    export class NodeitemsFolder extends SubsystemItemsFolder {
        subsystem: string = 'node';
    }
    export class NodeFolder extends Folder {
        subsystem: string = 'node';
        async getChildren() {
            let menuItems: MenuItem[] = [];

            menuItems.push(new MenuLink('Capacity', `${this.hwType}/${this.subsystem}-capacity?item_id=${this.itemId}`, 'capacity', this.itemId));
            menuItems.push(new MenuLink('CPU', `${this.hwType}/${this.subsystem}-cpu?item_id=${this.itemId}`, 'cpu', this.itemId));
            menuItems.push(new MenuLink('Memory', `${this.hwType}/${this.subsystem}-memory?item_id=${this.itemId}`, 'memory', this.itemId));
            menuItems.push(new MenuFolder('Items', this.hwType + `/${this.subsystem}-items?ids=` + this.itemId, this.hwType, this.subsystem, this.itemId, NodeitemsFolder));


            //menuItems.push(new MenuFolder('Items', this.hwType + '/sfa-systems-items?ids=' + this.itemId, this.hwType, 'sfa-systems-items', this.itemId));


            return menuItems;
        }
    }

    export class SfasystemsFolder extends Folder {
        subsystem: string;

        async getChildren() {
            let menuItems: MenuItem[] = [];


            menuItems.push(new MenuLink('IO', `${this.hwType}/sfa-io?item_id=${this.itemId}`, 'io', this.itemId));
            menuItems.push(new MenuLink('Data', `${this.hwType}/sfa-data?item_id=${this.itemId}`, 'data', this.itemId));
            menuItems.push(new MenuLink('Latency', `${this.hwType}/sfa-latency?item_id=${this.itemId}`, 'latency', this.itemId));
            menuItems.push(new MenuLink('Block size', `${this.hwType}/sfa-block-size?item_id=${this.itemId}`, 'block-size', this.itemId));
            menuItems.push(new MenuLink('Health Status', `${this.hwType}/shealth-status?item_id=${this.itemId}`, 'health-status', this.itemId));


            menuItems.push(new MenuFolder('Items', this.hwType + '/sfa-systems-items?ids=' + this.itemId, this.hwType, 'sfa-systems-items', this.itemId, SfasystemsitemsFolder));
            //menuItems.push(new MenuFolder('Items', this.hwType + '/sfa-systems-items?ids=' + this.itemId, this.hwType, 'sfa-systems-items', this.itemId));


            return menuItems;
        }
    }

    export class ExascalersFolder extends Folder {
        subsystem: string;

        async getChildren() {
            let menuItems: MenuItem[] = [];

            menuItems.push(new MenuLink('IO', `${this.hwType}/exascaler-io?item_id=${this.itemId}`, 'exascaler-io', this.itemId));
            menuItems.push(new MenuLink('Data', `${this.hwType}/exascaler-data?item_id=${this.itemId}`, 'exascaler-data', this.itemId));
            menuItems.push(new MenuLink('Capacity', `${this.hwType}/exascaler-capacity?item_id=${this.itemId}`, 'exascaler-capacity', this.itemId));
            menuItems.push(new MenuLink('CPU', `${this.hwType}/exascaler-cpu?item_id=${this.itemId}`, 'exascaler-cpu', this.itemId));
            menuItems.push(new MenuLink('Memory', `${this.hwType}/exascaler-memory?item_id=${this.itemId}`, 'exascaler-memory', this.itemId));
            menuItems.push(new MenuLink('Block Size', `${this.hwType}/exascaler-block-size?item_id=${this.itemId}`, 'exascaler-block-size', this.itemId));
            menuItems.push(new MenuLink('Health Status', `${this.hwType}/exascalershealth-status?item_id=${this.itemId}`, 'exascalers-health-status', this.itemId));
            menuItems.push(new MenuFolder('Items', this.hwType + '/exascaler-items?ids=' + this.itemId, this.hwType, 'exascaler-items', this.itemId, ExascaleritemsFolder));

            return menuItems;
        }
    }


    export class SfasystemsitemsFolder extends Folder {
        async getChildren() {
            let menuItems: MenuItem[] = [];

            const items = await this.objectItemsRepository.find({
                relations: {
                    parents: true
                }, where: {
                    parents: {
                        parent: this.itemId
                    },
                    subsystem: 'sfa',
                }
            })

            for (const item of items) {
                menuItems.push(new MenuFolder(item.label, this.hwType + '/sfa?ids=' + item.item_id, this.hwType, 'sfa', item.item_id, SfaFolder));
            }

            return menuItems;
        }
    }

    export class ExascaleritemsFolder extends Folder {
        async getChildren() {
            let menuItems: MenuItem[] = [];

            const items = await this.objectItemsRepository.find({
                relations: {
                    parents: true
                }, where: {
                    parents: {
                        parent: this.itemId
                    },
                    subsystem: 'exascaler',
                }
            })

            for (const item of items) {
                menuItems.push(new MenuFolder(item.label, this.hwType + '/exascaler?ids=' + item.item_id, this.hwType, 'exascaler', this.itemId, ExascalerFolder));
            }

            return menuItems;
        }
    }

    export class SfaFolder extends Folder {
        async getChildren() {
            let menuItems: MenuItem[] = [];

            menuItems.push(new MenuLink('Totals', `${this.hwType}/sfa?item_id=${this.itemId}`, 'sfa', this.itemId));
            menuItems.push(new MenuLink('Configuration', `${this.hwType}/sfa-configuration?item_id=${this.itemId}`, 'sfa-configuration', this.itemId));
            menuItems.push(new MenuLink('Health Status', `${this.hwType}/sfa-health-status?item_id=${this.itemId}`, 'sfa-health-status', this.itemId));
            menuItems.push(new MenuLink('Capacity', `${this.hwType}/sfa-capacity?item_id=${this.itemId}`, 'sfa-capacity', this.itemId));

            const subsytems = [
                { label: 'Pool', path: 'sfa-pool', folder: SfapoolFolder },
                { label: 'Volume', path: 'sfa-volume', folder: SfavolumeFolder },
                { label: 'Drive', path: 'sfa-drive', folder: SfadriveFolder },
            ]

            for (const subsystem of subsytems) {
                menuItems.push(new MenuFolder(subsystem.label, this.hwType + '/' + subsystem.path + '?ids=' + this.itemId, this.hwType, subsystem.path, this.itemId, subsystem.folder));
            }

            return menuItems;
        }
    }

    export class ExascalerFolder extends Folder {
        async getChildren() {
            let menuItems: MenuItem[] = [];

            menuItems.push(new MenuLink('Totals', `${this.hwType}/exascaler?item_id=${this.itemId}`, 'exascaler', this.itemId));
            menuItems.push(new MenuLink('Configuration', `${this.hwType}/exascaler-configuration?item_id=${this.itemId}`, 'exascaler-configuration', this.itemId));
            menuItems.push(new MenuLink('Health Status', `${this.hwType}/exascaler-health-status?item_id=${this.itemId}`, 'exascaler-health-status', this.itemId));
            //menuItems.push(new MenuLink('Configuration', `${this.hwType}/sfa-configuration?item_id=${this.itemId}`, 'sfa-configuration', this.itemId));
            //menuItems.push(new MenuLink('Health Status', `${this.hwType}/sfa-health-status?item_id=${this.itemId}`, 'sfa-health-status', this.itemId));
            menuItems.push(new MenuLink('Capacity', `${this.hwType}/exascalers-capacity?item_id=${this.itemId}`, 'exascalers-capacity', this.itemId));

            const subsytems = [

                { label: 'FS', path: 'exascaler-fs', folder: ExascalerfsFolder },
                { label: 'OSS', path: 'exascaler-oss', folder: ExascalerossFolder },
                { label: 'OST', path: 'exascaler-ost', folder: ExascalerostFolder },
            ]

            for (const subsystem of subsytems) {
                menuItems.push(new MenuFolder(subsystem.label, this.hwType + '/' + subsystem.path + '?ids=' + this.itemId, this.hwType, subsystem.path, this.itemId, subsystem.folder));

            }

            return menuItems;
        }
    }

    abstract class SubsystemFolder extends Folder {
        subsystem: string;

        async getChildren() {
            let menuItems: MenuItem[] = [];

            if (Storage.technology[this.hwType]['subsystems'][this.subsystem]) {
                const subsystemDefinition = Storage.technology[this.hwType]['subsystems'][this.subsystem];
                if (subsystemDefinition['totals']) {
                    for (const pageType in subsystemDefinition['totals']) {
                        const page = subsystemDefinition['totals'][pageType];
                        menuItems.push(new MenuLink(page.label, `${this.hwType}/sfa-${this.subsystem}-${pageType}?item_id=${this.itemId}`, `sfa-${this.subsystem}-${pageType}`, this.itemId));
                    }
                }
            }

            menuItems.push(new MenuFolder('Items', this.hwType + '/sfa-' + this.subsystem + '-items?ids=' + this.itemId, this.hwType, this.subsystem, this.itemId, sfaItemsFolders[this.subsystem]));

            return menuItems;
        }
    }
    abstract class ClusterFolder extends Folder {
        subsystem: string;

        async getChildren() {
            let menuItems: MenuItem[] = [];

            if (Storage.technology[this.hwType]['subsystems'][this.subsystem]) {
                const subsystemDefinition = Storage.technology[this.hwType]['subsystems'][this.subsystem];
                if (subsystemDefinition['totals']) {
                    for (const pageType in subsystemDefinition['totals']) {
                        const page = subsystemDefinition['totals'][pageType];
                        menuItems.push(new MenuLink(page.label, `${this.hwType}/exascaler-${this.subsystem}-${pageType}?item_id=${this.itemId}`, `exascaler-${this.subsystem}-${pageType}`, this.itemId));
                    }
                }
            }
            menuItems.push(new MenuFolder('Items', this.hwType + '/exascaler-' + this.subsystem + '-items?ids=' + this.itemId, this.hwType, this.subsystem, this.itemId, exascalerItemsFolders[this.subsystem]));

            return menuItems;
        }
    }

    export class SfapoolFolder extends SubsystemFolder {
        subsystem: string = 'pool'
    }

    export class SfavolumeFolder extends SubsystemFolder {
        subsystem: string = 'volume'
    }

    export class SfadriveFolder extends SubsystemFolder {
        subsystem: string = 'drive'
    }

    export class SfapoolitemsFolder extends SubsystemItemsFolder {
        subsystem: string = 'pool'
    }

    export class SfavolumeitemsFolder extends SubsystemItemsFolder {
        subsystem: string = 'volume'
    }

    export class SfadriveitemsFolder extends SubsystemItemsFolder {
        subsystem: string = 'drive'
    }

    //export class CapacityPage extends StorCapacityPage {}

    const sfaItemsFolders = {
        pool: SfapoolitemsFolder,
        volume: SfavolumeitemsFolder,
        drive: SfadriveitemsFolder
    }
    //export class SfacapacityPage extends StorCapacityPage {
    //    constructor(this.itemId: string, request: Request) {
    //        super('ddnintelliflash', "capacity", this.itemId, request)
    //    }
    //}

    //export class HealthstatusPage extends StorHealthstatusPage {
    //    constructor(itemId: string, request: Request) {
    //        super('ddnintelliflash', undefined, itemId, request)
    //    }
    //}

    //export class SfaconfigurationPage extends StorConfigurationPage {
    //    constructor(itemId: string, request: Request) {
    //       super('ddnintelliflash', undefined, itemId, request)
    //    }
    //}

    export class DDNPage extends DefaultPage {
        hwType: string = 'ddnintelliflash';
        withItemId: boolean = true;
        rootFolder: Newable<DefaultFolder> = DeviceFolderRoot;
    }

    export class ConfigurationPage extends DDNPage {
        async getPage(): Promise<Page> {
            let tabs: Tab[] = [];
            const configurationPage = await new StorConfigurationPage(this.itemId, this.request).getPage();
            if (configurationPage && configurationPage.tabs[0]) {
                tabs.push(
                    configurationPage.tabs[0],
                )
            }
            if (configurationPage && configurationPage.tabs[1]){
                tabs.push(
                    configurationPage.tabs[1],
                )
            }
            //sfas
            const sfas = await this.objectItemsRepository.find({
                relations: {
                    parents: true
                }, where: {
                    parents: {
                        parent: this.itemId
                    },
                    subsystem: 'sfa'
                }
            })
            const sfaIds = sfas.map(sfa => sfa.item_id);
            const configurationSfaTable = new ConfigurationTable(sfaIds, ['model', 'bios', 'bmc_version', 'version','ctla', 'ctlb', 'e_platform', 'sfx_capable', 'sfx_enabled']);
            configurationSfaTable.setItemLabel("Name");
            configurationSfaTable.setAcl(this.request);

            tabs.push({
                title: 'SFA',
                content: [await configurationSfaTable.generate()],
            });
            //sfas
            const clusters = await this.objectItemsRepository.find({
                relations: {
                    parents: true
                }, where: {
                    parents: {
                        parent: this.itemId
                    },
                    subsystem: 'exascaler'
                }
            })
            const clusterIds = clusters.map(cluster => cluster.item_id);
            const configurationClusterTable = new ConfigurationTable(clusterIds, ['ip', 'version']);
            configurationClusterTable.setItemLabel("Name");
            configurationClusterTable.setAcl(this.request);

            tabs.push({
                title: 'Exascaler',
                content: [await configurationClusterTable.generate()],
            });
            return new Page("Configuration", tabs);
        }
    }

    export class HealthstatusPage extends DDNPage {
        async getPage() {
            let title = 'Health Status';
            let tabs: Tab[] = [];

            const hs = new HealthStatus().setAcl(this.request);
            let healthStatusBox = await hs.getGlobalStatusHsBox('all', await hs.getGlobalStatus(undefined, undefined, undefined, [this.itemId])); // health status table with device status
            let subsystemsHealthStatusBox = await (new HealthStatus()).getDeviceSubsystems(this.itemId, ['sfa']); // health status table with device status
            let exascalerHealthStatusBox = await (new HealthStatus()).getDeviceSubsystems(this.itemId, ['exascaler']); // health status table with device status
            const sfasText: TextBox = {
                type: BOX_TYPE.TextBox,
                styleClass: TEXT_STYLE_CLASS.h2,
                text: "SFAs"
            }
            const exascalerText: TextBox = {
                type: BOX_TYPE.TextBox,
                styleClass: TEXT_STYLE_CLASS.h2,
                text: "Exascalers"
            }
            //const itemProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'alerts' } });


            // custom table
            tabs.push({
                title: 'Health Status',
                content: [
                    healthStatusBox,
                    sfasText,
                    subsystemsHealthStatusBox,
                    exascalerText,
                    exascalerHealthStatusBox
                ],
            });

            const page = new Page(title, tabs);
            return page;
        }

    }

    export class ShealthstatusPage extends DDNPage {
        async getPage(): Promise<Page> {
            let tabs:Tab[] = [];

            let subsystemsHealthStatusBox = await (new HealthStatus()).getDeviceSubsystems(this.itemId, ['sfa']); // health status table with device status

            tabs.push({
                title: 'Health Status',
                content: [
                    subsystemsHealthStatusBox
                ],
            });

            const page = new Page("Health Status", tabs);
            return page;
        }
    }
    export class ExascalershealthstatusPage extends DDNPage {
        async getPage(): Promise<Page> {
            let tabs:Tab[] = [];

            let subsystemsHealthStatusBox = await (new HealthStatus()).getDeviceSubsystems(this.itemId, ['exascaler']); // health status table with device status

            tabs.push({
                title: 'Health Status',
                content: [
                    subsystemsHealthStatusBox
                ],
            });

            const page = new Page("Health Status", tabs);
            return page;
        }
    }

    export class SfacapacityPage extends DDNPage {
        title: string = 'Capacity';

        async getPage() {

            const user = await User.getUserByRequest(this.request);
            const timezone = user ? user.timezone : 'Etc/UTC';

            let tabs: Tab[] = [];

            const pools = await this.objectItemsRepository.find({
                relations: {
                    parents: true
                }, where: {
                    parents: {
                        parent: this.itemId
                    },
                    subsystem: 'pool'
                }
            })
            const poolIds = pools.map(pool => pool.item_id);

            //tabs.push({
            //    title: 'Pool Capacity',
            //    content: [
            //        await new CapacityTableBuilder("sfa-pools", "pool", this.request)
            //            .setItemLabel("Pool")
             //           .addItems(poolIds)
             //           .addDefaultMetrics()
              //          .addUsed()
              //          .addTotal()
              //          .generateBox()
              //  ],
            //});
            tabs.push({
                title: 'Pool Capacity',
                content: await new CapacityTableBuilder(`sfa-pools`, "pool", this.request)
                    .setItemLabel("Pool")
                    .addItems(poolIds)
                    .addDefaultMetrics()
                    .addGrowth()
                    .addPrediction()
                    .addUsed()
                    .addTotal()
                    .setSumPredictionId(this.itemId)
                    .generateContentWithPredictions(),
            });


            return new Page("Capacity", tabs);
        }
    }
    export class ExascalerscapacityPage extends DDNPage {
        title: string = 'Capacity';

        async getPage() {

            const user = await User.getUserByRequest(this.request);
            const timezone = user ? user.timezone : 'Etc/UTC';
            const fss = await this.objectItemsRepository.find({
                relations: {
                    parents: true
                }, where: {
                    parents: {
                        parent: this.itemId
                    },
                    subsystem: 'fs'
                }
            })
            const fsIds = fss.map(fs => fs.item_id);

            let tabs: Tab[] = [];


            //tabs.push({
            //    title: 'FS',
            //    content: [
            //      await CapacityTable.createSimpleCapacityTable(fsIds,metrics,"ddnintelliflash","fs")
            //    ]
            //  });

            tabs.push({
                title: 'FS',
                content: [
                    await new CapacityTableBuilder("exascaler-fs", "fs", this.request)
                        .setItemLabel("FS")
                        .addItems(fsIds)
                        .addDefaultMetrics()
                        .addUsed()
                        .addTotal()
                        .generateBox()
                ]
            });


            return new Page("Capacity", tabs);
        }
    }
    export class CapacityPage extends DDNPage {
        title: string = 'Capacity';

        async getPage() {

            const user = await User.getUserByRequest(this.request);
            const timezone = user ? user.timezone : 'Etc/UTC';
            const exascalers = await this.objectItemsRepository.find({
                relations: {
                    parents: true
                }, where: {
                    parents: {
                        parent: this.itemId
                    },
                    subsystem: 'exascaler'
                }
            })
            const exascalerIds = exascalers.map(exascaler => exascaler.item_id);

            let tabs: Tab[] = [];

            tabs.push({
                title: 'Exascaler',
                content: [
                    await new CapacityTableBuilder("exascaler", "exascaler", this.request)
                        .setItemLabel("Exascaler")
                        .addItems(exascalerIds)
                        .addDefaultMetrics()
                        .addUsed()
                        .addTotal()
                        .generateBox()
                ]
            });

            return new Page("Capacity", tabs);
        }
    }

    export class SfaconfigurationPage extends DDNPage {
        async getPage() {
            let tabs: Tab[] = [];

            const configurationTable = new ConfigurationTable([this.itemId], ['model', 'bios', 'bmc_version', 'version','ctla', 'ctlb', 'e_platform', 'sfx_capable', 'sfx_enabled']);
            configurationTable.setItemLabel("Name");
            configurationTable.setAcl(this.request);

            tabs.push({
                title: 'Configuration',
                content: [await configurationTable.generate()],
            });

            return new Page("Configuration", tabs);
        }
    }
    export class ExascalerconfigurationPage extends DDNPage {
        async getPage() {
            let tabs: Tab[] = [];
            //console.log(this.itemId);
            const configurationTable = new ConfigurationTable([this.itemId], ['ip', 'version']);
            configurationTable.setItemLabel("Name");
            configurationTable.setAcl(this.request);

            tabs.push({
                title: 'Configuration',
                content: [await configurationTable.generate()],
            });

            return new Page("Configuration", tabs);
        }
    }

    export class SfahealthstatusPage extends DDNPage {

        async getPage() {
            let title = 'Health Status';
            let tabs: Tab[] = [];
            //let healthStatusBox = await (new HealthStatus()).getDevice(this.itemId); // health status table with device status
            //const itemProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'events' } });
            let data = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: In(['status', 'label', 'status_data']) } });
            //console.log(data);
            const itemProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'events' } });
            let label: string;
            let status_data: string;
            let status: Status = STATUS.UNKNOWN
            let state;
            for (const items of data) {
                //console.log(items.property_name);
                if (items.property_name == 'status') {
                    //status = items.property_name;
                    state = items.property_value;
                }
                if (items.property_name == 'label') {
                    label = items.property_value;
                }
                if (items.property_name == 'status_data') {
                    status_data = items.property_value;
                }
            }
            if (state === 'error') {
                status = STATUS.CRITICAL;
            }
            if (state === 'ok') {
                status = STATUS.OK;
            }
            if (state === 'warning') {
                status = STATUS.WARNING;
            }
            let hsTable = new Table()
                .addHeader({ value: 'Status', styleClass: TABLE_STYLE_CLASS.healthStatus })
                .addHeader({ value: 'SFA' })
                .addHeader({ value: 'Status reason', trim: true, trimLength: 80 });

            hsTable.addRow([
                { order: 0, value: status, bgStatus: status },
                { order: 1, value: label },
                { order: 2, value: status_data }
            ]);

            const eventLogText: TextBox = {
                type: BOX_TYPE.TextBox,
                text: "Event log",
                styleClass: TEXT_STYLE_CLASS.h2
            }

            // custom table
            let eventLogTable = new Table()
                .addHeader({ value: 'Id' })
                .addHeader({ value: 'Unique id' })
                .addHeader({ value: 'Type' })
                .addHeader({ value: 'Severity' })
                .addHeader({ value: 'First occured time' })
                .addHeader({ value: 'Last occured time' })
                .addHeader({ value: 'Description' });
            if (itemProperties) {
                for (const items of itemProperties) {
                    //console.log(items);
                    const data = (JSON.parse(items.property_value));
                    for (const row of data) {
                        eventLogTable.addRow([
                            { order: 0, value: row.id },
                            { order: 1, value: row.unique_id },
                            { order: 2, value: row.event_type },
                            { order: 3, value: row.severity },
                            { order: 4, value: new Date(row.first_occured_time) },
                            { order: 5, value: new Date(row.last_occured_time) },
                            { order: 6, value: row.description }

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
                    { order: 6, value: '' },

                ]);
            }
            const componentsText: TextBox = {
                type: BOX_TYPE.TextBox,
                text: "Components",
                styleClass: TEXT_STYLE_CLASS.h2
            }

            let subsystemsHealthStatusBox = await (new HealthStatus()).getDeviceSubsystems(this.itemId); // health status table with device status

            tabs.push({
                title: 'Health Status',
                content: [
                    hsTable.generateBox(),
                    //healthStatusBox,
                    componentsText,
                    subsystemsHealthStatusBox,
                    eventLogText,
                    eventLogTable.generateBox()
                ],
            });

            const page = new Page(title, tabs);
            return page;
        }


        transformEntityStatus(property_name: StatusEntity): Status {
            if (property_name === StatusEntity.ERROR) {
                return STATUS.CRITICAL;
            } else {
                return STATUS[property_name.toUpperCase()];
            }
        }

    }
    export class ExascalerhealthstatusPage extends DDNPage {

        async getPage() {
            let title = 'Health Status';
            let tabs: Tab[] = [];
            //let healthStatusBox = await (new HealthStatus()).getDevice(this.itemId); // health status table with device status
            //const itemProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'events' } });
            let data = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: In(['status', 'label', 'status_data']) } });
            //console.log(data);
            const itemProperties = await this.itemPropertiesRepository.find({ where: { item_id: this.itemId, property_name: 'events' } });
            let label: string;
            let status_data: string;
            let status: Status = STATUS.UNKNOWN
            let state;
            for (const items of data) {
                //console.log(items.property_name);
                if (items.property_name == 'status') {
                    //status = items.property_name;
                    state = items.property_value;
                }
                if (items.property_name == 'label') {
                    label = items.property_value;
                }
                if (items.property_name == 'status_data') {
                    status_data = items.property_value;
                }
            }
            if (state === 'error') {
                status = STATUS.CRITICAL;
            }
            if (state === 'ok') {
                status = STATUS.OK;
            }
            if (state === 'warning') {
                status = STATUS.WARNING;
            }
            let hsTable = new Table()
                .addHeader({ value: 'Status', styleClass: TABLE_STYLE_CLASS.healthStatus })
                .addHeader({ value: 'ES' })
                .addHeader({ value: 'Status reason', trim: true, trimLength: 80 });

            hsTable.addRow([
                { order: 0, value: status, bgStatus: status },
                { order: 1, value: label },
                { order: 2, value: status_data }
            ]);

            const eventLogText: TextBox = {
                type: BOX_TYPE.TextBox,
                text: "Event log",
                styleClass: TEXT_STYLE_CLASS.h2
            }

            // custom table
            let eventLogTable = new Table()
                .addHeader({ value: 'Id' })
                .addHeader({ value: 'Unique id' })
                .addHeader({ value: 'Type' })
                .addHeader({ value: 'Severity' })
                .addHeader({ value: 'First occured time' })
                .addHeader({ value: 'Last occured time' })
                .addHeader({ value: 'Description' });
            if (itemProperties) {
                for (const items of itemProperties) {
                    //console.log(items);
                    const data = (JSON.parse(items.property_value));
                    for (const row of data) {
                        eventLogTable.addRow([
                            { order: 0, value: row.id },
                            { order: 1, value: row.unique_id },
                            { order: 2, value: row.event_type },
                            { order: 3, value: row.severity },
                            { order: 4, value: new Date(row.first_occured_time) },
                            { order: 5, value: new Date(row.last_occured_time) },
                            { order: 6, value: row.description }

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
                    { order: 6, value: '' },

                ]);
            }

            tabs.push({
                title: 'Health Status',
                content: [
                    hsTable.generateBox(),
                    eventLogText,
                    eventLogTable.generateBox(),
                ],
            });

            const page = new Page(title, tabs);
            return page;
        }


        transformEntityStatus(property_name: StatusEntity): Status {
            if (property_name === StatusEntity.ERROR) {
                return STATUS.CRITICAL;
            } else {
                return STATUS[property_name.toUpperCase()];
            }
        }

    }


    export abstract class ItemPage extends DDNPage {
        subsystem: string;
        withItemId: boolean = true;

        async getPage(): Promise<Page> {
            let tabs: Tab[] = [];

            const item = await this.objectItemsRepository.findOneBy({
                item_id: this.itemId
            })

            if (!item) {
                return new Page("Not found", tabs)
            }

            if (Storage.technology[this.hwType]['subsystems'][this.subsystem]) {
                const subsystemDefinition = Storage.technology[this.hwType]['subsystems'][this.subsystem];
                if (subsystemDefinition['single']) {
                    for (const tabIndex in subsystemDefinition['single']) {
                        const tab = subsystemDefinition['single'][tabIndex];
                        if (!tab || !tab.label) {
                            console.warn("Bad tab" + tabIndex)
                            continue;
                        }
                        tabs.push({
                            title: tab.label,
                            content: [{
                                type: BOX_TYPE.FourGraphBox,
                                metrics: tab.metrics,
                                uuids: [this.itemId],
                                aggregated: false
                            } as FourGraphBox],
                        });
                    }
                }
            }

            return new Page(item.label, tabs);
        }
    }

    export abstract class DevicePage extends DDNPage {
        subsystem: string;

        async getPage(): Promise<Page> {
            const page = new StorDevicePage(this.itemId, this.request);
            return page.getPage();
        }
    }

    export class NodePage extends ItemPage {
        subsystem: string = 'node';
    }

    export class PoolPage extends ItemPage {
        subsystem: string = 'pool';
    }

    export class DrivePage extends ItemPage {
        subsystem: string = 'drive';
    }

    export class SfaPage extends ItemPage {
        subsystem: string = 'sfa';
    }

    export class VolumePage extends ItemPage {
        subsystem: string = 'volume';
    }

    export class ExascalerPage extends ItemPage {
        subsystem: string = 'exascaler';
    }

    export class FsPage extends ItemPage {
        subsystem: string = 'fs';
    }

    export class OssPage extends ItemPage {
        subsystem: string = 'oss';
    }

    export class OstPage extends ItemPage {
        subsystem: string = 'ost';
    }

    abstract class TotalsItemPage extends DDNPage {
        subsystem: string;
        page: string;

        async getPage(): Promise<Page> {
            let tabs: Tab[] = [];

            const items = await this.objectItemsRepository.find({
                relations: {
                    parents: true
                }, where: {
                    parents: {
                        parent: this.itemId
                    },
                    subsystem: this.subsystem
                }
            })
            const itemIds = items.map(i => i.item_id);

            let label = "unlabeled";

            if (Storage.technology[this.hwType]['subsystems'][this.subsystem]) {
                const subsystemDefinition = Storage.technology[this.hwType]['subsystems'][this.subsystem];
                if (subsystemDefinition['totals'] && subsystemDefinition['totals'][this.page]) {
                    if (subsystemDefinition['totals'][this.page].label) {
                        label = subsystemDefinition['totals'][this.page].label;
                    }
                    for (const tabIndex in subsystemDefinition['totals'][this.page]['tabs']) {
                        const tab = subsystemDefinition['totals'][this.page]['tabs'][tabIndex];
                        //console.log(tab);
                        const aggregated = subsystemDefinition['totals'][this.page]['single'] ? false : true;

                        tabs.push({
                            title: tab.label,
                            content: [{
                                type: BOX_TYPE.FourGraphBox,
                                metrics: tab.metrics,
                                uuids: itemIds,
                                aggregated: aggregated
                            } as FourGraphBox],
                        });
                    }
                }
            }

            return new Page(label, tabs);
        }
    }

    export class MemoryPage extends TotalsItemPage {
        subsystem: string = 'device';
        page: string = 'memory';
    }

    export class CpuPage extends TotalsItemPage {
        subsystem: string = 'device';
        page: string = 'cpu';
    }

    export class IoPage extends TotalsItemPage {
        subsystem: string = 'device';
        page: string = 'io';
    }

    export class DataPage extends TotalsItemPage {
        subsystem: string = 'device';
        page: string = 'data';
    }

    export class LatencyPage extends TotalsItemPage {
        subsystem: string = 'device';
        page: string = 'latency';
    }

    export class SfadataPage extends TotalsItemPage {
        subsystem: string = 'sfa';
        page: string = 'data';
    }

    export class SfaioPage extends TotalsItemPage {
        subsystem: string = 'sfa';
        page: string = 'io';
    }

    export class SfalatencyPage extends TotalsItemPage {
        subsystem: string = 'sfa';
        page: string = 'resp_t';
    }
    export class SfablocksizePage extends TotalsItemPage {
        subsystem: string = 'sfa';
        page: string = 'block_size';
    }

    export class SfavolumeioPage extends TotalsItemPage {
        subsystem: string = 'volume';
        page: string = 'io';
    }

    export class SfapoolioPage extends TotalsItemPage {
        subsystem: string = 'pool';
        page: string = 'io';
    }

    export class SfadriveioPage extends TotalsItemPage {
        subsystem: string = 'drive';
        page: string = 'io';
    }

    export class SfavolumedataPage extends TotalsItemPage {
        subsystem: string = 'volume';
        page: string = 'data';
    }

    export class SfapooldataPage extends TotalsItemPage {
        subsystem: string = 'pool';
        page: string = 'data';
    }

    export class SfadrivedataPage extends TotalsItemPage {
        subsystem: string = 'drive';
        page: string = 'data';
    }

    export class SfavolumeblocksizePage extends TotalsItemPage {
        subsystem: string = 'volume';
        page: string = 'block_size';
    }

    export class SfapoolblocksizePage extends TotalsItemPage {
        subsystem: string = 'pool';
        page: string = 'block_size';
    }

    export class SfadriveblocksizePage extends TotalsItemPage {
        subsystem: string = 'drive';
        page: string = 'block_size';
    }

    export class SfavolumeresptPage extends TotalsItemPage {
        subsystem: string = 'volume';
        page: string = 'resp_t';
    }

    export class SfapoolresptPage extends TotalsItemPage {
        subsystem: string = 'pool';
        page: string = 'resp_t';
    }

    export class SfadriveresptPage extends TotalsItemPage {
        subsystem: string = 'drive';
        page: string = 'resp_t';
    }

    export class SfavolumecapacityPage extends TotalsItemPage {
        subsystem: string = 'volume';
        page: string = 'capacity';
    }

    export class SfapoolcapacityPage extends TotalsItemPage {
        subsystem: string = 'pool';
        page: string = 'capacity';
    }

    export class SfadrivecapacityPage extends TotalsItemPage {
        subsystem: string = 'drive';
        page: string = 'capacity';
    }

    export class ExascalerioPage extends TotalsItemPage {
        subsystem: string = 'exascaler';
        page: string = 'io';
    }
    export class ExascalerdataPage extends TotalsItemPage {
        subsystem: string = 'exascaler';
        page: string = 'data';
    }
    export class ExascalermemoryPage extends TotalsItemPage {
        subsystem: string = 'exascaler';
        page: string = 'memory';
    }
    export class ExascalercpuPage extends TotalsItemPage {
        subsystem: string = 'exascaler';
        page: string = 'cpu';
    }
    export class ExascalerblocksizePage extends TotalsItemPage {
        subsystem: string = 'exascaler';
        page: string = 'block_size';
    }
    export class ExascalercapacityPage extends TotalsItemPage {
        subsystem: string = 'exascaler';
        page: string = 'capacity';
    }
    export class ExascalerossFolder extends ClusterFolder {
        subsystem: string = 'oss'
    }

    export class ExascalerostFolder extends ClusterFolder {
        subsystem: string = 'ost'
    }

    export class ExascalerfsFolder extends ClusterFolder {
        subsystem: string = 'fs'
    }

    export class ExascalerossitemsFolder extends SubsystemItemsFolder {
        subsystem: string = 'oss'
    }

    export class ExascalerostitemsFolder extends SubsystemItemsFolder {
        subsystem: string = 'ost'
    }

    export class ExascalerfsitemsFolder extends SubsystemItemsFolder {
        subsystem: string = 'fs'
    }

    const exascalerItemsFolders = {
        oss: ExascalerossitemsFolder,
        ost: ExascalerostitemsFolder,
        fs: ExascalerfsitemsFolder
    }

    export class ExascalerfsioPage extends TotalsItemPage {
        subsystem: string = 'fs';
        page: string = 'io';
    }
    export class ExascalerfsdataPage extends TotalsItemPage {
        subsystem: string = 'fs';
        page: string = 'data';
    }
    export class ExascalerfscapacityPage extends TotalsItemPage {
        subsystem: string = 'fs';
        page: string = 'capacity';
    }
    export class ExascalerfsblocksizePage extends TotalsItemPage {
        subsystem: string = 'fs';
        page: string = 'block_size';
    }
    export class ExascalerossioPage extends TotalsItemPage {
        subsystem: string = 'oss';
        page: string = 'io';
    }
    export class ExascalerossdataPage extends TotalsItemPage {
        subsystem: string = 'oss';
        page: string = 'data';
    }
    export class ExascalerossmemoryPage extends TotalsItemPage {
        subsystem: string = 'oss';
        page: string = 'memory';
    }
    export class ExascalerosscpuPage extends TotalsItemPage {
        subsystem: string = 'oss';
        page: string = 'cpu';
    }
    export class ExascalerossblocksizePage extends TotalsItemPage {
        subsystem: string = 'oss';
        page: string = 'block_size';
    }
    export class ExascalerosscapacityPage extends TotalsItemPage {
        subsystem: string = 'oss';
        page: string = 'capacity';
    }
    export class ExascalerostioPage extends TotalsItemPage {
        subsystem: string = 'ost';
        page: string = 'io';
    }
    export class ExascalerostdataPage extends TotalsItemPage {
        subsystem: string = 'ost';
        page: string = 'data';
    }
    export class ExascalerostblocksizePage extends TotalsItemPage {
        subsystem: string = 'ost';
        page: string = 'block_size';
    }
    export class ExascalerostcapacityPage extends TotalsItemPage {
        subsystem: string = 'ost';
        page: string = 'capacity';
    }

}
