import { SettingsItem } from '@dto/settings.dto';
import { getDataSource } from '@xormon/config/dataSource';
import { ObjectItem } from '@entity/objectItem.entity';
import { User } from '@entity/user.entity';
import { uiPathOf } from '@dto/ui-path';
import { windows } from 'rimraf';

interface ITransformed {
  [hw_type: string]: {
    [subsystem: string]: string;
  };
}

interface IMetricTransformed {
  [hw_type: string]: {
    [subsystem: string]: {
      [metric: string]: string;
    };
  };
}

interface IWithoutURL {
  [hw_type: string]: {
    [subsystem: string]: boolean;
  };
}

// Computed on copies of the item's own keys, so it never mutates the item.
export interface ItemPage {
  hw_type: string;
  page: string;
  /** May differ from the item's own id, e.g. an ESXi-side VM or a Morpheus cloud. */
  item_id: string;
}

export interface ItemUiLink extends ItemPage {
  class: string;
  ui_path: string;
}

export class URL {
  private objectItemsRepository = getDataSource().getRepository(ObjectItem);
  private static transformed: ITransformed = {
    vmware: {
      esxi: 'esxi-cpu',
      vcenter: 'vcenter-totals',
      cluster: 'cluster-totals',
      respool: 'resource-pool',
      esxi_vm: "vm"
    },
    power: {
      cmc: 'cmcconsoleconfiguration'
    },
    mainframe: {
      cpc: 'cpccpu'
    },
    //storage: {
    //  device: 'pool-io'
    //},
    storage: {
      device: 'device',
    },
    san: {
      device: 'device-totals'
    },
    lan: {
      device: 'device-totals',
    },
    fortigate: {
      device: 'device-totals',
      cpu: 'cpumemory',
      vpntunnel: 'vpntunnel',
    },
    paloalto: {
      device: 'device-totals',
      vpntunnel: 'vpntunnel',
    },
    f5loadbalancer: {
      device: 'device-totals',
    },
    fortiswitch: {
      // Mirror FortiGate: device URL lands on the Total page (Summary is its
      // first tab) so links from tables / topology rows open the FortiSwitch
      // overview instead of a raw data view.
      device: 'device-totals',
    },
    juniper: {
      // Device links (tables, configuration page) land on the Totals page,
      // whose first tab is the device Summary.
      device: 'device-totals',
    },
    kubernetes: {
      cluster: 'cluster-totals'
    },
    openshift: {
      cluster: 'cluster-totals'
    },
    nutanix: {
      cluster: 'cluster-host-totals'
    },
    proxmox: {
      cluster: 'cluster-node-totals'
    },
    sqlserver: {
      sqlsfolder: 'summary',
      db: 'capacity'
    },
    postgres: {
      dbfolders: 'summary',
      db: 'size'
    },
    oracledb: {
      instance: 'summary',
      menugroup: 'configuration',
      submenugroup: 'configuration',
      odbfolder: 'configuration',
      tablespace: 'tablespace-item',
      datafile: 'datafile-item',
      service: 'service-item',
      sqlstat: 'sqlstat-item',
      asmdiskgroup: 'asmdiskgroup-item',
      dataguard: 'dataguard-item',
      waitclass: 'waitclass-item',
    },
    db2: {
      bufferpool: '',
      dbfolder: 'summary',
      member: 'io'
    },
    mongodb: {
      cluster: 'summary',
      db: 'top-db',
      collection: 'top-collection',
    },
    gcloud: {
      project: "compute-totals",
      region: "region-compute-totals"
    },
    azure: {
      mgroup: "vm-mgroup-totals",
      subscription: "vm-subscription-totals",
      rgroup: "vm-rgroup-totals"
    },
    oraclevm: {
      server_pool: "server-pool-totals"
    },
    ovirt: {
      cluster: "cluster-totals",
      host_nic: "host-nic",
      storage_domain: "storage-domain-totals"
    },
    ibmcloud: {
      workspace: "workspace-configuration"
    },
    ibmtsm: {
      device: "device-overview",
      activity: "activity-item",
      "activity-capacity": "activity-item",
      node: "node-item",
      pool: "pool-item",
      library: "library-item",
      volume: "volume-item",
      drive: "drive-item",
    },
    netbackup: {
      node: "node-item",
      pool: "pool-item",
      volume: "volume-item",
      policy: "policy-item",
      stu: "stu-item",
      host: "host-item",
      mediaserver: "mediaserver-item",
      tape: "tape-item",
      tapepool: "tapepool-item",
      tapelibrary: "tapelibrary-item",
      tapedrive: "tapedrive-item",
      device: "device-overviews"
    },
    veeam: {
      device: "backupserver-totals",
      "health-status": "backupserver-health"
    },
    veeambr: {
      device: "device-totals",
      "health-status": "device-healthstatus"
    },
    hpeilo: {
      chassis: 'chassis-summary',
      device: 'summary',
      group: 'group-totals',
    },
    hpeoneview: {
      chassis: 'chassis-summary',
      device: 'summary',
      group: 'group-totals',
    },
    didrac: {
      chassis: 'chassis-summary',
      device: 'summary',
      group: 'group-totals',
    },
    dellome: {
      chassis: 'chassis-summary',
      device: 'summary',
      group: 'group-totals',
    },
    lxclarity: {
      chassis: 'chassis-summary',
      device: 'summary',
      group: 'group-totals',
    },
    supermicro: {
      chassis: 'chassis-summary',
      device: 'summary',
      group: 'group-totals',
    },
    cucsmanager: {
      device: "totals",
      equipmentchassis: "equipmentchassis-totals",
      computeblade: "computeblade-cpu",
      equipmentpsu: "equipmentpsu-performance",
      networkelement: "networkelement-system",
    },
    ibmts3500: {
      device: "device-overview",
      "health-status": "device-health-status"
    },
    ibmts4300: {
      device: "device-overview",
      logicallibrary: "logical-library-capacity",
      "health-status": "device-health-status"
    },
    ibmts4500: {
      device: "device-overview",
      frame: "frame-configuration",
      logicallibrary: "logical-library-capacity",
      "health-status": "device-health-status"
    },
    quantumscalar: {
      device: "device-overview",
      logicallibrary: "logical-library-capacity",
      "health-status": "device-health-status"
    },
    cyberneticsvtl: {
      device: "device-totals",
      logicallibrary: "logical-library-capacity",
      data_cartridge: "virtual-tape",
      pool: "pool-capacity",
      raid: "raid-configuration",
      storage_disk: "storage-disk-configuration",
      physical_library: "physical-library-configuration",
      physical_tape_drive: "physical-tape-drive-configuration",
      physical_tape: "physical-tape-configuration",
      "health-status": "device-health-status",
    },
    ibmts2900: {
      "health-status": "device-health-status",
      device: "device-overview"
    },
    commvault: {
      "health-status": "device-healthstatus",
      device: 'device-summary',
    },
    morpheus: {
      'health-status': 'health-status',
      device: 'appliance',
      host: 'host-detail',
      cluster: 'cluster-totals',
      instance: 'item',
      vm: 'item',
      volume: 'item',
      datastore: 'datastore',
      network: 'item',
      resourcePool: 'item',
      // No dedicated cloud detail page exists in Morpheus; the canonical landing for a cloud
      // entity is the Cluster Totals folder (sibling tabs: Hosts/VMs/Storage/Instances Totals).
      // Companion logic in generate()/generateFromObject() appends the '_clusters' suffix to
      // the item_id so the URL targets the _clusters folder, which is what the page expects.
      cloud: 'clusters-totals',
    },
    windows: {
      fixed_disk: "storage"
    },
    xenserver: {
      pool: "pool-host-totals"
    },
    solaris: {
      osagent: 'standalone'
    },
    fusioncompute: {
      cluster: 'cluster-totals',
      site: 'site-totals',
    },
  };

