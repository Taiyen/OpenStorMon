import { In } from 'typeorm';
import { NotFoundException } from '@nestjs/common';
import { CHART_TYPE, METRIC_AGGREGATE } from '@const/pageResponse.constants';
import { UNIT } from '@const/subsystemMetricsResponse.constants';
import { MenuClassFolder, MenuFolder, MenuItem, MenuLink, Newable } from '@dto/menuResponse.dto';
import { Page, Tab } from '@dto/pageResponse.dto';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import { Color } from '@const/color.constants';
import { HwTypeKey } from '@const/hwTypeKey.constants';
import { ClassKey } from '@const/class.constants';
import { Top } from './Top';
import { URL } from './URL';
import { Heatmap } from './Heatmap';
import { Overview } from './Overview';
import { Table } from './Table';
import { ConfigurationTable } from './ConfigurationTable';
import { AbstractFolder, AbstractPage } from './AbstractMenu';
import { CustomTop } from './CustomTop';
import { TabFactory } from './TabFactory';
import { createLazyContentURL } from './MenuDefinitions';
import { Summary } from './Summary';
import { Advisor } from './Advisor';
import { HealthStatus } from './HealthStatus';

export class FusioncomputeFolder extends AbstractFolder {
  hwType: string = 'fusioncompute';
}

export class FusioncomputeSubsystemFolder extends FusioncomputeFolder {
  subsystem: string;
  itemId: string;

  constructor(itemId?: string) {
    super();
    if (itemId !== null) {
      this.itemId = itemId.toString();
    }
  }
}

export class FusioncomputePage extends AbstractPage {
  hwType: string = 'fusioncompute';
  rootFolder: Newable<AbstractFolder> = FusioncomputeRootFolder;

  protected tabFactory(subsystem: string, itemIds: string[]): TabFactory {
    return new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.FUSIONCOMPUTE, subsystem, itemIds);
  }
}

export abstract class FusioncomputeSingleItemPage extends FusioncomputePage {
  subsystem: string;
  withItemId: boolean = true;
}

export class FusioncomputeHeatmapPage extends FusioncomputePage {
  title: string = 'Heatmap';

  async getPage() {
    let tabs: Tab[] = [];

    // vm
    tabs.push({
      title: 'VM',
      content:
        Object.values(await new Heatmap('fusioncompute', 'vm', true)
          .virtHeatmapBox(this.request))
      ,
    });

    let vmTable = new Table()
      .addHeader({ value: 'VM' })
      .addHeader({ value: 'Site' })
      .addHeader({ value: 'Cluster' })
      .addHeader({ value: 'Host' })
      .addHeader({ value: 'CPU', unit: UNIT.percent, number: true, styleClass: 'heatmap' })
      .addHeader({ value: 'Memory', unit: UNIT.percent, number: true, styleClass: 'heatmap' });

    let vms = await this.objectItemsRepository.find({
      where: {
        hw_type: 'fusioncompute',
        subsystem: 'vm'
      },
      relations: {
        heatmaps: true,
        parents: {
          _parent: true
        }
      }
    });

    vms = await ACLCheck.filterObjectItemsWithRequest(this.request, vms);

    for (const vm of vms) {
      const site = vm.parents.find(parent => parent._parent.subsystem === 'site');
      const cluster = vm.parents.find(parent => parent._parent.subsystem === 'cluster');
      const host = vm.parents.find(parent => parent._parent.subsystem === 'host');
      const cpu = vm.heatmaps.find(heatmap => heatmap.metric === 'cpu_utilization_percent');
      const memory = vm.heatmaps.find(heatmap => heatmap.metric === 'memory_used_percent');
      vmTable.addRow([
        { order: 0, value: vm.label, url: URL.generate('fusioncompute', 'vm', vm.item_id) },
        { order: 1, value: site ? site._parent.label : 'undefined' },
        { order: 2, value: cluster ? cluster._parent.label : 'undefined' },
        { order: 3, value: host ? host._parent.label : 'undefined' },
        { order: 4, value: cpu ? cpu.value : null },
        { order: 5, value: memory ? memory.value : null },
      ]);
    }

    vmTable.sortByIndex(4);
    vmTable.setBoxExport('fusioncompute_heatmap_vm_export');

    tabs.push({
      title: 'VM table',
      content: [vmTable.generateBox()],
    });

    // host
    tabs.push({
      title: 'Host',
      content:
        Object.values(await new Heatmap('fusioncompute', 'host', true)
          .virtHeatmapBox(this.request))
      ,
    });

    let hostTable = new Table()
      .addHeader({ value: 'Host' })
      .addHeader({ value: 'Site' })
      .addHeader({ value: 'Cluster' })
      .addHeader({ value: 'CPU', unit: UNIT.percent, number: true, styleClass: 'heatmap' })
      .addHeader({ value: 'Memory', unit: UNIT.percent, number: true, styleClass: 'heatmap' });

    let hosts = await this.objectItemsRepository.find({
      where: {
        hw_type: 'fusioncompute',
        subsystem: 'host'
      },
      relations: {
        heatmaps: true,
        parents: {
          _parent: true
        }
      }
    });

    hosts = await ACLCheck.filterObjectItemsWithRequest(this.request, hosts);

    for (const host of hosts) {
      const site = host.parents.find(parent => parent._parent.subsystem === 'site');
      const cluster = host.parents.find(parent => parent._parent.subsystem === 'cluster');
      const cpu = host.heatmaps.find(heatmap => heatmap.metric === 'cpu_utilization_percent');
      const memory = host.heatmaps.find(heatmap => heatmap.metric === 'memory_used_percent');
      hostTable.addRow([
        { order: 0, value: host.label, url: URL.generate('fusioncompute', 'host', host.item_id) },
        { order: 1, value: site ? site._parent.label : 'undefined' },
        { order: 2, value: cluster ? cluster._parent.label : 'undefined' },
        { order: 3, value: cpu ? cpu.value : null },
        { order: 4, value: memory ? memory.value : null },
      ]);
    }

    hostTable.sortByIndex(3);

    tabs.push({
      title: 'Host table',
      content: [hostTable.generateBox()],
    });

    this.page = new Page(this.title, tabs);
    return this.page;
  }
}

