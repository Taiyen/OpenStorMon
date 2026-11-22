import { BOX_TYPE, CHART_TYPE, TEXT_STYLE_CLASS } from '@const/pageResponse.constants';
import { MenuFolder, MenuItem, MenuLink, Newable } from '@dto/menuResponse.dto';
import { GraphTablePropertyItem, Page, Tab, TextBox } from '@dto/pageResponse.dto';
import { HwTypeKey } from '@const/hwTypeKey.constants';
import { ClassKey } from '@const/class.constants';
import { Heatmap } from './Heatmap';
import { Top } from './Top';
import { ConfigurationTable } from './ConfigurationTable';
import { Table } from './Table';
import { URL } from './URL';
import { Request } from 'express';
import { UNIT } from '@const/subsystemMetricsResponse.constants';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import { Color } from '@const/color.constants';
import { getGroupFoldersMenu, UniversalGroupAbstractFolder, UniversalGroupAbstractPage } from "./AbstractMenu";
import { Summary } from './Summary';
import { Advisor } from '@xormon/service/menu/menu/Advisor';
import { In, IsNull } from "typeorm";
import { TabFactory, TabOptions } from "./TabFactory";
import { ItemSingleProperty } from "../../configuration/ItemPropertiesWrapper";
import { HealthStatus } from "./HealthStatus";
import { EventWrapper } from "./EventWrapper";
import { Topology } from "./Topology";

export const genereteFolderType = (hwType: string, type: Newable<any>) => {
  if (hwType == 'tanzu') {
    const { Tanzu } = require('./Tanzu'); // because of circular dependency
    return Tanzu[type.name];
  }
  if (hwType == 'openshift') {
    const { Openshift } = require('./Openshift'); // because of circular dependency
    return Openshift[type.name];
  }
  return type;
}

const generateTabs = (itemIds: string[], subsystem: { subsystem: string; label: string; }, workLoads?: { itemIds: string[]; labels: Record<string, { value: string; }>; }, isOpenshift: boolean = false) => {
  if (workLoads) {
    if (['deployment', 'statefulset', 'daemonset', 'pod'].includes(subsystem.subsystem)) {
      workLoads.itemIds.push(...itemIds);
      for (const itemId of itemIds) {
        workLoads.labels[itemId] = {
          value: subsystem.label
        };
      }
    }
  }

  const isWorkload = subsystem.subsystem === 'workload';
  const graphItemIds = isWorkload && workLoads ? workLoads.itemIds : itemIds;
  const graphOptions: TabOptions = {
    label: subsystem.label,
    setAggregated: true,
    ...(isWorkload && workLoads ? { properties: [{ label: 'Type', values: workLoads.labels }] } : {}),
    ...(!['node', 'namespace'].includes(subsystem.subsystem) ? {
      parent: {
        label: isOpenshift ? 'Project' : 'Namespace',
        subsystem: isOpenshift ? 'project' : 'namespace',
      }
    } : {}),
  };

  const tabFactory = new TabFactory(ClassKey.CONTAINER, HwTypeKey.KUBERNETES, isWorkload ? 'pod' : subsystem.subsystem, graphItemIds);
  const nodeTabFactory = new TabFactory(ClassKey.CONTAINER, HwTypeKey.KUBERNETES, subsystem.subsystem, itemIds);
  const nodeOptions: Pick<TabOptions, "label" | "setAggregated" | "tabId"> = { label: subsystem.label, setAggregated: true };

  let tabs: Tab[] = [];

  if (subsystem.subsystem === 'node') {
    tabs.push(nodeTabFactory.createTab('CPU %', { metric: 'cpu_usage', type: CHART_TYPE.line, stacked: false }, { ...nodeOptions, tabId: `${subsystem.subsystem}-cpu-percent` }));
  }

  tabs.push(tabFactory.createTab('CPU', { metric: 'cpu', type: CHART_TYPE.area, stacked: true }, { ...graphOptions, tabId: `${subsystem.subsystem}-cpu` }));

  if (subsystem.subsystem === 'node') {
    tabs.push(nodeTabFactory.createTab('Memory %', { metric: 'memory_usage', type: CHART_TYPE.line, stacked: false }, { ...nodeOptions, tabId: `${subsystem.subsystem}-memory-percent` }));
  }

  tabs.push(tabFactory.createTab('Memory', { metric: 'memory', type: CHART_TYPE.area, stacked: true }, { ...graphOptions, tabId: `${subsystem.subsystem}-memory` }));

  if (subsystem.subsystem === 'node') {
    tabs.push(nodeTabFactory.createTab('Containers Size', { metric: 'container_fs_usage_bytes', type: CHART_TYPE.area, stacked: true }, { ...nodeOptions, tabId: `${subsystem.subsystem}-containers-size` }));
  }

  return tabs;
};

export namespace Kubernetes {

export class Folder extends UniversalGroupAbstractFolder {
  hwType: string = 'kubernetes';
}

export class SubsystemFolder extends Folder {
  subsystem: string;
  itemId: string;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(undefined, request, group_id);
    if (itemId !== null) {
      this.itemId = itemId;
    }
  }
}

export class RootFolder extends Folder {

  async getChildren() {
    let menuItems = [];

    menuItems.push(new MenuLink('Heatmap', this.hwType + '/heatmap', 'heatmap'));
    menuItems.push(new MenuLink('Configuration', this.hwType + '/configuration', 'configuration'));
    menuItems.push(new MenuLink('Advisor', this.hwType + '/advisor', 'advisor'));
    menuItems.push(new MenuLink('Health Status', this.hwType + '/health-status', 'health-status'));
    menuItems.push(new MenuLink('Topology', this.hwType + '/topology', 'topology'));
    menuItems.push(new MenuLink('Pods TOP', this.hwType + '/top', 'top'));
    menuItems.push(new MenuLink('Pods Overview', this.hwType + '/pod-overview', 'pod-overview'));

    const { groupItems, filterIds } = await getGroupFoldersMenu(this.request, this.hwType + '/group', 'group', genereteFolderType(this.hwType, GroupFolder), undefined, this.hwType);
    menuItems.push(...groupItems);

    let subsystem_cluster = 'cluster';
    let clusters = await this.objectItemsRepository.findBy({
      hw_type: this.hwType,
      subsystem: subsystem_cluster,
    });
    for (let item of clusters.filter(item => !filterIds.has(item.item_id))) {
      let path = this.hwType + '/' + subsystem_cluster + '?ids=' + item.item_id;
      menuItems.push(new MenuFolder(item.label, path, this.hwType, subsystem_cluster, item.item_id, genereteFolderType(this.hwType, ClusterFolder)));
    }
    this.children = menuItems;

    return menuItems;
  }