  // metric -> tab title on the target page (frontend selects tabs by title via #tab=)
  private static metricTab: IMetricTransformed = {
    san: {
      device: {
        'data_in': 'Data',
        'data_out': 'Data',
        'bits_data_in': 'Data',
        'bits_data_out': 'Data',
        'utilization_in': 'Data',
        'utilization_out': 'Data',
        'frames_in': 'Frame',
        'frames_out': 'Frame',
        'bb_credits': 'BB Credits',
        'total_errors': 'Error',
        'crc_errors': 'Error',
        'pcs_errors': 'Error',
        'enc_out': 'Error',
        'disc_c3': 'Error',
        'link_fail': 'Error',
        'loss_sync': 'Error',
        'cpu': 'System',
        'cpu_system': 'System',
        'memory': 'System',
        'memory_used': 'System',
        'memory_used_percent': 'System',
        'flash_memory_used_percent': 'System',
        'sfp_power_in': 'SFP Power',
        'sfp_power_out': 'SFP Power',
      }
    },
  };

  // Common configuration for tape libraries in withoutUrl
  private static readonly withoutUrlTapeLibraryConfig = {
    port: true,
    fcport: true,
    sasport: true,
    iostation: true,
    powersupply: true,
    ethernetport: true,
    library: true,
    robot: true,
    accessor: true,
    slot: true,
    event: true
  };