export class FusioncomputeConfigurationPage extends FusioncomputePage {
  title: string = 'Configuration';
  pageType: string = 'configuration';

  private async buildClusterTab(): Promise<Tab> {
    const clusters = await this.objectItemsRepository.findBy({ hw_type: HwTypeKey.FUSIONCOMPUTE, subsystem: 'cluster' });
    const clusterTable = new ConfigurationTable(clusters.map(item => item.item_id), ['cpu_speed_total', 'cpu_allocated_mhz', 'memory_total', 'memory_allocated', 'ha_enabled', 'drs_enabled'], ['site']);
    clusterTable.setAcl(this.request);
    clusterTable.setItemLabel('Cluster');
    return { title: 'Cluster', content: [await clusterTable.generate()] };
  }

  private async buildHostTab(): Promise<Tab> {
    const hosts = await this.objectItemsRepository.findBy({ hw_type: HwTypeKey.FUSIONCOMPUTE, subsystem: 'host' });
    const hostTable = new ConfigurationTable(hosts.map(item => item.item_id), [
      'ip_address', 'cpu_model', 'cpu_count', 'memory_total', 'status', 'is_maintaining',
      'version', 'hypervisor', 'arch', 'cpu_vendor', 'os_vendor', 'ntp_servers', 'gpu_capacity',
      'datastore_total', 'datastore_used', 'multi_path_mode', 'is_failover_host',
    ], ['site', 'cluster']);
    hostTable.setAcl(this.request);
    hostTable.setItemLabel('Host');
    return { title: 'Host', content: [await hostTable.generate()] };
  }

  private async buildVmTab(): Promise<Tab> {
    const vms = await this.objectItemsRepository.findBy({ hw_type: HwTypeKey.FUSIONCOMPUTE, subsystem: 'vm' });
    const vmTable = new ConfigurationTable(vms.map(item => item.item_id), [
      'status', 'ip_address', 'mac_address', 'cpu_quantity', 'memory_actual', 'os', 'snapshot_count',
      'dr_status', 'rpo_status', 'init_sync_status', 'group', 'tools_version',
      'pv_driver_status', 'tools_install_status', 'is_template', 'is_link_clone', 'create_time',
    ], ['site', 'cluster', 'host']);
    vmTable.setAcl(this.request);
    vmTable.setItemLabel('VM');
    return { title: 'VM', content: [await vmTable.generate()] };
  }

  private async buildDatastoreTab(): Promise<Tab> {
    const datastores = await this.objectItemsRepository.findBy({ hw_type: HwTypeKey.FUSIONCOMPUTE, subsystem: 'datastore' });
    const datastoreTable = new ConfigurationTable(datastores.map(item => item.item_id), [
      'type', 'physical_size', 'cluster_size', 'storage_unit_name', 'host_connect_protocols', 'lock_type', 'refresh_time',
    ], ['site']);
    datastoreTable.setAcl(this.request);
    datastoreTable.setItemLabel('Datastore');
    return { title: 'Datastore', content: [await datastoreTable.generate()] };
  }

  private async buildNetworkTab(): Promise<Tab> {
    const dvSwitches = await this.objectItemsRepository.findBy({ hw_type: HwTypeKey.FUSIONCOMPUTE, subsystem: 'network' });
    const dvSwitchTable = new ConfigurationTable(dvSwitches.map(item => item.item_id), ['type', 'mtu', 'port_group_count', 'igmp_snooping', 'qos_type'], ['site']);
    dvSwitchTable.setAcl(this.request);
    dvSwitchTable.setItemLabel('DVSwitch');
    return { title: 'Network', content: [await dvSwitchTable.generate()] };
  }

