import {
    BOX_TYPE,
    CHART_TYPE,
    GRAPH_INTERVAL,
    METRIC_AGGREGATE,
    UNIT_PREFIX,
} from '@xormon/common/constants/pageResponse.constants';
import { UNIT } from '@xormon/common/constants/subsystemMetricsResponse.constants';
import { MenuFolder, MenuItem, MenuLink, Newable } from '@xormon/common/menuResponse.dto';
import { GraphBuilder } from './GraphBuilder';
import {
    ChartType,
    FourGraphBox,
    GraphBaseInterval,
    HtmlTextBox,
    Metric,
    MetricAggregate,
    MultiGraphBox,
    Page,
    Tab,
    TableBox,
    TextBox,
    TopologyBox,
    TopologyRequestBox,
} from '@xormon/common/pageResponse.dto';
import { getDataSource } from '@xormon/config/dataSource';
import { ItemProperty } from '@xormon/entity/itemProperty.entity';
import { ItemRelation } from '@xormon/entity/itemRelation.entity';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import { Color } from '@const/color.constants';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { ClassKey } from '@xormon/common/constants/class.constants';
import { MetricsWrapper } from '@xormon/service/metrics/MetricsWrapper';
import { Request } from 'express';
import { In, IsNull, Not } from 'typeorm';
import { ConfigurationTable } from './ConfigurationTable';
import { CustomTop } from './CustomTop';
import { Heatmap } from './Heatmap';
import { Overview } from './Overview';
import { ITableColumn, Table } from './Table';
import { Top } from './Top';
import { URL } from './URL';
import { Prediction } from '@xormon/service/metrics/Prediction';
import { License } from '@xormon/config/License';
import { ConfigurationDetection } from '@xormon/service/configuration/ConfigurationDetection';
import { Topology } from './Topology';
import { Mapping } from './Mapping';
import { AbstractFolder, AbstractPage } from './AbstractMenu';
import { Summary } from './Summary';
import { ServiceProcessor } from './ServiceProcessor';
import { createLazyContentURL } from './MenuDefinitions';
import { LogWrapper } from './LogWrapper';
import { generateHistoricalReportPage } from '@xormon/service/reporter/Reporter';
import { Advisor, errorNoAvailablePerfData } from './Advisor';
import { TopInterval } from '@xormon/common/exporter.dto';
import { TabFactory, MPDefault } from './TabFactory';
import { CapacityTableBuilder } from "./CapacityTableBuilder";

const cpu_peak_help = {
    url: 'https://xormon.com/max_vrs_average.php',
    text: 'How it works?',
};
const cpu_co_stop_help = {
    url: 'https://xormon.com/VMware-CPU-monitoring.php#CPUCoStop',
    text: 'How it works?',
};

const createSnapshotTable = async (properties: ItemProperty[], showVM: boolean = false, vms?: ObjectItem[]): Promise<TableBox> => {
    try {
        let snapshotTable = new Table();

        if (showVM) {
            snapshotTable.addHeader({ value: 'VM' });
            snapshotTable.addHeader({ value: 'vCenter' });
            snapshotTable.addHeader({ value: 'Cluster' });
        }

        snapshotTable
            .addHeader({ value: 'Snapshot' })
            .addHeader({ value: 'Created', unit: UNIT.timestamp, number: true })
            .addHeader({
                value: 'Size',
                wrappedValue: 'Size\n',
                unit: UNIT.bytes,
                decimal: 1,
                prefix: UNIT_PREFIX.gibi,
                number: true,
            })
            .addHeader({ value: 'Quiesced' })
            .addHeader({ value: 'Replay Supported' })
            .addHeader({ value: 'ID' })
            .addHeader({ value: 'Description' });

        let mappedVMs: { [item_id: string]: ObjectItem; } = {};
        if (showVM) {
            vms = vms ? vms : await getDataSource().getRepository(ObjectItem).find({
                where: {
                    hw_type: HwTypeKey.VMWARE,
                    subsystem: 'vm',
                }, relations: {
                    parents: {
                        _parent: true,
                    },
                },
            });

            for (const vm of vms) {
                mappedVMs[vm.item_id] = vm;
            }
        }

        for (const property of properties) {
            let snapshots: { [id: string]: { name: string; description: string; quiesced: string; createTime: string; replaySupported: string; id: string; size: string; }; } = JSON.parse(property.property_value);
            for (const id in snapshots) {
                const snapshot = snapshots[id];
                let row: ITableColumn[] = [];
                let iNext = 0;
                if (showVM) {
                    if (mappedVMs[property.item_id]) {
                        const vcenter = mappedVMs[property.item_id].parents.find(p => p?._parent?.subsystem === 'vcenter')?._parent;
                        const cluster = mappedVMs[property.item_id].parents.find(p => p?._parent?.subsystem === 'cluster')?._parent;
                        row.push({
                            order: 0,
                            value: mappedVMs[property.item_id].label,
                            url: URL.generate('vmware', 'vm', property.item_id),
                        });
                        row.push({
                            order: 1,
                            value: vcenter ? vcenter.label : '',
                            url: vcenter ? URL.generate('vmware', 'vcenter', vcenter.item_id) : undefined,
                        });
                        row.push({
                            order: 2,
                            value: cluster ? cluster.label : '',
                            url: cluster ? URL.generate('vmware', 'cluster', cluster.item_id) : undefined,
                        });
                    } else {
                        row.push({ order: 0, value: 'Unknown (' + property.item_id + ')' });
                        row.push({ order: 1, value: '' });
                        row.push({ order: 2, value: '' });
                    }
                    iNext = 3;
                }

                row.push(
                    { order: iNext, value: snapshot.name },
                    { order: iNext + 1, value: new Date(snapshot.createTime).getTime() / 1000 },
                    { order: iNext + 6, value: snapshot.size },
                    { order: iNext + 3, value: snapshot.quiesced },
                    { order: iNext + 4, value: snapshot.replaySupported },
                    { order: iNext + 5, value: snapshot.id },
                    { order: iNext + 2, value: snapshot.description },
                );

                snapshotTable.addRow(row);
            }
        }

        snapshotTable.sortByIndex(showVM ? 4 : 1);
        if (showVM) {
            snapshotTable.sortByIndex(0, undefined, true);
        }

        return snapshotTable.generateBox();
    } catch (e) {
        console.error('[VmwareConfigurationPage] [SnapshotTable]:', e);
        return null;
    }
};

export class VmwareFolder extends AbstractFolder {
    hwType: string = 'vmware';
    children?: Array<MenuItem>;
}

export class VmwarePage extends AbstractPage {
    hwType: string = 'vmware';
    page: Page;
    withItemId: boolean = true;
    otherParents: boolean = false;
    rootFolder: Newable<AbstractFolder> = VmwareRootFolder;

    objectItemsRepository = getDataSource().getRepository(ObjectItem);
    itemRelationsRepository = getDataSource().getRepository(ItemRelation);
    itemPropertiesRepository = getDataSource().getRepository(ItemProperty);
}

export class VmwareSubsystemFolder extends VmwareFolder {
    subsystem: string;
    itemId: string;

    constructor(itemId?: string) {
        super();
        if (itemId !== null) {
            this.itemId = itemId.toString();
        }
    }
}

export abstract class VmwareSingleItemPage extends VmwarePage {
    subsystem: string;
}

export class VmwareRootFolder extends VmwareFolder {
    async getChildren() {
        let menuItems = [];

        menuItems.push(new MenuLink('Heatmap', this.hwType + '/heatmap', 'heatmap'));
        menuItems.push(new MenuLink('Configuration', this.hwType + '/configuration', 'configuration'));
        menuItems.push(new MenuLink('Capacity', this.hwType + '/global-capacity', 'capacity'));
        menuItems.push(new MenuLink('Advisor', this.hwType + '/advisor', 'advisor'));
        menuItems.push(new MenuLink('Datastore TOP', this.hwType + '/datastore-top', 'datastore-top'));
        menuItems.push(new MenuLink('VM TOP', this.hwType + '/vm-top', 'vm-top'));
        menuItems.push(new MenuLink('Topology', this.hwType + '/topology', 'topology'));
        menuItems.push(new MenuLink('Mapping', this.hwType + '/mapping', 'mapping'));
        menuItems.push(new MenuLink('Overview', this.hwType + '/overview', 'overview'));
        menuItems.push(new MenuLink('Historical Reports', this.hwType + '/historical-reports', 'historical-reports'));

        if (await LogWrapper.checkOsAgentLogPage(this.hwType)) {
            menuItems.push(new MenuLink(LogWrapper.LOG_PAGE_TITLE, this.hwType + '/logs', 'logs'));
        }

        let vCenters = await this.objectItemsRepository.findBy({
            hw_type: this.hwType,
            subsystem: 'vcenter',
        });

        vCenters.sort((a, b) => a.label.localeCompare(b.label, undefined, {
            numeric: true,
            sensitivity: 'base',
        }));

        for (let vCenter of vCenters) {
            let path = this.hwType + '/vcenter?ids=' + vCenter.item_id;
            menuItems.push(new MenuFolder(vCenter.label, path, this.hwType, 'vcenter', vCenter.item_id, VmwareVcenterFolder));
        }
        this.children = menuItems;
        return menuItems;
    }

    async getChildrenAcl() {
        let menuItems = [];

        let vCenters = await this.objectItemsRepository.findBy({
            hw_type: this.hwType,
            subsystem: 'vcenter',
        });

        vCenters.sort((a, b) => a.label.localeCompare(b.label, undefined, {
            numeric: true,
            sensitivity: 'base',
        }));

        for (let vCenter of vCenters) {
            let path = this.hwType + '/vcenter?ids=' + vCenter.item_id;
            menuItems.push(new MenuFolder(vCenter.label, path, this.hwType, 'vcenter', vCenter.item_id, VmwareVcenterFolder));
        }
        this.children = menuItems;
        return menuItems;
    }
}

export class VmwareDatacenterFolder extends VmwareSubsystemFolder {
    async getChildren() {
        let menuItems = [];

        menuItems.push(new MenuFolder("Clusters", this.hwType + '/clusters?ids=' + this.itemId, this.hwType, 'clusters', this.itemId, VmwareClustersFolder));
        menuItems.push(new MenuFolder("Datastores", this.hwType + '/datastores?ids=' + this.itemId, this.hwType, 'datastores', this.itemId, VmwareDatastoresFolder));

        // please refactor me
        let esxis = await this.objectItemsRepository.find({
            where: {
                hw_type: this.hwType,
                subsystem: 'esxi',
                parents: {
                    parent: this.itemId,
                },
            },
            relations: {
                parents: true,
            },
        });

        // please refactor me
        let esxisWithAllParents = await this.objectItemsRepository.find({
            where: {
                item_id: In(esxis.map(esxi => esxi.item_id)),
                parents: {
                    _parent: {
                        subsystem: In(['vcenter', 'cluster']),
                    },
                },
            },
            relations: {
                parents: {
                    _parent: true,
                },
            },
        });

        if (esxisWithAllParents.find(esxi => esxi.parents.length === 1) !== undefined) {
            let path = this.hwType + '/esxi' + '?ids=' + this.itemId.toString();
            menuItems.push(new MenuFolder('ESXi', path, this.hwType, 'esxi', this.itemId.toString(), VmwareEsxiFolder));
        }

        return menuItems;
    }
}

export class VmwareClustersFolder extends VmwareSubsystemFolder {
    async getChildren() {
        let menuItems = [];

        let clusters = await this.objectItemsRepository.find({
            where: {
                hw_type: this.hwType,
                subsystem: 'cluster',
                parents: {
                    parent: this.itemId,
                },
            }, order: {
                label: 'ASC',
            }, relations: {
                parents: true,
            },
        });

        for (const cluster of clusters) {
            let path = this.hwType + '/cluster?ids=' + cluster.item_id;
            menuItems.push(new MenuFolder(cluster.label, path, this.hwType, 'cluster', cluster.item_id, VmwareClusterFolder));
        }

        return menuItems;
    }
}

export class VmwareVcenterFolder extends VmwareSubsystemFolder {

    async getChildren() {
        let menuItems = [];

        menuItems.push(new MenuLink('Totals', this.hwType + '/vcenter-totals?item_id=' + this.itemId, 'vcenter-totals', this.itemId, true));
        menuItems.push(new MenuLink('Capacity', this.hwType + '/capacity?item_id=' + this.itemId, 'vcenter-capacity', this.itemId));
        menuItems.push(new MenuLink('VM TOP', this.hwType + '/vcenter-top?item_id=' + this.itemId, 'vcenter-top', this.itemId));
        //menuItems.push(new MenuLink('vMotion TOP', this.hwType + '/vcenter-vmotion-top?item_id=' + this.itemId, 'vmotion-top'));
        menuItems.push(new MenuLink('Topology', this.hwType + '/vcenter-topology?item_id=' + this.itemId, 'vcenter-topology', this.itemId));
        menuItems.push(new MenuLink('Mapping', this.hwType + '/vcenter-mapping?item_id=' + this.itemId, 'vcenter-mapping', this.itemId));

        let datacenters = await this.objectItemsRepository.find({
            where: {
                hw_type: this.hwType,
                subsystem: 'datacenter',
                parents: {
                    parent: this.itemId,
                },
            }, order: {
                label: 'ASC',
            }, relations: {
                parents: true,
            },
        });

        for (const datacenter of datacenters) {
            let path = this.hwType + '/datacenter?ids=' + datacenter.item_id;
            menuItems.push(new MenuFolder(datacenter.label, path, this.hwType, 'datacenter', datacenter.item_id, VmwareDatacenterFolder));
        }

        return menuItems;
    }

    async getChildrenAcl() {
        let menuItems = [];

        let children = await this.objectItemsRepository.find({
            where: {
                hw_type: this.hwType,
                subsystem: 'cluster',
                parents: {
                    parent: this.itemId.toString(),
                },
            }, order: {
                subsystem: 'ASC',
                label: 'ASC',
            }, relations: {
                parents: true,
            },
        });

        for (const child of children) {
            let path = this.hwType + '/cluster?ids=' + child.item_id;
            menuItems.push(new MenuFolder('Cluster: ' + child.label, path, this.hwType, 'cluster', child.item_id, VmwareClusterFolder));
        }
        this.children = menuItems;
        return menuItems;
    }
}

export class VmwareClusterFolder extends VmwareSubsystemFolder {

    async getChildren() {
        let menuItems = [];

        menuItems.push(new MenuLink('Totals', this.hwType + '/cluster-totals?item_id=' + this.itemId, 'cluster-totals', this.itemId, true));
        menuItems.push(new MenuLink('Topology', this.hwType + '/cluster-topology?item_id=' + this.itemId, 'cluster-topology', this.itemId));


        let resourcePoolCheck = await this.objectItemsRepository.findOne({
            where: {
                hw_type: this.hwType,
                subsystem: 'respool',
                parents: {
                    parent: this.itemId.toString(),
                },
            }, relations: {
                parents: true,
            },
        });


        if (resourcePoolCheck) {
            let path = this.hwType + '/resource-pool' + (this.itemId !== null ? '?ids=' + this.itemId : '');
            menuItems.push(new MenuFolder('Resource Pool', path, this.hwType, 'resource-pool', this.itemId, VmwareResourcepoolFolder));
        }

        // esxi check & folder
        let esxiCheck = await this.objectItemsRepository.findOne({
            where: {
                hw_type: this.hwType,
                subsystem: 'esxi',
                parents: {
                    parent: this.itemId.toString(),
                },
            }, relations: {
                parents: true,
            },
        });

        if (esxiCheck) {
            let path = this.hwType + '/esxi' + (this.itemId !== null ? '?ids=' + this.itemId : '');
            menuItems.push(new MenuFolder('ESXi', path, this.hwType, 'esxi', this.itemId, VmwareEsxiFolder));
        }

        // vm folder
        let path = this.hwType + '/vm' + (this.itemId !== null ? '?ids=' + this.itemId : '');
        menuItems.push(new MenuFolder('VM', path, this.hwType, 'vm', this.itemId, VmwareVmFolder));

        this.children = menuItems;

        return menuItems;
    }