  // Common configuration for serversp in withoutUrl
  private static readonly withoutUrlServerSPConfig = {
    temperature: true,
    powersupply: true,
    system: true,
    manager: true,
    fibrechannel: true,
  };

  public static withoutUrl: IWithoutURL = {
    application: {
      task: true
    },
    truenascale: {
      // config-only subsystems (no detail/graph page) — never render an item link anywhere
      share: true,
      service: true,
      // Aggregate-only subsystems: the menu exposes them as totals pages keyed by the device
      // item_id, the per-item detail page does not exist. A generated item URL points at a page
      // whose getpath can't find the item, so it 404s (crawler flags it); the UI never uses it.
      system: true,
      iscsi: true,
      // Architecture placeholders with no page and no metrics of their own (memory/cache PERF
      // is stored under the system subsystem).
      memory: true,
      cache: true
    },
    synology: {
      // One synthetic "total" item. Totals graphs stay on system-io, keyed by the device
      // item_id. single is empty, so a per-item URL opens a page with no tabs.
      system: true,
    },
    timescaledb: {
      hw_type: true
    },
    database: {
      hw_type: true,
      subsystem: true
    },
    // Synthetic per-exporter/fixed-catalog items (netflow-collector, NetflowTraffic.ts) — the
    // whole NetFlow feature is one page with subsystem tabs, no per-item detail page to link to.
    netflow: {
      totals: true,
      bandwidth: true,
      protocol: true,
      application: true,
      qos: true,
    },
    linux: {
      job: true,
      san: true,
      lan: true,
      san_resp: true,
      sea: true,
      disk_total: true,
      fs: true,
      nfs_iostat: true,
      wlm: true,
      zfs_pool: true,
      zfs_volume: true,
      zfs_disk: true,
      pgs_device: true
    },
    vmware: {
      datastore_vm: true,
      ds_folder: true,
      fibrechannel: true
    },
    power: {
      hmc: true,
      physicalvolume: true,
      virtualfibrenpiv: true,
      virtual_network: true,
      virtual_switch: true,
      client_network_adapter: true,
      dedicated_vnic: true,
      sriov: true,
      sea_cfg: true,
      sea_trunk: true,
      sea_physical: true,
      linkaggregation: true,
      freelinkaggregation: true,
      ioadapter: true,
      ioslot: true,
      iobus: true,
      profileioslot: true,
      fs: true,
    },
    mainframe: {
      storage_volume: true,
      storage_group: true,
    },
    oraclevm: {
      server_interface: true,
      server_disk: true,
      vm_interface: true,
      vm_disk: true
    },
    nutanix: {
      host_vm: true,
      host_nic: true,
      storage_container_vm: true,
      vm_nic: true,
    },
    proxmox: {
      node_vm: true,
    },
    ovirt: {
      datacenter: true,
      vm_nic: true
    },
    aws: {
      region: true
    },
    compellent: {
      port_type: true
    },
    sancisco: {
      fabric: true
    },
    sanbrcd: {
      fabric: true
    },
    solaris: {
      fs: true,
      vnetcdom: true,
      netcdom: true,
      sancdom: true,
      netldom: true
    },
    windows: {
      domain: true,
      job: true,
	  net_adapter: true,
	  controller: true
    },
    as400: {
      asp: true,
      job: true,
      shrpool: true,
      lan: true
    },
    lancisco: {
      vlancfg: true,
      stackcfg: true,
      cpumemory: true,
      fexcfg: true,
      vsscfg: true,
      cpu: true,
      memory: true
    },
    firewallcisco: {
      vlancfg: true,
      stackcfg: true,
      cpumemory: true,
      fexcfg: true,
      vsscfg: true,
      cpu: true,
      memory: true
    },
    lanothers: {
      vlancfg: true,
      stackcfg: true,
      cpumemory: true,
      fexcfg: true,
      vsscfg: true,
      cpu: true,
      memory: true
    },
    fortigate: {
      certificate: true,
      // No per-neighbor detail pages; routing data lives in Configuration only.
      bgpneighbor: true,
      ospfneighbor: true,
      // Switch port is reachable only via rowLink from the parent managed
      // switch item page; never as a standalone menu entry.
      managedswitchport: true,
    },
    lan: {
      vlancfg: true,
      stackcfg: true,
      cpumemory: true,
      fexcfg: true,
      vsscfg: true,
      cpu: true,
      memory: true
    },
    fusioncompute: {
      // No dedicated FusionCompute network (DVSwitch) detail page exists yet;
      // omit its URL rather than link to a nonexistent page.
      network: true,
    },
    ibmcloud: {
      powerimage: true,
      vpcimage: true
    },
    morpheus: {
      instances: true,
      storage: true,
      clusters: true,
      hosts: true,
      volumes: true,
      datastores: true,
      networks: true,
      vms: true,
      resourcepools: true,
      // Single 'network' = per-VM / per-host interface object_items created by
      // VmProcessor / HostProcessor. They carry IP / MAC for search indexing but
      // have no dedicated detail page, so we must not generate URLs for them
      // (search.controller filters out items without a URL).
      network: true,
      // Volume/filesystem rows have no stable SPA menu path today -- omit URLs; search omits such hits.
      volume: true,
      filesystem: true,
    },
    hpeilo: { ...URL.withoutUrlServerSPConfig },
    hpeoneview: { ...URL.withoutUrlServerSPConfig },
    didrac: { ...URL.withoutUrlServerSPConfig },
    lxclarity: { ...URL.withoutUrlServerSPConfig },
    supermicro: { ...URL.withoutUrlServerSPConfig },
    dellome: { ...URL.withoutUrlServerSPConfig },
    qumulo: {
      node: true,
      drive: true,
    },
    ibmts3500: { ...URL.withoutUrlTapeLibraryConfig },
    tape: { ...URL.withoutUrlTapeLibraryConfig },
    ibmts4500: { ...URL.withoutUrlTapeLibraryConfig },
    ibmts4300: { ...URL.withoutUrlTapeLibraryConfig },
    ibmts2900: { ...URL.withoutUrlTapeLibraryConfig },
    cyberneticsvtl: {
      ...URL.withoutUrlTapeLibraryConfig,
      logicallibraries: true,
      data_cartridges: true,
      pools: true,
      replication: true,
      virtual_tape_quota: true,
      raids: true,
      storage_disks: true,
      physical_libraries: true,
      physical_tape_drives: true,
      physical_tapes: true,
    },
    quantumscalar: {
      ...URL.withoutUrlTapeLibraryConfig,
      tower: true,
      blade: true,
      magazine: true,
    },
    eseries: {
      snapshot: true,
    },
    dothill: {
      snapshot: true
    },
    oceanstor: {
      snapshot: true
    },
    pure: {
      snapshot: true
    },
    xenserver: {
      volume: true,
      lan: true
    },
    netapp: {
      snapshot: true
    },
    gpfs: {
      cluster: true
    },
    truenas: {
      system: true,
      iscsi: true,
      share: true,
      service: true,
      // Architecture placeholders with no page of their own — same as truenascale above.
      memory: true,
      cache: true,
    },
    veeam: {
      jobactivity: true
    },
    xormon: {
      customip: true
    },
    swiz: {
      pool_tier: true,
      child_pool_tier: true,
      volume_snapshot: true,
    },
    kubernetes: {
      storageclass: true,
      persistentvolume: true,
    },
    openshift: {
      storageclass: true,
      persistentvolume: true,
    }
  };