  async getPage() {
    let tabs: Tab[] = [await this.buildClusterTab()];

    const lazyTitles: Record<string, string> = { host: 'Host', vm: 'VM', datastore: 'Datastore', network: 'Network' };
    for (const tabId of ['host', 'vm', 'datastore', 'network']) {
      tabs.push({ title: lazyTitles[tabId], lazyContent: createLazyContentURL(this.hwType, this.pageType, tabId) });
    }

    this.page = new Page(this.title, tabs);
    return this.page;
  }

  async getTab(tab: string): Promise<Tab> {
    switch (tab) {
      case 'host': return this.buildHostTab();
      case 'vm': return this.buildVmTab();
      case 'datastore': return this.buildDatastoreTab();
      case 'network': return this.buildNetworkTab();
      default: throw new NotFoundException();
    }
  }
}

export class FusioncomputeOverviewPage extends FusioncomputePage {
  title: string = 'Overview';

  async getPage() {
    let tabs: Tab[] = [];

    const overview = new Overview('fusioncompute');
    let hosts = await this.objectItemsRepository.findBy({ hw_type: HwTypeKey.FUSIONCOMPUTE, subsystem: 'host' });

    hosts = await ACLCheck.filterObjectItemsWithRequest(this.request, hosts);

    overview.addCategory('Host', hosts.map(item => {
      return {
        label: item.label,
        item_id: item.item_id
      };
    }));

    tabs.push({
      title: 'Host',
      content: [
        overview.form()
      ],
    });

    this.page = new Page(this.title, tabs);
    return this.page;
  }
}

export class FusioncomputeHealthstatusPage extends FusioncomputePage {
  title: string = 'Health Status';
  withItemId: boolean = true;

  async getPage() {
    let title = 'Health Status';
    let tabs = [];

    if (this.itemId) {
      const hs = new HealthStatus().setAcl(this.request);
      let healthStatus = hs.getGlobalStatusHsBox('all', await hs.getGlobalStatus(undefined, undefined, undefined, [this.itemId]));
      tabs.push({
        title: 'Health Status',
        content: [await healthStatus],
      });
    } else {
      let healthStatus = new HealthStatus().getHsTableBoxByParameters("cluster", "virtualization", "Cluster", "fusioncompute");
      tabs.push({
        title: 'Health Status',
        content: [await healthStatus],
      });
    }

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class FusioncomputeTopPage extends FusioncomputePage {
  title: string = 'VM TOP';

  async getPage() {
    const top = new Top();
    top.setSubsystem('fusioncompute', 'vm');
    top.setParentSubsystem('site');
    top.setAcl(this.request);

    const tabs = await top.genTabs();

    const customTop = CustomTop.generateRequestBox(
      this.hwType,
      'vm',
      undefined,
      ['site'],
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

export class FusioncomputeRootFolder extends FusioncomputeFolder {

  async getChildren() {
    let menuItems = [];

    menuItems.push(new MenuLink('Heatmap', this.hwType + '/heatmap', 'heatmap'));
    menuItems.push(new MenuLink('Configuration', this.hwType + '/configuration', 'configuration'));
    menuItems.push(new MenuLink('Health Status', this.hwType + '/health-status', 'health-status'));
    menuItems.push(new MenuLink('Advisor', this.hwType + '/advisor', 'advisor'));

    const reportsFolder = new MenuClassFolder('Reports', 'reports', true);

    reportsFolder.children = [
      new MenuLink('Overview', this.hwType + '/overview', 'overview'),
      new MenuLink('VM TOP', this.hwType + '/top', 'top')
    ];
    menuItems.push(reportsFolder);

    menuItems.push(new MenuLink('divider', 'divider-' + this.hwType + '-reports', 'divider', 'divider-' + this.hwType + '-reports'));

    const sites = await this.objectItemsRepository.findBy({
      hw_type: this.hwType,
      subsystem: 'site'
    });

    sites.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));

    for (const site of sites) {
      let path = this.hwType + '/site?ids=' + site.item_id;
      menuItems.push(new MenuFolder(site.label, path, this.hwType, 'site', site.item_id, FusioncomputeSiteFolder));
    }

    this.children = menuItems;
    return menuItems;
  }

  async getChildrenAcl() {
    let menuItems = [];

    const sites = await this.objectItemsRepository.findBy({
      hw_type: this.hwType,
      subsystem: 'site'
    });

    sites.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));

    for (const site of sites) {
      let path = this.hwType + '/site?ids=' + site.item_id;
      menuItems.push(new MenuFolder(site.label, path, this.hwType, 'site', site.item_id, FusioncomputeSiteFolder));
    }

    this.children = menuItems;
    return menuItems;
  }
}

export class FusioncomputeSiteFolder extends FusioncomputeSubsystemFolder {
  subsystem: string = 'site';