    async getChildrenAcl() {
        let menuItems = [];

        let path = this.hwType + '/vm' + (this.itemId !== null ? '?ids=' + this.itemId : '');
        menuItems.push(new MenuFolder('VM', path, this.hwType, 'vm', this.itemId, VmwareVmFolder));
        this.children = menuItems;
        return menuItems;
    }
}

export class VmwareEsxiFolder extends VmwareSubsystemFolder {

    async getChildren() {
        let menuItems = [];

        let parent = await this.objectItemsRepository.findOneBy({
            item_id: this.itemId.toString(),
        });

        let esxis: ObjectItem[] = [];
        if (parent.subsystem === 'datacenter') {

            // esxi under vcenter only check

            // please refactor me
            esxis = await this.objectItemsRepository.find({
                where: {
                    hw_type: this.hwType,
                    subsystem: 'esxi',
                    parents: {
                        parent: this.itemId,
                    },
                },
                relations: {
                    parents: true,
                },
            });

            let esxisWithParents = await this.objectItemsRepository.find({
                where: {
                    item_id: In(esxis.map(i => i.item_id)),
                    parents: {
                        _parent: {
                            subsystem: In(['cluster', 'vcenter']),
                        },
                    },
                },
                relations: {
                    parents: {
                        _parent: true,
                    },
                },
            });

            esxis = esxisWithParents.filter(esxi => esxi.parents.length === 1);
        } else {
            esxis = await this.objectItemsRepository.find({
                where: {
                    hw_type: this.hwType,
                    subsystem: 'esxi',
                    parents: {
                        parent: this.itemId.toString(),
                    },
                }, order: {
                    subsystem: 'DESC',
                },
                relations: {
                    parents: true,
                },
            });
        }

        esxis.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));

        for (const esxi of esxis) {
            let path = this.hwType + '/esxi-item?ids=' + esxi.item_id;
            menuItems.push(new MenuFolder(esxi.label, path, this.hwType, 'esxi-item', esxi.item_id, VmwareEsxiitemFolder));
        }

        this.children = menuItems;

        return menuItems;
    }
}

export class VmwareEsxiitemFolder extends VmwareSubsystemFolder {

    async getChildren() {
        let menuItems = [];

        menuItems.push(new MenuLink('Summary', this.hwType + '/esxi-summary?item_id=' + this.itemId, 'esxi-summary'));
        menuItems.push(new MenuLink('CPU', this.hwType + '/esxi-cpu?item_id=' + this.itemId, 'esxi-cpu'));
        menuItems.push(new MenuLink('Memory', this.hwType + '/esxi-memory?item_id=' + this.itemId, 'esxi-memory'));
        menuItems.push(new MenuLink('Disk', this.hwType + '/esxi-disk?item_id=' + this.itemId, 'esxi-disk'));
        menuItems.push(new MenuLink('LAN', this.hwType + '/esxi-lan?item_id=' + this.itemId, 'esxi-lan'));
        menuItems.push(new MenuLink('View', this.hwType + '/esxi-view?item_id=' + this.itemId, 'esxi-view'));
        menuItems.push(new MenuLink('Topology', this.hwType + '/esxi-topology?item_id=' + this.itemId, 'esxi-topology'));

        // service processor check
        const property = await getDataSource().getRepository(ItemProperty).findOneBy({
            item_id: this.itemId,
            property_name: 'serial',
        });

        if (property) {
            const serviceProcessor = new ServiceProcessor(this.request, property.property_value);
            if (await serviceProcessor.check()) {
                menuItems.push(new MenuLink('Service Processor', this.hwType + '/service-processor?item_id=' + this.itemId, 'service-processor'));
            }
        }


        const clusterRelation = await this.itemRelationsRepository.findOne({
            where: {
                child: this.itemId,
                _parent: {
                    subsystem: 'cluster',
                },
            }, relations: {
                _parent: true,
            },
        });

        if (!clusterRelation) {
            // standalone esxi
            const anyVM = await this.objectItemsRepository.findOne({
                where: {
                    subsystem: 'vm',
                    parents: {
                        parent: this.itemId,
                    },
                }, relations: {
                    parents: true,
                },
            });

            if (anyVM) {
                let path = this.hwType + '/esxi-vm-folder?ids=' + this.itemId;
                menuItems.push(new MenuFolder('VM', path, this.hwType, 'esxi-vm-folder', this.itemId, VmwareEsxivmfolderFolder));
            }
        }

        this.children = menuItems;

        return menuItems;
    }
}

export class VmwareVmFolder extends VmwareSubsystemFolder {

    async getChildren() {
        let menuItems = [];
        const noVmFolderParent: ObjectItem[] = (await this.objectItemsRepository.manager.query(`
            select "oi".*
            from "object_items" "oi"
                     inner join "item_relations" "ir" on "oi"."item_id" = "ir"."child"
            where "ir"."parent" = $1
              and "ir"."deleted_at" is null
              and "oi"."deleted_at" is null
              and not exists (select '1'
                              from "item_relations" "ir2"
                                       inner join "object_items" "oi2" on "ir2"."parent" = "oi2"."item_id"
                              where "oi2"."subsystem" = 'vm_folder'
                                and "ir2"."child" = "oi"."item_id"
                                and "ir2"."deleted_at" is null
                                and "oi2"."deleted_at" is null)`, [this.itemId],
        )).map(oi => {
            return {
                ...oi,
                label: oi.alias ? oi.alias : oi.label,
            };
        });

        const vmFolders = noVmFolderParent.filter(oi => oi.subsystem === 'vm_folder').sort((a, b) => a.label.localeCompare(b.label, undefined, {
            numeric: true,
            sensitivity: 'base',
        }));
        const vms = noVmFolderParent.filter(oi => oi.subsystem === 'vm').sort((a, b) => a.label.localeCompare(b.label, undefined, {
            numeric: true,
            sensitivity: 'base',
        }));

        for (const vmFolder of vmFolders) {
            let path = this.hwType + '/vm_folder?ids=' + vmFolder.item_id;
            menuItems.push(new MenuFolder(vmFolder.label, path, this.hwType, 'vm_folder', vmFolder.item_id, VmwareVmfolderFolder));
        }

        for (const vm of vms) {
            menuItems.push(new MenuLink(vm.label, this.hwType + '/vm?item_id=' + vm.item_id, 'vm', vm.item_id));
        }

        this.children = menuItems;

        return menuItems;
    }

    async getChildrenAcl() {
        let menuItems = [];
        menuItems = await this.getChildren();

        this.children = menuItems;
        return menuItems;
    }
}

export class VmwareEsxivmfolderFolder extends VmwareVmFolder {
}

export class VmwareVmfolderFolder extends VmwareSubsystemFolder {

    async getChildren() {
        let menuItems = [];

        const folderParents = await this.itemRelationsRepository.find({
            where: {
                child: this.itemId.toString(),
            },
        });
        let parentArray = '(';
        for (const parent of folderParents) {
            parentArray += '\'' + parent.parent + '\',';
        }
        parentArray += '\'' + this.itemId + '\')';
        parentArray = parentArray.length > 1 ? parentArray.slice(0, -1) + ')' : '(\'\')';
        const folderChildren = (await this.objectItemsRepository.manager.query(`
                    select "oi"."subsystem", "oi"."item_id", "oi"."label", "oi"."alias"
                    from "object_items" "oi"
                             inner join "item_relations" "ir" on "oi"."item_id" = "ir"."child"
                    where "ir"."parent" = $1
                      and "ir"."deleted_at" is null
                      and "oi"."deleted_at" is null
                      and not exists (select '1'
                                      from "item_relations" "ir2"
                                               inner join "object_items" "oi2" on "ir2"."parent" = "oi2"."item_id"
                                      where "ir2"."child" = "oi"."item_id"
                                        and "oi2"."subsystem" not in ('datastore', 'esxi', 'respool')
                                        and "ir2"."parent" not in ${parentArray}
                                        and "ir2"."deleted_at" is null)
            `, [this.itemId],
        )).map(oi => {
            return {
                ...oi,
                label: oi.alias ? oi.alias : oi.label,
            };
        });

        const folders = folderChildren.filter(child => child.subsystem === 'vm_folder').sort((a, b) => a.label.localeCompare(b.label, undefined, {
            numeric: true,
            sensitivity: 'base',
        }));
        const vms = folderChildren.filter(child => child.subsystem === 'vm').sort((a, b) => a.label.localeCompare(b.label, undefined, {
            numeric: true,
            sensitivity: 'base',
        }));

        for (const folder of folders) {
            let path = this.hwType + '/vm_folder?ids=' + folder.item_id;
            menuItems.push(new MenuFolder(folder.label, path, this.hwType, 'vm_folder', folder.item_id, VmwareVmfolderFolder));
        }

        for (const vm of vms) {
            menuItems.push(new MenuLink(vm.label, this.hwType + '/vm?item_id=' + vm.item_id, 'vm', vm.item_id));
        }

        this.children = menuItems;

        return menuItems;
    }

    async getChildrenAcl() {
        let menuItems = [];
        menuItems = await this.getChildren();

        this.children = menuItems;
        return menuItems;
    }
}

export class VmwareDatastoresFolder extends VmwareSubsystemFolder {

    async getChildren() {
        let menuItems = [];

        const noDsFolderParent: ObjectItem[] = (await this.objectItemsRepository.manager.query(`
            select "oi".*
            from "object_items" "oi"
                     inner join "item_relations" "ir" on "oi"."item_id" = "ir"."child"
            where "ir"."parent" = $1
              and "ir"."deleted_at" is null
              and "oi"."deleted_at" is null
              and not exists (select '1'
                              from "item_relations" "ir2"
                                       inner join "object_items" "oi2" on "ir2"."parent" = "oi2"."item_id"
                              where "oi2"."subsystem" = 'ds_folder'
                                and "ir2"."child" = "oi"."item_id"
                                and "ir2"."deleted_at" is null
                                and "oi2"."deleted_at" is null)`, [this.itemId],
        )).map(oi => {
            return {
                ...oi,
                label: oi.alias ? oi.alias : oi.label,
            };
        });

        const dsFolders = noDsFolderParent.filter(oi => oi.subsystem === 'ds_folder').sort((a, b) => a.label.localeCompare(b.label, undefined, {
            numeric: true,
            sensitivity: 'base',
        }));
        const datastores = noDsFolderParent.filter(oi => oi.subsystem === 'datastore').sort((a, b) => a.label.localeCompare(b.label, undefined, {
            numeric: true,
            sensitivity: 'base',
        }));

        for (const dsFolder of dsFolders) {
            let path = this.hwType + '/ds-folder?ids=' + dsFolder.item_id;
            menuItems.push(new MenuFolder(dsFolder.label, path, this.hwType, 'ds_folder', dsFolder.item_id, VmwareDsfolderFolder));
        }

        for (const datastore of datastores) {
            menuItems.push(new MenuLink(datastore.label, this.hwType + '/datastore?item_id=' + datastore.item_id, 'datastore', datastore.item_id));
        }

        this.children = menuItems;

        return menuItems;
    }
}

export class VmwareDsfolderFolder extends VmwareSubsystemFolder {

    async getChildren() {
        let menuItems = [];

        const folderParents = await this.itemRelationsRepository.find({
            where: {
                child: this.itemId.toString(),
            },
        });
        let parentArray = '(';
        for (const parent of folderParents) {
            parentArray += '\'' + parent.parent + '\',';
        }
        parentArray += '\'' + this.itemId + '\')';
        parentArray = parentArray.length > 1 ? parentArray.slice(0, -1) + ')' : '(\'\')';
        const folderChildren = (await this.objectItemsRepository.manager.query(`
                    select "oi"."subsystem", "oi"."item_id", "oi"."label", "oi"."alias"
                    from "object_items" "oi"
                             inner join "item_relations" "ir" on "oi"."item_id" = "ir"."child"
                    where "ir"."parent" = $1
                      and "ir"."deleted_at" is null
                      and "oi"."deleted_at" is null
                      and not exists (select '1'
                                      from "item_relations" "ir2"
                                               inner join "object_items" "oi2" on "ir2"."parent" = "oi2"."item_id"
                                      where "ir2"."child" = "oi"."item_id"
                                        and "ir2"."parent" not in ${parentArray}
                                        and "ir2"."deleted_at" is null)
            `, [this.itemId],
        )).map(oi => {
            return {
                ...oi,
                label: oi.alias ? oi.alias : oi.label,
            };
        });

        const folders = folderChildren.filter(child => child.subsystem === 'ds_folder').sort((a, b) => a.label.localeCompare(b.label, undefined, {
            numeric: true,
            sensitivity: 'base',
        }));
        const datastores = folderChildren.filter(child => child.subsystem === 'datastore').sort((a, b) => a.label.localeCompare(b.label, undefined, {
            numeric: true,
            sensitivity: 'base',
        }));

        for (const folder of folders) {
            let path = this.hwType + '/ds-folder?ids=' + folder.item_id;
            menuItems.push(new MenuFolder(folder.label, path, this.hwType, 'ds_folder', folder.item_id, VmwareDsfolderFolder));
        }

        for (const datastore of datastores) {
            menuItems.push(new MenuLink(datastore.label, this.hwType + '/datastore?item_id=' + datastore.item_id, 'datastore', datastore.item_id));
        }

        this.children = menuItems;

        return menuItems;
    }
}

export class VmwareResourcepoolFolder extends VmwareSubsystemFolder {

    async getChildren() {
        let menuItems = [];

        let clusterWithResourcePools = await this.objectItemsRepository.findOne({
            relations: {
                children: {
                    _child: {
                        parents: {
                            _parent: true,
                        },
                        children: {
                            _child: true,
                        },
                    },
                },
            },
            where: {
                item_id: this.itemId.toString(),
                children: {
                    _child: {
                        subsystem: 'respool',
                    },
                },
            },
        });

        if (clusterWithResourcePools) {

            clusterWithResourcePools.children = clusterWithResourcePools.children.filter(child => child?._child !== undefined && child?._child !== null);

            // sort
            clusterWithResourcePools.children.sort((a, b) => a?._child?.label.localeCompare(b?._child?.label, undefined, {
                numeric: true,
                sensitivity: 'base',
            }));

            for (const childIndex in clusterWithResourcePools.children) {
                const rp = clusterWithResourcePools.children[childIndex]?._child;

                // skip subfolder respool
                if (rp.parents.find(parent => parent?._parent?.subsystem === 'respool')) {
                    continue;
                }

                // check if folder or page
                if (rp.children.length >= 1 && rp.children.find(child => child?._child?.subsystem === 'respool')) {
                    let path = this.hwType + '/rp-folder?ids=' + rp.item_id;
                    menuItems.push(new MenuFolder(rp.label, path, this.hwType, 'rp-folder', rp.item_id, VmwareRpfolderFolder));
                } else {
                    menuItems.push(new MenuLink(rp.label, this.hwType + '/resource-pool?item_id=' + rp.item_id, 'resource-pool'));
                }
            }
        }

        this.children = menuItems;

        return menuItems;
    }
}

export class VmwareRpfolderFolder extends VmwareSubsystemFolder {

    async getChildren() {
        let menuItems = [];

        let rpFolderWithSubfolders = await this.objectItemsRepository.findOne({
            relations: {
                children: {
                    _child: {
                        children: {
                            _child: true,
                        },
                        parents: true,
                    },
                },
            },
            where: {
                item_id: this.itemId.toString(),
                children: {
                    _child: {
                        subsystem: 'respool',
                    },
                },
            },
        });

        let rpFoldersIds: string[] = [];

        if (rpFolderWithSubfolders) {

            menuItems.push(new MenuLink('Total', this.hwType + '/resource-pool?item_id=' + this.itemId.toString(), 'resourcepool', this.itemId.toString(), true));

            rpFolderWithSubfolders.children = rpFolderWithSubfolders.children.filter(child => child?._child !== undefined && child?._child !== null);

            rpFoldersIds = rpFolderWithSubfolders.children.map(child => child?._child?.item_id);

            // sort
            rpFolderWithSubfolders.children.sort((a, b) => a?._child?.label.localeCompare(b?._child?.label, undefined, {
                numeric: true,
                sensitivity: 'base',
            }));

            for (const childIndex in rpFolderWithSubfolders.children) {
                const rp = rpFolderWithSubfolders.children[childIndex]?._child;

                // skip subfolders
                if (rp.parents.find(parent => rpFoldersIds.includes(parent.parent))) {
                    continue;
                }

                // check if folder or page
                if (rp.children.length >= 1 && rp.children.find(child => child?._child?.subsystem === 'respool')) {
                    let path = this.hwType + '/rp-folder?ids=' + rp.item_id;
                    menuItems.push(new MenuFolder(rp.label, path, this.hwType, 'rp-folder', rp.item_id, VmwareRpfolderFolder));
                } else {
                    menuItems.push(new MenuLink(rp.label, this.hwType + '/resource-pool?item_id=' + rp.item_id, 'resource-pool', rp.item_id));
                }
            }
        }

        this.children = menuItems;

        return menuItems;
    }
}