  async getChildrenAcl() {
    let menuItems = [];

    let subsystem_cluster = 'cluster';
    let clusters = await this.objectItemsRepository.findBy({
      hw_type: this.hwType,
      subsystem: subsystem_cluster,
    });
    for (let item of clusters) {
      let path = this.hwType + '/' + subsystem_cluster + '?ids=' + item.item_id;
      menuItems.push(new MenuFolder(item.label, path, this.hwType, subsystem_cluster, item.item_id, genereteFolderType(this.hwType, ClusterFolder)));
    }
    this.children = menuItems;
    return menuItems;
  }
}

export class ClusterFolder extends SubsystemFolder {
  subsystem: string = 'cluster';

  async getChildren() {
    let menuItems = [];

    const groupedItemId = this.groupedItemId(this.itemId);

    menuItems.push(
      new MenuLink(
        'Totals',
        this.hwType + '/cluster-totals' + '?item_id=' + groupedItemId,
        'totals',
        undefined,
        true
      )
    );

    menuItems.push(new MenuLink('Topology', this.hwType + '/topology?item_id=' + groupedItemId, 'topology'));

    const subsystems = [{
      subsystem: "Node",
      folder: genereteFolderType(this.hwType, NodeFolder),
    },{
      subsystem: this.hwType === 'openshift' ? "Project" : "Namespace",
      folder: genereteFolderType(this.hwType, NamespacesFolder),
    }]
    for (let childSubsystem of subsystems) {
      let childSubsystemItem = await this.objectItemsRepository.findOneBy({
        hw_type: this.hwType,
        subsystem: childSubsystem.subsystem.toLowerCase(),
      });
      if (childSubsystemItem) {
        let childSubsystemPath = childSubsystem.subsystem !== 'Node' ? childSubsystem.subsystem.toLocaleLowerCase() + 's' : childSubsystem.subsystem;
        let path = this.hwType + '/' + childSubsystemPath.toLowerCase() + (this.itemId !== null ? '?ids=' + groupedItemId : '');
        menuItems.push(new MenuFolder(childSubsystem.subsystem, path, this.hwType, childSubsystemPath.toLowerCase(), groupedItemId, childSubsystem.folder));
      }
    }
    this.children = menuItems;

    return menuItems;
  }