  async getChildren() {
    let menuItems = [];

    menuItems.push(
      new MenuLink(
        'Totals',
        this.hwType + '/site-totals' + '?item_id=' + this.itemId,
        'site-totals',
        this.itemId
      )
    );

    const clusters = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'cluster',
        parents: {
          parent: this.itemId
        }
      }, relations: {
        parents: true
      }
    });

    clusters.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));

    for (const cluster of clusters) {
      let path = this.hwType + '/cluster?ids=' + cluster.item_id;
      menuItems.push(new MenuFolder(cluster.label, path, this.hwType, 'cluster', cluster.item_id, FusioncomputeClusterFolder));
    }

    menuItems.push(new MenuFolder('Datastore', this.hwType + '/datastore?ids=' + this.itemId, this.hwType, 'datastore', this.itemId, FusioncomputeDatastoreFolder));

    this.children = menuItems;
    return menuItems;
  }

  async getChildrenAcl() {
    let menuItems = [];

    const clusters = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'cluster',
        parents: {
          parent: this.itemId
        }
      }, relations: {
        parents: true
      }
    });

    clusters.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));

    for (const cluster of clusters) {
      let path = this.hwType + '/cluster?ids=' + cluster.item_id;
      menuItems.push(new MenuFolder(cluster.label, path, this.hwType, 'cluster', cluster.item_id, FusioncomputeClusterFolder));
    }

    this.children = menuItems;
    return menuItems;
  }
}

export class FusioncomputeClusterFolder extends FusioncomputeSubsystemFolder {
  subsystem: string = 'cluster';

  async getChildren(): Promise<MenuItem[]> {
    let menuItems = [];

    menuItems.push(
      new MenuLink(
        'Totals',
        this.hwType + '/cluster-totals' + '?item_id=' + this.itemId,
        this.subsystem + '-totals',
        this.itemId
      )
    );
    menuItems.push(new MenuLink('Health Status', this.hwType + '/health-status?item_id=' + this.itemId, 'health-status', this.itemId));

    menuItems.push(
      new MenuFolder('Hosts', this.hwType + '/host?ids=' + this.itemId, this.hwType, 'host', this.itemId, FusioncomputeHostFolder)
    );

    menuItems.push(
      new MenuFolder('VM', this.hwType + '/vm?ids=' + this.itemId, this.hwType, 'vm', this.itemId, FusioncomputeVmFolder)
    );

    this.children = menuItems;
    return menuItems;
  }

  async getChildrenAcl() {
    let menuItems = [];

    menuItems.push(
      new MenuFolder('VM', this.hwType + '/vm?ids=' + this.itemId, this.hwType, 'vm', this.itemId, FusioncomputeVmFolder)
    );
    this.children = menuItems;
    return menuItems;
  }
}

export class FusioncomputeHostFolder extends FusioncomputeSubsystemFolder {
  subsystem: string = 'host';

  async getChildren() {
    let menuItems = [];

    const hosts = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'host',
        parents: {
          parent: this.itemId
        }
      }, relations: {
        parents: true
      }
    });

    hosts.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));

    for (const host of hosts) {
      menuItems.push(
        new MenuLink(
          host.label,
          this.hwType + '/host' + '?item_id=' + host.item_id,
          'host',
          host.item_id
        )
      );
    }

    this.children = menuItems;
    return menuItems;
  }

  async getChildrenAcl() {
    return this.getChildren();
  }
}

export class FusioncomputeVmFolder extends FusioncomputeSubsystemFolder {
  subsystem: string = 'vm';

  async getChildren() {
    let menuItems = [];

    const vms = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'vm',
        parents: {
          parent: this.itemId
        }
      }, relations: {
        parents: true
      }
    });

    vms.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));

    for (const vm of vms) {
      menuItems.push(
        new MenuLink(
          vm.label,
          this.hwType + '/vm' + '?item_id=' + vm.item_id,
          'vm',
          vm.item_id
        )
      );
    }

    this.children = menuItems;
    return menuItems;
  }

  async getChildrenAcl() {
    return this.getChildren();
  }
}

export class FusioncomputeDatastoreFolder extends FusioncomputeSubsystemFolder {
  subsystem: string = 'datastore';

  async getChildren() {
    let menuItems = [];

    const datastores = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'datastore',
        parents: {
          parent: this.itemId
        }
      }, relations: {
        parents: true
      }
    });

    datastores.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));

    for (const datastore of datastores) {
      menuItems.push(
        new MenuLink(
          datastore.label,
          this.hwType + '/datastore' + '?item_id=' + datastore.item_id,
          'datastore',
          datastore.item_id
        )
      );
    }

    this.children = menuItems;
    return menuItems;
  }
}

export class FusioncomputeClustertotalsPage extends FusioncomputeSingleItemPage {
  subsystem: string = 'cluster';
  withItemId = true;
  pageType: string = 'cluster-totals';

  private async getHosts() {
    return this.objectItemsRepository.find({
      where: { hw_type: this.hwType, subsystem: 'host', parents: { parent: this.itemId } },
      relations: { parents: true }
    });
  }

  private async getVms() {
    return this.objectItemsRepository.find({
      where: { hw_type: this.hwType, subsystem: 'vm', parents: { parent: this.itemId } },
      relations: { parents: true }
    });
  }