  public static groupHwTypes = {
    "lancisco": true,
    "lanothers": true,
    "fortigate": true,
    "paloalto": true,
    "firewallcisco": true,
    "f5loadbalancer": true
  };

  public static noHsPageDefaults = {
    'vmware': 'heatmap',
    'docker': 'heatmap',
    'openshift': 'heatmap',

    'azure': 'heatmap',
    'aws': 'heatmap',
    'gcloud': 'heatmap',
    'skytap': 'heatmap',

    'xenserver': 'heatmap',
    'proxmox': 'heatmap',
    'linux': 'heatmap',
    'ovirt': 'heatmap',
    'windows': 'heatmap',
    'solaris': 'heatmap',
    'oraclevm': 'heatmap',
    'mainframe': 'heatmap',
    'fusioncompute': 'heatmap',
    'as400': 'heatmap',
    'morpheus': 'heatmap',
  };

  static checkTransform(hwType: string, pageType: string, metric?: string): string {
    const skipCustomDevice = [
      'morpheus', 'ibmtsm', 'veeam', 'hpeilo', 'hpeoneview', 'didrac',
      'lxclarity', 'supermicro', 'dellome', 'netbackup', 'quantumscalar', 'cyberneticsvtl',
      'ibmts3500', 'ibmts4300', 'ibmts4500', 'commvault', 'ibmts2900', 'veeambr',
      'fortigate', 'fortiswitch', 'juniper', 'cucsmanager', 'paloalto', 'f5loadbalancer'
    ];  // usually this should be for class Backup, not sure yet, will revisit

    if (pageType === 'health-status' && this.noHsPageDefaults[hwType]) {
      return this.noHsPageDefaults[hwType];
    }

    if (pageType === 'device' && !skipCustomDevice.includes(hwType)) {
      if (['sanbrcd', 'sancisco', 'sannav', "sanbrcdrestapi"].includes(hwType)) {
        return this.transformed['san'][pageType];
      } else if (['lanothers', 'lancisco', 'firewallcisco', "lan"].includes(hwType)) {
        return this.transformed['lan'][pageType];
      } else {
        return this.transformed['storage'][pageType];
      }
    } else if (['lanothers', 'lancisco', 'firewallcisco', "lan"].includes(hwType)) {
      return this.transformed['lan'][pageType] ? this.transformed['lan'][pageType] : pageType;
    } else if (this.transformed[hwType] && this.transformed[hwType][pageType]) {
      return this.transformed[hwType][pageType];
    } else {
      return pageType;
    }
  }