export class VmwareVmPage extends VmwareSingleItemPage {
    subsystem: string = 'vm';

    async getPage() {
        let item = await this.objectItemsRepository.findOne({
            where: {
                hw_type: this.hwType,
                subsystem: this.subsystem,
                item_id: this.itemId,
            }, relations: {
                properties: true,
            },
        });
        let title = 'VM ' + (item !== null ? item.label : this.itemId);
        const metricsWrapper = await (new MetricsWrapper(['cpu_alloc'], [this.itemId])).getLastDailyValuesFromTable();
        const maxCpuHz = metricsWrapper[this.itemId]?.['cpu_alloc'];
        const maxCpuCores = item.properties.find(property => property.property_name === 'vCPU')?.property_value;

        let tabs: Tab[] = [];

        const summary = await (new Summary(this.itemId, this.request)).gen();
        if (summary) {
            tabs.push(summary);
        }

        const cpuTab: Tab = {
            title: 'CPU',
            subTabs: [],
            content: [],
        };

        cpuTab.subTabs.push({
            title: 'CPU',
            tabId: 'cpu-cores',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('vm', 'cpu_utilization_cores')
                            .getGraph(CHART_TYPE.line, false, 0, Color.metric.cpu.used),
                        new VmwareMetrics.Metric('vm', 'vcpu')
                            .getGraph(CHART_TYPE.line, false, 1, Color.metric.cpu.available),
                    ],
                    uuids: [this.itemId],
                    aggregated: false,
                } as FourGraphBox,
                await Prediction.generatePredictionBox({
                    item_id: this.itemId,
                    metric: new VmwareMetrics.Metric('vm', 'cpu_utilization_cores')
                        .getGraph(CHART_TYPE.line, false, 1, Color.metric.cpu.used),
                    other_metrics: [],
                    frequency: '6h',
                    command: 'predict_vm',
                    interval: 'year',
                    max: +maxCpuCores,
                }),
                await Prediction.generatePredictionBox({
                    item_id: this.itemId,
                    metric: new VmwareMetrics.Metric('vm', 'cpu_utilization_cores')
                        .getGraph(CHART_TYPE.line, false, 1, Color.metric.cpu.used),
                    other_metrics: [],
                    frequency: '5m',
                    command: 'predict_vm',
                    interval: 'month',
                    max: +maxCpuCores,
                }),
            ],
        });

        cpuTab.subTabs.push({
            title: 'CPU %',
            tabId: 'cpu-percent',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('vm', 'cpu_utilization_percent')
                            .getGraph(CHART_TYPE.line, false, 0, Color.metric.cpu.used),
                        new VmwareMetrics.Metric('vm', 'vm_cpu_ready')
                            .getGraph(CHART_TYPE.line, false, 0, Color.metric.secondary),
                    ],
                    uuids: [this.itemId],
                    aggregated: false,
                } as FourGraphBox,
                await Prediction.generatePredictionBox({
                    item_id: this.itemId,
                    metric: new VmwareMetrics.Metric('vm', 'cpu_utilization_percent')
                        .getGraph(CHART_TYPE.line, false, 0, Color.metric.cpu.used),
                    other_metrics: [],
                    frequency: '6h',
                    command: 'predict_vm',
                    interval: 'year',
                    max: 100,
                }),
                await Prediction.generatePredictionBox({
                    item_id: this.itemId,
                    metric: new VmwareMetrics.Metric('vm', 'cpu_utilization_percent')
                        .getGraph(CHART_TYPE.line, false, 0, Color.metric.cpu.used),
                    other_metrics: [],
                    frequency: '5m',
                    command: 'predict_vm',
                    interval: 'month',
                    max: 100,
                }),
            ], help: {
                url: 'https://xormon.com/VMware-CPU-monitoring.php#CPUReady',
                text: 'How it works?',
            },

        });

        cpuTab.subTabs.push({
            title: 'CPU Hz',
            tabId: 'cpu-hz',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('vm', 'cpu_alloc')
                            .getGraph(CHART_TYPE.area, false, 0, Color.vmware.metric.cpu.allocated),
                        new VmwareMetrics.Metric('vm', 'cpu_usage')
                            .getGraph(CHART_TYPE.line, false, 1, Color.vmware.metric.cpu.usage),
                        new VmwareMetrics.Metric('vm', 'cpu_usage_max')
                            .getGraph(CHART_TYPE.line, false, 1, Color.vmware.metric.cpu.usageMax),
                    ],
                    uuids: [this.itemId],
                    aggregated: false,
                } as FourGraphBox,
            ],
            help: cpu_peak_help,
        });

        tabs.push(cpuTab);

        const memoryTab: Tab = {
            title: 'Memory',
            subTabs: [],
            content: [],
        };

        memoryTab.subTabs.push({
            title: 'Memory',
            tabId: 'memory',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('vm', 'memory_total')
                            .getGraph(CHART_TYPE.line, false, 0, Color.vmware.metric.memory.total),
                        new VmwareMetrics.Metric('vm', 'memory_granted')
                            .getGraph(CHART_TYPE.line, false, 1, Color.vmware.metric.memory.granted),
                        new VmwareMetrics.Metric('vm', 'memory_baloon')
                            .getGraph(CHART_TYPE.line, false, 2, Color.vmware.metric.memory.baloon),
                        new VmwareMetrics.Metric('vm', 'memory_active')
                            .getGraph(CHART_TYPE.line, false, 3, Color.vmware.metric.memory.active),
                    ],
                    uuids: [this.itemId],
                    aggregated: false,
                } as FourGraphBox,
            ],
        });

        memoryTab.subTabs.push({
            title: 'Swap',
            tabId: 'swap',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('vm', 'memory_swapout')
                            .getGraph(CHART_TYPE.line, false, -1, Color.vmware.metric.swap.out),
                        new VmwareMetrics.Metric('vm', 'memory_swapin')
                            .getGraph(CHART_TYPE.line, false, 1, Color.vmware.metric.swap.in),
                    ],
                    uuids: [this.itemId],
                    aggregated: false,
                } as FourGraphBox,
            ],
        });
        memoryTab.subTabs.push({
            title: 'Comp',
            tabId: 'comp',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('vm', 'memory_decompres')
                            .getGraph(CHART_TYPE.line, false, -1, Color.vmware.metric.compression.decompress),
                        new VmwareMetrics.Metric('vm', 'memory_compres')
                            .getGraph(CHART_TYPE.line, false, 1, Color.vmware.metric.compression.compress),
                    ],
                    uuids: [this.itemId],
                    aggregated: false,
                } as FourGraphBox,
            ],
        });

        tabs.push(memoryTab);

        const diskTab: Tab = {
            title: 'Disk',
            subTabs: [],
            content: [],
        };

        diskTab.subTabs.push({
            title: 'Disk',
            tabId: 'disk',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('vm', 'disk_read')
                            .getGraph(CHART_TYPE.line, false, 1, Color.metric.data.throughput.read),
                        new VmwareMetrics.Metric('vm', 'disk_write')
                            .getGraph(CHART_TYPE.line, false, -1, Color.metric.data.throughput.write),
                    ],
                    uuids: [this.itemId],
                    aggregated: false,
                } as FourGraphBox,
            ],
        });

        let datastores = await this.objectItemsRepository.find({
            where: {
                hw_type: this.hwType,
                subsystem: 'datastore_vm',
                parents: {
                    parent: this.itemId,
                },
            },
            relations: {
                parents: true,
            },
            withDeleted: true,
        });
        // console.log("990 datastores",datastores)
        diskTab.subTabs.push({
            title: 'IO',
            tabId: 'datastore-io',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('datastore_vm', 'iops_read')
                            .getAggrGraph(CHART_TYPE.line, false, -1),
                        new VmwareMetrics.Metric('datastore_vm', 'iops_write')
                            .getAggrGraph(CHART_TYPE.line, false, 0),
                    ],
                    uuids: datastores.map(ds => ds.item_id),
                    aggregated: true,
                } as FourGraphBox,
            ],
        });

        tabs.push(diskTab);

        tabs.push({
            title: 'LAN',
            tabId: 'lan',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('vm', 'network_received')
                            .getGraph(CHART_TYPE.line, false, -1, Color.metric.network.throughput.read),
                        new VmwareMetrics.Metric('vm', 'network_transmitted')
                            .getGraph(CHART_TYPE.line, false, 1, Color.metric.network.throughput.write),
                    ],
                    uuids: [this.itemId],
                    aggregated: false,
                } as FourGraphBox,
            ],
        });
        cpuTab.subTabs.push({
            title: 'CPU Ready',
            tabId: 'cpu-ready',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('vm', 'cpu_ready')
                            .getGraph(CHART_TYPE.line, false, 0, Color.metric.primary),
                    ],
                    uuids: [this.itemId],
                    aggregated: false,
                } as FourGraphBox,
            ],
        });

        cpuTab.subTabs.push({
            title: 'CPU Co-Stop',
            tabId: 'cpu-co-stop',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('vm', 'cpu_costop_sec')
                            .getGraph(CHART_TYPE.line, false, 0, Color.metric.primary),
                    ],
                    uuids: [this.itemId],
                    aggregated: false,
                } as FourGraphBox,
            ],
            help: cpu_co_stop_help,
        });

        cpuTab.subTabs.push({
            title: 'CPU Co-Stop %',
            tabId: 'cpu-co-stop-percent',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('vm', 'cpu_costop_percent')
                            .getGraph(CHART_TYPE.line, false, 0, Color.metric.primary),
                    ],
                    uuids: [this.itemId],
                    aggregated: false,
                } as FourGraphBox,
            ],
            help: cpu_co_stop_help,
        });

        let vm_cpu = await this.objectItemsRepository.find({
            where: {
                hw_type: this.hwType,
                subsystem: 'esxi_vm',
                parents: {
                    parent: this.itemId,
                },
            },
            relations: {
                parents: true,
            },
            withDeleted: true,
        });
        tabs.push({
            title: 'vMotion',
            tabId: 'vmotion',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('esxi_vm', 'cpu_usage_proc')
                            .getAggrGraph(CHART_TYPE.line, false, 0),
                    ],
                    uuids: vm_cpu.map(vm => vm.item_id),
                    aggregated: true,
                    parent: {
                        label: 'ESXi',
                        subsystem: 'esxi',
                    },
                } as FourGraphBox,
            ],
        });

        const spaceTab: Tab = {
            title: 'Space',
            subTabs: [],
            content: [],
        };

        spaceTab.subTabs.push({
            title: 'Space Provisioned',
            tabId: 'space-provisioned',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('datastore_vm', 'provisioned_space')
                            .getAggrGraph(CHART_TYPE.area, true, 1, METRIC_AGGREGATE.items),
                    ],
                    uuids: datastores.map(ds => ds.item_id),
                    aggregated: true,
                    parent: {
                        label: 'Datastore',
                        subsystem: 'datastore',
                    },
                    label: 'VM',
                } as FourGraphBox,
            ],
        });

        spaceTab.subTabs.push({
            title: 'Space Used',
            tabId: 'space-used',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('datastore_vm', 'used_space')
                            .getAggrGraph(CHART_TYPE.area, true, 1, METRIC_AGGREGATE.items),
                    ],
                    uuids: datastores.map(ds => ds.item_id),
                    aggregated: true,
                    parent: {
                        label: 'Datastore',
                        subsystem: 'datastore',
                    },
                    label: 'VM',
                } as FourGraphBox,
            ],
        });

        tabs.push(spaceTab);

        let content: Array<HtmlTextBox | TopologyRequestBox> = [];
        const isFree = !(await License.checkTechnology('vmware'));
        if (isFree) {
            content.push(
                Topology.getTopologyLicenseBox('VMware'),
            );
        } else {
            content.push({
                type: BOX_TYPE.TopologyRequestBox,
                topologies: [
                    {
                        label: 'Topology',
                        type: 'vmware-vm-topology',
                        hw_type: 'vmware',
                        item_id: this.itemId,
                    },
                    {
                        label: 'RDM - Storage',
                        type: 'vmware-rdm-topology',
                        hw_type: 'vmware',
                        item_id: this.itemId,
                    },
                ],
            } as TopologyRequestBox);
        }

        tabs.push({
            title: 'Topology',
            content: content,
        });

        tabs.push(
            await ConfigurationDetection.genConfigurationDetectionTab(item.item_id),
        );

        const snapshotTab: Tab = {
            title: 'Snapshots',
            subTabs: [],
            content: [],
        };

        const snapshots = await this.itemPropertiesRepository.findBy({
            property_name: 'snapshot_list',
            item_id: this.itemId,
        });
        snapshotTab.subTabs.push({
            title: 'Snapshots',
            content: [
                await createSnapshotTable(snapshots, false),
            ],
        });

        snapshotTab.subTabs.push({
            title: 'Snapshots Size',
            tabId: 'snapshots-size',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('vm', 'total_snapshots_size')
                            .getGraph(CHART_TYPE.line, false, 0, Color.metric.primary),
                    ],
                    uuids: [this.itemId],
                    aggregated: false,
                } as FourGraphBox,
            ],
        });

        tabs.push(snapshotTab);

        this.page = new Page(title, tabs);
        return this.page;
    }

}

export class VmwareDatastorePage extends VmwareSingleItemPage {
    subsystem: string = 'datastore';

    //otherParents: boolean = true;

