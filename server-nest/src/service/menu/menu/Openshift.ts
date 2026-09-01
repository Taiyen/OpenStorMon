import { BOX_TYPE, CHART_TYPE, TEXT_STYLE_CLASS } from '@xormon/common/constants/pageResponse.constants';
import { MenuFolder, MenuItem, MenuLink, Newable } from '@xormon/common/menuResponse.dto';
import { ChartType, FourGraphBox, Metric, Page, Tab, TextBox } from '@xormon/common/pageResponse.dto';
import { getDataSource } from '@xormon/config/dataSource';
import { HostCfg } from '@xormon/entity/hostcfg.entity';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { ClassKey } from '@xormon/common/constants/class.constants'; import { MetricsWrapper } from '@xormon/service/metrics/MetricsWrapper';
import { Heatmap } from './Heatmap';
import { Top } from './Top';
import { ConfigurationTable } from './ConfigurationTable';
import { Table } from './Table';
import { URL } from './URL';
import { Color } from '@const/color.constants';
import { UNIT } from '@xormon/common/constants/subsystemMetricsResponse.constants';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import { AbstractFolder, AbstractPage } from './AbstractMenu';
import { Summary } from './Summary';
import { GraphBuilder } from "./GraphBuilder";
import { HealthStatus } from "./HealthStatus";
import { EventWrapper } from "./EventWrapper";
import { Kubernetes } from "./Kubernetes";
import { Topology } from "./Topology";


export namespace Openshift {
  export class Folder extends AbstractFolder {
    hwType: string = "openshift";
    hostcfgRepository = getDataSource().getRepository(HostCfg);
  }

  export class SubsystemFolder extends Folder {
    subsystem: string;
    itemId: string;

    constructor(itemId?: string) {
      super();
      if (itemId !== null) {
        this.itemId = itemId;
      }
    }
  }

  export class RootFolder extends Folder {
    async getChildren() {
      let menuItems = [];

      menuItems.push(new MenuLink("Heatmap", this.hwType + "/heatmap", "heatmap"));
      menuItems.push(new MenuLink("Configuration", this.hwType + "/configuration", "configuration"));
      menuItems.push(new MenuLink('Health Status', this.hwType + '/health-status', 'health-status'));
      menuItems.push(new MenuLink('Topology', this.hwType + '/topology', 'topology'));
      menuItems.push(new MenuLink("Pods TOP", this.hwType + "/pods-top", "pods-top"));
      menuItems.push(new MenuLink("Pods Overview", this.hwType + "/pod-overview", "pod-overview"));

      if (await this.objectItemsRepository.findOneBy({
        hw_type: this.hwType,
        subsystem: "vm"
      })) {
        menuItems.push(new MenuLink("VMs TOP", this.hwType + "/vms-top", "vms-top"));
      }

      let subsystem_cluster = "cluster";
      let clusters = await this.objectItemsRepository.findBy({
        hw_type: this.hwType,
        subsystem: subsystem_cluster,
      });
      for (let item of clusters) {
        let path = this.hwType + "/" + subsystem_cluster + "?ids=" + item.item_id;
        menuItems.push(new MenuFolder(item.label, path, this.hwType, subsystem_cluster, item.item_id, ClusterFolder));
      }
      this.children = menuItems;

      return menuItems;
    }

    async getChildrenAcl() {
      let menuItems = [];

      let subsystem_cluster = "cluster";
      let clusters = await this.objectItemsRepository.findBy({
        hw_type: this.hwType,
        subsystem: subsystem_cluster,
      });
      for (let item of clusters) {
        let path = this.hwType + "/" + subsystem_cluster + "?ids=" + item.item_id;
        menuItems.push(new MenuFolder(item.label, path, this.hwType, subsystem_cluster, item.item_id, ClusterFolder));
      }
      this.children = menuItems;
      return menuItems;
    }
  }

  export class ClusterFolder extends Kubernetes.ClusterFolder {
    hwType = "openshift";
  }