  /** Tab title (hash-safe) to open for the given metric on the transformed page, if any. */
  static getMetricTab(hwType: string, pageType: string, metric?: string): string | undefined {
    if (!metric) return undefined;
    if (pageType === 'device' && ['sanbrcd', 'sancisco', 'sannav', 'sanbrcdrestapi'].includes(hwType)) {
      return this.metricTab['san']['device'][metric]?.replace(/\s/g, '');
    }
    return undefined;
  }

  static generate(hw_type: string, pageType: string, item_id?: string, metric?: string, tab?: string, groupId?: string, subTab?: string): string {
    if (this.withoutUrl[hw_type] && this.withoutUrl[hw_type][pageType]) {
      return null;
    }

    if (item_id?.startsWith("nohmc_")) {
      hw_type = "power";
      pageType = "agentstandalone";
    }

    if (item_id) {
      if (item_id === 'Linux_selfmonitoring') {
        return null;
      }

      // Morpheus cloud has no own detail page; clusters-totals is the canonical landing.
      // The page expects an item_id pointing at the _clusters folder, not the cloud item itself
      // (see MorpheusClustersTotalsPage / MorpheusTotalsBase.findChildItems).
      if (hw_type === 'morpheus' && pageType === 'cloud' && !item_id.endsWith('_clusters')) {
        item_id = `${item_id}_clusters`;
      }
      tab = tab ?? this.getMetricTab(hw_type, pageType, metric);
      pageType = this.checkTransform(hw_type, pageType, metric);
      return `/api/menu/v1/page/${hw_type}/${pageType}?item_id=${item_id}${groupId ? "&group_id=" + groupId : ""}${tab ? `#tab=${tab}` : ``}${subTab ? `&subTab=${subTab}` : ``}`;
      //return '/api/menu/v1/page/' + hw_type + '/' + pageType + '?item_id=' + item_id + ``;
    } else {
      return `/api/menu/v1/page/${hw_type}/${pageType}${groupId ? "?group_id=" + groupId : ""}${tab ? `#tab=${tab}` : ``}${subTab ? `&subTab=${subTab}` : ``}`;
      //return '/api/menu/v1/page/' + hw_type + '/' + pageType;
    }
  }

  // Same rules generateFromObject uses for its links, but on copies of the arguments.
  static pageOf(hw_type: string, subsystem: string, item_id: string): ItemPage | null {
    if (!hw_type || !subsystem || !item_id) {
      return null;
    }
    if (URL.withoutUrl[hw_type]?.[subsystem]) {
      return null;
    }

    let pageHwType = hw_type;
    let pageSubsystem = subsystem;
    let pageItemId = item_id;
    // The VM page of an ESXi-side VM expects the VM's own id, the part after the last "_vm_".
    if (subsystem === 'esxi_vm') {
      pageItemId = item_id.split('_vm_').at(-1);
    }
    // A POWER agent without an HMC opens on the standalone agent page of the power platform.
    if (pageItemId.startsWith('nohmc_')) {
      pageHwType = 'power';
      pageSubsystem = 'agentstandalone';
    }
    // A Morpheus cloud has no page of its own; its clusters folder is where the menu lands.
    if (pageHwType === 'morpheus' && pageSubsystem === 'cloud' && !pageItemId.endsWith('_clusters')) {
      pageItemId = `${pageItemId}_clusters`;
    }

    const page = URL.checkTransform(pageHwType, pageSubsystem);
    if (!page || !pageItemId) {
      return null;
    }
    return { hw_type: pageHwType, page, item_id: pageItemId };
  }