    async getPage() {
        let item = await this.objectItemsRepository.findOneBy({
            hw_type: this.hwType,
            subsystem: this.subsystem,
            item_id: this.itemId,
        });
        let title = 'Datastore ' + (item !== null ? item.label : this.itemId);

        let tabs: Tab[] = [];
        tabs.push({
            title: 'Data',
            tabId: 'data',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('datastore', 'read')
                            .getGraph(CHART_TYPE.line, false, 1, Color.metric.data.throughput.read),
                        new VmwareMetrics.Metric('datastore', 'write')
                            .getGraph(CHART_TYPE.line, false, -1, Color.metric.data.throughput.write),
                    ],
                    uuids: [this.itemId],
                    aggregated: false,
                } as FourGraphBox,
            ],
        });
        tabs.push({
            title: 'IO',
            tabId: 'io',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('datastore', 'read_avg')
                            .getGraph(CHART_TYPE.line, false, 1, Color.metric.iops.read),
                        new VmwareMetrics.Metric('datastore', 'write_avg')
                            .getGraph(CHART_TYPE.line, false, -1, Color.metric.iops.write),
                    ],
                    uuids: [this.itemId],
                    aggregated: false,
                } as FourGraphBox,
            ],
        });
        let datastores = await this.objectItemsRepository.find({
            where: {
                hw_type: this.hwType,
                subsystem: 'datastore_vm',
                parents: {
                    parent: this.itemId,
                },
            },
            relations: {
                parents: true,
            },
        });

        tabs.push({
            title: 'IO/VM',
            tabId: 'io-vm',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('datastore_vm', 'iops_read')
                            .getAggrGraph(CHART_TYPE.area, true, -1, METRIC_AGGREGATE.items),
                        new VmwareMetrics.Metric('datastore_vm', 'iops_write')
                            .getAggrGraph(CHART_TYPE.area, true, 0, METRIC_AGGREGATE.items),
                    ],
                    uuids: datastores.map(ds => ds.item_id),
                    aggregated: true,
                    parent: {
                        label: 'Datastore',
                        subsystem: 'datastore',
                    },
                    label: 'VM',
                } as FourGraphBox,
            ],
        });

        tabs.push({
            title: 'Latency',
            tabId: 'latency',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('datastore', 'read_latency')
                            .getGraph(CHART_TYPE.line, false, 1, Color.metric.data.latency.read),
                        new VmwareMetrics.Metric('datastore', 'write_latency')
                            .getGraph(CHART_TYPE.line, false, -1, Color.metric.data.latency.write),
                    ],
                    uuids: [this.itemId],
                    aggregated: false,
                } as FourGraphBox,
            ],
        });

        tabs.push({
            title: 'Capacity',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('datastore', 'disk_capacity')
                            .getGraph(CHART_TYPE.area, false, 0, Color.vmware.metric.datastore.capacity),
                        new VmwareMetrics.Metric('datastore', 'disk_used')
                            .getGraph(CHART_TYPE.area, false, 1, Color.vmware.metric.datastore.used),
                        new VmwareMetrics.Metric('datastore', 'disk_provisioned')
                            .getGraph(CHART_TYPE.line, false, 2, Color.vmware.metric.datastore.provisioned),
                    ],
                    uuids: [this.itemId],
                    aggregated: false,
                } as FourGraphBox,
            ],
        });

        tabs.push({
            title: 'Capacity Used %',
            tabId: 'capacity-used-percent',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('datastore', 'disk_percent_used')
                            .getAggrGraph(CHART_TYPE.line, false, 0, METRIC_AGGREGATE.items),
                    ],
                    uuids: [this.itemId],
                    aggregated: false,
                } as FourGraphBox,
                await Prediction.generatePredictionBox({
                    item_id: this.itemId,
                    metric: new VmwareMetrics.Metric('datastore', 'disk_percent_used')
                        .getGraph(CHART_TYPE.line, false, 0, Color.vmware.metric.datastore.used),
                    other_metrics: [],
                    frequency: '1d',
                    command: 'predict_capacity',
                    interval: 'year',
                    max: 100,
                }),
            ],
        });

        tabs.push({
            title: 'VM Capacity Provisioned',
            tabId: 'space-vm-provisioned',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('datastore_vm', 'provisioned_space')
                            .getAggrGraph(CHART_TYPE.area, true, 1, METRIC_AGGREGATE.items),
                    ],
                    uuids: datastores.map(ds => ds.item_id),
                    aggregated: true,
                    parent: {
                        label: 'Datastore',
                        subsystem: 'datastore',
                    },
                    label: 'VM',
                } as FourGraphBox,
            ],
        });

        tabs.push({
            title: 'VM Capacity Used',
            tabId: 'space-vm-used',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('datastore_vm', 'used_space')
                            .getAggrGraph(CHART_TYPE.area, true, 1, METRIC_AGGREGATE.items),
                    ],
                    uuids: datastores.map(ds => ds.item_id),
                    aggregated: true,
                    parent: {
                        label: 'Datastore',
                        subsystem: 'datastore',
                    },
                    label: 'VM',
                } as FourGraphBox,
            ],
        });

        let vms = await this.objectItemsRepository.find({
            where: {
                hw_type: this.hwType,
                subsystem: 'vm',
                parents: {
                    parent: this.itemId,
                },
            },
            relations: {
                parents: true,
            },
        });

        const configurationTable = new ConfigurationTable(vms.map(vm => vm.item_id), ['powerState', 'Provisioned_Space_GB', 'Used_Space_GB']);
        configurationTable.setItemLabel('VM name');
        configurationTable.setAcl(this.request);

        const itemProperties = await this.itemPropertiesRepository.findOne({
            where: {
                item_id: this.itemId,
                property_name: 'mounted',
            },
        });
        // console.log("moje",itemProperties)
        // esxi header
        let esxisTable = new Table()
            .addHeader({ value: 'Mounted ESXi name' })
            .addHeader({ value: 'Accessible' })
            .addHeader({ value: 'Access mode' });

        if (itemProperties) {
            let mountedHosts: { [item_id: string]: { access_mode: string; accessible: string; label: string; }; } = JSON.parse(itemProperties.property_value);
            for (const itemId in mountedHosts) {
                const host = mountedHosts[itemId];
                esxisTable.addRow([
                    { order: 0, value: host.label },
                    { order: 1, value: host.accessible },
                    { order: 2, value: host.access_mode },
                ]);
            }
        }

        tabs.push({
            title: 'VM List',
            content: [
                esxisTable.generateBox(),
                await configurationTable.generate(),
            ],
        });

        let content: Array<HtmlTextBox | TopologyRequestBox> = [];
        const isFree = !(await License.checkTechnology('vmware'));
        if (isFree) {
            content.push(
                Topology.getTopologyLicenseBox('VMware'),
            );
        } else {
            content.push({
                type: BOX_TYPE.TopologyRequestBox,
                topologies: [
                    {
                        label: 'Topology',
                        type: 'vmware-vm-topology',
                        hw_type: 'vmware',
                        item_id: this.itemId,
                    },
                ],
            } as TopologyRequestBox);
        }

        tabs.push({
            title: 'Topology',
            content: content,
        });

        this.page = new Page(title, tabs);
        return this.page;
    }


}

export class VmwareEsxiPage extends VmwareSingleItemPage {
    subsystem: string = 'esxi';
    withItemId: boolean = true;
}

export class VmwareEsxisummaryPage extends VmwareEsxiPage {

    async getPage() {
        let item = await this.objectItemsRepository.findOneBy({
            hw_type: this.hwType,
            subsystem: this.subsystem,
            item_id: this.itemId,
        });
        let title = 'ESXi ' + (item !== null ? item.label : this.itemId);

        let tabs: Tab[] = [];
        const summary = await (new Summary(this.itemId, this.request)).gen();
        if (summary) {
            tabs.push(summary);
        }

        this.page = new Page(title, tabs);
        return this.page;
    }
}

export class VmwareEsxitopologyPage extends VmwareEsxiPage {

    async getPage() {
        let item = await this.objectItemsRepository.findOneBy({
            hw_type: this.hwType,
            subsystem: this.subsystem,
            item_id: this.itemId,
        });

        let tabs: Tab[] = [];

        let content: Array<HtmlTextBox | TopologyRequestBox> = [];
        const isFree = !(await License.checkTechnology('vmware'));
        if (isFree) {
            content.push(
                Topology.getTopologyLicenseBox('VMware'),
            );
        } else {
            content.push({
                type: BOX_TYPE.TopologyRequestBox,
                topologies: [
                    {
                        label: 'Topology',
                        type: 'vmware-esxi-topology',
                        hw_type: 'vmware',
                        item_id: this.itemId,
                    },
                ],
            } as TopologyRequestBox);
        }

        const fcs = await this.objectItemsRepository.find({
            where: {
                subsystem: 'fibrechannel',
                hw_type: 'vmware',
                parents: { parent: this.itemId },
            }, relations: {
                parents: true,
            },
        });

        const fcTable = new ConfigurationTable(fcs.map(fibrechannel => fibrechannel.item_id), undefined, ['vcenter', 'cluster', 'esxi']);
        fcTable.setItemLabel('FibreChannel');
        fcTable.setAcl(this.request);
        fcTable.sortByColumn(0, 'desc', true);

        tabs.push({
            title: 'Topology',
            content: content,
        }, {
            title: 'Table',
            content: [
                await fcTable.generate(),
            ],
        });

        this.page = new Page(`ESXi ${item.label} Topology`, tabs);
        return this.page;
    }
}

export class VmwareEsxicpuPage extends VmwareEsxiPage {

    async getPage() {
        let item = await this.objectItemsRepository.findOneBy({
            hw_type: this.hwType,
            subsystem: this.subsystem,
            item_id: this.itemId,
        });
        let title = 'ESXi ' + (item !== null ? item.label : this.itemId);

        const metricsWrapper = await (new MetricsWrapper(['cpu_alloc', 'cpu_total_cores'], [this.itemId])).getLastDailyValuesFromTable();
        const maxCpuHz = metricsWrapper[this.itemId]?.['cpu_alloc'];
        const maxCpuCore = metricsWrapper[this.itemId]?.['cpu_total_cores'];

        let tabs: Tab[] = [];
        tabs.push({
            title: 'CPU',
            tabId: 'cpu',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('esxi', 'cpu_total_cores')
                            .getGraph(CHART_TYPE.line, false, 0, Color.metric.cpu.available),
                        new VmwareMetrics.Metric('esxi', 'cpu_utilization_cores')
                            .getGraph(CHART_TYPE.line, false, 1, Color.metric.cpu.used),
                    ],
                    uuids: [this.itemId],
                    aggregated: false,
                    label: 'Cluster',
                } as FourGraphBox,
                await Prediction.generatePredictionBox({
                    item_id: this.itemId,
                    metric: new VmwareMetrics.Metric('esxi', 'cpu_utilization_cores').getGraph(CHART_TYPE.line, false, 0, Color.palette.redDark),
                    other_metrics: [],
                    frequency: '6h',
                    command: 'predict_cpu',
                    interval: 'year',
                    max: maxCpuCore,
                }),
                await Prediction.generatePredictionBox({
                    item_id: this.itemId,
                    metric: new VmwareMetrics.Metric('esxi', 'cpu_utilization_cores').getGraph(CHART_TYPE.line, false, 0, Color.palette.redDark),
                    other_metrics: [],
                    frequency: '5m',
                    command: 'predict_cpu',
                    interval: 'month',
                    max: maxCpuCore,
                }),
            ],
        });

        tabs.push({
            title: 'CPU Hz',
            tabId: 'cpu-hz',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('esxi', 'cpu_alloc')
                            .getGraph(CHART_TYPE.line, false, 0, Color.vmware.metric.cpu.allocated),
                        new VmwareMetrics.Metric('esxi', 'cpu_usage')
                            .getGraph(CHART_TYPE.line, false, 1, Color.vmware.metric.cpu.usage),
                        new VmwareMetrics.Metric('esxi', 'cpu_usage_max')
                            .getGraph(CHART_TYPE.line, false, 2, Color.vmware.metric.cpu.usageMax),
                    ],
                    uuids: [this.itemId],
                    aggregated: false,
                } as FourGraphBox,
                await Prediction.generatePredictionBox({
                    item_id: this.itemId,
                    metric: new VmwareMetrics.Metric('esxi', 'cpu_usage').getGraph(CHART_TYPE.line, false, 0, Color.metric.cpu.used),
                    other_metrics: [],
                    frequency: '6h',
                    command: 'predict_cpu',
                    interval: 'year',
                    max: maxCpuHz,
                }),
                await Prediction.generatePredictionBox({
                    item_id: this.itemId,
                    metric: new VmwareMetrics.Metric('esxi', 'cpu_usage').getGraph(CHART_TYPE.line, false, 0, Color.metric.cpu.used),
                    other_metrics: [],
                    frequency: '5m',
                    command: 'predict_cpu',
                    interval: 'month',
                    max: maxCpuHz,
                }),
            ],
            help: cpu_peak_help,
        });

        let vms = await this.objectItemsRepository.find({
            where: {
                hw_type: this.hwType,
                subsystem: 'vm',
                parents: {
                    parent: this.itemId,
                },
            },
            relations: {
                parents: true,
            },
        });

        tabs.push({
            title: 'VM aggregated',
            tabId: 'vm-aggregated',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('vm', 'cpu_usage')
                            .getAggrGraph(CHART_TYPE.area, true, 0),
                    ],
                    uuids: vms.map(item => item.item_id),
                    aggregated: true,
                } as FourGraphBox,
            ],
        });

        tabs.push({
            title: 'Power',
            tabId: 'power',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('esxi', 'power_usage')
                            .getGraph(CHART_TYPE.line, false, 1, Color.metric.primary),
                    ],
                    uuids: [this.itemId],
                    aggregated: false,
                } as FourGraphBox,
            ],
        });

        const configurationTable = new ConfigurationTable(
            vms.map(vm => vm.item_id),
            ['vCPU', 'Reserved_MHz', 'Limit_MHz', 'Shares', 'Shares_value', 'Provisioned_Space_GB', 'Used_Space_GB', 'ip_address', 'powerState', 'toolsStatus', 'OS', 'mac_address'],
        );
        configurationTable.setAcl(this.request);
        configurationTable.setItemLabel('VM');

        tabs.push({
            title: 'Configuration',
            content: [await configurationTable.generate()],
        });

        this.page = new Page(title, tabs);
        return this.page;
    }
}

export class VmwareEsximemoryPage extends VmwareEsxiPage {

    async getPage() {
        let item = await this.objectItemsRepository.findOneBy({
            hw_type: this.hwType,
            subsystem: this.subsystem,
            item_id: this.itemId,
        });
        let title = 'ESXi ' + (item !== null ? item.label : this.itemId);

        let tabs: Tab[] = [];
        tabs.push({
            title: 'Allocation',
            tabId: 'memory-allocation',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('esxi', 'memory_host_size')
                            .getGraph(CHART_TYPE.line, false, 0, Color.vmware.metric.memory.total),
                        new VmwareMetrics.Metric('esxi', 'memory_granted')
                            .getGraph(CHART_TYPE.line, false, 1, Color.vmware.metric.memory.granted),
                        new VmwareMetrics.Metric('esxi', 'memory_active')
                            .getGraph(CHART_TYPE.line, false, 2, Color.vmware.metric.memory.active),
                        new VmwareMetrics.Metric('esxi', 'memory_baloon')
                            .getGraph(CHART_TYPE.line, false, 3, Color.vmware.metric.memory.baloon),
                    ],
                    uuids: [this.itemId],
                    aggregated: false,
                } as FourGraphBox,
            ],
        });

        let vms = await this.objectItemsRepository.find({
            where: {
                hw_type: this.hwType,
                subsystem: 'vm',
                parents: {
                    parent: this.itemId,
                },
            },
            relations: {
                parents: true,
            },
        });

        tabs.push({
            title: 'Aggregated',
            tabId: 'memory-vm-aggregated',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('vm', 'memory_granted')
                            .getAggrGraph(CHART_TYPE.area, true, 0),
                    ],
                    uuids: vms.map(item => item.item_id),
                    aggregated: true,
                } as FourGraphBox,
            ],
        });

        this.page = new Page(title, tabs);
        return this.page;
    }
}

export class VmwareEsxidiskPage extends VmwareEsxiPage {

    async getPage() {
        let item = await this.objectItemsRepository.findOneBy({
            hw_type: this.hwType,
            subsystem: this.subsystem,
            item_id: this.itemId,
        });
        let title = 'ESXi ' + (item !== null ? item.label : this.itemId);

        let tabs: Tab[] = [];
        tabs.push({
            title: 'Vmdiskrw',
            tabId: 'vmdiskrw',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('esxi', 'disk_read')
                            .getGraph(CHART_TYPE.line, false, 1, Color.metric.data.throughput.read),
                        new VmwareMetrics.Metric('esxi', 'disk_write')
                            .getGraph(CHART_TYPE.line, false, -1, Color.metric.data.throughput.write),
                    ],
                    uuids: [this.itemId],
                    aggregated: false,
                } as FourGraphBox,
            ],
        });

        let vms = await this.objectItemsRepository.find({
            where: {
                hw_type: this.hwType,
                subsystem: 'vm',
                parents: {
                    parent: this.itemId,
                },
            },
            relations: {
                parents: true,
            },
        });

        const configurationTable = new ConfigurationTable(vms.map(vm => vm.item_id), ['Provisioned_Space_GB', 'Used_Space_GB']);
        configurationTable.setItemLabel('VM');
        configurationTable.setAcl(this.request);

        tabs.push({
            title: 'Space',
            content: [await configurationTable.generate()],
        });

        this.page = new Page(title, tabs);
        return this.page;
    }
}

export class VmwareEsxilanPage extends VmwareEsxiPage {