  export class NodeFolder extends Kubernetes.SubsystemItemsFolder {
    hwType = "openshift";
    subsystem: string = 'node';
  }

  export class ProjectsFolder extends Kubernetes.SubsystemPerItemFolderFolder {
    hwType = "openshift";
    subsystem: string = 'project';
    folderType: any = ProjectFolder;
  }

  export class NamespacesFolder extends ProjectsFolder { }

  export class ProjectFolder extends Kubernetes.NamespaceFolder {
    hwType = "openshift";
    subsystem = "project";

    async getChildren() {
      const menuItems = await super.getChildren();

      let vmCheck = await this.objectItemsRepository.findOne({
        where: {
          hw_type: this.hwType,
          subsystem: "vm",
          parents: {
            parent: this.itemId.toString(),
          },
        },
        relations: {
          parents: true,
        },
      });
      if (vmCheck) {
        let path = this.hwType + "/vms?ids=" + this.itemId;
        menuItems.push(new MenuFolder("VM", path, this.hwType, "vm", this.itemId, VmsFolder));
      }

      return menuItems;
    }
  }

  export class DeploymentFolder extends Kubernetes.DeploymentFolder {
    hwType = "openshift";
  }

  export class CronjobFolder extends Kubernetes.CronjobFolder {
    hwType = "openshift";
  }

  export class StatefulsetFolder extends Kubernetes.StatefulsetFolder {
    hwType = "openshift";
  }

  export class JobFolder extends Kubernetes.JobFolder {
    hwType = "openshift";
  }

  export class StatefulsetpodsFolder extends Kubernetes.StatefulsetpodsFolder {
    hwType = "openshift";
  }

  export class JobpodsFolder extends Kubernetes.JobpodsFolder {
    hwType = "openshift";
  }

  export class ReplicasetsFolder extends Kubernetes.ReplicasetsFolder {
    hwType = "openshift";
  }

  export class ReplicasetFolder extends Kubernetes.ReplicasetFolder {
    hwType = "openshift";
  }

  export class ReplicasetpodsFolder extends Kubernetes.ReplicasetpodsFolder {
    hwType = "openshift";
  }

  export class DaemonsetsFolder extends Kubernetes.DaemonsetsFolder {
    hwType = "openshift";
  }

  export class DaemonsetFolder extends Kubernetes.DaemonsetFolder {
    hwType = "openshift";
  }
  export class DaemonsetpodsFolder extends Kubernetes.DaemonsetpodsFolder {
    hwType = "openshift";
  }

  export class PodFolder extends Kubernetes.PodFolder {
    hwType = "openshift";
  }

  export class VmsFolder extends Kubernetes.SubsystemItemsFolder {
    hwType = "openshift";
    subsystem: string = "vm";
  }

  export class PodsFolder extends Kubernetes.PodsFolder {
    hwType: string = "openshift";
  }

  export class DeploymentsFolder extends Kubernetes.DeploymentsFolder {
    hwType: string = "openshift";
  }

  export class StatefulsetsFolder extends Kubernetes.StatefulsetsFolder {
    hwType: string = "openshift";
  }

  export class CronjobsFolder extends Kubernetes.CronjobsFolder {
    hwType: string = "openshift";
  }

  export class JobsFolder extends Kubernetes.JobsFolder {
    hwType: string = "openshift";
  }

  export class CronjobjobsFolder extends Kubernetes.CronjobjobsFolder {
    hwType: string = "openshift";
  }

  export class OPage extends AbstractPage {
    hwType: string = "openshift";
    rootFolder: Newable<AbstractFolder> = RootFolder;
  }

  export abstract class ItemPage extends OPage {
    subsystem: string;
    itemId: string;
    withItemId: boolean = true;
  }

  export class NodePage extends Kubernetes.NodePage {
    subsystem: string = "node";
    rootFolder: Newable<AbstractFolder> = RootFolder;
  }

  export class ClustertotalsPage extends Kubernetes.ClustertotalsPage {
    hwType: string = "openshift";
    rootFolder: Newable<AbstractFolder> = RootFolder;