  async getChildrenAcl() {
    let menuItems = [];

    let namespaces = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'namespace',
        parents: {
          parent: this.itemId.toString()
        }
      },
      relations: {
        parents: true
      }
    });
    for (const namespace of namespaces) {
      let path = this.hwType + '/namespace?item_id=' + namespace.item_id;
      menuItems.push(new MenuLink(namespace.label, path, 'namespace', namespace.item_id));
    }
    this.children = menuItems;
    return menuItems;
  }
}

  export class SubsystemItemsFolder extends SubsystemFolder {
    subsystem: string;

    async getChildren() {
      let menuItems = [];

      let items = await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: this.subsystem,
          parents: {
            parent: this.itemId.toString()
          }
        },
        relations: {
          parents: true
        }
      });

      items.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));

      for (const item of items) {
        const groupedItemId = this.groupedItemId(item.item_id);
        let path = this.hwType + '/' + this.subsystem + '?item_id=' + groupedItemId;
        menuItems.push(new MenuLink(item.label, path, this.subsystem, groupedItemId));
      }
      this.children = menuItems;

      return menuItems;
    }
  }

  export class SubsystemPerItemFolderFolder extends SubsystemFolder {
    subsystem: string;
    folderType: any;
    standalone: boolean = false;

    async getChildren() {
      let menuItems = [];

      let items = await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: this.subsystem,
          parents: {
            parent: this.itemId.toString()
          },
          properties: this.standalone ? {
            property_name: 'standalone',
            property_value: '1'
          } : undefined
        },
        relations: {
          parents: true,
          properties: this.standalone ? true : false
        }
      });

      items.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));

      for (const item of items) {
        const groupedItemId = this.groupedItemId(item.item_id);
        let path = this.hwType + '/' + this.subsystem + '?ids=' + groupedItemId;
        menuItems.push(new MenuFolder(item.label, path, this.hwType, this.subsystem, groupedItemId, genereteFolderType(this.hwType, this.folderType)));
      }
      this.children = menuItems;

      return menuItems;
    }
  }

  export class NodeFolder extends SubsystemItemsFolder {
    subsystem: string = 'node';
  }

  export class NamespacesFolder extends SubsystemPerItemFolderFolder {
    subsystem: string = 'namespace';
    folderType: any = NamespaceFolder;
  }

  export class PodsFolder extends SubsystemPerItemFolderFolder {
    standalone = true;
    subsystem: string = 'pod';
    folderType: any = PodFolder;
  }

  export class DeploymentsFolder extends SubsystemPerItemFolderFolder {
    subsystem: string = 'deployment';
    folderType: any = DeploymentFolder;
  }

  export class StatefulsetsFolder extends SubsystemPerItemFolderFolder {
    subsystem: string = 'statefulset';
    folderType: any = StatefulsetFolder;
  }

  export class DaemonsetsFolder extends SubsystemPerItemFolderFolder {
    subsystem: string = 'daemonset';
    folderType: any = DaemonsetFolder;
  }

  export class CronjobsFolder extends SubsystemPerItemFolderFolder {
    subsystem: string = 'cronjob';
    folderType: any = CronjobFolder;
  }

  export class JobsFolder extends SubsystemPerItemFolderFolder {
    standalone = true;
    subsystem: string = 'job';
    folderType: any = JobFolder;
  }

  export class CronjobjobsFolder extends JobsFolder {
    standalone = false;
  }

  export class NamespaceFolder extends SubsystemFolder {
    subsystem: string = 'namespace';

    async getChildren() {
      let menuItems = [];

      const groupedItemId = this.groupedItemId(this.itemId.toString());

      let path = this.hwType + '/' + this.subsystem + '?item_id=' + groupedItemId;
      menuItems.push(new MenuLink("Totals", path, this.subsystem, groupedItemId, true));

      if (await this.objectItemsRepository.findOneBy({ hw_type: this.hwType, subsystem: 'deployment', parents: { parent: this.itemId.toString() } })) {
        menuItems.push(new MenuFolder("Deployments", this.hwType + '/deployments?ids=' + groupedItemId, this.hwType, 'deployments', groupedItemId, genereteFolderType(this.hwType, DeploymentsFolder)));
      }

      if (await this.objectItemsRepository.findOneBy({ hw_type: this.hwType, subsystem: 'statefulset', parents: { parent: this.itemId.toString() } })) {
        menuItems.push(new MenuFolder("Stateful Sets", this.hwType + '/statefulsets?ids=' + groupedItemId, this.hwType, 'statefulsets', groupedItemId, genereteFolderType(this.hwType, StatefulsetsFolder)));
      }

      if (await this.objectItemsRepository.findOneBy({ hw_type: this.hwType, subsystem: 'daemonset', parents: { parent: this.itemId.toString() } })) {
        menuItems.push(new MenuFolder("Daemon Sets", this.hwType + '/daemonsets?ids=' + groupedItemId, this.hwType, 'daemonsets', groupedItemId, genereteFolderType(this.hwType, DaemonsetsFolder)));
      }

      if (await this.objectItemsRepository.findOneBy({ hw_type: this.hwType, subsystem: 'cronjob', parents: { parent: this.itemId.toString() } })) {
        menuItems.push(new MenuFolder("Cron Jobs", this.hwType + '/cronjobs?ids=' + groupedItemId, this.hwType, 'cronjobs', groupedItemId, genereteFolderType(this.hwType, CronjobsFolder)));
      }

      if (await this.objectItemsRepository.findOneBy({ hw_type: this.hwType, subsystem: 'job', parents: { parent: this.itemId.toString() } })) {
        menuItems.push(new MenuFolder("Jobs", this.hwType + '/jobs?ids=' + groupedItemId, this.hwType, 'jobs', groupedItemId, genereteFolderType(this.hwType, JobsFolder)));
      }

      if (await this.objectItemsRepository.findOneBy({ hw_type: this.hwType, subsystem: 'pod', parents: { parent: this.itemId.toString() }, properties: { property_name: 'standalone', property_value: '1' } })) {
        menuItems.push(new MenuFolder("Standalone Pods", this.hwType + '/pods?ids=' + groupedItemId, this.hwType, 'pods', groupedItemId, genereteFolderType(this.hwType, PodsFolder)));
      }

      return menuItems;
  }
}

  export class DeploymentFolder extends SubsystemFolder {
    subsystem: string = 'deployment';

    async getChildren() {
      let menuItems = [];

      const groupedItemId = this.groupedItemId(this.itemId.toString());

      let path = this.hwType + '/deployment?item_id=' + groupedItemId;
      menuItems.push(new MenuLink('Totals', path, 'pod', groupedItemId, true));

      menuItems.push(new MenuFolder("Replica Sets", this.hwType + '/replicasets?ids=' + groupedItemId, this.hwType, 'replicasets', groupedItemId, genereteFolderType(this.hwType, ReplicasetsFolder)));

      return menuItems;
    }
  }

  export class CronjobFolder extends SubsystemFolder {
    subsystem: string = 'cronjob';

    async getChildren() {
      let menuItems = [];

      const groupedItemId = this.groupedItemId(this.itemId.toString());

      let path = this.hwType + '/cronjob?item_id=' + groupedItemId;
      menuItems.push(new MenuLink('Totals', path, 'cronjob', groupedItemId, true));

      menuItems.push(new MenuFolder("Jobs", this.hwType + '/cronjob-jobs?ids=' + groupedItemId, this.hwType, 'jobs', groupedItemId, genereteFolderType(this.hwType, CronjobjobsFolder)));

      return menuItems;
    }
  }

  export class StatefulsetFolder extends SubsystemFolder {
    subsystem: string = 'statefulset';

    async getChildren() {
      let menuItems = [];

      const groupedItemId = this.groupedItemId(this.itemId.toString());

      let path = this.hwType + '/statefulset?item_id=' + groupedItemId;
      menuItems.push(new MenuLink('Totals', path, 'statefulset', groupedItemId, true));

      menuItems.push(new MenuFolder("Pods", this.hwType + '/statefulset-pods?ids=' + groupedItemId, this.hwType, 'pods', groupedItemId, genereteFolderType(this.hwType, StatefulsetpodsFolder)));

      return menuItems;
    }
  }

  export class DaemonsetFolder extends SubsystemFolder {
    subsystem: string = 'daemonset';

    async getChildren() {
      let menuItems = [];

      const groupedItemId = this.groupedItemId(this.itemId.toString());

      let path = this.hwType + '/daemonset?item_id=' + groupedItemId;
      menuItems.push(new MenuLink('Totals', path, 'daemonset', groupedItemId, true));

      menuItems.push(new MenuFolder("Pods", this.hwType + '/daemonset-pods?ids=' + groupedItemId, this.hwType, 'pods', groupedItemId, genereteFolderType(this.hwType, DaemonsetpodsFolder)));

      return menuItems;
    }
  }

  export class JobFolder extends SubsystemFolder {
    subsystem: string = 'job';

    async getChildren() {
      let menuItems = [];

      const groupedItemId = this.groupedItemId(this.itemId.toString());

      let path = this.hwType + '/job?item_id=' + groupedItemId;
      menuItems.push(new MenuLink('Totals', path, 'job', groupedItemId, true));

      menuItems.push(new MenuFolder("Pods", this.hwType + '/job-pods?ids=' + groupedItemId, this.hwType, 'pods', groupedItemId, genereteFolderType(this.hwType, JobpodsFolder)));

      return menuItems;
    }
  }

  export class StatefulsetpodsFolder extends PodsFolder {
    standalone: boolean = false;
    subsystem: string = 'pod';
  }

  export class DaemonsetpodsFolder extends PodsFolder {
    standalone: boolean = false;
    subsystem: string = 'pod';
  }

  export class JobpodsFolder extends PodsFolder {
    standalone: boolean = false;
    subsystem: string = 'pod';
  }

  export class ReplicasetsFolder extends SubsystemPerItemFolderFolder {
    subsystem: string = 'replicaset';
    folderType: any = ReplicasetFolder;
  }

  export class ReplicasetFolder extends SubsystemFolder {
    subsystem: string = 'replicaset';

    async getChildren() {
      let menuItems = [];

      const groupedItemId = this.groupedItemId(this.itemId.toString());

      let path = this.hwType + '/replicaset?item_id=' + groupedItemId;
      menuItems.push(new MenuLink('Totals', path, 'replicaset', groupedItemId, true));

      menuItems.push(new MenuFolder("Pods", this.hwType + '/replicaset-pods?ids=' + groupedItemId, this.hwType, 'pods', groupedItemId, genereteFolderType(this.hwType, ReplicasetpodsFolder)));

      return menuItems;
    }
  }

  export class ReplicasetpodsFolder extends PodsFolder {
    standalone: boolean = false;
    subsystem: string = 'pod';
  }