    async getPage() {
        let item = await this.objectItemsRepository.findOneBy({
            hw_type: this.hwType,
            subsystem: this.subsystem,
            item_id: this.itemId,
        });
        let title = 'ESXi ' + (item !== null ? item.label : this.itemId);

        let tabs: Tab[] = [];
        tabs.push({
            title: 'LAN',
            tabId: 'lan',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('vm', 'network_received')
                            .getGraph(CHART_TYPE.line, false, -1, Color.metric.network.throughput.read),
                        new VmwareMetrics.Metric('vm', 'network_transmitted')
                            .getGraph(CHART_TYPE.line, false, 1, Color.metric.network.throughput.write),
                    ],
                    uuids: [this.itemId],
                    aggregated: false,
                } as FourGraphBox,
            ],
        });

        this.page = new Page(title, tabs);
        return this.page;
    }
}

export class VmwareEsxiviewPage extends VmwareEsxiPage {

    async getPage() {
        let item = await this.objectItemsRepository.findOneBy({
            hw_type: this.hwType,
            subsystem: this.subsystem,
            item_id: this.itemId,
        });
        let title = 'ESXi ' + (item !== null ? item.label : this.itemId);

        let tabs: Tab[] = [];

        const intervals = [
            {
                label: 'Daily',
                interval: GRAPH_INTERVAL.day,
            }, {
                label: 'Weekly',
                interval: GRAPH_INTERVAL.week,
            }, {
                label: 'Monthly',
                interval: GRAPH_INTERVAL.month,
            }, {
                label: 'Yearly',
                interval: GRAPH_INTERVAL.year,
            },
        ];

        const vms = await this.objectItemsRepository.find({
            where: {
                hw_type: HwTypeKey.VMWARE,
                subsystem: 'vm',
                parents: {
                    parent: item.item_id,
                },
            },
            relations: {
                parents: true,
            },
        });
        const vmIds = vms.map(item => item.item_id);

        for (const interval of intervals) {

            let vmsGraphs: GraphBaseInterval[] = [];
            for (const vm of vms) {
                vmsGraphs.push({
                    interval: interval.interval,
                    metrics: [
                        new VmwareMetrics.Metric('vm', 'cpu_alloc')
                            .getGraph(CHART_TYPE.line, false, 0, Color.vmware.metric.cpu.allocated),
                        new VmwareMetrics.Metric('vm', 'cpu_usage')
                            .getGraph(CHART_TYPE.line, false, 1, Color.vmware.metric.cpu.usage),
                    ],
                    uuids: [vm.item_id],
                    aggregated: false,
                    graphLabel: vm.label,
                } as GraphBaseInterval);
            }

            tabs.push({
                title: interval.label,
                content: [
                    {
                        type: BOX_TYPE.MultiGraphBox,
                        sync: true,
                        graphs: [
                            {
                                interval: interval.interval,
                                metrics: [
                                    new VmwareMetrics.Metric('esxi', 'cpu_alloc')
                                        .getGraph(CHART_TYPE.line, false, 0, Color.vmware.metric.cpu.allocated),
                                    new VmwareMetrics.Metric('esxi', 'cpu_usage')
                                        .getGraph(CHART_TYPE.line, false, 1, Color.vmware.metric.cpu.usage),
                                ],
                                uuids: [item.item_id],
                                aggregated: false,
                            } as GraphBaseInterval,
                            {
                                interval: interval.interval,
                                metrics: [
                                    new VmwareMetrics.Metric('esxi', 'memory_host_size')
                                        .getGraph(CHART_TYPE.line, false, 0, Color.vmware.metric.memory.total),
                                    new VmwareMetrics.Metric('esxi', 'memory_granted')
                                        .getGraph(CHART_TYPE.line, false, 1, Color.vmware.metric.memory.granted),
                                    new VmwareMetrics.Metric('esxi', 'memory_active')
                                        .getGraph(CHART_TYPE.line, false, 2, Color.vmware.metric.memory.active),
                                    new VmwareMetrics.Metric('esxi', 'memory_baloon')
                                        .getGraph(CHART_TYPE.line, false, 3, Color.vmware.metric.memory.baloon),
                                ],
                                uuids: [item.item_id],
                                aggregated: false,
                            } as GraphBaseInterval,
                            {
                                interval: interval.interval,
                                metrics: [
                                    new VmwareMetrics.Metric('vm', 'cpu_usage')
                                        .getAggrGraph(CHART_TYPE.area, true, 0),
                                ],
                                uuids: vmIds,
                                aggregated: true,
                            } as GraphBaseInterval,
                            {
                                interval: interval.interval,
                                metrics: [
                                    new VmwareMetrics.Metric('vm', 'memory_granted')
                                        .getGraph(CHART_TYPE.area, true, 0),
                                ],
                                uuids: vmIds,
                                aggregated: true,
                            } as GraphBaseInterval,
                        ].concat(vmsGraphs),
                    } as MultiGraphBox<GraphBaseInterval>,
                ],
            });
        }

        this.page = new Page(title, tabs);
        return this.page;
    }
}

export class VmwareResourcepoolPage extends VmwareSingleItemPage {
    subsystem: string = 'respool';
    withItemId: boolean = true;

    async getPage() {
        let item = await this.objectItemsRepository.findOneBy({
            hw_type: this.hwType,
            subsystem: this.subsystem,
            item_id: this.itemId,
        });
        let title = 'Resource Pool ' + (item !== null ? item.label : this.itemId);

        let tabs: Tab[] = [];
        tabs.push({
            title: 'CPU',
            tabId: 'cpu',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('respool', 'cpu_reservation')
                            .getGraph(CHART_TYPE.area, false, 0, Color.vmware.metric.cpu.reservation),
                        new VmwareMetrics.Metric('respool', 'cpu_usage')
                            .getGraph(CHART_TYPE.line, false, 1, Color.vmware.metric.cpu.usage),
                        new VmwareMetrics.Metric('respool', 'cpu_limit')
                            .getGraph(CHART_TYPE.line, false, 2, Color.vmware.metric.cpu.total),
                    ],
                    uuids: [this.itemId],
                    aggregated: false,
                } as FourGraphBox,
            ],
        });

        let vms = await this.objectItemsRepository.find({
            where: {
                hw_type: this.hwType,
                subsystem: 'vm',
                parents: {
                    parent: this.itemId,
                },
            },
            relations: {
                parents: true,
            },
        });

        tabs.push({
            title: 'CPU VM',
            tabId: 'cpu-vm',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('vm', 'cpu_usage')
                            .getAggrGraph(CHART_TYPE.area, true, 0),
                    ],
                    uuids: vms.map(item => item.item_id),
                    aggregated: true,
                } as FourGraphBox,
            ],
        });

        tabs.push({
            title: 'Memory',
            tabId: 'memory',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('respool', 'memory_reservation')
                            .getGraph(CHART_TYPE.line, false, 0, Color.vmware.metric.memory.reservation),
                        new VmwareMetrics.Metric('respool', 'memory_granted')
                            .getGraph(CHART_TYPE.line, false, 1, Color.vmware.metric.memory.granted),
                        new VmwareMetrics.Metric('respool', 'memory_consumed')
                            .getGraph(CHART_TYPE.line, false, 2, Color.vmware.metric.memory.consumed),
                        new VmwareMetrics.Metric('respool', 'memory_active')
                            .getGraph(CHART_TYPE.line, false, 3, Color.vmware.metric.memory.active),
                        new VmwareMetrics.Metric('respool', 'memory_baloon')
                            .getGraph(CHART_TYPE.line, false, 4, Color.vmware.metric.memory.baloon),
                        new VmwareMetrics.Metric('respool', 'memory_swap')
                            .getGraph(CHART_TYPE.line, false, 5, Color.vmware.metric.memory.swap),
                        new VmwareMetrics.Metric('respool', 'memory_limit')
                            .getGraph(CHART_TYPE.line, false, 6, Color.vmware.metric.memory.total),
                    ],
                    uuids: [this.itemId],
                    aggregated: false,
                } as FourGraphBox,
            ],
        });

        this.page = new Page(title, tabs);
        return this.page;
    }

}

export class VmwareVcentertotalsPage extends VmwareSingleItemPage {
    subsystem: string = 'vcenter';
    withItemId: boolean = true;

    async getPage() {
        let item = await this.objectItemsRepository.findOneBy({
            hw_type: this.hwType,
            subsystem: this.subsystem,
            item_id: this.itemId,
        });
        let title = 'vCenter ' + (item !== null ? item.label : this.itemId);

        let tabs: Tab[] = [];
        let esxis = await this.objectItemsRepository.find({
            where: {
                hw_type: this.hwType,
                subsystem: 'esxi',
                parents: {
                    parent: this.itemId,
                },
            },
            relations: {
                parents: true,
            },
        });

        tabs.push({
            title: 'Server',
            tabId: 'server-cpu',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('esxi', 'cpu_usage')
                            .getAggrGraph(CHART_TYPE.area, true, 0, METRIC_AGGREGATE.items),
                    ],
                    uuids: esxis.map(esxi => esxi.item_id),
                    aggregated: true,
                    label: 'ESXi',
                    parent: {
                        label: 'Cluster',
                        subsystem: 'cluster',
                    },
                } as FourGraphBox,
            ],
        });

        tabs.push({
            title: 'Server %',
            tabId: 'server-cpu-percent',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('esxi', 'cpu_utilization_percent')
                            .getAggrGraph(CHART_TYPE.line, false, 0, METRIC_AGGREGATE.items),
                    ],
                    uuids: esxis.map(esxi => esxi.item_id),
                    aggregated: true,
                    label: 'ESXi',
                    parent: {
                        label: 'Cluster',
                        subsystem: 'cluster',
                    },
                } as FourGraphBox,
            ],
        });

        tabs.push({
            title: 'Server Cores',
            tabId: 'server-cpu-cores',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('esxi', 'cpu_utilization_cores')
                            .getAggrGraph(CHART_TYPE.area, true, 0, METRIC_AGGREGATE.items),
                    ],
                    uuids: esxis.map(esxi => esxi.item_id),
                    aggregated: true,
                    label: 'ESXi',
                    parent: {
                        label: 'Cluster',
                        subsystem: 'cluster',
                    },
                } as FourGraphBox,
            ],
        });

        let vms = await this.objectItemsRepository.find({
            where: {
                hw_type: this.hwType,
                subsystem: 'vm',
                parents: {
                    parent: this.itemId,
                },
            },
            relations: {
                parents: true,
            },
        });

        tabs.push({
            title: 'CPU VM',
            tabId: 'vm-cpu',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('vm', 'cpu_usage')
                            .getAggrGraph(CHART_TYPE.area, true, 0, METRIC_AGGREGATE.items),
                    ],
                    uuids: vms.map(vm => vm.item_id),
                    aggregated: true,
                    label: 'VM',
                    parent: {
                        label: 'Cluster',
                        subsystem: 'cluster',
                    },
                } as FourGraphBox,
            ],
        });

        tabs.push({
            title: 'CPU VM %',
            tabId: 'vm-cpu-percent',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('vm', 'cpu_utilization_percent')
                            .getAggrGraph(CHART_TYPE.line, false, 0, METRIC_AGGREGATE.items),
                    ],
                    uuids: vms.map(vm => vm.item_id),
                    aggregated: true,
                    label: 'VM',
                    parent: {
                        label: 'Cluster',
                        subsystem: 'cluster',
                    },
                } as FourGraphBox,
            ],
        });

        tabs.push({
            title: 'Memory VM Active',
            tabId: 'vm-memory-active',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('vm', 'memory_active')
                            .getAggrGraph(CHART_TYPE.area, true, 0),
                    ],
                    uuids: vms.map(vm => vm.item_id),
                    aggregated: true,
                    label: 'VM',
                    parent: {
                        label: 'Cluster',
                        subsystem: 'cluster',
                    },
                } as FourGraphBox,
            ], help: {
                url: 'https://xormon.com/VMware-VM-active-memory.php',
                text: 'Active Memory',
            },
        });

        tabs.push({
            title: 'Memory VM Granted',
            tabId: 'vm-memory-granted',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('vm', 'memory_granted')
                            .getAggrGraph(CHART_TYPE.area, true, 0),
                    ],
                    uuids: vms.map(vm => vm.item_id),
                    aggregated: true,
                    label: 'VM',
                    parent: {
                        label: 'Cluster',
                        subsystem: 'cluster',
                    },
                } as FourGraphBox,
            ],
        });

        let clusters = await this.objectItemsRepository.find({
            where: {
                hw_type: this.hwType,
                subsystem: 'cluster',
                parents: {
                    parent: this.itemId,
                },
            },
            relations: {
                parents: true,
            },
        });

        tabs.push({
            title: 'CPU Clusters',
            tabId: 'cluster-cpu',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('cluster', 'cpu_usage')
                            .getAggrGraph(CHART_TYPE.area, true, 0, METRIC_AGGREGATE.items),
                    ],
                    uuids: clusters.map(cluster => cluster.item_id),
                    aggregated: true,
                    label: 'Cluster',
                } as FourGraphBox,
            ],
        });

        tabs.push({
            title: 'CPU Clusters %',
            tabId: 'cluster-cpu-percent',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('cluster', 'cpu_usage_proc')
                            .getAggrGraph(CHART_TYPE.line, false, 0, METRIC_AGGREGATE.items),
                    ],
                    uuids: clusters.map(cluster => cluster.item_id),
                    aggregated: true,
                    label: 'Cluster',
                } as FourGraphBox,
            ],
        });

        tabs.push({
            title: 'CPU Ready',
            tabId: 'vm-cpu-ready',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('vm', 'cpu_ready')
                            .getAggrGraph(CHART_TYPE.line, false, 0, METRIC_AGGREGATE.items),
                    ],
                    uuids: vms.map(vm => vm.item_id),
                    aggregated: true,
                    label: 'VM',
                    parent: {
                        label: 'ESXi',
                        subsystem: 'esxi',
                    },
                } as FourGraphBox,
            ],
        });

        tabs.push({
            title: 'Power',
            tabId: 'esxi-power',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('esxi', 'power_usage')
                            .getAggrGraph(CHART_TYPE.area, true, 0, METRIC_AGGREGATE.items),
                    ],
                    uuids: esxis.map(esxi => esxi.item_id),
                    aggregated: true,
                    label: 'ESXi',
                } as FourGraphBox,
            ],
        });

        let cluster_vsans = await this.objectItemsRepository.find({
            where: {
                hw_type: this.hwType,
                subsystem: 'cluster',
                parents: {
                    parent: this.itemId,
                },
            },
            relations: {
                parents: true,
                properties: true,
            },
        });
        cluster_vsans = cluster_vsans.filter(cluster => cluster.properties && cluster.properties.length);

        if (cluster_vsans?.length) {
            // console.log("moje",cluster_vsans);


            //console.log("moje_cluster_vsans_po",cluster_vsans);

            const configurationTableClusters = new ConfigurationTable(cluster_vsans.map(cluster => cluster.item_id), ['vcente_name', 'Total_MD_Capacity', 'Total_MD_Capacity_Reserved', 'Total_MD_Capacity_Reserved_Proc', 'Total_MD_Capacity_Used', 'Total_MD_Capacity_Used_Proc', 'Total_SSD_Capacity', 'Total_SSD_Capacity_Reserved', 'Total_SSD_Capacity_Reserved_Proc', 'Total_SSD_Capacity_Used', 'Total_SSD_Capacity_Used_Proc']);
            configurationTableClusters.setItemLabel("vSAN Cluster");
            configurationTableClusters.setAcl(this.request);
            if (cluster_vsans.length === 1) {
            }

            const tabFactoryVsans = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.VMWARE, "cluster", cluster_vsans.map(cluster => cluster.item_id));

            //tohle předělej, viděl jsem, že máš definice ve virtualization.ts jiné než v entitě
            //je to jen základ, jak udělat stackované grafy, nastavit tu barvy atd, to mi napiš
            tabFactoryVsans.addSubtab("vSAN", 'vsan-io', 'IO', [
                { metric: "vsan_iops_read", default: MPDefault.READ_LINE_AGGR, aggregate: METRIC_AGGREGATE.items },
                { metric: "vsan_iops_write", default: MPDefault.WRITE_LINE_AGGR, aggregate: METRIC_AGGREGATE.items }
            ], undefined, undefined, true);
            tabFactoryVsans.addSubtab("vSAN", 'vsan-throughput', 'Data', [
                { metric: "vsan_throughput_read", default: MPDefault.READ_LINE_AGGR, aggregate: METRIC_AGGREGATE.items },
                { metric: "vsan_throughput_write", default: MPDefault.WRITE_LINE_AGGR, aggregate: METRIC_AGGREGATE.items }
            ], undefined, undefined, true);
            tabFactoryVsans.addSubtab("vSAN", 'vsan-latency', 'Latency', [
                { metric: "vsan_latency_avg_read", default: MPDefault.READ_LINE_AGGR, aggregate: METRIC_AGGREGATE.items },
                { metric: "vsan_latency_avg_write", default: MPDefault.WRITE_LINE_AGGR, aggregate: METRIC_AGGREGATE.items }
            ], undefined, undefined, true);
            tabFactoryVsans.addSubtab("vSAN", "vsan-congestion", "Congestion", [
				{ metric: "vsan_congestion", default: MPDefault.WRITE_LINE_AGGR, aggregate: METRIC_AGGREGATE.items }
			], undefined, undefined, true);
            tabFactoryVsans.addSubtab("vSAN", "vsan-oio", "Outstanding IO", [
				{ metric: "vsan_oio", default: MPDefault.WRITE_LINE_AGGR, aggregate: METRIC_AGGREGATE.items }
			], undefined, undefined, true);
            tabFactoryVsans.addSubtab("vSAN", "md-capacity", "MD capacity", [
                { metric: "md_capacity", default: MPDefault.WRITE_LINE_AGGR, aggregate: METRIC_AGGREGATE.items },
                { metric: "md_capacity_reserved", default: MPDefault.WRITE_LINE_AGGR, aggregate: METRIC_AGGREGATE.items },
                { metric: "md_capacity_used", default: MPDefault.WRITE_LINE_AGGR, aggregate: METRIC_AGGREGATE.items }
            ], undefined, undefined, true);
            tabFactoryVsans.addSubtab("vSAN", "md-capacity-percent", "MD Capacity %", [
                { metric: "md_capacity_used_proc", default: MPDefault.WRITE_LINE_AGGR, aggregate: METRIC_AGGREGATE.items },
                { metric: "md_capacity_reserved_proc", default: MPDefault.WRITE_LINE_AGGR, aggregate: METRIC_AGGREGATE.items }
            ], undefined, undefined, true);
            tabFactoryVsans.addSubtab("vSAN", "ssd-capacity", "SSD Capacity", [
                { metric: "ssd_capacity", default: MPDefault.WRITE_LINE_AGGR, aggregate: METRIC_AGGREGATE.items },
                { metric: "ssd_capacity_reserved", default: MPDefault.WRITE_LINE_AGGR, aggregate: METRIC_AGGREGATE.items },
                { metric: "ssd_capacity_used", default: MPDefault.WRITE_LINE_AGGR, aggregate: METRIC_AGGREGATE.items }
            ], undefined, undefined, true);
            tabFactoryVsans.addSubtab("vSAN", "ssd-capacity-percent", "SSD Capacity %", [
                { metric: "ssd_capacity_used_proc", default: MPDefault.WRITE_LINE_AGGR, aggregate: METRIC_AGGREGATE.items },
                { metric: "ssd_capacity_reserved_proc", default: MPDefault.WRITE_LINE_AGGR, aggregate: METRIC_AGGREGATE.items }
            ], undefined, undefined, true);
            const vsanTabs = tabFactoryVsans.getSubtabs();
            if (vsanTabs.length) {
                vsanTabs[0].subTabs.push({
                    title: 'Configuration',
                    content: [
                        await configurationTableClusters.generate(cluster_vsans.length === 1),
                    ],
                });

                tabs.push(vsanTabs[0]);
            }
        }

        // vCenter table
        let vcenter = await this.objectItemsRepository.findOne({
            where: {
                hw_type: 'vmware',
                subsystem: 'vcenter',
                item_id: this.itemId,
            },
        });
        // console.log(vcenter);
        const configurationTableVcenter = new ConfigurationTable([vcenter.item_id], ['host', 'vcenter_ghz', 'vcenter_overallCpuUsage_ghz', 'vcenter_memorySize_gb', 'vcenter_overallMemoryUsage_gb', 'fullName_top', 'vcenter_last_update', 'clusters', 'esxis', 'vcenter_vms_count']);
        configurationTableVcenter.setItemLabel('Alias');
        configurationTableVcenter.setAcl(this.request);

        //    // ESXi table
        //    let esxis = await this.objectItemsRepository.find({
        //      where: {
        //        hw_type: 'vmware',
        //        subsystem: 'esxi',
        //        parents: {
        //          parent: this.itemId
        //        }
        //      },
        //      relations: {
        //        parents: true
        //      }
        //    });
        // console.log(esxis);

        const configurationTableEsxis = new ConfigurationTable(esxis.map(esxi => esxi.item_id), ['vcente_name', 'cluste_name', 'host_ghz', 'overallCpuUsage_ghz', 'host_memorySize_gb', 'overallMemoryUsage_gb', 'hw_numCpuCores', 'hw_numCpuThreads', 'sw_fullName', 'esxi_uptime_days', 'hw_vendor', 'hw_model', 'hw_cpuModel', 'config_status', 'overall_status', 'serial']);
        configurationTableEsxis.setItemLabel('ESXi');
        configurationTableEsxis.setAcl(this.request);

        // following is OK but if there is no vsan cluster it writes "No items found"

        tabs.push({
            title: 'Configuration',
            content: [
                await configurationTableVcenter.generate(),
                await configurationTableEsxis.generate(),
            ],
        });


        tabs.push({
            title: 'vMotion TOP',
            content: [await getVmotionTop(this.request, this.itemId)],
        });

        let dstrvms = await this.objectItemsRepository.find({
            where: {
                hw_type: this.hwType,
                subsystem: 'datastore_vm',
                parents: {
                    parent: this.itemId,
                },
            },
            relations: {
                parents: true,
                properties: true,
            },
        });
        // console.log("moje",dstrvms);

        dstrvms = dstrvms.filter(datastore_vm => datastore_vm.properties && datastore_vm.properties.length);

        //console.log("moje_dstrvm_po",dstrvms);

        const configurationTable = new ConfigurationTable(dstrvms.map(datastore_vm => datastore_vm.item_id), ['provisioned', 'used'], ['vm', 'vcenter', 'cluster']);
        configurationTable.setItemLabel('Datastore name');
        configurationTable.setAcl(this.request);

        tabs.push({
            title: 'Datastore List',
            content: [
                await configurationTable.generate(),
            ],
        });

        const snapshots = await this.itemPropertiesRepository.find({
            where: {
                property_name: 'snapshot_list',
                item_id: In(vms.map(vm => vm.item_id)),
                property_value: Not('[]')
            }
        });

        tabs.push({
            title: 'Snapshots',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric(
                            'vm',
                            'total_snapshots_size'
                        ).getAggrGraph(CHART_TYPE.line, false, 0, METRIC_AGGREGATE.items)
                    ],
                    uuids: snapshots.map(snapshot => snapshot.item_id),
                    aggregated: true,
                    label: 'VM',
                    parent: {
                        label: 'Cluster',
                        subsystem: 'cluster',
                    },
                } as FourGraphBox
            ]
        });

        this.page = new Page(title, tabs);
        return this.page;
    }

}