  // Class is the item's own unless the page moves platform (e.g. POWER agent w/o HMC); then classOf looks it up.
  static uiLinkOf(
    item: { class?: string | null; hw_type: string; subsystem: string; item_id: string },
    classOf?: (hw_type: string) => string | null | undefined,
  ): ItemUiLink | null {
    const page = URL.pageOf(item?.hw_type, item?.subsystem, item?.item_id);
    if (!page) {
      return null;
    }
    const pageClass = page.hw_type === item.hw_type
      ? item.class || classOf?.(page.hw_type)
      : classOf?.(page.hw_type);
    if (!pageClass) {
      return null;
    }
    const uiPath = uiPathOf(pageClass, page.hw_type, page.page, page.item_id);
    return uiPath ? { ...page, class: pageClass, ui_path: uiPath } : null;
  }

  async generateFromUUID(item_id: string): Promise<string> {
    const item = await this.objectItemsRepository.findOneBy({ item_id: item_id });
    return item ? '/api/menu/v1/page/' + item.hw_type + '/' + item.subsystem + '?item_id=' + item_id : null;
  }

  generateFromObject(item: ObjectItem, metric?: string, path?: string, user?: User, children?: ObjectItem, _pageType?: string): string {
    if (item) {
      if (URL.withoutUrl[item.hw_type] && URL.withoutUrl[item.hw_type][item.subsystem]) {
        return null;
      }

      if (item.item_id === 'Linux_selfmonitoring') {
        return null;
      }

      if (item.subsystem === "esxi_vm") {
        item.item_id = item.item_id.split("_vm_").at(-1);
      }

      if (item.item_id?.startsWith("nohmc_")) {
        item.hw_type = "power";
        item.subsystem = "agentstandalone";
      }

      let curItem = item;
      let itemId = item.item_id;

      const pageType = _pageType ? _pageType : URL.checkTransform(item.hw_type, item.subsystem, metric);
      const partURL = '/api/menu/v1/page/' + item.hw_type + '/' + pageType + '?item_id=';
      // Mirror the morpheus cloud handling from generate(): cloud landing page is clusters-totals
      // which lives under the _clusters folder of the cloud item.
      if (item.hw_type === 'morpheus' && item.subsystem === 'cloud' && !itemId.endsWith('_clusters')) {
        itemId = `${itemId}_clusters`;
        curItem = { ...curItem, item_id: itemId } as ObjectItem;
      }

      if (path) {
        itemId = curItem.item_id + "&group_id=" + path;
      }

      const metricTab = _pageType ? undefined : URL.getMetricTab(item.hw_type, item.subsystem, metric);
      return partURL + itemId + (metricTab ? `#tab=${metricTab}` : '');
    } else {
      return null;
    }
  }

  static createHsLink(_class: string, hw_type: string, alias: string, item_id: string, settings: SettingsItem) {
    if (!settings['ALERTING_XORMON_URL']) {
      return null;
    }
    if (!settings['ALERTING_XORMON_URL'].endsWith('/')) {
      settings['ALERTING_XORMON_URL'] += '/';
    }
    if (_class === "storage") {
      return settings['ALERTING_XORMON_URL'] + _class + "/device/" + alias + "/health-status?item_id=" + item_id;
    }
    if (item_id?.startsWith("nohmc_")) {
      return settings['ALERTING_XORMON_URL'] + _class + "/power/agentstandalone?item_id=" + item_id;
    }
    if (hw_type === 'power') {
      return settings['ALERTING_XORMON_URL'] + _class + "/type/" + hw_type + "/health-status";
    }
    const hsPage = URL.checkTransform(hw_type, 'health-status');
    return settings['ALERTING_XORMON_URL'] + _class + "/type/" + hw_type + "/" + hsPage + "?item_id=" + item_id;

  }
};