export class PodFolder extends SubsystemFolder {
  subsystem: string = 'container';

  async getChildren() {
    let menuItems = [];

    let containers = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: this.subsystem,
        parents: {
          parent: this.itemId.toString()
        }
      },
      relations: {
        parents: true
      }
    });

    containers.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));

    const podItemId = this.groupedItemId(this.itemId.toString());
    let path = this.hwType + '/pod?item_id=' + podItemId;
    menuItems.push(new MenuLink('Totals', path, 'pod', podItemId, true));

    for (const container of containers) {
      const groupedItemId = this.groupedItemId(container.item_id);
      let path = this.hwType + '/' + this.subsystem + '?item_id=' + groupedItemId;
      menuItems.push(new MenuLink(container.label, path, this.subsystem, groupedItemId));
    }
    this.children = menuItems;

    return menuItems;
  }
}

export class GroupFolder extends SubsystemFolder {
  subsystem: string = 'group';

  async getChildren() {
    let menuItems = [];

    const sGroup = await this.serverGroupRepository.findOne({
      where: {
        server_group_id: this.itemId,
        server_group_items: {
          isPrimary: true,
          _item: {
            deletedAt: IsNull(),
            hw_type: this.hwType,
            subsystem: 'cluster'
          }
        }
      },
      relations: {
        server_group_items: {
          _item: true
        }
      }
    });

    if (!sGroup) {
      return menuItems;
    }

    const clusters = sGroup.server_group_items.map(sgi => sgi._item).filter(item => item !== null);

    if (clusters.length) {
      menuItems.push(new MenuLink('Totals', this.hwType + '/group-totals?item_id=' + this.itemId, 'group', this.itemId, true));
    }

    clusters.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
    for (const cluster of clusters) {
      const groupedItemId = cluster.item_id + '&group_id=' + this.itemId;
      const path = this.hwType + '/cluster?ids=' + groupedItemId;
      menuItems.push(new MenuFolder(cluster.label, path, this.hwType, 'cluster', groupedItemId, genereteFolderType(this.hwType, ClusterFolder)));
    }
    this.children = menuItems;

    return menuItems;
  }
}

export class KPage extends UniversalGroupAbstractPage {
  hwType: string = 'kubernetes';
  rootFolder: Newable<UniversalGroupAbstractFolder> = RootFolder;

  async getGroupItemIds(subsystem: string): Promise<string[]> {
    return (await this.groupItemsRepository.find({
      where: {
        server_group_id: this.itemId,
        _item: {
          deletedAt: IsNull(),
          hw_type: this.hwType,
          subsystem: subsystem
        }
      },
      relations: {
        _item: true
      }
    })).map(sgi => sgi.item_id);
  }
}

export abstract class ItemPage extends KPage {
  subsystem: string;
}

export class ConfigurationPage extends KPage {
  title: string = "Configuration";