export class VmwareClustertotalsPage extends VmwareSingleItemPage {
    subsystem: string = 'cluster';
    withItemId: boolean = true;

    async getPage() {
        let item = await this.objectItemsRepository.findOneBy({
            hw_type: this.hwType,
            subsystem: this.subsystem,
            item_id: this.itemId,
        });
        let title = 'Cluster ' + (item !== null ? item.label : this.itemId);

        const metricsWrapperP = await (new MetricsWrapper(['total_cluster_cores'], [this.itemId])).getLastDailyValuesFromTable();
        let maxValue = +metricsWrapperP[this.itemId]?.['total_cluster_cores'];

        let tabs: Tab[] = [];
        tabs.push({
            title: 'CPU',
            tabId: 'cpu',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('cluster', 'cpu_utilization_cores')
                            .getGraph(CHART_TYPE.line, false, 0, Color.vmware.metric.cpu.usage),
                        new VmwareMetrics.Metric('cluster', 'total_cluster_cores')
                            .getGraph(CHART_TYPE.line, false, 1, Color.vmware.metric.cpu.total),
                    ],
                    uuids: [this.itemId],
                    aggregated: false,
                    label: 'Cluster',
                } as FourGraphBox,
                await Prediction.generatePredictionBox({
                    item_id: this.itemId,
                    metric: new VmwareMetrics.Metric('cluster', 'cpu_utilization_cores'),
                    other_metrics: [],
                    frequency: '6h',
                    command: 'predict_cpu',
                    interval: 'year',
                    max: maxValue
                }),
                await Prediction.generatePredictionBox({
                    item_id: this.itemId,
                    metric: new VmwareMetrics.Metric('cluster', 'cpu_utilization_cores'),
                    other_metrics: [],
                    frequency: '5m',
                    command: 'predict_cpu',
                    interval: 'month',
                    max: maxValue
                }),
            ],
        });

        tabs.push({
            title: 'CPU %',
            tabId: 'cpu-percent',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('cluster', 'cpu_usage_proc')
                            .getGraph(CHART_TYPE.line, false, 0, Color.vmware.metric.cpu.usage),
                    ],
                    uuids: [this.itemId],
                    aggregated: false,
                    label: 'Cluster',
                } as FourGraphBox,
            ],
        });

        tabs.push({
            title: 'CPU Hz',
            tabId: 'cpu-hz',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('cluster', 'cpu_total')
                            .getGraph(CHART_TYPE.line, false, 0, Color.vmware.metric.cpu.total),
                        new VmwareMetrics.Metric('cluster', 'cpu_total_eff')
                            .getGraph(CHART_TYPE.line, false, 1, Color.vmware.metric.cpu.effective),
                        new VmwareMetrics.Metric('cluster', 'cpu_usage')
                            .getGraph(CHART_TYPE.line, false, 2, Color.vmware.metric.cpu.usage),
                    ],
                    uuids: [this.itemId],
                    aggregated: false,
                    label: 'Cluster',
                } as FourGraphBox,
            ],
        });

        let vms = await this.objectItemsRepository.find({
            where: {
                hw_type: this.hwType,
                subsystem: 'vm',
                parents: {
                    parent: this.itemId,
                },
            },
            relations: {
                parents: true,
            },
        });

        tabs.push({
            title: 'CPU VM',
            tabId: 'vm-cpu',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('vm', 'cpu_usage')
                            .getAggrGraph(CHART_TYPE.area, true, 0, METRIC_AGGREGATE.items),
                    ],
                    uuids: vms.map(vm => vm.item_id),
                    aggregated: true,
                    label: 'VM',
                    parent: {
                        label: 'ESXi',
                        subsystem: 'esxi',
                    },
                } as FourGraphBox,
            ],
        });

        tabs.push({
            title: 'CPU VM %',
            tabId: 'vm-cpu-percent',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('vm', 'cpu_utilization_percent')
                            .getAggrGraph(CHART_TYPE.line, false, 0, METRIC_AGGREGATE.items),
                    ],
                    uuids: vms.map(vm => vm.item_id),
                    aggregated: true,
                    label: 'VM',
                    parent: {
                        label: 'ESXi',
                        subsystem: 'esxi',
                    },
                } as FourGraphBox,
            ],
        });

        tabs.push({
            title: 'Memory VM Active',
            tabId: 'vm-memory-active',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('vm', 'memory_active')
                            .getAggrGraph(CHART_TYPE.area, true, 0),
                    ],
                    uuids: vms.map(vm => vm.item_id),
                    aggregated: true,
                    label: 'VM',
                    parent: {
                        label: 'Cluster',
                        subsystem: 'cluster',
                    },
                } as FourGraphBox,
            ], help: {
                url: 'https://xormon.com/VMware-VM-active-memory.php',
                text: 'Active Memory',
            },
        });

        tabs.push({
            title: 'Memory VM Granted',
            tabId: 'vm-memory-granted',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('vm', 'memory_granted')
                            .getAggrGraph(CHART_TYPE.area, true, 0),
                    ],
                    uuids: vms.map(vm => vm.item_id),
                    aggregated: true,
                    label: 'VM',
                    parent: {
                        label: 'Cluster',
                        subsystem: 'cluster',
                    },
                } as FourGraphBox,
            ],
        });

        tabs.push({
            title: 'Memory',
            tabId: 'cluster-memory',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('cluster', 'memory_total')
                            .getGraph(CHART_TYPE.line, false, 0, Color.vmware.metric.memory.total),
                        new VmwareMetrics.Metric('cluster', 'memory_granted')
                            .getGraph(CHART_TYPE.line, false, 1, Color.vmware.metric.memory.granted),
                        new VmwareMetrics.Metric('cluster', 'memory_consumed')
                            .getGraph(CHART_TYPE.line, false, 2, Color.vmware.metric.memory.consumed),
                        new VmwareMetrics.Metric('cluster', 'memory_active')
                            .getGraph(CHART_TYPE.line, false, 3, Color.vmware.metric.memory.active),
                        new VmwareMetrics.Metric('cluster', 'memory_baloon')
                            .getGraph(CHART_TYPE.line, false, 4, Color.vmware.metric.memory.baloon),
                        new VmwareMetrics.Metric('cluster', 'memory_swap')
                            .getGraph(CHART_TYPE.line, false, 5, Color.vmware.metric.memory.swap),
                    ],
                    uuids: [this.itemId],
                    aggregated: false,
                    label: 'Cluster',
                } as FourGraphBox,
            ],
        });

        let esxis = await this.objectItemsRepository.find({
            where: {
                hw_type: this.hwType,
                subsystem: 'esxi',
                parents: {
                    parent: this.itemId,
                },
            },
            relations: {
                parents: true,
            },
        });

        tabs.push({
            title: 'Server',
            tabId: 'server-cpu',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('esxi', 'cpu_usage')
                            .getAggrGraph(CHART_TYPE.area, true, 0, METRIC_AGGREGATE.items),
                    ],
                    uuids: esxis.map(esxi => esxi.item_id),
                    aggregated: true,
                    label: 'ESXi',
                } as FourGraphBox,
            ],
        });

        tabs.push({
            title: 'Server %',
            tabId: 'server-cpu-percent',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('esxi', 'cpu_utilization_percent')
                            .getAggrGraph(CHART_TYPE.line, false, 0, METRIC_AGGREGATE.items),
                    ],
                    uuids: esxis.map(esxi => esxi.item_id),
                    aggregated: true,
                    label: 'ESXi',
                } as FourGraphBox,
            ],
        });

        tabs.push({
            title: 'CPU Ready',
            tabId: 'vm-cpu-ready',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('vm', 'cpu_ready')
                            .getAggrGraph(CHART_TYPE.line, false, 0, METRIC_AGGREGATE.items),
                    ],
                    uuids: vms.map(vm => vm.item_id),
                    aggregated: true,
                    label: 'VM',
                    parent: {
                        label: 'ESXi',
                        subsystem: 'esxi',
                    },
                } as FourGraphBox,
            ],
        });

        tabs.push({
            title: 'LAN',
            tabId: 'esxi-lan',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('vm', 'network_received')
                            .getAggrGraph(CHART_TYPE.area, true, -1, METRIC_AGGREGATE.items),
                        new VmwareMetrics.Metric('vm', 'network_transmitted')
                            .getAggrGraph(CHART_TYPE.area, true, 1, METRIC_AGGREGATE.items),
                    ],
                    uuids: esxis.map(esxi => esxi.item_id),
                    aggregated: true,
                    label: 'ESXi',
                } as FourGraphBox,
            ],
        });

        tabs.push({
            title: 'Power',
            tabId: 'esxi-power',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('esxi', 'power_usage')
                            .getAggrGraph(CHART_TYPE.area, true, 0, METRIC_AGGREGATE.items),
                    ],
                    uuids: esxis.map(esxi => esxi.item_id),
                    aggregated: true,
                    label: 'ESXi',
                } as FourGraphBox,
            ],
        });

        const configurationTable = new ConfigurationTable(vms.map(vm => vm.item_id), ['Provisioned_Space_GB', 'Used_Space_GB']);
        configurationTable.setItemLabel('VM');
        configurationTable.setAcl(this.request);
        configurationTable.sortByColumn(2, 'desc');

        tabs.push({
            title: 'VM Space',
            content: [await configurationTable.generate()],
        });

        let rspool = await this.objectItemsRepository.find({
            where: {
                hw_type: this.hwType,
                subsystem: 'respool',
                parents: {
                    parent: this.itemId,
                },
            },
            relations: {
                parents: true,
            },
        });

        const configurationTableRsp = new ConfigurationTable(rspool.map(respool => respool.item_id), ['cpu_reservation', 'cpu_limit', 'cpu_alloc_type', 'cpu_shares', 'cpu_value', 'mem_reservation', 'mem_limit', 'mem_alloc_type', 'mem_shares', 'mem_value']);
        configurationTableRsp.setItemLabel('Resource Pool');
        configurationTableRsp.setAcl(this.request);

        tabs.push({
            title: 'Configuration',
            content: [await configurationTableRsp.generate()],
        });

        this.page = new Page(title, tabs);
        return this.page;
    }

}