  private async buildCpuTab(): Promise<Tab> {
    const hosts = await this.getHosts();
    const tf = this.tabFactory('host', hosts.map(host => host.item_id));
    tf.addTab('CPU %', { metric: 'cpu_utilization_percent', type: CHART_TYPE.line, stacked: false, order: 0, aggregate: METRIC_AGGREGATE.items }, { tabId: 'cpu', setAggregated: true, label: 'Host' });
    return tf.getTabs()[0];
  }

  private async buildMemoryTab(): Promise<Tab> {
    const hosts = await this.getHosts();
    const tf = this.tabFactory('host', hosts.map(host => host.item_id));
    tf.addTab('Memory Used %', { metric: 'memory_used_percent', type: CHART_TYPE.line, stacked: false, order: 0, aggregate: METRIC_AGGREGATE.items }, { tabId: 'memory', setAggregated: true, label: 'Host' });
    return tf.getTabs()[0];
  }

  private async buildVmTab(): Promise<Tab> {
    const vms = await this.getVms();
    const tf = this.tabFactory('vm', vms.map(vm => vm.item_id));
    tf.addSubtab('VM', 'vmcpu', 'CPU %', { metric: 'cpu_utilization_percent', type: CHART_TYPE.line, stacked: false, order: 0, aggregate: METRIC_AGGREGATE.items }, { setAggregated: true, label: 'VM', parent: { label: 'Host', subsystem: 'host' } });
    tf.addSubtab('VM', 'vmmemory', 'Memory %', { metric: 'memory_used_percent', type: CHART_TYPE.line, stacked: false, order: 0, aggregate: METRIC_AGGREGATE.items }, { setAggregated: true, label: 'VM', parent: { label: 'Host', subsystem: 'host' } });
    tf.addSubtab('VM', 'vmdisk', 'Capacity', { metric: 'disk_used_percent', type: CHART_TYPE.line, stacked: false, order: 0, aggregate: METRIC_AGGREGATE.items }, { setAggregated: true, label: 'VM', parent: { label: 'Host', subsystem: 'host' } });
    tf.addSubtab('VM', 'vmlan', 'LAN', [
      { metric: 'nic_byte_in', type: CHART_TYPE.line, stacked: false, order: -1, aggregate: METRIC_AGGREGATE.items },
      { metric: 'nic_byte_out', type: CHART_TYPE.line, stacked: false, order: 1, aggregate: METRIC_AGGREGATE.items },
    ], { setAggregated: true, label: 'VM', parent: { label: 'Host', subsystem: 'host' } });
    return tf.getTabs()[tf.getTabs().length - 1];
  }

  private async buildLanTab(): Promise<Tab> {
    const hosts = await this.getHosts();
    const tf = this.tabFactory('host', hosts.map(host => host.item_id));
    tf.addTab('LAN', [
      { metric: 'nic_byte_in', type: CHART_TYPE.line, stacked: false, order: -1, aggregate: METRIC_AGGREGATE.items },
      { metric: 'nic_byte_out', type: CHART_TYPE.line, stacked: false, order: 1, aggregate: METRIC_AGGREGATE.items },
    ], { tabId: 'lan', setAggregated: true, label: 'LAN' });
    return tf.getTabs()[0];
  }

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'Cluster ' + (item !== null ? item.label : this.itemId);

    let tabs: Tab[] = [await this.buildCpuTab()];

    const lazyTitles: Record<string, string> = { memory: 'Memory %', vm: 'VM', lan: 'LAN' };
    for (const tabId of ['memory', 'vm', 'lan']) {
      tabs.push({ title: lazyTitles[tabId], lazyContent: createLazyContentURL(this.hwType, this.pageType, tabId, this.itemId) });
    }

    this.page = new Page(title, tabs);
    return this.page;
  }

  async getTab(tab: string): Promise<Tab> {
    switch (tab) {
      case 'cpu': return this.buildCpuTab();
      case 'memory': return this.buildMemoryTab();
      case 'vm': return this.buildVmTab();
      case 'lan': return this.buildLanTab();
      default: throw new NotFoundException();
    }
  }
}

export class FusioncomputeSitetotalsPage extends FusioncomputeSingleItemPage {
  subsystem: string = 'site';
  withItemId = true;
  pageType: string = 'site-totals';

  private async getClusterIds() {
    const clusters = await this.objectItemsRepository.find({
      where: { hw_type: this.hwType, subsystem: 'cluster', parents: { parent: this.itemId } },
      relations: { parents: true }
    });
    return clusters.map(cluster => cluster.item_id);
  }

  private async getHosts() {
    const clusterIds = await this.getClusterIds();
    return clusterIds.length ? this.objectItemsRepository.find({
      where: { hw_type: this.hwType, subsystem: 'host', parents: { parent: In(clusterIds) } },
      relations: { parents: true }
    }) : [];
  }