  async getPage() {
    let title = "Configuration";

    let tabs: Tab[] = [];

    let nodes = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: "node",
      },
    });

    const configurationNodeTable = new ConfigurationTable(
      nodes.map(node => node.item_id),
      ["kubeletVersion", "containerRuntimeVersion", "architecture", "osImage"],
      ["cluster"]
    );
    configurationNodeTable.setItemLabel("Node");
    configurationNodeTable.sortByColumn(0, "desc");
    configurationNodeTable.setAcl(this.request);

    tabs.push({
      title: "Node",
      content: [await configurationNodeTable.generate()],
    });

    let pods = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: "pod",
      },
    });

    const configurationPodTable = new ConfigurationTable(
      pods.map(pod => pod.item_id),
      ["status", "podIP"],
      ["cluster", "namespace"]
    );
    configurationPodTable.setItemLabel("Pod");
    configurationNodeTable.sortByColumn(0, "desc");
    configurationPodTable.setAcl(this.request);

    tabs.push({
      title: "Pod",
      content: [await configurationPodTable.generate()],
    });

    let storageClasses = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: "storageclass",
      },
    });

    const configurationTableStorageClasses = new ConfigurationTable(
      storageClasses.map(sc => sc.item_id),
      ["provisioner", "reclaimPolicy", "volumeBindingMode"],
      ["cluster"]
    );
    configurationTableStorageClasses.setItemLabel("Storage Class");
    configurationTableStorageClasses.setAcl(this.request);

    tabs.push({
      title: "Storage Classes",
      content: [await configurationTableStorageClasses.generate()],
    });

    let volumes = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: "persistentvolume",
      },
    });

    const configurationTablePersistentVolumes = new ConfigurationTable(
      volumes.map(volume => volume.item_id),
      ["capacity", "volumeMode", "storageClassName", "status"],
      ["cluster"]
    );
    configurationTablePersistentVolumes.setItemLabel("Persistent Volume");
    configurationTablePersistentVolumes.setAcl(this.request);

    tabs.push({
      title: "Persistent Volumes",
      content: [await configurationTablePersistentVolumes.generate()],
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

  export class ClustertotalsPage extends ItemPage {
    withItemId = true;

    async getClusterIds(): Promise<string[]> {
      return [this.itemId];
    }

    async getClusterTotalsTabs(clusterIds: string[]): Promise<Tab[]> {
      let tabs: Tab[] = [];

      const subsystems: { subsystem: string; label: string; }[] = [
        { subsystem: 'node', label: 'Node' },
        { subsystem: 'namespace', label: 'Namespace' },
        { subsystem: 'deployment', label: 'Deployment' },
        { subsystem: 'statefulset', label: 'Stateful Set' },
        { subsystem: 'daemonset', label: 'Daemon Set' },
      ];

      if (!clusterIds.length) {
        return tabs;
      }

      let items = await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: In(subsystems.map(s => s.subsystem)),
          parents: {
            parent: In(clusterIds),
          },
        },
        relations: {
          parents: true,
        },
      });

      let workLoads: { itemIds: string[]; labels: Record<string, GraphTablePropertyItem>; } = {
        itemIds: [],
        labels: {}
      };

      for (let subsys of subsystems) {
        const subsysItems = items.filter(item => item.subsystem === subsys.subsystem);
        if (subsysItems.length === 0) continue;

        const itemIds = subsysItems.map(item => item.item_id);
        tabs.push({
          title: subsys.label,
          content: [],
          subTabs: generateTabs(itemIds, subsys, workLoads, this.hwType === 'openshift'),
        });
      }

      // standalone pods
      const pods = await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: 'pod',
          parents: {
            parent: In(clusterIds),
          },
          properties: {
            property_name: 'standalone',
            property_value: '1'
          }
        },
        relations: {
          parents: true,
          properties: true
        },
      });
      if (pods.length > 0) {
        tabs.push({
          title: 'Standalone Pods',
          content: [],
          subTabs: generateTabs(pods.map(pod => pod.item_id), { subsystem: 'pod', label: 'Pod' }, workLoads, this.hwType === 'openshift'),
        });
      }

      // workload summary
      tabs.push({
        title: 'Workload',
        content: [],
        subTabs: generateTabs([], { subsystem: 'workload', label: 'Item' }, workLoads, this.hwType === 'openshift'),
      });

      return tabs;
    }

    async getPage() {
      return new Page('Totals', await this.getClusterTotalsTabs(await this.getClusterIds()));
    }
  }

  export class GrouptotalsPage extends ClustertotalsPage {
    async getClusterIds(): Promise<string[]> {
      return this.getGroupItemIds('cluster');
    }
  }