export class VmwareMetrics {
    static Metric = class extends Metric {
        constructor(subsystem: string, metric: string) {
            super();
            this.metric = metric;

            const definition = MetricsWrapper.getMetric(ClassKey.VIRTUALIZATION, HwTypeKey.VMWARE, subsystem, metric);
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

export class VmwareVmtopPage extends VmwarePage {
    title: string = 'VM TOP';
    withItemId: boolean = true;

    async getPage() {
        const top = new Top();
        await top.setSubsystem('vmware', 'vm');
        await top.setParentSubsystem('vcenter');
        top.setAcl(this.request);

        const tabs = await top.genTabs();

        const customTop = CustomTop.generateRequestBox(
            'vmware',
            'vm',
            undefined,
            ['vcenter'],
            undefined,
            true,
            true);

        tabs.push({
            title: 'Custom',
            content: [customTop],
        });

        this.page = new Page(this.title, tabs);
        return this.page;
    }
}

export class VmwareMappingPage extends VmwarePage {
    title: string = 'Mapping';
    withItemId: boolean = true;

    async getPage() {
        let title = 'Mapping';
        let tabs: Tab[] = [];

        tabs.push({
            title: 'Mapping',
            content: [
                await Mapping.vmwareTopologyMapping(this.request, this.itemId ?? undefined),
            ],
        });

        this.page = new Page(title, tabs);
        return this.page;
    }
}

export class VmwareVcentermappingPage extends VmwareMappingPage {
}

export class VmwareTopologyPage extends VmwarePage {
    title: string = 'Topology';

    async getPage() {
        let title = 'Topology';
        let tabs: Tab[] = [];

        const item = this.itemId
            ? await this.objectItemsRepository.findOneBy({ item_id: this.itemId })
            : undefined;
        const topologyTab = await Topology.getTopologyRequestTab(this.hwType, item?.subsystem, this.itemId);

        const fcs = await this.objectItemsRepository.find({
            where: {
                subsystem: 'fibrechannel',
                hw_type: 'vmware',
                parents: this.itemId ? { parent: this.itemId } : undefined,
            }, relations: {
                parents: this.itemId ? true : undefined,
            },
        });

        const fcTable = new ConfigurationTable(fcs.map(fibrechannel => fibrechannel.item_id), undefined, ['vcenter', 'cluster', 'esxi']);
        fcTable.setItemLabel('FibreChannel');
        fcTable.setAcl(this.request);
        fcTable.sortByColumn(0, 'desc', true);

        tabs.push({
            title: 'Topology',
            content: topologyTab.content,
        }, {
            title: 'Table',
            content: [
                await fcTable.generate(),
            ],
        });

        this.page = new Page(title, tabs);
        return this.page;
    }
}

export class VmwareVcentertopologyPage extends VmwareTopologyPage {
}

export class VmwareClustertopologyPage extends VmwareTopologyPage {
}

export class VmwareVcentertopPage extends VmwarePage {
    title: string = 'VM TOP';

    async getPage() {
        const items = await this.objectItemsRepository.find({
            where: {
                parents: {
                    parent: this.itemId,
                },
                subsystem: 'vm',
                hw_type: 'vmware',
            }, relations: {
                parents: true,
            },
        });

        const top = new Top();
        top.setItemIds(items.map(item => item.item_id));
        top.setSubsystem('vmware', 'vm');
        top.setParentSubsystem('cluster');
        top.setAcl(this.request);

        const tabs = await top.genTabs();

        const customTop = CustomTop.generateRequestBox(
            'vmware',
            'vm',
            undefined,
            ['cluster'],
            undefined,
            true,
            true);

        tabs.push({
            title: 'Custom',
            content: [customTop],
        });

        this.page = new Page(this.title, tabs);
        return this.page;
    }
}

export class VmwareDatastoretopPage extends VmwarePage {
    title: string = 'Datastore TOP';

    async getPage() {
        let tabs: Tab[] = [];

        /* tabs.push({
         title: 'TOP',
         content: [
         CustomTop.generateRequestBox('vmware', 'datastore',
         ['read_avg', 'write_avg', 'read', 'write', 'read_latency', 'write_latency', 'disk_used', 'free_space', 'disk_provisioned'],
         ['vcenter'],
         'Datastores TOP'
         )
         ],
         }); */

        tabs.push({
            title: 'TOP',
            content: [
                CustomTop.generateRequestBox('vmware', 'datastore',
                    undefined,
                    ['vcenter'],
                    undefined,
                    true,
                    true,
                ),
            ],
        });


        const datastoresIds = (await this.objectItemsRepository.findBy({
            hw_type: HwTypeKey.VMWARE,
            subsystem: 'datastore',
        })).map(item => item.item_id);

        tabs.push({
            title: 'IO Read',
            tabId: 'io-read',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('datastore', 'read_avg')
                            .getAggrGraph(CHART_TYPE.area, true),
                    ],
                    uuids: datastoresIds,
                    aggregated: true,
                    label: 'Datastore',
                    parent: {
                        label: 'vCenter',
                        subsystem: 'vcenter',
                    },
                    sort: {
                        metric: 'read_avg',
                        order: 'max',
                    },
                } as FourGraphBox,
            ],
        });

        tabs.push({
            title: 'IO Write',
            tabId: 'io-write',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('datastore', 'write_avg')
                            .getAggrGraph(CHART_TYPE.area, true),
                    ],
                    uuids: datastoresIds,
                    aggregated: true,
                    label: 'Datastore',
                    parent: {
                        label: 'vCenter',
                        subsystem: 'vcenter',
                    },
                    sort: {
                        metric: 'write_avg',
                        order: 'max',
                    },
                } as FourGraphBox,
            ],
        });

        tabs.push({
            title: 'Data Read',
            tabId: 'data-read',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('datastore', 'read')
                            .getAggrGraph(CHART_TYPE.area, true),
                    ],
                    uuids: datastoresIds,
                    aggregated: true,
                    label: 'Datastore',
                    parent: {
                        label: 'vCenter',
                        subsystem: 'vcenter',
                    },
                    sort: {
                        metric: 'read',
                        order: 'max',
                    },
                } as FourGraphBox,
            ],
        });

        tabs.push({
            title: 'Data Write',
            tabId: 'data-write',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('datastore', 'write')
                            .getAggrGraph(CHART_TYPE.area, true),
                    ],
                    uuids: datastoresIds,
                    aggregated: true,
                    label: 'Datastore',
                    parent: {
                        label: 'vCenter',
                        subsystem: 'vcenter',
                    },
                    sort: {
                        metric: 'write',
                        order: 'max',
                    },
                } as FourGraphBox,
            ],
        });

        tabs.push({
            title: 'Used Space',
            tabId: 'used-space',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('datastore', 'disk_used')
                            .getAggrGraph(CHART_TYPE.area, true),
                    ],
                    uuids: datastoresIds,
                    aggregated: true,
                    label: 'Datastore',
                    parent: {
                        label: 'vCenter',
                        subsystem: 'vcenter',
                    },
                    sort: {
                        metric: 'disk_used',
                        order: 'max',
                    },
                } as FourGraphBox,
            ],
        });

        tabs.push({
            title: 'Used Space %',
            tabId: 'used-space-percent',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('datastore', 'disk_percent_used')
                            .getAggrGraph(CHART_TYPE.line, false, 0, METRIC_AGGREGATE.items),
                    ],
                    uuids: datastoresIds,
                    aggregated: true,
                    label: 'Datastore',
                    parent: {
                        label: 'vCenter',
                        subsystem: 'vcenter',
                    },
                    sort: {
                        metric: 'disk_percent_used',
                        order: 'max',
                    },
                } as FourGraphBox,
            ],
        });

        tabs.push({
            title: 'Provisioned Space %',
            tabId: 'provisioned-space-percent',
            content: [
                {
                    type: BOX_TYPE.FourGraphBox,
                    metrics: [
                        new VmwareMetrics.Metric('datastore', 'disk_percent_provisioned')
                            .getAggrGraph(CHART_TYPE.line, false, 0, METRIC_AGGREGATE.items),
                    ],
                    uuids: datastoresIds,
                    aggregated: true,
                    label: 'Datastore',
                    parent: {
                        label: 'vCenter',
                        subsystem: 'vcenter',
                    },
                    sort: {
                        metric: 'disk_percent_provisioned',
                        order: 'max',
                    },
                } as FourGraphBox,
            ],
        });

        this.page = new Page(this.title, tabs);
        return this.page;
    }
}

export class VmwareHistoricalreportsPage extends VmwarePage {
    async getPage() {
        return await generateHistoricalReportPage(this.request, 'virtualization', 'vcenter', this.hwType);
    }
}

export class VmwareOverviewPage extends VmwarePage {
    title: string = 'Overview';

    async getPage() {
        let title = 'Overview';
        let tabs: Tab[] = [];

        const overview = new Overview('vmware');

        let clusters = await this.objectItemsRepository.find({
            where: {
                hw_type: 'vmware',
                subsystem: 'cluster',
            },
        });

        // ACL filter
        clusters = await ACLCheck.filterObjectItemsWithRequest(this.request, clusters);

        overview.addCategory('Cluster', clusters.map(item => {
            return {
                label: item.label,
                item_id: item.item_id,
            };
        }));

        tabs.push({
            title: 'Cluster',
            content: [
                overview.form(),
            ],
        });

        this.page = new Page(title, tabs);
        return this.page;
    }
}

export class VmwareLogsPage extends VmwarePage {
    async getPage() {
        return LogWrapper.generateOsAgentLogPage(this.hwType);
    }
}

export class VmwareHeatmapPage extends VmwarePage {
    title: string = 'Heatmap';

    async getPage() {
        let title = 'Heatmap';

        let tabs: Tab[] = [];

        // VM heatmap
        tabs.push({
            title: 'VM',
            content:
                Object.values(await new Heatmap('vmware', 'vm', true)
                    .virtHeatmapBox(this.request)),

        });

        // VM table
        let vmTable = new Table()
            .addHeader({ value: 'VM' })
            .addHeader({ value: 'Cluster' })
            .addHeader({ value: 'CPU', unit: UNIT.percent, number: true, styleClass: 'heatmap' })
            .addHeader({ value: 'Memory', unit: UNIT.percent, number: true, styleClass: 'heatmap' });

        let vms = await this.objectItemsRepository.find({
            where: {
                hw_type: 'vmware',
                subsystem: 'vm',
                parents: {
                    _parent: {
                        subsystem: 'cluster',
                    },
                },
            },
            relations: {
                heatmaps: true,
                parents: {
                    _parent: true,
                },
            },
        });

        // ACL filter
        if (this.request) {
            const ids = await ACLCheck.filterItemsWithRequest(this.request, vms.map(item => item.item_id));
            vms = vms.filter(item => ids.includes(item.item_id));
        }

        for (const vm of vms) {
            const cluster = vm.parents.find(parent => parent?._parent?.subsystem === 'cluster');
            const cpu = vm.heatmaps.find(heatmap => heatmap.metric === 'cpu_utilization_percent');
            const memory = vm.heatmaps.find(heatmap => heatmap.metric === 'memory_proc');
            vmTable.addRow([
                { order: 0, value: vm.label, url: URL.generate('vmware', 'vm', vm.item_id) },
                { order: 1, value: cluster ? cluster?._parent?.label : '' },
                { order: 2, value: cpu ? cpu.value : null },
                { order: 3, value: memory ? memory.value : null },
            ]);
        }

        vmTable.sortByIndex(2);
        vmTable.setBoxExport('vmware_heatmap_vm_export');

        tabs.push({
            title: 'VM table',
            content: [vmTable.generateBox()],
        });

        // Server heatmap
        tabs.push({
            title: 'Server',
            content:
                Object.values(await new Heatmap('vmware', 'esxi', true)
                    .virtHeatmapBox(this.request)),

        });

        // Server table
        let serverTable = new Table()
            .addHeader({ value: 'Server' })
            .addHeader({ value: 'Cluster' })
            .addHeader({ value: 'CPU', unit: UNIT.percent, number: true, styleClass: 'heatmap' });

        let servers = await this.objectItemsRepository.find({
            where: {
                hw_type: 'vmware',
                subsystem: 'esxi',
            },
            relations: {
                heatmaps: true,
                parents: {
                    _parent: true,
                },
            },
        });

        // ACL filter
        if (this.request) {
            const ids = await ACLCheck.filterItemsWithRequest(this.request, servers.map(item => item.item_id));
            servers = servers.filter(item => ids.includes(item.item_id));
        }

        for (const server of servers) {
            const cpu = server.heatmaps.find(heatmap => heatmap.metric === 'cpu_utilization_percent');
            const cluster = server.parents.find(parent => parent?._parent?.subsystem === 'cluster');

            serverTable.addRow([
                {
                    order: 0,
                    value: server.label ? server.label : null,
                    url: server ? URL.generate('vmware', 'esxi', server.item_id) : undefined,
                },
                { order: 1, value: cluster ? cluster?._parent?.label : null },
                { order: 2, value: cpu ? cpu.value : null },
            ]);
        }
        serverTable.sortByIndex(2);
        serverTable.setBoxExport('vmware_heatmap_server_export');
        tabs.push({
            title: 'Server table',
            content: [serverTable.generateBox()],
        });

        this.page = new Page(title, tabs);
        return this.page;
    }
}

export class VmwareConfigurationPage extends VmwarePage {
    title: string = 'Configuration';

    async getPage() {
        let title = 'Configuration';

        let tabs: Tab[] = [];

        tabs.push({
            title: 'vCenter',
            content: [],
            lazyContent: createLazyContentURL('vmware', 'configuration', 'vcenter'),
        });

        tabs.push({
            title: 'ESXi',
            content: [],
            lazyContent: createLazyContentURL('vmware', 'configuration', 'esxi'),
        });

        tabs.push({
            title: 'VM',
            content: [],
            lazyContent: createLazyContentURL('vmware', 'configuration', 'vm'),
        });

        tabs.push({
            title: 'Datastore',
            content: [],
            lazyContent: createLazyContentURL('vmware', 'configuration', 'datastore'),
        });

        tabs.push({
            title: 'Cluster',
            content: [],
            lazyContent: createLazyContentURL('vmware', 'configuration', 'cluster'),
        });

        tabs.push({
            title: 'vMotion TOP',
            content: [],
            lazyContent: createLazyContentURL('vmware', 'configuration', 'vmotion'),
        });

        tabs.push({
            title: 'CFG Changes',
            content: [
                ConfigurationDetection.genConfigurationChangesBox('vmware'),
            ],
        });

        let vms = await this.objectItemsRepository.find({
            where: {
                hw_type: this.hwType,
                subsystem: 'vm',
                parents: {
                    parent: this.itemId,
                },
            },
            relations: {
                parents: true,
            },
        });

        //    const configurationTable = new ConfigurationTable(vms.map(vm => vm.item_id), ['powerState', 'Provisioned_Space_GB', 'Used_Space_GB']);
        //    configurationTable.setItemLabel("VM name");
        //    configurationTable.setAcl(this.request);

        const snapshots = (await this.itemPropertiesRepository.find({
            where: {
                property_name: 'snapshot_list',
                _item: {
                    hw_type: 'vmware'
                }
            },
            relations: {
                _item: true
            }
        })).filter(s => s._item !== null);

        // ACL filter
        const ids = await ACLCheck.filterItemsWithRequest(this.request, snapshots.map(s => s.item_id));

        tabs.push({
            title: 'Snapshots',
            content: [
                await createSnapshotTable(snapshots.filter(s => ids.includes(s.item_id)), true),
            ],
        });

        tabs.push({
            title: 'FibreChannel',
            content: [],
            lazyContent: createLazyContentURL('vmware', 'configuration', 'fibrechannel'),
        });


        this.page = new Page(title, tabs);
        return this.page;
    }