    async getPage() {
      const page = await super.getPage();

      let vmsTab: Tab = {
        title: "VM",
        content: [],
        subTabs: [],
      };

      const vms = await this.objectItemsRepository.find({
        relations: {
          parents: true,
        },
        where: {
          subsystem: "vm",
          parents: {
            parent: this.itemId,
          },
        },
      });

      if (vms.length >= 1) {
        const vmIds = vms.map(vm => vm.item_id);

        vmsTab.subTabs.push({
          title: "CPU %",
          tabId: "vms-cpu-percent",
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [new Metrics.Metric("vm", "cpu_utilization_percent").getGraph(CHART_TYPE.line, false)],
              uuids: vmIds,
              aggregated: true,
              label: "VM",
            } as FourGraphBox,
          ],
        });

        vmsTab.subTabs.push({
          title: "CPU",
          tabId: "vms-cpu",
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [new Metrics.Metric("vm", "cpu_utilization_cores").getGraph(CHART_TYPE.area, true)],
              uuids: vmIds,
              aggregated: true,
              label: "VM",
            } as FourGraphBox,
          ],
        });

        vmsTab.subTabs.push({
          title: "Memory %",
          tabId: "vms-memory",
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [new Metrics.Metric("vm", "memory_usage").getGraph(CHART_TYPE.line, false)],
              uuids: vmIds,
              aggregated: true,
              label: "VM",
            } as FourGraphBox,
          ],
        });

        vmsTab.subTabs.push({
          title: "Memory",
          tabId: "vms-memory",
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [new Metrics.Metric("vm", "memory_used").getGraph(CHART_TYPE.area, true)],
              uuids: vmIds,
              aggregated: true,
              label: "VM",
            } as FourGraphBox,
          ],
        });

        vmsTab.subTabs.push({
          title: "Data",
          content: [
            new GraphBuilder(ClassKey.CONTAINER, HwTypeKey.OPENSHIFT, "vm")
              .addItems(vmIds)
              .addMetric("read", CHART_TYPE.area, true, -1)
              .addMetric("write", CHART_TYPE.area, true, 1)
              .setAggregated()
              .generateGraph(),
          ],
        });
        vmsTab.subTabs.push({
          title: "IO",
          content: [
            new GraphBuilder(ClassKey.CONTAINER, HwTypeKey.OPENSHIFT, "vm")
              .addItems(vmIds)
              .addMetric("read_io", CHART_TYPE.area, true, -1)
              .addMetric("write_io", CHART_TYPE.area, true, 1)
              .setAggregated()
              .generateGraph(),
          ],
        });
        vmsTab.subTabs.push({
          title: "Latency",
          content: [
            new GraphBuilder(ClassKey.CONTAINER, HwTypeKey.OPENSHIFT, "vm")
              .addItems(vmIds)
              .addMetric("read_latency", CHART_TYPE.line, false, -1)
              .addMetric("write_latency", CHART_TYPE.line, false, 1)
              .setAggregated()
              .generateGraph(),
          ],
        });
        vmsTab.subTabs.push({
          title: "LAN",
          content: [
            new GraphBuilder(ClassKey.CONTAINER, HwTypeKey.OPENSHIFT, "vm")
              .addItems(vmIds)
              .addMetric("network_receive_bytes", CHART_TYPE.area, true, -1)
              .addMetric("network_transmit_bytes", CHART_TYPE.area, true, 1)
              .setAggregated()
              .generateGraph(),
          ],
        });

        page.tabs.push(vmsTab);
      }

      return page;
    }
  }

  export class ProjectPage extends Kubernetes.NamespacePage {
    hwType: string = "openshift";
    subsystem: string = 'project';
    subsystemLabel: string = 'Project';
    childSubsystems = [
      { subsystem: 'deployment', label: 'Deployment' },
      { subsystem: 'statefulset', label: 'Stateful Set' },
      { subsystem: 'standalonepod', label: 'Pod' },
    ];
    rootFolder: Newable<AbstractFolder> = RootFolder;

    async getPage(): Promise<Page> {
      const page = await super.getPage();

      let vmsTab: Tab = {
        title: "VM",
        content: [],
        subTabs: [],
      };

      const vms = await this.objectItemsRepository.find({
        relations: {
          parents: true,
        },
        where: {
          subsystem: "vm",
          parents: {
            parent: this.itemId,
          },
        },
      });

      if (vms.length >= 1) {
        const vmIds = vms.map(vm => vm.item_id);

        vmsTab.subTabs.push({
          title: "CPU %",
          tabId: "vms-cpu-percent",
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [new Metrics.Metric("vm", "cpu_utilization_percent").getGraph(CHART_TYPE.line, false)],
              uuids: vmIds,
              aggregated: true,
              label: "VM",
            } as FourGraphBox,
          ],
        });

        vmsTab.subTabs.push({
          title: "CPU",
          tabId: "vms-cpu",
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [new Metrics.Metric("vm", "cpu_utilization_cores").getGraph(CHART_TYPE.area, true)],
              uuids: vmIds,
              aggregated: true,
              label: "VM",
            } as FourGraphBox,
          ],
        });

        vmsTab.subTabs.push({
          title: "Memory %",
          tabId: "vms-memory",
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [new Metrics.Metric("vm", "memory_usage").getGraph(CHART_TYPE.line, false)],
              uuids: vmIds,
              aggregated: true,
              label: "VM",
            } as FourGraphBox,
          ],
        });

        vmsTab.subTabs.push({
          title: "Memory",
          tabId: "vms-memory",
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [new Metrics.Metric("vm", "memory_used").getGraph(CHART_TYPE.area, true)],
              uuids: vmIds,
              aggregated: true,
              label: "VM",
            } as FourGraphBox,
          ],
        });

        vmsTab.subTabs.push({
          title: "Data",
          content: [
            new GraphBuilder(ClassKey.CONTAINER, HwTypeKey.OPENSHIFT, "vm")
              .addItems(vmIds)
              .addMetric("read", CHART_TYPE.area, true, -1)
              .addMetric("write", CHART_TYPE.area, true, 1)
              .setAggregated()
              .generateGraph(),
          ],
        });
        vmsTab.subTabs.push({
          title: "IO",
          content: [
            new GraphBuilder(ClassKey.CONTAINER, HwTypeKey.OPENSHIFT, "vm")
              .addItems(vmIds)
              .addMetric("read_io", CHART_TYPE.area, true, -1)
              .addMetric("write_io", CHART_TYPE.area, true, 1)
              .setAggregated()
              .generateGraph(),
          ],
        });
        vmsTab.subTabs.push({
          title: "Latency",
          content: [
            new GraphBuilder(ClassKey.CONTAINER, HwTypeKey.OPENSHIFT, "vm")
              .addItems(vmIds)
              .addMetric("read_latency", CHART_TYPE.line, false, -1)
              .addMetric("write_latency", CHART_TYPE.line, false, 1)
              .setAggregated()
              .generateGraph(),
          ],
        });
        vmsTab.subTabs.push({
          title: "LAN",
          content: [
            new GraphBuilder(ClassKey.CONTAINER, HwTypeKey.OPENSHIFT, "vm")
              .addItems(vmIds)
              .addMetric("network_receive_bytes", CHART_TYPE.area, true, -1)
              .addMetric("network_transmit_bytes", CHART_TYPE.area, true, 1)
              .setAggregated()
              .generateGraph(),
          ],
        });

        page.tabs.push(vmsTab);
      }

      return page;
    }
  }

  export class PodPage extends Kubernetes.PodPage {
    hwType: string = "openshift";
    rootFolder: Newable<AbstractFolder> = RootFolder;
  }

  export class VmPage extends ItemPage {
    subsystem: string = "vm";
    withItemId: boolean = true;

    async getPage() {
      let item = await this.objectItemsRepository.findOneBy({
        hw_type: this.hwType,
        subsystem: this.subsystem,
        item_id: this.itemId,
      });

      let title = "VM " + (item !== null ? item.label : this.itemId);

      let tabs: Tab[] = [];
      const summary = await (new Summary(this.itemId, this.request)).gen();
      if (summary) {
        tabs.push(summary);
      }

      tabs.push({
        title: "CPU%",
        content: [
          new GraphBuilder(ClassKey.CONTAINER, HwTypeKey.OPENSHIFT, "vm")
            .addItems([this.itemId])
            .addMetric("cpu_utilization_percent", CHART_TYPE.line, false)
            .setLabel("VM")
            .generateGraph(),
        ],
      });
      tabs.push({
        title: "CPU",
        content: [
          new GraphBuilder(ClassKey.CONTAINER, HwTypeKey.OPENSHIFT, "vm")
            .addItems([this.itemId])
            .addMetric("cpu_utilization_cores", CHART_TYPE.line, false)
            .setLabel("VM")
            .generateGraph(),
        ],
      });
      tabs.push({
        title: "Memory",
        content: [
          new GraphBuilder(ClassKey.CONTAINER, HwTypeKey.OPENSHIFT, "vm")
            .addItems([this.itemId])
            .addMetric("memory_used", CHART_TYPE.area, true, 0, Color.metric.memory.used)
            .addMetric("memory_free", CHART_TYPE.area, true, 1, Color.metric.memory.free)
            .addMetric("memory_total", CHART_TYPE.line, false, 1, Color.metric.memory.total)
            .generateGraph(),
        ],
      });
      const diskTab: Tab = {
        title: "Disk",
        content: [],
        subTabs: [],
      };

      diskTab.subTabs.push({
        title: "Data",
        content: [
          new GraphBuilder(ClassKey.CONTAINER, HwTypeKey.OPENSHIFT, "vm")
            .addItems([this.itemId])
            .addMetric("read", CHART_TYPE.line, false, -1, Color.metric.data.throughput.read)
            .addMetric("write", CHART_TYPE.line, false, 1, Color.metric.data.throughput.write)
            .generateGraph(),
        ],
      });
      diskTab.subTabs.push({
        title: "IO",
        content: [
          new GraphBuilder(ClassKey.CONTAINER, HwTypeKey.OPENSHIFT, "vm")
            .addItems([this.itemId])
            .addMetric("read_io", CHART_TYPE.line, false, -1, Color.metric.iops.read)
            .addMetric("write_io", CHART_TYPE.line, false, 1, Color.metric.iops.write)
            .generateGraph(),
        ],
      });
      diskTab.subTabs.push({
        title: "Latency",
        content: [
          new GraphBuilder(ClassKey.CONTAINER, HwTypeKey.OPENSHIFT, "vm")
            .addItems([this.itemId])
            .addMetric("read_latency", CHART_TYPE.line, false, -1, Color.metric.data.latency.read)
            .addMetric("write_latency", CHART_TYPE.line, false, 1, Color.metric.data.latency.write)
            .generateGraph(),
        ],
      });
      tabs.push(diskTab);
      tabs.push({
        title: "LAN",
        content: [
          new GraphBuilder(ClassKey.CONTAINER, HwTypeKey.OPENSHIFT, "vm")
            .addItems([this.itemId])
            .addMetric("network_receive_bytes", CHART_TYPE.line, false, -1, Color.metric.network.throughput.read)
            .addMetric("network_transmit_bytes", CHART_TYPE.line, false, 1, Color.metric.network.throughput.write)
            .generateGraph(),
        ],
      });

      this.page = new Page(title, tabs);
      return this.page;
    }
  }

  export class ConfigurationPage extends OPage {
    title: string = "Configuration";

    async getPage() {
      let title = "Configuration";

      let tabs: Tab[] = [];

      let nodes = await this.objectItemsRepository.find({
        where: {
          hw_type: "openshift",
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
          hw_type: "openshift",
          subsystem: "pod",
        },
      });

      const configurationPodTable = new ConfigurationTable(
        pods.map(pod => pod.item_id),
        ["status", "podIP"],
        ["cluster", "project"]
      );
      configurationPodTable.setItemLabel("Pod");
      configurationPodTable.sortByColumn(0, "desc");
      configurationPodTable.setAcl(this.request);

      tabs.push({
        title: "Pod",
        content: [await configurationPodTable.generate()],
      });

      let vms = await this.objectItemsRepository.find({
        where: {
          hw_type: "openshift",
          subsystem: "vm",
        },
      });

      if (vms.length > 0) {
        const configurationVMTable = new ConfigurationTable(
          vms.map(vm => vm.item_id),
          ["status", "machine", "os", "architecture", "cpu", "memory"],
          ["cluster", "project"]
        );
        configurationVMTable.setItemLabel("VM");
        configurationVMTable.sortByColumn(0, "desc");
        configurationVMTable.setAcl(this.request);

        tabs.push({
          title: "VM",
          content: [await configurationVMTable.generate()],
        });
      }

      let storageClasses = await this.objectItemsRepository.find({
        where: {
          hw_type: 'openshift',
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
          hw_type: 'openshift',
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

  export class PodoverviewPage extends Kubernetes.PodoverviewPage {
    hwType: string = "openshift";
    rootFolder: Newable<AbstractFolder> = RootFolder;
  }

  export class ContainerPage extends Kubernetes.ContainerPage {
    hwType: string = "openshift";
    rootFolder: Newable<AbstractFolder> = RootFolder;
  }

  export class DeploymentPage extends Kubernetes.DeploymentPage {
    hwType: string = "openshift";
    subsystem: string = 'deployment';
    subsystemLabel: string = 'Deployment';
    withItemId = true;
    childSubsystems = [
      { subsystem: 'replicaset', label: 'Replica Set' },
    ];
    rootFolder: Newable<AbstractFolder> = RootFolder;
  }

  export class StatefulsetPage extends Kubernetes.StatefulsetPage {
    hwType: string = "openshift";
    subsystem: string = 'statefulset';
    subsystemLabel: string = 'Stateful Set';
    withItemId = true;
    childSubsystems = [
      { subsystem: 'pod', label: 'Pod' },
    ];
    rootFolder: Newable<AbstractFolder> = RootFolder;
  }

  export class ReplicasetPage extends Kubernetes.ReplicasetPage {
    hwType: string = "openshift";
    subsystem: string = 'replicaset';
    subsystemLabel: string = 'Replica Set';
    withItemId = true;
    childSubsystems = [
      { subsystem: 'pod', label: 'Pod' },
    ];
    rootFolder: Newable<AbstractFolder> = RootFolder;
  }

  export class CronjobPage extends Kubernetes.CronjobPage {
    hwType: string = "openshift";
    subsystem: string = 'replicaset';
    subsystemLabel: string = 'Replica Set';
    withItemId = true;
    childSubsystems = [
      { subsystem: 'job', label: 'Job' },
    ];
    rootFolder: Newable<AbstractFolder> = RootFolder;
  }

  export class JobPage extends Kubernetes.JobPage {
    hwType: string = "openshift";
    subsystem: string = 'job';
    subsystemLabel: string = 'Job';
    withItemId = true;
    rootFolder: Newable<AbstractFolder> = RootFolder;
  }

  export class DaemonsetPage extends Kubernetes.DaemonsetPage {
    hwType: string = "openshift";
    subsystem: string = 'daemonset';
    subsystemLabel: string = 'Daemon Set';
    withItemId = true;
    rootFolder: Newable<AbstractFolder> = RootFolder;
  }

  export class HeatmapPage extends Kubernetes.HeatmapPage {
    hwType: string = "openshift";
    rootFolder: Newable<AbstractFolder> = RootFolder;

    async getPage() {
      const page = await super.getPage();

      page.tabs = [
        {
          title: "Node",
          content: [],
          subTabs: page.tabs.map(tab => {
            tab.title = tab.title.replace("Node ", "");
            return tab;
          })
        }
      ];

      // VM Table
      if (this.objectItemsRepository.findOneBy({
        hw_type: this.hwType,
        subsystem: "vm",
      })) {
        let vmTable = new Table()
          .addHeader({ value: "VM" })
          .addHeader({ value: "Project" })
          .addHeader({ value: "Node" })
          .addHeader({ value: "CPU", unit: UNIT.percent, number: true, styleClass: "heatmap" })
          .addHeader({ value: "Memory", unit: UNIT.percent, number: true, styleClass: "heatmap" });

        let vms = await this.objectItemsRepository.find({
          where: {
            hw_type: this.hwType,
            subsystem: "vm",
          },
          relations: {
            heatmaps: true,
            parents: {
              _parent: true,
            }
          },
        });

        // ACL filter
        if (this.request) {
          const ids = await ACLCheck.filterItemsWithRequest(
            this.request,
            vms.map(item => item.item_id)
          );
          vms = vms.filter(item => ids.includes(item.item_id));
        }

        for (const vm of vms) {
          const cpu = vm.heatmaps.find(heatmap => heatmap.metric === "cpu_utilization_percent");
          const memory = vm.heatmaps.find(heatmap => heatmap.metric === "memory_usage");
          const project = vm.parents.find(parent => parent._parent.subsystem === "project");
          const node = vm.parents.find(parent => parent._parent.subsystem === "node");
          vmTable.addRow([
            { order: 1, value: vm.label, url: URL.generate(this.hwType, "vm", vm.item_id) },
            { order: 2, value: project ? project._parent.label : '', url: project ? URL.generate(this.hwType, "project", project._parent.item_id) : undefined },
            { order: 3, value: node ? node._parent.label : '', url: node ? URL.generate(this.hwType, "node", node._parent.item_id) : undefined },
            { order: 4, value: cpu ? cpu.value : null },
            { order: 5, value: memory ? memory.value : null },
          ]);
        }

        vmTable.sortByIndex(1);
        vmTable.setBoxExport("openshift-vm-heatmap");

        //Node heatmap
        page.tabs.push({
          title: "VM",
          content: [],
          subTabs: [{
            title: "Heatmap",
            content: Object.values(await new Heatmap(this.hwType, "vm", true).computedHeatmapBox(ClassKey.CONTAINER, this.request))
          }, {
            title: "Table",
            content: [vmTable.generateBox()]
          }]
        });
      }

      return page;
    }
  }


  export class PodstopPage extends OPage {
    title: string = 'POD TOP';

    async getPage() {
      const top = new Top();
      top.setSubsystem('openshift', 'pod');
      top.setParentSubsystem(['cluster', 'project']);

      const tabs = await top.genTabs();
      this.page = new Page(this.title, tabs);
      return this.page;
    }
  }

  export class HealthstatusPage extends OPage {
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

      tabs.push({
        title: 'Events',
        content: [
          new GraphBuilder(ClassKey.CONTAINER, HwTypeKey.OPENSHIFT, 'cluster')
            .addItems(itemIds)
            .addMetric('events', CHART_TYPE.line, false)
            .setAggregated()
            .setLabel("Cluster")
            .generateGraph()
        ]
      });

      tabs.push(
        await EventWrapper.generateTab(ClassKey.CONTAINER, this.hwType, 'cluster', 'ocp_event', undefined, 'Events detail')
      );

      return new Page(title, tabs);
    }
  }

  export class TopologyPage extends OPage {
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

  export class VmstopPage extends OPage {
    title: string = 'VM TOP';

    async getPage() {
      const top = new Top();
      top.setSubsystem('openshift', 'vm');
      top.setParentSubsystem(['cluster', 'project']);

      const tabs = await top.genTabs();
      this.page = new Page(this.title, tabs);
      return this.page;
    }
  }

  export class Metrics {
    static Metric = class extends Metric {
      constructor(subsystem: string, metric: string) {
        super();
        this.metric = metric;
        const definition = MetricsWrapper.getMetric(ClassKey.CONTAINER, HwTypeKey.OPENSHIFT, subsystem, metric);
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
    };
  }
}