export class NodePage extends ItemPage {
  subsystem: string = 'node';

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });

    let title = 'Node ' + (item !== null ? item.label : this.itemId);

    let tabs: Tab[] = [];
    const summary = await (new Summary(this.itemId, this.request)).gen();
    if (summary) {
      tabs.push(summary);
    }

    const tabFactory = new TabFactory(ClassKey.CONTAINER, HwTypeKey.KUBERNETES, this.subsystem, [this.itemId]);

    tabFactory.addSubtab('CPU', 'cpu-percent', 'CPU%', { metric: 'cpu_usage', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });
    tabFactory.addSubtab('CPU', 'cpu', 'CPU', [
      //new KubernetesMetrics.Metric('node', 'cpu_allocatable').getGraph(CHART_TYPE.area, false, 0, Color.metric.free),
      { metric: 'cpu', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.primary },
      { metric: 'cpu_capacity', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.cpu.available },
    ]);

    tabFactory.addSubtab('Memory', 'memory-percent', 'Memory %', { metric: 'memory_usage', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });
    tabFactory.addSubtab('Memory', 'memory', 'Memory', [
      //new KubernetesMetrics.Metric('node', 'memory_allocatable').getGraph(CHART_TYPE.area, false, 0, Color.metric.free),
      { metric: 'memory', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.primary },
      { metric: 'memory_capacity', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.memory.available },
    ]);

    tabFactory.addSubtab('Containers', 'containers-data', 'Data', [
      { metric: 'container_fs_reads_bytes', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.data.throughput.read },
      { metric: 'container_fs_writes_bytes', type: CHART_TYPE.line, stacked: false, order: -1, color: Color.metric.data.throughput.write },
    ]);
    tabFactory.addSubtab('Containers', 'containers-io', 'IO', [
      { metric: 'container_fs_reads', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.iops.read },
      { metric: 'container_fs_writes', type: CHART_TYPE.line, stacked: false, order: -1, color: Color.metric.iops.write },
    ]);
    tabFactory.addSubtab('Containers', 'containers-latency', 'Latency', [
      { metric: 'container_fs_read_latency', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.data.latency.read },
      { metric: 'container_fs_write_latency', type: CHART_TYPE.line, stacked: false, order: -1, color: Color.metric.data.latency.write },
    ]);
    tabFactory.addSubtab('Containers', 'containers-lan', 'LAN', [
      { metric: 'container_network_receive_bytes', type: CHART_TYPE.line, stacked: false, order: -1, color: Color.metric.network.throughput.read },
      { metric: 'container_network_transmit_bytes', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.network.throughput.write },
    ]);
    tabFactory.addSubtab('Containers', 'containers-size', 'Size', [
      { metric: 'container_fs_usage_bytes', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary },
      { metric: 'ephemeral_storage_capacity', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.data.capacity.available },
    ]);

    tabFactory.addTab('Pods', [
      //{ metric: 'pods_allocatable', type: CHART_TYPE.area, stacked: false, order: 0, color: Color.metric.free },
      { metric: 'pods', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.primary },
      { metric: 'pods_capacity', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.data.capacity.available },
    ], { tabId: 'pods' });

    tabs.push(...tabFactory.getTabs());

    this.page = new Page(title, tabs);
    return this.page;
  }
}

  export class TotalPage extends ItemPage {
    subsystem: string = 'deployment';
    subsystemLabel: string = 'Deployment';
    withItemId = true;
    childSubsystems?: { subsystem: string; label: string; }[];
    workloadPage: boolean = false;

    async getPage() {
      let item = await this.objectItemsRepository.findOneBy({
        hw_type: this.hwType,
        subsystem: this.subsystem,
        item_id: this.itemId,
      });

      let title = this.subsystemLabel + ' ' + (item !== null ? item.label : this.itemId);

      let tabs: Tab[] = [];
      const tabFactory = new TabFactory(ClassKey.CONTAINER, this.hwType === 'openshift' ? HwTypeKey.OPENSHIFT : HwTypeKey.KUBERNETES, this.subsystem, [this.itemId]);
      tabFactory.addTab('CPU', { metric: 'cpu', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary }, { tabId: 'cpu' });
      tabFactory.addTab('Memory', { metric: 'memory', type: CHART_TYPE.area, stacked: false, order: 0, color: Color.metric.primary }, { tabId: 'memory' });
      tabs.push(...tabFactory.getTabs());

      let workLoads: { itemIds: string[]; labels: Record<string, GraphTablePropertyItem>; } = {
        itemIds: [],
        labels: {}
      };

      if (this.childSubsystems) {
        let items = await this.objectItemsRepository.find({
          where: {
            hw_type: this.hwType,
            subsystem: In(this.childSubsystems.map(s => s.subsystem)),
            parents: {
              parent: this.itemId,
            },
          },
          relations: {
            parents: true,
          },
        });

        for (let subsys of this.childSubsystems) {
          if (subsys.subsystem === 'standalonepod') continue; // skip standalone pods here
          const subsysItems = items.filter(item => item.subsystem === subsys.subsystem);
          if (subsysItems.length === 0) continue;

          const itemIds = subsysItems.map(item => item.item_id);
          tabs.push({
            title: subsys.label,
            content: [],
            subTabs: generateTabs(itemIds, subsys, workLoads, this.hwType === 'openshift'),
          });
        }

        if (this.childSubsystems.find(s => s.subsystem === 'standalonepod')) {
          // standalone pods
          const pods = await this.objectItemsRepository.find({
            where: {
              hw_type: this.hwType,
              subsystem: 'pod',
              parents: {
                parent: this.itemId,
              },
              properties: {
                property_name: 'standalone',
                property_value: '1'
              }
            },
            relations: {
              parents: true,
              properties: true
            },
          });

          if (pods.length > 0) {
            tabs.push({
              title: 'Standalone Pods',
              content: [],
              subTabs: generateTabs(pods.map(pod => pod.item_id), { subsystem: 'pod', label: 'Pod' }, workLoads, this.hwType === 'openshift'),
            });
          }
        }
      }

      if (this.workloadPage) {
        tabs.push({
          title: 'Workload',
          content: [],
          subTabs: generateTabs([], { subsystem: 'workload', label: 'Item' }, workLoads, this.hwType === 'openshift'),
        });
      }

      const claim = await this.objectItemsRepository.findOneBy({
        hw_type: this.hwType,
        subsystem: 'persistentvolumeclaim',
        parents: {
          parent: this.itemId,
        },
      });
      if (claim) {
        tabs.push(
          await Topology.getTopologyRequestTab(this.hwType, this.subsystem, this.itemId)
        );
      }

      this.page = new Page(title, tabs);
      return this.page;
    }
  }

  export class NamespacePage extends TotalPage {
    subsystem: string = 'namespace';
    subsystemLabel: string = 'Namespace';
    withItemId = true;
    childSubsystems = [
      { subsystem: 'deployment', label: 'Deployment' },
      { subsystem: 'statefulset', label: 'Stateful Set' },
      { subsystem: 'daemonset', label: 'Daemon Set' },
      { subsystem: 'standalonepod', label: 'Pod' },
    ];
    workloadPage: boolean = true;
  }

  export class DeploymentPage extends TotalPage {
    subsystem: string = 'deployment';
    subsystemLabel: string = 'Deployment';
    withItemId = true;
    childSubsystems = [
      { subsystem: 'replicaset', label: 'Replica Set' },
    ]
  }

  export class StatefulsetPage extends TotalPage {
    subsystem: string = 'statefulset';
    subsystemLabel: string = 'Stateful Set';
    withItemId = true;
    childSubsystems = [
      { subsystem: 'pod', label: 'Pod' },
    ]
  }

  export class DaemonsetPage extends TotalPage {
    subsystem: string = 'daemonset';
    subsystemLabel: string = 'Daemon Set';
    withItemId = true;
    childSubsystems = [
      { subsystem: 'pod', label: 'Pod' },
    ];
  }

  export class ReplicasetPage extends TotalPage {
    subsystem: string = 'replicaset';
    subsystemLabel: string = 'Replica Set';
    withItemId = true;
    childSubsystems = [
      { subsystem: 'pod', label: 'Pod' },
    ];
}

  export class CronjobPage extends TotalPage {
    subsystem: string = 'cronjob';
    subsystemLabel: string = 'Cron Job';
    withItemId = true;
    childSubsystems = [
      { subsystem: 'job', label: 'Job' },
    ]
  }

  export class JobPage extends TotalPage {
    subsystem: string = 'job';
    subsystemLabel: string = 'Job';
    withItemId = true;
  }