    async getTab(tab: string): Promise<Tab> {
        if (tab === 'vcenter') {

            let vcenters = await this.objectItemsRepository.find({
                where: {
                    hw_type: 'vmware',
                    subsystem: 'vcenter',
                },
            });

            const configurationTableVcenter = new ConfigurationTable(vcenters.map(i => i.item_id), ['host', 'vcenter_ghz', 'vcenter_overallCpuUsage_ghz', 'vcenter_memorySize_gb', 'vcenter_overallMemoryUsage_gb', 'fullName_top', 'vcenter_last_update', 'clusters', 'esxis', 'vcenter_vms_count']);
            configurationTableVcenter.setItemLabel('Alias');
            configurationTableVcenter.setAcl(this.request);

            return {
                title: 'vCenter',
                content: [
                    await configurationTableVcenter.generate(),
                ],
            };
        } else if (tab === 'esxi') {

            let esxis = await this.objectItemsRepository.find({
                where: {
                    hw_type: 'vmware',
                    subsystem: 'esxi',
                },
            });

            const configurationTableEsxi = new ConfigurationTable(esxis.map(esxi => esxi.item_id), ['host_ghz', 'overallCpuUsage_ghz', 'host_memorySize_gb', 'overallMemoryUsage_gb', 'hw_numCpuCores', 'hw_numCpuThreads', 'sw_fullName', 'esxi_uptime_days', 'hw_vendor', 'hw_model', 'hw_cpuModel', 'config_status', 'overall_status', 'serial'], ['vcenter', 'cluster']);
            configurationTableEsxi.setItemLabel('ESXi');
            configurationTableEsxi.setAcl(this.request);

            return {
                title: 'ESXi',
                content: [
                    await configurationTableEsxi.generate(),
                ],
            };
        } else if (tab === 'vm') {

            const vms = await this.objectItemsRepository.findBy({
                subsystem: 'vm',
                hw_type: 'vmware',
            });

            const vmTable = new ConfigurationTable(vms.map(vm => vm.item_id), [
                'ip_address', 'mac_address', 'vCPU', 'Reserved_MHz', 'Limit_MHz', 'Shares', 'Shares_value', 'Memory_size', 'Provisioned_Space_GB', 'Used_Space_GB', 'powerState', 'toolsStatus', 'OS'
            ], ['vcenter', 'cluster', 'esxi']);
            vmTable.setItemLabel('VM');
            vmTable.setAcl(this.request);
            vmTable.sortByColumn(0, 'desc', true);

            return {
                title: 'VM',
                content: [
                    await vmTable.generate(),
                ],
            };
        } else if (tab === 'datastore') {

            let datastores = await this.objectItemsRepository.find({
                where: {
                    hw_type: 'vmware',
                    subsystem: 'datastore',
                },
            });

            const configurationTableDS = new ConfigurationTable(datastores.map(datastore => datastore.item_id), ['ds_used', 'ds_freeSpace', 'ds_capacity', 'ds_provisioned', 'disk_uids'], ['vcenter']);
            configurationTableDS.setItemLabel('Datastore');
            configurationTableDS.setAcl(this.request);

            return {
                title: 'Datastore',
                content: [
                    await configurationTableDS.generate(),
                ],
            };
        } else if (tab === 'cluster') {

            return {
                title: 'Cluster',
                content: [
                    await getClusterSummary(this.request),
                ],
            };
        } else if (tab === 'vmotion') {

            return {
                title: 'Datastore',
                content: [
                    await getVmotionTop(this.request),
                ],
            };
        } else if (tab === 'fibrechannel') {

            const fcs = await this.objectItemsRepository.findBy({
                subsystem: 'fibrechannel',
                hw_type: 'vmware',
            });

            const fcTable = new ConfigurationTable(fcs.map(fibrechannel => fibrechannel.item_id), undefined, ['vcenter', 'cluster', 'esxi']);
            fcTable.setItemLabel('FibreChannel');
            fcTable.setAcl(this.request);
            fcTable.sortByColumn(0, 'desc', true);

            return {
                title: 'FibreChannel',
                content: [
                    await fcTable.generate(),
                ],
            };
        }
    }
}

export class VmwareServiceprocessorPage extends VmwareEsxiPage {
    async getPage() {
        const property = await getDataSource().getRepository(ItemProperty).findOneBy({
            item_id: this.itemId,
            property_name: 'serial',
        });

        if (!property) {
            throw new Error('No serial number found');
        }

        const serviceProcessor = new ServiceProcessor(this.request, property.property_value);

        if (!serviceProcessor.check()) {
            throw new Error('No service processor found');
        }

        return await serviceProcessor.genPage();
    }
}

const getClusterSummary = async (request?: Request, vcenter_id?: string): Promise<TableBox> => {
    try {
        let clusterTable = new Table();

        let clusters = await getDataSource().getRepository(ObjectItem).find({
            relations: {
                parents: {
                    _parent: true
                },
                children: {
                    _child: true
                }
            },
            where: {
                hw_type: HwTypeKey.VMWARE,
                subsystem: 'cluster',
                parents: vcenter_id ? {
                    parent: vcenter_id
                } : undefined,
                children: {
                    _child: {
                        subsystem: In(['vm', 'esxi'])
                    }
                }
            },
            withDeleted: true
        });

        // acl filter
        clusters = await ACLCheck.filterObjectItemsWithRequest(request, clusters);

        clusterTable
            .addHeader({ value: 'Cluster' })
            .addHeader({ value: 'vCenter' })
            .addHeader({ value: 'VMs', number: true })
            .addHeader({ value: 'ESXi Hosts' })
            .addHeader({
                value: 'Total CPU',
                wrappedValue: 'Total\nCPU',
                unit: UNIT.hertz,
                decimal: 0,
                prefix: UNIT_PREFIX.giga,
                number: true,
            })
            .addHeader({
                value: 'Used CPU',
                wrappedValue: 'Used\nCPU',
                unit: UNIT.hertz,
                decimal: 0,
                prefix: UNIT_PREFIX.giga,
                number: true,
            })
            .addHeader({
                value: 'Total Memory',
                wrappedValue: 'Total\nMemory',
                unit: UNIT.bytes,
                decimal: 0,
                prefix: UNIT_PREFIX.gibi,
                number: true
            })
            .addHeader({
                value: 'Used Memory',
                wrappedValue: 'Used\nMemory',
                unit: UNIT.bytes,
                decimal: 0,
                prefix: UNIT_PREFIX.gibi,
                number: true
            })
            .addHeader({ value: 'Cores', number: true })
            .addHeader({ value: 'Threads', number: true })
            .addHeader({ value: 'configStatus' })
            .addHeader({ value: 'overallStatus' });

        const clusterIds = clusters.map(i => i.item_id);
        const items = await getDataSource().getRepository(ObjectItem).find({
            relations: {
                parents: true
            },
            where: {
                hw_type: HwTypeKey.VMWARE,
                subsystem: In(['vm', 'esxi']),
                parents: {
                    parent: In(clusterIds)
                },
            },
            withDeleted: true
        });

        const esxiPropertiesList = ['host_ghz', 'overallCpuUsage_ghz', 'host_memorySize_gb', 'overallMemoryUsage_gb', 'hw_numCpuCores', 'hw_numCpuThreads'];
        // Fetch item properties for ESXi hosts in the clusters
        const itemProperties = await getDataSource().getRepository(ItemProperty).find({
            where: {
                item_id: In(items.filter(i => i.subsystem === 'esxi').map(esxi => esxi.item_id)),
                property_name: In(esxiPropertiesList),
            }
        });

        for (const cluster of clusters) {
            const vm = cluster.children?.filter(child => child._child?.subsystem === 'vm') || [];
            const esxi = cluster.children?.filter(child => child._child?.subsystem === 'esxi') || [];

            const vcenter = cluster.parents?.find(parent => parent?._parent?.subsystem === 'vcenter');

            const esxiHostsProperties = itemProperties.filter(prop =>
                esxi.some(e => e._child?.item_id === prop.item_id)
            );

            const resultSums: Record<string, number> = {};

            esxiPropertiesList.forEach(name => {
                resultSums[name] = esxiHostsProperties
                    .filter(prop => prop.property_name === name)
                    .reduce((sum, prop) => sum + Number(prop.property_value), 0);
            });

        let config_status = "";
        const property = await getDataSource().getRepository(ItemProperty).findOneBy({
            item_id: cluster.item_id,
            property_name: 'config_status',
        });
        if (property) {
            config_status = property.property_value;
            //console.log("4081 config_status", config_status);
		}
		let overall_status = "";
        const property1 = await getDataSource().getRepository(ItemProperty).findOneBy({
            item_id: cluster.item_id,
            property_name: 'overall_status',
        });
        if (property1) {
            overall_status = property1.property_value;
            //console.log("4081 overall_status", overall_status);
		}

            clusterTable.addRow([
                { order: 1, value: cluster.label, url: URL.generate('vmware', 'cluster', cluster.item_id) },
                { order: 0, value: vcenter ? vcenter?._parent?.label : '', url: vcenter ? URL.generate('vmware', 'vcenter', vcenter._parent?.item_id) : undefined },
                { order: 2, value: vm.length },
                { order: 3, value: esxi.length },
                { order: 4, value: resultSums['host_ghz'] ? resultSums['host_ghz'] : 0 },
                { order: 5, value: resultSums['overallCpuUsage_ghz'] ? resultSums['overallCpuUsage_ghz'] : 0 },
                { order: 6, value: resultSums['host_memorySize_gb'] ? resultSums['host_memorySize_gb'] : 0 },
                { order: 7, value: resultSums['overallMemoryUsage_gb'] ? resultSums['overallMemoryUsage_gb'] : 0 },
                { order: 8, value: resultSums['hw_numCpuCores'] ? resultSums['hw_numCpuCores'] : 0 },
                { order: 9, value: resultSums['hw_numCpuThreads'] ? resultSums['hw_numCpuThreads'] : 0 },
                { order: 10, value: config_status },
                { order: 11, value: overall_status},
            ]);
        }

        clusterTable.sortByIndex(2);

        return clusterTable.generateBox();
    } catch (e) {
        console.error('[VmwareConfigurationPage] [ClustersTable]:', e);
        return null;
    }
};

const getVmotionTop = async (request?: Request, vcenter_id?: string): Promise<TableBox> => {
    let vms = await getDataSource().getRepository(ObjectItem).find({
        relations: {
            children: {
                _child: true,
            },
            parents: {
                _parent: true,
            },
        },
        where: {
            hw_type: HwTypeKey.VMWARE,
            subsystem: 'vm',
            children: {
                _child: {
                    subsystem: 'esxi_vm',
                },
            },
            parents: {
                _parent: {
                    subsystem: 'vcenter',
                    item_id: vcenter_id ? vcenter_id : undefined,
                },
            },
            deletedAt: IsNull(),
        },
        withDeleted: true
    });

    // acl filter
    vms = await ACLCheck.filterObjectItemsWithRequest(request, vms);

    const esxiVmIds: string[] = [];
    vms.forEach(vm => {
        vm.children.forEach(child => {
            esxiVmIds.push(child.child);
        });
    });

    const now = new Date().getTime() / 1000;
    const totalData = await new MetricsWrapper(['start_or_vmotion'], esxiVmIds).getSumByTime(now - (365 * 24 * 60 * 60), now - (24 * 60 * 60));
    const dayData = await new MetricsWrapper(['start_or_vmotion'], esxiVmIds).getSumByTime(now - (24 * 60 * 60), now);
    const weekData = await new MetricsWrapper(['start_or_vmotion'], esxiVmIds).getSumByTime(now - (7 * 24 * 60 * 60), now);
    const monthData = await new MetricsWrapper(['start_or_vmotion'], esxiVmIds).getSumByTime(now - (30 * 24 * 60 * 60), now);


    let table = new Table()
        .addHeader({ value: 'vCenter' })
        .addHeader({ value: 'VM' })
        .addHeader({ value: 'Total', number: true })
        .addHeader({ value: 'Last day', number: true })
        .addHeader({ value: 'Last week', number: true })
        .addHeader({ value: 'Last month', number: true });

    for (const vm of vms) {
        const vcenter = vm.parents.find(parent => parent?._parent?.subsystem === 'vcenter');

        let total = 0;
        let day = 0;
        let week = 0;
        let month = 0;
        vm.children.forEach(child => {
            const id = child.child;

            if (totalData[id] && totalData[id]['start_or_vmotion']) {
                total += totalData[id]['start_or_vmotion'];
            }
            if (dayData[id] && dayData[id]['start_or_vmotion']) {
                day += dayData[id]['start_or_vmotion'];
            }
            if (weekData[id] && weekData[id]['start_or_vmotion']) {
                week += weekData[id]['start_or_vmotion'];
            }
            if (monthData[id] && monthData[id]['start_or_vmotion']) {
                month += monthData[id]['start_or_vmotion'];
            }
        });

        table.addRow([
            { order: 0, value: vcenter ? vcenter?._parent?.label : '' },
            { order: 1, value: vm.label, url: URL.generate('vmware', 'vm', vm.item_id) },
            { order: 2, value: total + day },
            { order: 3, value: day },
            { order: 4, value: week },
            { order: 5, value: month },
        ]);
    }

    table.sortByIndex(2);

    return table.generateBox();
};

export class VmwareCapacityPage extends VmwarePage {
    withItemId: boolean = true;

    async getPage() {
        let item = await this.objectItemsRepository.findOneBy({
            item_id: this.itemId,
        });

        let title = 'Datastore ' + (item !== null ? item.label : this.itemId);

        let tabs: Tab[] = [];

        let datastores = await this.objectItemsRepository.find({
            where: {
                hw_type: 'vmware',
                subsystem: 'datastore',
                parents: {
                    parent: this.itemId
                }
            }, relations: {
                parents: true
            }
        });

        tabs.push({
            title: 'Datastore',
            content:
                await new CapacityTableBuilder("vmware-vcenter-datastores", "datastore", this.request)
                    .setItemLabel("Datastore")
                    .addItems(datastores.map(i => i.item_id))
                    .addDefaultMetrics()
                    .addMetric('disk_provisioned')
                    .addUrl()
                    .addPrediction(true)
                    .addGrowth()
                    .addUsed()
                    .generateContentWithPredictions(),
        });

        this.page = new Page(title, tabs);
        return this.page;
    }
}

export class VmwareGlobalcapacityPage extends VmwarePage {

    async getPage() {
        let datastores = await this.objectItemsRepository.findBy({
            hw_type: 'vmware',
            subsystem: 'datastore'
        });

        let tabs: Tab[] = [];

        tabs.push({
            title: 'Datastore',
            content:
                await new CapacityTableBuilder("vmware-vcenter-datastores", "datastore", this.request)
                    .setItemLabel("Datastore")
                    .addItems(datastores.map(i => i.item_id))
                    .addDefaultMetrics()
                    .addMetric('disk_provisioned')
                    .addUrl()
                    .addPrediction(true)
                    .addGrowth()
                    .addUsed()
                    .generateContentWithPredictions(),
        });
        this.page = new Page("Capacity", tabs);
        return this.page;
    }
}

export class VmwareAdvisorPage extends VmwarePage {
    advisor = new Advisor(this.hwType);
    async getPage() {
        return this.advisor.getPage('vm');
    }

    async getTab(tabName: string): Promise<Tab> {
        return await this.advisor.getTab(tabName, this.request, this.objectItemsRepository);
    }
}