  private async getVms() {
    const clusterIds = await this.getClusterIds();
    return clusterIds.length ? this.objectItemsRepository.find({
      where: { hw_type: this.hwType, subsystem: 'vm', parents: { parent: In(clusterIds) } },
      relations: { parents: true }
    }) : [];
  }

  private async buildCpuTab(): Promise<Tab> {
    const hosts = await this.getHosts();
    const tf = this.tabFactory('host', hosts.map(host => host.item_id));
    tf.addTab('CPU %', { metric: 'cpu_utilization_percent', type: CHART_TYPE.line, stacked: false, order: 0, aggregate: METRIC_AGGREGATE.items }, { tabId: 'cpu', setAggregated: true, label: 'Host' });
    return tf.getTabs()[0];
  }

  private async buildMemoryTab(): Promise<Tab> {
    const hosts = await this.getHosts();
    const tf = this.tabFactory('host', hosts.map(host => host.item_id));
    tf.addTab('Memory Used %', { metric: 'memory_used_percent', type: CHART_TYPE.line, stacked: false, order: 0, aggregate: METRIC_AGGREGATE.items }, { tabId: 'memory', setAggregated: true, label: 'Host' });
    return tf.getTabs()[0];
  }

  private async buildVmTab(): Promise<Tab> {
    const vms = await this.getVms();
    const tf = this.tabFactory('vm', vms.map(vm => vm.item_id));
    tf.addSubtab('VM', 'vmcpu', 'CPU %', { metric: 'cpu_utilization_percent', type: CHART_TYPE.line, stacked: false, order: 0, aggregate: METRIC_AGGREGATE.items }, { setAggregated: true, label: 'VM', parent: { label: 'Host', subsystem: 'host' } });
    tf.addSubtab('VM', 'vmmemory', 'Memory %', { metric: 'memory_used_percent', type: CHART_TYPE.line, stacked: false, order: 0, aggregate: METRIC_AGGREGATE.items }, { setAggregated: true, label: 'VM' });
    return tf.getTabs()[tf.getTabs().length - 1];
  }

  private async buildCapacityTab(): Promise<Tab> {
    const datastores = await this.objectItemsRepository.find({
      where: { hw_type: this.hwType, subsystem: 'datastore', parents: { parent: this.itemId } },
      relations: { parents: true }
    });
    const datastoreIds = datastores.map(ds => ds.item_id);
    const tf = this.tabFactory('datastore', datastoreIds);

    if (datastoreIds.length === 1) {
      tf.addTab('Capacity', [
        { metric: 'used', type: CHART_TYPE.area, stacked: true, order: 0, color: Color.metric.data.capacity.used },
        { metric: 'free', type: CHART_TYPE.area, stacked: true, order: 1, color: Color.metric.data.capacity.free },
        { metric: 'total', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.data.capacity.available },
      ], { tabId: 'capacity' });
    } else {
      tf.addTab('Capacity used', { metric: 'used', type: CHART_TYPE.area, stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items }, { tabId: 'capacity', setAggregated: true, label: 'Datastore' });
    }

    return tf.getTabs()[0];
  }

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'Site ' + (item !== null ? item.label : this.itemId);

    let tabs: Tab[] = [await this.buildCpuTab()];

    const lazyTitles: Record<string, string> = { memory: 'Memory %', vm: 'VM', capacity: 'Capacity' };
    for (const tabId of ['memory', 'vm', 'capacity']) {
      tabs.push({ title: lazyTitles[tabId], lazyContent: createLazyContentURL(this.hwType, this.pageType, tabId, this.itemId) });
    }

    this.page = new Page(title, tabs);
    return this.page;
  }

  async getTab(tab: string): Promise<Tab> {
    switch (tab) {
      case 'cpu': return this.buildCpuTab();
      case 'memory': return this.buildMemoryTab();
      case 'vm': return this.buildVmTab();
      case 'capacity': return this.buildCapacityTab();
      default: throw new NotFoundException();
    }
  }
}

export class FusioncomputeHostPage extends FusioncomputeSingleItemPage {
  subsystem: string = 'host';
  pageType: string = 'host';

  private async getVms() {
    return this.objectItemsRepository.find({
      where: { hw_type: this.hwType, subsystem: 'vm', parents: { parent: this.itemId } },
      relations: { parents: true }
    });
  }

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'Host ' + (item !== null ? item.label : this.itemId);

    const vms = await this.getVms();
    const vmIds = vms.map(vm => vm.item_id);

    let tabs: Tab[] = [];
    const summary = await (new Summary(this.itemId, this.request)).gen();
    if (summary) {
      tabs.push(summary);
    }

    const tf = this.tabFactory('host', [this.itemId]);
    const vmTf = this.tabFactory('vm', vmIds);
    const lastTab = (factory: TabFactory) => factory.getTabs()[factory.getTabs().length - 1];

    tf.addTab('CPU %', { metric: 'cpu_utilization_percent', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary }, { tabId: 'cpu' });
    tabs.push(lastTab(tf));