export class PodPage extends ItemPage {
  subsystem: string = 'pod';
  withItemId = true;

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });

    let title = 'Pod ' + (item !== null ? item.label : this.itemId);

    let tabs: Tab[] = [];

    const summary = await new Summary(this.itemId, this.request).gen();
    if (summary) {
      tabs.push(summary);
    }

    const tabFactory = new TabFactory(ClassKey.CONTAINER, HwTypeKey.KUBERNETES, this.subsystem, [this.itemId]);

    tabFactory.addTab('CPU', [
      //{ metric: 'cpu_request', type: CHART_TYPE.area, stacked: false, order: 0, color: Color.metric.free },
      { metric: 'cpu', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.cpu.used },
      { metric: 'cpu_limit', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.cpu.total },
    ]);
    tabFactory.addTab('Memory', [
      //{ metric: 'memory_request', type: CHART_TYPE.area, stacked: false, order: 0, color: Color.metric.free },
      { metric: 'memory', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.primary },
      { metric: 'memory_limit', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.memory.available },
    ]);
    tabFactory.addTab('Processes', { metric: 'container_processes', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary });
    tabFactory.addTab('Containers Data', [
      { metric: 'container_fs_reads_bytes', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.data.throughput.read },
      { metric: 'container_fs_writes_bytes', type: CHART_TYPE.line, stacked: false, order: -1, color: Color.metric.data.throughput.write },
    ]);
    tabFactory.addTab('Containers IO', [
      { metric: 'container_fs_reads', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.data.throughput.read },
      { metric: 'container_fs_writes', type: CHART_TYPE.line, stacked: false, order: -1, color: Color.metric.data.throughput.write },
    ]);
    tabFactory.addTab('Containers LAN', [
      { metric: 'container_network_receive_bytes', type: CHART_TYPE.line, stacked: false, order: -1, color: Color.metric.network.throughput.read },
      { metric: 'container_network_transmit_bytes', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.network.throughput.write },
    ]);

    const containers = await this.objectItemsRepository.find({
      where: {
        subsystem: "container",
        parents: {
          parent: this.itemId,
        },
      },
      relations: {
        parents: true,
      },
    });

    if (containers.length >= 1) {
      const containerTabFactory = new TabFactory(ClassKey.CONTAINER, HwTypeKey.KUBERNETES, 'container', containers.map(item => item.item_id));
      const aggrOptions: TabOptions = { setAggregated: true, parent: { label: 'Pod', subsystem: 'pod' }, label: 'Container' };

      containerTabFactory.addTab('Containers IO Aggr.', [
        { metric: 'container_fs_reads', type: CHART_TYPE.area, stacked: true, order: -1 },
        { metric: 'container_fs_writes', type: CHART_TYPE.area, stacked: true, order: 0 },
      ], aggrOptions);

      containerTabFactory.addTab('Containers Data Aggr.', [
        { metric: 'container_fs_reads_bytes', type: CHART_TYPE.area, stacked: true, order: -1 },
        { metric: 'container_fs_writes_bytes', type: CHART_TYPE.area, stacked: true, order: 0 },
      ], aggrOptions);

      tabFactory.getTabs().push(...containerTabFactory.getTabs());
    }

    tabs.push(...tabFactory.getTabs());

    const claim = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: 'persistentvolumeclaim',
      parents: {
        parent: this.itemId,
      },
    });
    if (claim) {
      tabs.push(
        await Topology.getTopologyRequestTab(this.hwType, this.subsystem, this.itemId)
      );
    }

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class ContainerPage extends ItemPage {
  subsystem: string = 'container';

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });

    let title = 'Container ' + (item !== null ? item.label : this.itemId);

    let tabs: Tab[] = [];

    const podTabFactory = new TabFactory(ClassKey.CONTAINER, HwTypeKey.KUBERNETES, 'pod', [this.itemId]);
    podTabFactory.addTab('CPU', [
      //{ metric: 'cpu_request', type: CHART_TYPE.area, stacked: false, order: 0, color: Color.metric.free },
      { metric: 'cpu', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.primary },
      { metric: 'cpu_limit', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.cpu.available },
    ]);
    podTabFactory.addTab('Memory', [
      //{ metric: 'memory_request', type: CHART_TYPE.area, stacked: false, order: 0, color: Color.metric.free },
      { metric: 'memory', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.primary },
      { metric: 'memory_limit', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.memory.available },
    ]);
    tabs.push(...podTabFactory.getTabs());

    const containerTabFactory = new TabFactory(ClassKey.CONTAINER, HwTypeKey.KUBERNETES, 'container', [this.itemId]);
    containerTabFactory.addTab('Containers IO', [
      { metric: 'container_fs_reads', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.iops.read },
      { metric: 'container_fs_writes', type: CHART_TYPE.line, stacked: false, order: -1, color: Color.metric.iops.write },
    ]);
    containerTabFactory.addTab('Containers Data', [
      { metric: 'container_fs_reads_bytes', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.data.throughput.read },
      { metric: 'container_fs_writes_bytes', type: CHART_TYPE.line, stacked: false, order: -1, color: Color.metric.data.throughput.write },
    ]);
    containerTabFactory.addTab('Containers Latency', [
      { metric: 'container_fs_read_latency', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.data.latency.read },
      { metric: 'container_fs_write_latency', type: CHART_TYPE.line, stacked: false, order: -1, color: Color.metric.data.latency.write },
    ]);
    tabs.push(...containerTabFactory.getTabs());

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class HeatmapPage extends KPage {
  title: string = 'Heatmap';

  async getPage() {
    let title = 'Heatmap';

    let tabs: Tab[] = [];

    //Node heatmap
    tabs.push({
      title: "Node Heatmap",
      content: Object.values(await new Heatmap(this.hwType, "node", true).computedHeatmapBox(ClassKey.CONTAINER, this.request)),
    });

    // Node Table
    let nodeTable = new Table()
      .addHeader({ value: 'Node' })
      .addHeader({ value: 'CPU', unit: UNIT.percent, number: true, styleClass: 'heatmap' })
      .addHeader({ value: 'Memory', unit: UNIT.percent, number: true, styleClass: 'heatmap' })

    let nodes = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'node',
      },
      relations: {
        heatmaps: true,
      }
    });

    // ACL filter
    if (this.request) {
      const ids = await ACLCheck.filterItemsWithRequest(this.request, nodes.map(item => item.item_id));
      nodes = nodes.filter(item => ids.includes(item.item_id));
    }

    for (const node of nodes) {
      const cpu = node.heatmaps.find(heatmap => heatmap.metric === 'cpu_usage');
      const memory = node.heatmaps.find(heatmap => heatmap.metric === 'memory_usage');
      nodeTable.addRow([
        { order: 1, value: node.label, url: URL.generate(this.hwType, 'node', node.item_id) },
        { order: 2, value: cpu ? cpu.value : null },
        { order: 3, value: memory ? memory.value : null }
      ]);
    }

    nodeTable.sortByIndex(1);
    nodeTable.setBoxExport(`${this.hwType}-heatmap`);

    tabs.push({
      title: 'Node Table',
      content: [nodeTable.generateBox()],
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

  export class HealthstatusPage extends KPage {
    title: string = 'Health Status';

    async getPage() {
      let title = 'Health Status';
      let tabs = [];

      let healthStatus = new HealthStatus().getHsTableBoxByParameters("node", "container", "Node", this.hwType, "cluster");

      tabs.push({
        title: 'Health Status',
        content: [
          await healthStatus,
        ],
      });

      const clusters = await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: 'cluster',
        },
      });
      const itemIds = clusters.map(cluster => cluster.item_id);

      const tabFactory = new TabFactory(ClassKey.CONTAINER, HwTypeKey.KUBERNETES, 'cluster', itemIds);
      tabFactory.addTab('Events', { metric: 'events', type: CHART_TYPE.line, stacked: false }, { setAggregated: true, label: 'Cluster' });
      tabs.push(...tabFactory.getTabs());

      tabs.push(
        await EventWrapper.generateTab(ClassKey.CONTAINER, this.hwType, 'cluster', 'kube_event', undefined, 'Events detail')
      );

      return new Page(title, tabs);
    }
  }

  export class TopologyPage extends KPage {
    title: string = 'Topology';

    async getPage() {
      let title = 'Topology';
      let tabs: Tab[] = [];

      const item = this.itemId
        ? await this.objectItemsRepository.findOneBy({ item_id: this.itemId })
        : undefined;
      const topologyTab = await Topology.getTopologyRequestTab(this.hwType, item?.subsystem, this.itemId);

      tabs.push(topologyTab);

      this.page = new Page(title, tabs);
      return this.page;
    }
  }

export class TopPage extends KPage {
  title: string = 'POD TOP';

  async getPage() {
    const top = new Top();
    top.setSubsystem(this.hwType, 'pod');
    top.setParentSubsystem(['cluster', 'namespace']);

    const tabs = await top.genTabs();
    this.page = new Page(this.title, tabs);
    return this.page;
  }
}

export class PodoverviewPage extends KPage {
  title: string = 'POD Overview';

  async getPage() {
    const tabs = []

    const clusters = await this.objectItemsRepository.findBy({
      hw_type: this.hwType,
      subsystem: "cluster",
    });

    let overview = new Table()
      .addHeader({ value: "Cluster" })
      .addHeader({ value: "Running" })
      .addHeader({ value: "Pending" })
      .addHeader({ value: "Succeeded" })
      .addHeader({ value: "Failed" });

    const pods = await this.objectItemsRepository.find({
      relations: {
        properties: true,
        parents: {
          _parent: true,
        },
      },
      where: {
        hw_type: this.hwType,
        subsystem: "pod",
        parents: {
          _parent: {
            subsystem: In(["cluster", "namespace", "project"]),
          }
        }, properties: {
          property_name: "status",
        }
      },
    });

    for (const cluster of clusters) {
      const clusterPods = pods.filter(pod => pod.parents.find(parent => parent.parent === cluster.item_id) !== undefined);

      overview.addRow([
        {
          order: 0,
          value: cluster.label,
        },
        {
          order: 1,
          value: clusterPods.filter(
            pod =>
              pod.properties.find(property => property.property_name === "status" && property.property_value === "Running") !== undefined
          ).length,
        },
        {
          order: 2,
          value: clusterPods.filter(
            pod =>
              pod.properties.find(property => property.property_name === "status" && property.property_value === "Pending") !== undefined
          ).length,
        },
        {
          order: 3,
          value: clusterPods.filter(
            pod =>
              pod.properties.find(property => property.property_name === "status" && property.property_value === "Succeeded") !== undefined
          ).length,
        },
        {
          order: 4,
          value: clusterPods.filter(
            pod =>
              pod.properties.find(property => property.property_name === "status" && property.property_value === "Failed") !== undefined
          ).length,
        },
      ]);
    }

    overview.sortByIndex(0, false, true);

    let podTable = new Table()
      .addHeader({ value: "Pod" })
      .addHeader({ value: "Cluster" })
      .addHeader({ value: this.hwType == 'openshift' ? "Project" : "Namespace" })
      .addHeader({ value: "Status" });

    for (const pod of pods) {
      const cluster = pod.parents.find(parent => parent._parent.subsystem === "cluster");
      const namespace = pod.parents.find(parent => parent._parent.subsystem === "namespace" || parent._parent.subsystem === "project");
      const status = pod.properties.find(property => property.property_name === "status");

      if (status?.property_value === 'Succeeded') continue; // skip succeeded pods

      podTable.addRow([
        {
          order: 0,
          value: pod.label,
          url: new URL().generateFromObject(pod),
        },
        {
          order: 1,
          value: cluster ? cluster._parent.label : "",
          url: cluster ? new URL().generateFromObject(cluster._parent) : undefined,
        },
        {
          order: 2,
          value: namespace ? namespace._parent.label : "",
          url: namespace ? new URL().generateFromObject(namespace._parent) : undefined,
        },
        {
          order: 3,
          value: status ? status.property_value : "",
        },
      ]);
    }

    podTable.sortByIndex(0, false, true);

    tabs.push({
      title: "Overview",
      content: [
        {
          type: BOX_TYPE.TextBox,
          styleClass: TEXT_STYLE_CLASS.h2,
          text: "Overview",
        } as TextBox,
        overview.generateBox(),
        {
          type: BOX_TYPE.TextBox,
          styleClass: TEXT_STYLE_CLASS.h2,
          text: "All Pods",
        } as TextBox,
        {
          type: BOX_TYPE.TextBox,
          text: "Succeeded pods are not shown in the table as they are not relevant for troubleshooting.",
        } as TextBox,
        podTable.generateBox(),
      ],
    });

    this.page = new Page(this.title, tabs);
    return this.page;
  }
}

  export class AdvisorPage extends KPage {
    advisor = new Advisor(this.hwType);

    async getPage() {
      return this.advisor.getPage('node');
    }

    async getTab(tabName: string): Promise<Tab> {
      return await this.advisor.getTab(tabName, this.request, this.objectItemsRepository);
    }
  }
}