    tf.addTab('Memory %', { metric: 'memory_used_percent', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.memory.used }, { tabId: 'memory' });
    tabs.push(lastTab(tf));

    tf.addTab('Capacity', { metric: 'disk_used_percent', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary }, { tabId: 'disk' });
    tabs.push(lastTab(tf));

    tf.addTab('Data', [
      { metric: 'disk_io_in', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
      { metric: 'disk_io_out', type: CHART_TYPE.line, stacked: false, order: -1, color: Color.metric.read },
    ], { tabId: 'diskdata' });
    tabs.push(lastTab(tf));

    tf.addTab('IO', [
      { metric: 'disk_io_write', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
      { metric: 'disk_io_read', type: CHART_TYPE.line, stacked: false, order: -1, color: Color.metric.read },
    ], { tabId: 'diskio' });
    tabs.push(lastTab(tf));

    tf.addSubtab('LAN', 'lan-data', 'Data', [
      { metric: 'nic_byte_in', type: CHART_TYPE.line, stacked: false, order: -1, color: Color.metric.read },
      { metric: 'nic_byte_out', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
    ]);
    tf.addSubtab('LAN', 'lan-packets', 'Packets', [
      { metric: 'nic_pkg_send', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
      { metric: 'nic_pkg_rcv', type: CHART_TYPE.line, stacked: false, order: -1, color: Color.metric.read },
    ]);
    tabs.push(lastTab(tf));

    // tf.addTab('VMs', [
    //   { metric: 'vm_running_count', type: CHART_TYPE.area, stacked: true, order: 0, color: Color.palette.blueDark },
    //   { metric: 'vm_count', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.total },
    // ], { tabId: 'vms' });
    // tabs.push(lastTab(tf));

    tf.addTab('Overcommitment', [
      { metric: 'cpu_mux_ratio', type: CHART_TYPE.line, stacked: false, order: -1, color: Color.metric.primary },
      { metric: 'memory_mux_ratio', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.secondary },
    ], { tabId: 'overcommit' });
    tabs.push(lastTab(tf));

    vmTf.addSubtab('VM', 'vmcpu', 'CPU %', { metric: 'cpu_utilization_percent', type: CHART_TYPE.line, stacked: false, order: 0, aggregate: METRIC_AGGREGATE.items }, { setAggregated: true, label: 'VM' });
    vmTf.addSubtab('VM', 'vmmemory', 'Memory %', { metric: 'memory_used_percent', type: CHART_TYPE.line, stacked: false, order: 0, aggregate: METRIC_AGGREGATE.items }, { setAggregated: true, label: 'VM' });
    vmTf.addSubtab('VM', 'vmdisk', 'Capacity', { metric: 'disk_used_percent', type: CHART_TYPE.line, stacked: false, order: 0, aggregate: METRIC_AGGREGATE.items }, { setAggregated: true, label: 'VM' });
    vmTf.addSubtab('VM', 'vmdiskio', 'IO', [
      { metric: 'disk_io_in', type: CHART_TYPE.line, stacked: false, order: 1, aggregate: METRIC_AGGREGATE.items },
      { metric: 'disk_io_out', type: CHART_TYPE.line, stacked: false, order: -1, aggregate: METRIC_AGGREGATE.items },
    ], { setAggregated: true, label: 'VM' });
    vmTf.addSubtab('VM', 'vmlan', 'LAN', [
      { metric: 'nic_byte_in', type: CHART_TYPE.line, stacked: false, order: -1, aggregate: METRIC_AGGREGATE.items },
      { metric: 'nic_byte_out', type: CHART_TYPE.line, stacked: false, order: 1, aggregate: METRIC_AGGREGATE.items },
    ], { setAggregated: true, label: 'VM' });
    tabs.push(lastTab(vmTf));

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class FusioncomputeVmPage extends FusioncomputeSingleItemPage {
  subsystem: string = 'vm';
  pageType: string = 'vm';

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'VM ' + (item !== null ? item.label : this.itemId);

    let tabs: Tab[] = [];
    const summary = await (new Summary(this.itemId, this.request)).gen();
    if (summary) {
      tabs.push(summary);
    }

    const tf = this.tabFactory('vm', [this.itemId]);
    const lastTab = (factory: TabFactory) => factory.getTabs()[factory.getTabs().length - 1];

    tf.addTab('CPU %', { metric: 'cpu_utilization_percent', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary }, { tabId: 'cpu' });
    tabs.push(lastTab(tf));

    tf.addTab('Memory', { metric: 'memory_used_percent', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.memory.used });
    tabs.push(lastTab(tf));

    tf.addTab('Capacity', { metric: 'disk_used_percent', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary }, { tabId: 'disk' });
    tabs.push(lastTab(tf));

    tf.addTab('Data', [
      { metric: 'disk_io_in', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
      { metric: 'disk_io_out', type: CHART_TYPE.line, stacked: false, order: -1, color: Color.metric.read },
    ], { tabId: 'diskdata' });
    tabs.push(lastTab(tf));

    tf.addTab('IO', [
      { metric: 'disk_wr_ios', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
      { metric: 'disk_rd_ios', type: CHART_TYPE.line, stacked: false, order: -1, color: Color.metric.read },
    ], { tabId: 'diskio' });
    tabs.push(lastTab(tf));

    tf.addTab('LAN', [
      { metric: 'nic_byte_in', type: CHART_TYPE.line, stacked: false, order: -1, color: Color.metric.read },
      { metric: 'nic_byte_out', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
    ], { tabId: 'lan' });
    tabs.push(lastTab(tf));

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class FusioncomputeAdvisorPage extends FusioncomputePage {
  advisor = new Advisor(this.hwType);

  async getPage() {
    return this.advisor.getPage('vm');
  }

  async getTab(tabName: string): Promise<Tab> {
    return this.advisor.getTab(tabName, this.request, this.objectItemsRepository);
  }
}

export class FusioncomputeDatastorePage extends FusioncomputeSingleItemPage {
  subsystem: string = 'datastore';
  pageType: string = 'datastore';

  private buildCapacityTab(): Tab {
    const tf = this.tabFactory('datastore', [this.itemId]);
    tf.addTab('Capacity', [
      { metric: 'used', type: CHART_TYPE.area, stacked: true, order: 0, color: Color.metric.data.capacity.used },
      { metric: 'free', type: CHART_TYPE.area, stacked: true, order: 1, color: Color.metric.data.capacity.free },
      { metric: 'total', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.data.capacity.available },
    ], { tabId: 'capacity' });
    return tf.getTabs()[0];
  }

  private async buildCapacityPercentTab(): Promise<Tab> {
    const tf = this.tabFactory('datastore', [this.itemId]);
    await tf.addTabWithPredictions(
      'Capacity %',
      { metric: 'capacity_used_percent', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.data.capacity.used },
      [{ metric: 'capacity_used_percent', color: Color.metric.data.capacity.used, frequency: '1d', command: 'predict_capacity', interval: 'year', max: 100 }],
      { tabId: 'capacity-percent' },
    );
    return tf.getTabs()[0];
  }

  private buildThroughputTab(): Tab {
    const tf = this.tabFactory('datastore', [this.itemId]);
    tf.addTab('Data', [
      { metric: 'read_per_second', type: CHART_TYPE.line, stacked: false, order: -1, color: Color.metric.read },
      { metric: 'write_per_second', type: CHART_TYPE.line, stacked: false, order: 1, color: Color.metric.write },
    ], { tabId: 'throughput' });
    return tf.getTabs()[0];
  }

  private buildLatencyTab(): Tab {
    const tf = this.tabFactory('datastore', [this.itemId]);
    tf.addTab('Latency', [
      { metric: 'await', type: CHART_TYPE.area, stacked: true, order: 0, color: Color.metric.primary },
      { metric: 'svctm', type: CHART_TYPE.area, stacked: true, order: 1, color: Color.metric.secondary },
      { metric: 'latency', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.total },
    ], { tabId: 'latency' });
    return tf.getTabs()[0];
  }

  // private buildActualCapacityTab(): Tab {
  //   const tf = this.tabFactory('datastore', [this.itemId]);
  //   tf.addTab('Actual Physical Capacity', [
  //     { metric: 'actual_free', type: CHART_TYPE.area, stacked: true, order: 1, color: Color.metric.data.capacity.free },
  //     { metric: 'actual_capacity', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.data.capacity.available },
  //   ], { tabId: 'actualcapacity' });
  //   return tf.getTabs()[0];
  // }

  private buildThinRateTab(): Tab {
    const tf = this.tabFactory('datastore', [this.itemId]);
    tf.addTab('Thin Provisioning', { metric: 'thin_rate', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.metric.primary }, { tabId: 'thinrate' });
    return tf.getTabs()[0];
  }

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'Datastore ' + (item !== null ? item.label : this.itemId);

    let tabs: Tab[] = [this.buildCapacityTab(), await this.buildCapacityPercentTab()];

    const lazyTitles: Record<string, string> = { throughput: 'Data', latency: 'Latency', thinrate: 'Thin Provisioning' };
    for (const tabId of ['throughput', 'latency', 'thinrate']) {
      tabs.push({ title: lazyTitles[tabId], lazyContent: createLazyContentURL(this.hwType, this.pageType, tabId, this.itemId) });
    }

    this.page = new Page(title, tabs);
    return this.page;
  }

  async getTab(tab: string): Promise<Tab> {
    switch (tab) {
      case 'capacity': return this.buildCapacityTab();
      case 'capacity-percent': return this.buildCapacityPercentTab();
      case 'throughput': return this.buildThroughputTab();
      case 'latency': return this.buildLatencyTab();
      // case 'actualcapacity': return this.buildActualCapacityTab();
      case 'thinrate': return this.buildThinRateTab();
      default: throw new NotFoundException();
    }
  }
}

