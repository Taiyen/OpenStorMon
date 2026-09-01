import { BOX_TYPE, CHART_TYPE, METRIC_AGGREGATE, TEXT_STYLE_CLASS, UNIT_PREFIX, GRAPH_INTERVAL } from '@xormon/common/constants/pageResponse.constants';
import { UNIT, SHORTCUT } from '@xormon/common/constants/subsystemMetricsResponse.constants';
import { MenuFolder, MenuItem, MenuLink, Newable } from '@xormon/common/menuResponse.dto';
import { ChartType, FourGraphBox, HeatmapBox, HtmlTextBox, MenuFormPageItem, Metric, MetricAggregate, Page, SingleGraphBox, SingleTimeRangeGraphBox, Tab, TextBox, TopologyRequestBox, TopologyRequestItem, LogRequestBox } from '@xormon/common/pageResponse.dto';
import { getDataSource } from '@xormon/config/dataSource';
import { ItemRelation } from '@xormon/entity/itemRelation.entity';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { ItemProperty } from '@xormon/entity/itemProperty.entity';
import { Color } from '@const/color.constants';
import { MetricsWrapper } from '@xormon/service/metrics/MetricsWrapper';
import { HealthStatus } from './HealthStatus';
import { Heatmap } from './Heatmap';
import { Mapping, MappingType } from './Mapping';
import { Overview } from './Overview';
import { Estimator } from './Estimator';
import { Table } from './Table';
import { Top } from './Top';
import { URL } from './URL';
import { Request } from 'express';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import { Prediction } from '@xormon/service/metrics/Prediction';
import { License } from '@xormon/config/License';
import { ClassKey } from '@xormon/common/constants/class.constants';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { getGroupFoldersMenu, UniversalGroupAbstractFolder, UniversalGroupAbstractPage } from './AbstractMenu';
import { Any, ILike, In, IsNull, Not, Repository } from 'typeorm';
import { ConfigurationDetection } from '@xormon/service/configuration/ConfigurationDetection';
import { Topology } from './Topology';
import { GraphBuilder } from './GraphBuilder';
import { ItemPropertiesWrapper } from '@xormon/service/configuration/ItemPropertiesWrapper';
import { Summary } from './Summary';
import { LogWrapper } from './LogWrapper';
import { createLazyContentURL } from './MenuDefinitions';
import { AgentMapping } from '@xormon/entity/agentMapping.entity';
import { ServerGroup } from '@xormon/entity/serverGroup.entity';
import { ServerGroupItems } from '@xormon/entity/serverGroupItems.entity';
import { CustomTop } from './CustomTop';
import { Advisor, errorNoAvailablePerfData } from './Advisor';
import { TopInterval } from '@xormon/common/exporter.dto';
import { generateHistoricalReportPage } from '@xormon/service/reporter/Reporter';
import { LinuxServerPage } from './Linux';
import { ConfigurationTable } from "./ConfigurationTable";


/**
 *---------------------------------------
 * HMC
 *---------------------------------------
 * TODO: prescribed Power metrics to separate file
 * TODO: possibilities of listing methods: servers vms + ACL (then separate)
 * TODO: Server configuration - global and local sources and names are the same => use same array
 *
 * TODO: ID relation names
 * TODO: better topology check
 *
 *---------------------------------------
 * CMC
 *---------------------------------------
 * TODO: reconsider metric names and usage
 * TODO: reconsider class names
 *
 * NICE TO HAVE:
 *
 * TODO: create Cmc.ts, move CMC classes there
 * TODO(?): add aggregated OS server view
 *
 *---------------------------------------
 *
 *  PowerOverviewPage
 *  PowerHeatmapPage
 *  PowerConfigurationPage
 *  PowerFilesystemPage
 *  PowerRmccheckPage
 *
 *  PowerTotalPage
 *  PowerServertotalPage
 *  PowerVmtotalPage
 *  PowerMultipathPage
 *  PowerPooltotalPage
 *  PowerSeatotalPage
 *  PowerFibertotalPage
 *  PowerGenerictotalPage
 *  PowerGenericvtotalPage
 *  PowerGenericvirtualtotalPage
 *  PowerGenericphysicaltotalPage
 *  PowerHeatotalPage
 *  PowerSharedstoragepooltotalPage
 *  PowerVirtualethernettotalPage
 *  PowerSriovlogicaltotalPage
 *  PowerSriovphysicaltotalPage
 *
 *  PowerHealthstatusPage
 *  PowerEstimatorPage
 *  PowerServersummaryPage
 *
 *---------------------------------------
 *
 *  CMC
 *    config - consoles pools
 *    total
 *
 *    console
 *      config - server, base
 *
 *      pool
 *        CPU
 *        Memory
 *
 *        Credits
 *        Metered Core Minutes
 *        Metered Memory Minutes
 *
 *        AIX
 *        IBMi
 *        Linux/VIOS
 *        RHEL
 *        RHCOS
 *        SLES
 *
 *      server
 *        CPU
 *        Memory
 *
 *        AIX
 *        IBMi
 *        Linux/VIOS
 *        RHEL
 *        RHCOS
 *        SLES
 *
 *
 *---------------------------------------
 *
 * CMC: classes:
 *
 *  PowerCmcFolder
 *
 *    PowerCmcconfigurationPage
 *    PowerCmctotalPage
 *
 *    PowerCmcconsoleFolder
 *
 *      PowerCmcconsoleconfigurationPage
 *
 *      PowerCmcconsolepoolFolder
 *        PowerCmcpoolPage
 *
 *      PowerCmcconsoleserverFolder
 *        PowerCmcserverPage
 *
 *
 *---------------------------------------
 *
 */

function getAvailableSubsystems() {
  return [
    { subsystem: 'server', label: 'Server', class: PowerServerFolder },
    { subsystem: 'vm', label: 'LPAR', class: PowerVmFolder },
    { subsystem: 'pool', label: 'Shared CPU Pool', class: PowerPoolFolder },
    { subsystem: 'resourcegroup', label: 'Resource Group', class: PowerResourcegroupFolder },
    //{ subsystem: 'mempool', label: 'Memory Pool' },
    { subsystem: 'fiber', label: 'SAN', class: PowerFiberFolder },
    { subsystem: 'sriovphysical', label: 'SR-IOV Physical', class: PowerSriovphysicalFolder },
    { subsystem: 'sriovlogical', label: 'SR-IOV Logical', class: PowerSriovlogicalFolder },
    { subsystem: 'sharedstoragepool', label: 'Storage Pool', class: PowerSharedstoragepoolFolder },
    { subsystem: 'LSDISK', label: 'Multipath' },
    { subsystem: 'filesystem', label: 'Filesystem' },
    { subsystem: 'errlog', label: 'ErrLog' },
    { subsystem: 'rmccheck', label: 'RMC Check' },
    { subsystem: 'genericvirtual', label: 'vSCSI', class: PowerGenericvirtualFolder },
    { subsystem: 'genericphysical', label: 'SAS', class: PowerGenericphysicalFolder },
    { subsystem: 'sea', label: 'SEA', class: PowerSeaFolder },
    { subsystem: 'generic', label: 'LAN', class: PowerGenericFolder },
    { subsystem: 'genericv', label: 'vLAN', class: PowerGenericvFolder },
    { subsystem: 'virtualethernet', label: 'Virtual Ethernet', class: PowerVirtualethernetFolder },
    { subsystem: 'hea', label: 'HEA', class: PowerHeaFolder },
    //{ subsystem: 'physicalvolume', label:  'Volume' },
    //{ subsystem: 'sea_trunk', label:  'SEA Trunk' },
    //{ subsystem: 'sea_physical', label:  'Backing SEA' },
    //{ subsystem: 'freelinkaggregation', label:  'Link Aggregation' },

    { subsystem: 'cmc', label: 'CMC', class: PowerCmcconsoleFolder },
    { subsystem: 'cmcpool', label: 'Pool', class: PowerCmcconsolepoolFolder },
    { subsystem: 'cmcserver', label: 'Server', class: PowerCmcconsoleserverFolder },
  ];
}

enum tableSystems {
  SPP,
  ResourceGroup,
  VLAN,
  vSwitch,
  SEA,
  Trunk,
  BackingSEA,
  SRIOV,
  SRIOVPhysical,
  SRIOVLogical,
  vNIC,
  Linkaggregation,
  FreeLinkaggregation,
  DISK,
  NPIV,
  clientNetworkAdapter,
  vSCSI,
}


function tableKeys(tableSystem: tableSystems) {
  if (tableSystem === tableSystems.VLAN) {
    return [
      //'NetworkName',
      'NetworkVLANID',
      'TaggedNetwork',
      'related_virtual_switch',
      'VswitchID',
    ];
  }
  else if (tableSystem === tableSystems.SPP) {
    return [
      'AvailableProcUnits',
      'ConfiguredProcUnits',
      'AssignedProcUnits',
      'MaximumProcessingUnits',
      'CurrentReservedProcessingUnits',
      'PendingReservedProcessingUnits',
    ];
  }
  else if (tableSystem === tableSystems.ResourceGroup) {
    return [
      'AffinityPriority',
      'ResourceGroupID',
      //'availableProcUnits',
      'assignedProcUnits',
      'configuredProcUnits',
      'CurrentAvailableProcessors',
      'CurrentProcessors',
      'CurrentProcessorsForAllOS',
      'CurrentProcessorsPerLinuxOrVIOS',
      'CurrentStealableProcessors',
      'borrowedProcUnits',
      'DeconfiguredProcessors',
      'PendingProcessors',
      'PendingProcessorsForAllOS',
      'PendingProcessorsPerLinuxOrVIOS',
    ];
  }
  else if (tableSystem === tableSystems.vSwitch) {
    return [
      'SwitchID',
      'SwitchMode',
    ];
  }
  else if (tableSystem === tableSystems.SEA) {
    return [
      'related_vios',
      'related_ethernet_adapter',
      'ConfigurationState',
      'PortVLANID',
      'ThreadModeEnabled',
      'QualityOfServiceMode',
      'JumboFramesEnabled',
      'HighAvailabilityMode',
      //'DeviceName',
      'UniqueDeviceID',
      'LargeSend',
      'QueueSize',
    ];
  }
  else if (tableSystem === tableSystems.Trunk) {
    return [
      'related_vios',
      'related_sea',
      'related_ethernet_adapter',
      //'DeviceName',
      //'VirtualSlotNumber',
      'PortVLANID',
      'VirtualSwitchID',
      'MACAddress',
      'AllowedOperatingSystemMACAddresses',
      'LocationCode',
      'TaggedVLANIDs'
    ];
  }
  else if (tableSystem === tableSystems.BackingSEA) {
    return [
      //'DeviceType',
      'related_vios',
      'related_sea',
      'State',
      //'IPInterfaceInterfaceName',
      'IPInterfaceIPAddress',
      'IPInterfaceSubnetMask',
      //'IPInterfaceState',
      'AdapterID',
      'PhysicalLocation',
      //'UniqueDeviceID',
      'Description',
    ];
  }
  else if (tableSystem === tableSystems.SRIOV) {
    return [
      //'PhysicalLocation',
      'AdapterState',
      //'IsFunctional',
      //'AdapterID' ,
      //'SRIOVAdapterID',
      //'MaximumLogicalPortsSupported',
      //'MaximumHugeDMALogicalPorts',
      //'AdapterMode',
      //'Personality',
      'Description',
    ];
  }
  else if (tableSystem === tableSystems.SRIOVPhysical) {
    return [
      'CurrentConnectionSpeed',
      'PhysicalPortID',
      'ConfiguredEthernetLogicalPorts',
      'LinkStatus',
      'ConfiguredMTU',
      'AllocatedCapacity',
    ];
  }
  else if (tableSystem === tableSystems.SRIOVLogical) {
    return [
      'related_vios',
      'related_lpar',
      'related_sriov',
      'related_sriov_physical',
    ];
  }
  else if (tableSystem === tableSystems.vNIC) {
    return [
      "PortVLANID",
      "PortVLANIDPriority",
      "AllowedVLANIDs",
      "MACAddress",
      "AllowedOperatingSystemMACAddresses",
      "DesiredMode",
      "AutoPriorityFailover",
      "DesiredCapacityPercentage",
      "DesiredMaxCapacityPercentage",
    ];
  }
  else if (tableSystem === tableSystems.Linkaggregation) {
    return [
      'ConfigurationState',
      'IPInterfaceName',
      'IPInterfaceState',
      'Mode',
      'HashMode',
      //'DeviceName',
      'JumboFrameEnabled',
      'NoLossFailoverEnabled',
      'Description',

      'RetryTime',
      'RetryCount',
      'UseAlternateAddress',
      'AlternateAddress',
      'AutoRecoveryEnabled',
    ];
  }
  else if (tableSystem === tableSystems.FreeLinkaggregation) {
    return [
      'DeviceName',
      'DeviceType',
      'PhysicalLocation',
      'UniqueDeviceID',
      'Description'
    ];
  }
  else if (tableSystem === tableSystems.DISK) {
    return [
      'related_vios',
      'VolumeState',
      'VolumeCapacity',
      'LocationCode',
      'Description'
    ];
  }
  else if (tableSystem === tableSystems.clientNetworkAdapter) {
    return [
      'MACAddress',
      'PortVLANID',
      'VirtualSwitchID',
      'related_virtual_switch',
      //'HCNID',
      //'LocalPartitionID',
      'VirtualSlotNumber',
      //'VirtualNetworks',

      'QualityOfServicePriorityEnabled',
      'AllowedOperatingSystemMACAddresses',
      'RequiredAdapter',
      'TaggedVLANSupported',
      'VariedOn',

      'LocationCode',
    ];
  }
  else if (tableSystem === tableSystems.vSCSI) {
    return [
      'AdapterName',
      'BackingDeviceName',
      'DiskCapacity',
      'DiskLabel',
      'DiskName',
      'AssociatedLogicalPartition',
      //'LocalPartitionID',
      'LocationCode',
      'RemoteLogicalPartitionID',
      'RemoteSlotNumber',
      'RequiredAdapter',
      'ServerLocationCode',
      'TargetName',
      'VirtualSlotNumber',
    ];
  }
  else if (tableSystem === tableSystems.NPIV) {
    return [
      'related_lpar',
      //'PartitionName', //assigned partition = LPAR
      //'ConnectingPartitionID',//to lpar name ideally
      'VirtualSlotNumber',
      'ConnectingVirtualSlotNumber',
      'related_vios',
      //'viosName',
      //REMOVED: 'LocationCode', - not useful, keep comment for reference
      'WWPNs',
      'PortName',
      'AvailablePorts',//phys port available ports
      'TotalPorts',//phys port total ports
      'WWPN',
    ];
  }
}

const cpu_avg_help = {
  url: "https://xormon.com/IBM-Power-CPU-monitoring.php",
  text: "How it works?",
};

const cpu_peak_help = {
  url: "https://xormon.com/max_vrs_average.php",
  text: "How it works?",
};

const interface_help = {
  url: "https://xormon.com/IBM-Power-adapters-monitoring.php",
  text: "How it works?",
};

const errlog_help = {
  url: "https://xormon.com/error-log-monitoring.php",
  text: "How it works?",
};

const hmc_log_help = {
  url: "https://xormon.com/error-log-monitoring.php#HMC",
  text: "How it works?",
};

const multipath_help = {
  url: "https://xormon.com/multipath.php",
  text: "How it works?",
};

const filesystem_help = {
  url: "https://xormon.com/filesystem-monitoring.php",
  text: "How it works?",
};

const estimator_help = {
  url: "https://xormon.com/IBM-Power-CPU-Workload-Estimator.php",
  text: "How it works?",
};

export class PowerPage extends UniversalGroupAbstractPage {
  //CMCListing = new CMCListing; // to CMCPage
  hwType: string = 'power';
  page: Page;
  withItemId: boolean = false;
  rootFolder: Newable<UniversalGroupAbstractFolder> = PowerRootFolder;

  constructor(
    public itemId: string,
    public request: Request,
    public group_id: string
  ) {
    super(itemId, request, group_id);
  };


  objectItemsRepository = getDataSource().getRepository(ObjectItem);
  itemRelationsRepository = getDataSource().getRepository(ItemRelation);
  itemPropertiesRepository = getDataSource().getRepository(ItemProperty);

}

// menu folders
export class PowerFolder extends UniversalGroupAbstractFolder {
  //CMCListing = new CMCListing;
  hwType: string = 'power';
  children?: Array<MenuItem>;

  constructor(
    public itemId: string,
    public request: Request,
    public group_id: string,
    public discardGroupFolders: boolean = false
  ) {
    super(itemId, request, group_id, discardGroupFolders);
  };

  objectItemsRepository = getDataSource().getRepository(ObjectItem);
  itemRelationsRepository = getDataSource().getRepository(ItemRelation);
  itemPropertiesRepository = getDataSource().getRepository(ItemProperty);

  async getChildren(): Promise<Array<MenuItem>> {
    return null;
  }

}

export class PowerRootFolder extends PowerFolder {

  serverGroupRepository = getDataSource().getRepository(ServerGroup);
  serverGroupItemsRepository = getDataSource().getRepository(ServerGroupItems);
  subRootFolders: Newable<UniversalGroupAbstractFolder>[] = [PowerCmcFolder];

  async getChildren() {
    let menuItems = [];

    // Power section can be based on standalone LPARs only - most tools are not supported
    const checkPowerServerSide = await this.objectItemsRepository.findOneBy({
      hw_type: 'power',
      subsystem: 'server',
    });

    menuItems.push(new MenuLink('Heatmap', this.hwType + '/heatmap', 'heatmap'));

    if (checkPowerServerSide) {
      menuItems.push(new MenuLink('Configuration', this.hwType + '/configuration', 'configuration'));
      menuItems.push(new MenuLink('Advisor', this.hwType + '/advisor', 'advisor'));
      menuItems.push(new MenuLink('LPAR TOP', this.hwType + '/top', 'top'));
      menuItems.push(new MenuLink('Health Status', this.hwType + '/health-status', 'healthstatus'));
      menuItems.push(new MenuLink('Overview', this.hwType + '/overview', 'overview'));
      menuItems.push(new MenuLink('CPU Workload Estimator', this.hwType + '/estimator', 'estimator'));
      //menuItems.push(new MenuLink('RMC Check', this.hwType + '/rmccheck', 'rmccheck'));
      menuItems.push(new MenuLink('Historical Reports', this.hwType + '/historical-reports', 'historical-reports'));
      menuItems.push(new MenuLink('Topology', this.hwType + '/topology', 'topology'));
    }

    menuItems.push(new MenuLink('Logs', this.hwType + '/logs', 'logs'));


    //menuItems.push(new MenuLink('Filesystem', this.hwType + '/filesystem', 'filesystem'));

    menuItems.push(new MenuFolder('Totals', this.hwType + '/total', this.hwType, 'total'));

    menuItems.push(new MenuFolder('CMC', `${this.hwType}/cmc`, this.hwType, 'cmc', 'cmc', PowerCmcFolder));

    const subsystemServer = 'server';
    let servers = await this.objectItemsRepository.find({
      where: {
        hw_type: 'power',
        subsystem: subsystemServer,
      },
    });
    menuItems.push(...await getGroupFoldersMenu(this.request, 'power/group', 'group', PowerGroupFolder, undefined, this.hwType));

    for (let item of servers.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }))) {
      let path = this.hwType + '/' + subsystemServer + '?ids=' + item.item_id;
      menuItems.push(new MenuFolder(item.label, path, this.hwType, subsystemServer, item.item_id, PowerServerFolder));
    }

    // ! TODO: modify this select, save as new parent subsystem
    // PowerAgentstandaloneFolder, PowerAgentstandalonePage
    let standaloneAgentItems = await this.objectItemsRepository.find({
      where: {
        hw_type: 'linux',
        subsystem: 'server',
        item_id: ILike("nohmc_%")
      },
    });

    if (standaloneAgentItems.length > 0) {
      standaloneAgentItems = await ACLCheck.filterObjectItemsWithRequest(this.request, standaloneAgentItems);
      standaloneAgentItems = standaloneAgentItems.filter(item => item.item_id.match('....\-...\-.......')[0]?.length > 0);
    }

    if (standaloneAgentItems.length > 0) {

      try {
        const agentDerivedServerMTMSs = standaloneAgentItems.map(item => item.item_id.match('....\-...\-.......')[0]);
        const serverPropsMTMS = await getDataSource().getRepository(ObjectItem).find({
          where: {
            hw_type: 'power',
            subsystem: 'server',
            properties: [
              {
                property_name: 'MachineType',
              },
              {
                property_name: 'Model',
              },
              {
                property_name: 'SerialNumber',
              },
            ],
          },
          relations: {
            properties: true
          }
        });

        let HMCsourcedMTMSs = {};
        for (const serverItemMTMS of serverPropsMTMS) {
          if (
            !((serverItemMTMS.properties.filter(property => property.property_name == 'MachineType').length > 0)
              && (serverItemMTMS.properties.filter(property => property.property_name == 'Model').length > 0)
              && (serverItemMTMS.properties.filter(property => property.property_name == 'SerialNumber').length > 0))
          ) {
            continue;
          }
          let MachineType = serverItemMTMS.properties.filter(property => property.property_name == 'MachineType')[0].property_value;
          let Model = serverItemMTMS.properties.filter(property => property.property_name == 'Model')[0].property_value;
          let SerialNumber = serverItemMTMS.properties.filter(property => property.property_name == 'SerialNumber')[0].property_value;

          HMCsourcedMTMSs[`${MachineType}-${Model}*${SerialNumber}`] = true;
        }

        const standaloneServerMTMSs = [];
        for (const LPARFormMTMS of agentDerivedServerMTMSs) {
          const MTMS = LPARFormMTMS.replace(/(....\-...)\-(.......)/, "$1\*$2");
          if (HMCsourcedMTMSs[MTMS] === undefined) {
            HMCsourcedMTMSs[MTMS] = false;
            standaloneServerMTMSs.push(MTMS);
          }
        }
        for (const MTMS of standaloneServerMTMSs.sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }))) {
          menuItems.push(new MenuFolder(MTMS, `${this.hwType}/agentstandalone?ids=${MTMS.replace('*', '-')}`, this.hwType, 'agentstandalone', 'agentstandalone', PowerAgentstandaloneFolder));
        }

      } catch (e) {
        console.error("POWER menu error: " + e);
      }
    }


    this.children = menuItems;

    return menuItems;
  }
}


export class PowerCmcFolder extends PowerFolder {
  subsystem: string = 'cmc';

  async getChildren() {
    let menuItems = [];

    let cmcConfigured = true;
    // Link: Documentation for installation
    // (? + conditional message: ACL not granted)
    let consoles = await this.objectItemsRepository.findBy({
      hw_type: this.hwType,
      subsystem: 'cmc', // not perfect
    });

    if (consoles.length == 0) {
      cmcConfigured = false;
    }

    if (cmcConfigured) {
      menuItems.push(new MenuLink('Configuration', `${this.hwType}/cmc-configuration`, 'cmc-configuration'));
      menuItems.push(new MenuLink('Total', `${this.hwType}/cmctotal`, 'cmctotal'));

      for (let item of consoles.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }))) {

        let path = `${this.hwType}/cmcconsole?ids=${item.item_id}`;

        menuItems.push(new MenuFolder(item.label, path, this.hwType, 'cmcconsole', item.item_id, PowerCmcconsoleFolder));

      }

    } else {
      menuItems.push(new MenuLink('Overview', `${this.hwType}/cmc-install`, 'cmc-install'));
    }

    return menuItems;
  }
}



export class PowerAgentstandaloneFolder extends PowerFolder {
  subsystem: string = 'agentstandalone';
  itemId: string;

  async getChildren() {
    let menuItems = [];

    let items = await this.objectItemsRepository.find({
      where: {
        hw_type: 'linux',
        subsystem: 'server',
        item_id: ILike(`nohmc_${this.itemId}%`)
      },
    });

    for (let item of items.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }))) {
      let path = this.hwType + '/' + this.subsystem + '?item_id=' + item.item_id;
      menuItems.push(new MenuLink(item.label, path, this.subsystem, item.item_id));
    }

    this.children = menuItems;

    return menuItems;
  }
}

export class PowerAgentstandalonePage extends PowerPage {
  async getPage() {
    return new LinuxServerPage(this.itemId, this.request).getPage();
  }
}

export class PowerCmcconsoleFolder extends PowerFolder {
  subsystem: string = 'cmcconsole';
  itemId: string;

  async getChildren() {
    let menuItems = [];

    menuItems.push(new MenuLink(
      'Configuration',
      `${this.hwType}/cmcconsoleconfiguration?item_id=${this.itemId}`,
      'cmcconsoleconfiguration',
      this.itemId
    ));

    menuItems.push(new MenuFolder(
      'Pool',
      `${this.hwType}/cmcconsolepool?ids=${this.itemId}`,
      this.hwType,
      'cmcconsolepool',
      this.itemId,
      PowerCmcconsolepoolFolder,
    ));

    menuItems.push(new MenuFolder(
      'Server',
      `${this.hwType}/cmcconsoleserver?ids=${this.itemId}`,
      this.hwType,
      'cmcconsoleserver',
      this.itemId,
      PowerCmcconsoleserverFolder,
    ));

    this.children = menuItems;

    return menuItems;
  }
}


export class PowerCmcconsolepoolFolder extends PowerFolder {
  subsystem: string = "cmcconsolepool";
  itemId: string;

  async getChildren() {

    let menuItems = [];

    let pools = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: "cmcpool",
        parents: {
          parent: this.itemId.toString()
        }
      },
      relations: {
        parents: true
      }
    });

    for (let item of pools.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }))) {

      menuItems.push(new MenuLink(
        item.label,
        `${this.hwType}/cmcpool?item_id=${item.item_id}`,
        'cmcpool',
        `${item.item_id}`
      ));

    }

    this.children = menuItems;

    return menuItems;
  }

}

export class PowerCmcconsoleserverFolder extends PowerFolder {
  subsystem: string = "cmcconsoleserver";
  itemId: string;

  async getChildren() {

    let menuItems = [];

    let servers = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: "cmcserver",
        parents: {
          parent: this.itemId.toString()
        }
      },
      relations: {
        parents: true
      }
    });


    for (let item of servers.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }))) {
      menuItems.push(new MenuLink(
        item.label,
        `${this.hwType}/cmcserver?item_id=${item.item_id}`,
        'cmcserver',
        `${item.item_id}`
      ));

    }

    this.children = menuItems;

    return menuItems;
  }

}

export class PowerCmcserverPage extends PowerPage {
  subsystem = 'cmcserver';
  title: string = 'Server';
  itemId: string;
  withItemId: boolean = true;

  async getPage() {

    let title = this.title;
    let tabs: Tab[] = [];


    let metricInstalled = await new PowerMetrics.cmcServercpuInstalled().init();
    metricInstalled.aggregate = METRIC_AGGREGATE.sum;
    metricInstalled.type = CHART_TYPE.line;

    tabs.push({
      title: 'CPU',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.utilizedProcUnits().init(),
            metricInstalled,
            await new PowerMetrics.baseAnyOS().init(),
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });

    let metricMemTotal = await new PowerMetrics.cmcServerMemoryTotal().init();
    metricMemTotal.type = CHART_TYPE.line;

    let metricMemInstalled = await new PowerMetrics.cmcServerInstalledMemory().init();
    metricMemInstalled.type = CHART_TYPE.line;

    let metricMemBase = await new PowerMetrics.cmcServerBaseMemory().init();
    metricMemBase.aggregate = METRIC_AGGREGATE.sum;
    metricMemBase.type = CHART_TYPE.line;

    tabs.push({
      title: 'Memory',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            metricMemTotal,
            metricMemBase,
            metricMemInstalled,
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'AIX',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.cmcServerUtilizationAix().init(),
            await new PowerMetrics.cmcServerBaseAix().init(),
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'IBMi',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.cmcServerUtilizationIbmi().init(),
            await new PowerMetrics.cmcServerBaseIbmi().init(),
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'Linux/VIOS',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.cmcServerUtilizationLinux().init(),
            await new PowerMetrics.cmcServerUtilizationVios().init(),
            await new PowerMetrics.cmcServerBaseLinuxvios().init(),
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'RHEL',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.cmcServerUtilizationRhel().init(),
            await new PowerMetrics.cmcServerBaseRhel().init(),
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'RHCOS',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.cmcServerUtilizationRhcos().init(),
            await new PowerMetrics.cmcServerBaseRhcos().init(),
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'SLES',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.cmcServerUtilizationSles().init(),
            await new PowerMetrics.cmcServerBaseSles().init(),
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

export class PowerCmcpoolPage extends PowerPage {
  subsystem = 'cmcpool';
  title: string = 'Pool';
  itemId: string;
  withItemId: boolean = true;

  async getPage() {
    let tabs: Tab[] = [];

    let servers = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'cmcserver',
        parents: {
          parent: this.itemId.toString()
        }

      },
      relations: {
        parents: true
      }
    });

    const server_ids = servers.map(item => item.item_id);

    //
    // CPU
    let metric = await new PowerMetrics.utilizedProcUnits().init();
    metric.stacked = true;
    metric.aggregate = METRIC_AGGREGATE.items;
    metric.type = CHART_TYPE.area;

    let metricBase = await new PowerMetrics.baseAnyOS().init();
    metricBase.aggregate = METRIC_AGGREGATE.sum;
    metricBase.type = CHART_TYPE.line;
    metricBase.order = 0;
    metricBase.legendTop = true;

    let metricInstalled = await new PowerMetrics.cmcServercpuInstalled().init();
    metricInstalled.order = 1;
    metricInstalled.aggregate = METRIC_AGGREGATE.sum;
    metricInstalled.type = CHART_TYPE.line;
    metricInstalled.legendTop = true;
    metricInstalled.legendOnly = true;


    tabs.push({
      title: 'CPU',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            //await new PowerMetrics.utilizedProcUnits().init(),
            metricInstalled,
            metricBase,
            metric,
          ],
          uuids: server_ids,
          aggregated: true,
          label: 'Server',
          //parent:  {
          //  label: 'Pool',
          //  subsystem: 'cmcpool'
          //}
        } as FourGraphBox,
      ],
    });

    //
    // Memory
    let metricMem = await new PowerMetrics.cmcServerMemoryTotal().init();
    metricMem.stacked = true;
    metricMem.aggregate = METRIC_AGGREGATE.items;
    metricMem.type = CHART_TYPE.area;

    let metricMemBase = await new PowerMetrics.cmcServerBaseMemory().init();
    metricMemBase.aggregate = METRIC_AGGREGATE.sum;
    metricMemBase.type = CHART_TYPE.line;
    metricMemBase.legendTop = true;

    let metricMemInstalled = await new PowerMetrics.cmcServerInstalledMemory().init();
    metricMemInstalled.aggregate = METRIC_AGGREGATE.sum;
    metricMemInstalled.type = CHART_TYPE.line;
    metricMemInstalled.legendTop = true;
    metricMemInstalled.order = 3;

    tabs.push({
      title: 'Memory',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            metricMem,
            metricMemBase,
            metricMemInstalled
          ],
          uuids: server_ids,
          aggregated: true,
          label: 'Server',
        } as FourGraphBox,
      ],
    });

    //
    // Credits

    // TODO: case: interval is not saved
    let saver = [];
    let intervals = [
      'Daily',
      'Weekly',
      'Monthly'
    ];

    let intervalRows = {
      'Daily': 14,
      'Weekly': 12,
      'Monthly': 12
    };
    let intervalText = {
      'Daily': 'days',
      'Weekly': 'weeks',
      'Monthly': 'months'
    };
    // TODO: add if only 1 element...

    for (let sampleInterval of intervals) {
      let tableRes = await this.itemPropertiesRepository.findOneBy({ item_id: this.itemId, property_name: sampleInterval });
      let creditJson = JSON.parse(tableRes.property_value);

      let localTable = this.table();

      localTable.addHeader({ value: "Start Time" });
      // TODO: refactor these tables
      let header_data = [
        "LinuxVIOS",
        "AnyOS",
        "RHEL",
        "SLES",
        "RHELCoreOS",
        "IBMi",
        "AIX",
        "Total",
      ];

      let headerNames = {
        "LinuxVIOS": "Linux/VIOS",
        "AnyOS": "Any OS",
        "RHEL": "RHEL",
        "SLES": "SLES",
        "RHELCoreOS": "RHCOS",
        "IBMi": "IBMi",
        "AIX": "AIX",
        "Total": "OS Total",
      };

      let tableSum = {
        "LinuxVIOS": 0,
        "AnyOS": 0,
        "RHEL": 0,
        "SLES": 0,
        "RHELCoreOS": 0,
        "IBMi": 0,
        "AIX": 0,
        "Total": 0,
        "Memory": 0,
      };

      for (let headerName of header_data) {
        localTable.addHeader({ value: headerNames[headerName] });
      };

      localTable.addHeader({ value: 'Memory' });

      let rowBody;
      let rowsDone = 0;

      for (let startTime of Object.keys(creditJson).sort().reverse()) {
        let counter = 0;

        rowBody = [];
        rowBody = [...rowBody, ...[{ order: counter, value: startTime.toString() }]];
        counter++;

        for (let headerName of header_data) {

          tableSum[headerName] += creditJson[startTime]['CoreMeteredCredits'][headerName];

          rowBody = [...rowBody, ...[{ order: counter, value: creditJson[startTime]['CoreMeteredCredits'][headerName] }]];

          counter++;

        }
        rowBody = [...rowBody, ...[{ order: counter, value: creditJson[startTime]['MemoryMeteredCredits'] }]];
        tableSum['Memory'] += creditJson[startTime]['MemoryMeteredCredits'];


        localTable.addRow(rowBody);

        rowsDone++;
        if (rowsDone >= intervalRows[sampleInterval]) {
          break;
        }
      }

      let localText: TextBox = {
        type: BOX_TYPE.TextBox,
        styleClass: TEXT_STYLE_CLASS.h4,
        text: `${sampleInterval} Credit Usage (${rowsDone} ${intervalText[sampleInterval]})`
      };

      saver = [...saver, ...[localText], ...[localTable.generateBox()]];

    }

    tabs.push({
      title: 'Credits',
      content: [...saver],
    });


    //
    // Metered Core Minutes
    tabs.push({
      title: 'Metered Core Minutes',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.cmcPoolMeteredCoreMinutesAix().init(),
            await new PowerMetrics.cmcPoolMeteredCoreMinutesIbmi().init(),
            await new PowerMetrics.cmcPoolMeteredCoreMinutesRhel().init(),
            await new PowerMetrics.cmcPoolMeteredCoreMinutesRhcos().init(),
            await new PowerMetrics.cmcPoolMeteredCoreMinutesSles().init(),
            await new PowerMetrics.cmcPoolMeteredCoreMinutesLinuxVios().init(),
            //await new PowerMetrics.cmcPoolMeteredCoreMinutesVios().init(),
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });

    //
    // Metered Memory Minutes
    let mmmMetric = await new PowerMetrics.cmcPoolMeteredMemoryMinutes().init();
    mmmMetric.type = CHART_TYPE.area;

    tabs.push({
      title: 'Metered Memory Minutes',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            mmmMetric,
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });

    //
    // OS
    tabs.push({
      title: 'AIX',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.cmcPoolUtilizationAix().init(),
            await new PowerMetrics.cmcPoolBaseAix().init(),
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'IBMi',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.cmcPoolUtilizationIbmi().init(),
            await new PowerMetrics.cmcPoolBaseIbmi().init(),
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'Linux/VIOS',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.cmcPoolUtilizationLinux().init(),
            await new PowerMetrics.cmcPoolUtilizationVios().init(),
            await new PowerMetrics.cmcPoolBaseLinuxvios().init(),
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'RHEL',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.cmcPoolUtilizationRhel().init(),
            await new PowerMetrics.cmcPoolBaseRhel().init(),
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'RHCOS',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.cmcPoolUtilizationRhcos().init(),
            await new PowerMetrics.cmcPoolBaseRhcos().init(),
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'SLES',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.cmcPoolUtilizationSles().init(),
            await new PowerMetrics.cmcPoolBaseSles().init(),
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });

    this.page = new Page(this.title, tabs);

    return this.page;
  }
}

// CMC END


export class PowerServerFolder extends PowerFolder {
  subsystem: string = 'server';
  itemId: string;

  async getChildren() {
    let menuItems = [];

    const groupedItemId = this.group_id ? this.itemId + "&group_id=" + this.group_id : this.itemId;

    menuItems.push(new MenuLink('Summary', this.hwType + '/server-summary?item_id=' + groupedItemId, this.subsystem, groupedItemId, true));
    menuItems.push(new MenuLink('CPU', this.hwType + '/server?item_id=' + groupedItemId, this.subsystem, groupedItemId));
    menuItems.push(new MenuLink('Memory', this.hwType + '/server-memory?item_id=' + groupedItemId, 'server-memory', groupedItemId));
    menuItems.push(new MenuLink('Configuration', this.hwType + '/server-configuration?item_id=' + groupedItemId, 'server-configuration', groupedItemId));
    menuItems.push(new MenuLink('Topology', this.hwType + '/server-topology?item_id=' + groupedItemId, 'server-topology', groupedItemId));
    //menuItems.push(new MenuLink('SAN Topology', this.hwType + '/server-san-topology?item_id=' + groupedItemId, 'server-san-topology', groupedItemId));

    for (let childSubsystem of getAvailableSubsystems()) {
      let childSubsystemItems = await this.objectItemsRepository.findOne({
        where: {
          hw_type: this.hwType,
          subsystem: childSubsystem.subsystem,
          parents: {
            parent: this.itemId.toString()
          }
        }, relations: {
          parents: true
        }
      });
      if (childSubsystemItems) {
        let path = this.hwType + '/' + childSubsystem.subsystem.toLowerCase() + (groupedItemId !== null ? '?ids=' + groupedItemId : '');
        menuItems.push(new MenuFolder(childSubsystem.label, path, this.hwType, childSubsystem.subsystem.toLowerCase(), groupedItemId, childSubsystem.class));
      }
    }

    this.children = menuItems;

    return menuItems;
  }
}


export class PowerChildSubsystemFolder extends PowerFolder {
  subsystem: string;
  itemId: string;
  isParentId: boolean = true;
  subsystemClass: Newable<any>;

  // pages: items
  async getChildren() {
    let menuItems = [];

    const groupedItemId = this.group_id ? this.itemId + "&group_id=" + this.group_id : this.itemId;

    menuItems.push(
      new MenuLink(
        'Total',
        this.hwType + '/server-' + this.subsystem + '-totals?item_id=' + groupedItemId,
        'server-' + this.subsystem + '-totals'
      )
    );

    let path = this.hwType + '/' + this.subsystem.toLowerCase() + 'items' + (groupedItemId !== null ? '?ids=' + groupedItemId : '');
    menuItems.push(new MenuFolder('Items', path, this.hwType, this.subsystem.toLowerCase(), groupedItemId, this.subsystemClass));

    this.children = menuItems;

    return menuItems;
  }
}

export class PowerTotalFolder extends PowerFolder {
  // pages: items
  async getChildren() {
    let menuItems = [];
    const excludeSubsystemTotals = [
      'cmc',
      'cmcpool',
      'cmcserver',
    ];

    for (const childSubsystem of getAvailableSubsystems()) {
      if (excludeSubsystemTotals.includes(childSubsystem.subsystem)) {
        continue;
      }

      const childSubsystemItems = await this.objectItemsRepository.findOne({
        where: {
          hw_type: this.hwType,
          subsystem: childSubsystem.subsystem
        }
      });
      if (childSubsystemItems) {
        menuItems.push(new MenuLink(childSubsystem.label, this.hwType + '/' + childSubsystem.subsystem + 'total', childSubsystem.subsystem + 'total'));
      }
    }

    menuItems.push(new MenuLink('Filesystem', this.hwType + '/filesystem', 'filesystem'));
    menuItems.push(new MenuLink('Multipath', this.hwType + '/multipath', 'multipath'));
    menuItems.push(new MenuLink('RMC Check', this.hwType + '/rmccheck', 'rmccheck'));

    this.children = menuItems;
    return menuItems;
  }
}

export class PowerChildSubsystemItemsFolder extends PowerChildSubsystemFolder {
  subsystem: string;
  itemId: string;

  // pages: items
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
    for (let item of items.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }))) {
      const groupedItemId = this.group_id ? item.item_id + "&group_id=" + this.group_id : item.item_id;

      let path = this.hwType + '/' + this.subsystem + '?item_id=' + groupedItemId;
      menuItems.push(new MenuLink(item.label, path, this.subsystem, groupedItemId));
    }

    this.children = menuItems;

    return menuItems;
  }
}

export class PowerVmFolder extends PowerChildSubsystemFolder {
  subsystemClass: Newable<any> = PowerVmitemsFolder;
  subsystem: string = 'vm';
}
export class PowerPoolFolder extends PowerChildSubsystemFolder {
  subsystemClass: Newable<any> = PowerPoolitemsFolder;
  subsystem: string = 'pool';
}
export class PowerResourcegroupFolder extends PowerChildSubsystemFolder {
  subsystemClass: Newable<any> = PowerResourcegroupitemsFolder;
  subsystem: string = 'resourcegroup';
}
export class PowerMempoolFolder extends PowerChildSubsystemFolder {
  subsystemClass: Newable<any> = PowerMempoolitemsFolder;
  subsystem: string = 'mempool';
}
export class PowerSeaFolder extends PowerChildSubsystemFolder {
  subsystemClass: Newable<any> = PowerSeaitemsFolder;
  subsystem: string = 'sea';
}
export class PowerHeaFolder extends PowerChildSubsystemFolder {
  subsystemClass: Newable<any> = PowerHeaitemsFolder;
  subsystem: string = 'hea';
}
export class PowerFiberFolder extends PowerChildSubsystemFolder {
  subsystemClass: Newable<any> = PowerFiberitemsFolder;
  subsystem: string = 'fiber';
}
export class PowerGenericFolder extends PowerChildSubsystemFolder {
  subsystemClass: Newable<any> = PowerGenericitemsFolder;
  subsystem: string = 'generic';
}
export class PowerGenericvFolder extends PowerChildSubsystemFolder {
  subsystemClass: Newable<any> = PowerGenericvitemsFolder;
  subsystem: string = 'genericv';
}
export class PowerGenericvirtualFolder extends PowerChildSubsystemFolder {
  subsystemClass: Newable<any> = PowerGenericvirtualitemsFolder;
  subsystem: string = 'genericvirtual';
}
export class PowerGenericphysicalFolder extends PowerChildSubsystemFolder {
  subsystemClass: Newable<any> = PowerGenericphysicalitemsFolder;
  subsystem: string = 'genericphysical';
}
export class PowerSharedstoragepoolFolder extends PowerChildSubsystemFolder {
  subsystemClass: Newable<any> = PowerSharedstoragepoolitemsFolder;
  subsystem: string = 'sharedstoragepool';
}
export class PowerVirtualethernetFolder extends PowerChildSubsystemFolder {
  subsystemClass: Newable<any> = PowerVirtualethernetitemsFolder;
  subsystem: string = 'virtualethernet';
}
export class PowerSriovlogicalFolder extends PowerChildSubsystemFolder {
  subsystemClass: Newable<any> = PowerSriovlogicalitemsFolder;
  subsystem: string = 'sriovlogical';
}
export class PowerSriovphysicalFolder extends PowerChildSubsystemFolder {
  subsystemClass: Newable<any> = PowerSriovphysicalitemsFolder;
  subsystem: string = 'sriovphysical';
}
export class PowerVmitemsFolder extends PowerChildSubsystemItemsFolder {
  subsystem: string = 'vm';
}
export class PowerPoolitemsFolder extends PowerChildSubsystemItemsFolder {
  subsystem: string = 'pool';
}
export class PowerResourcegroupitemsFolder extends PowerChildSubsystemItemsFolder {
  subsystem: string = 'resourcegroup';
}
export class PowerMempoolitemsFolder extends PowerChildSubsystemItemsFolder {
  subsystem: string = 'mempool';
}
export class PowerSeaitemsFolder extends PowerChildSubsystemItemsFolder {
  subsystem: string = 'sea';
}
export class PowerHeaitemsFolder extends PowerChildSubsystemItemsFolder {
  subsystem: string = 'hea';
}
export class PowerFiberitemsFolder extends PowerChildSubsystemItemsFolder {
  subsystem: string = 'fiber';
}
export class PowerGenericitemsFolder extends PowerChildSubsystemItemsFolder {
  subsystem: string = 'generic';
}
export class PowerGenericvitemsFolder extends PowerChildSubsystemItemsFolder {
  subsystem: string = 'genericv';
}
export class PowerGenericvirtualitemsFolder extends PowerChildSubsystemItemsFolder {
  subsystem: string = 'genericvirtual';
}
export class PowerGenericphysicalitemsFolder extends PowerChildSubsystemItemsFolder {
  subsystem: string = 'genericphysical';
}
export class PowerSharedstoragepoolitemsFolder extends PowerChildSubsystemItemsFolder {
  subsystem: string = 'sharedstoragepool';
}
export class PowerVirtualethernetitemsFolder extends PowerChildSubsystemItemsFolder {
  subsystem: string = 'virtualethernet';

  async getChildren() {
    let menuItems = [];

    let adapters = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: this.subsystem,
        parents: {
          parent: this.itemId.toString()
        }
      },
    });

    let items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: this.subsystem,
        item_id: In(adapters.map(item => item.item_id))
      },
      relations: {
        parents: {
          _parent: true,
        },
      }
    });

    items = items.filter(item => item.parents.filter(par => par?._parent?.subsystem == "server")[0].parent == this.itemId);

    for (let item of items) {
      item.label = `${item.parents.filter(parent => parent?._parent?.subsystem == 'vm')[0]?._parent?.label} : ${item.label}`;
    }

    for (let item of items.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }))) {
      let path = this.hwType + '/' + this.subsystem + '?item_id=' + item.item_id;
      menuItems.push(new MenuLink(item.label, path, this.subsystem, item.item_id));
    }

    this.children = menuItems;

    return menuItems;
  }
}
export class PowerSriovlogicalitemsFolder extends PowerChildSubsystemItemsFolder {
  subsystem: string = 'sriovlogical';
}
export class PowerSriovphysicalitemsFolder extends PowerChildSubsystemItemsFolder {
  subsystem: string = 'sriovphysical';
}

// Power Pages
export abstract class PowerServerTotalsPage extends PowerPage {
  subsystem: string = 'server';
  withItemId: boolean = true;
}

export class PowerTopologyPage extends PowerPage {
  withItemId = true;

  async getPage() {
    let title = 'Topology';
    let tabs: Tab[] = [];
    let content: Array<HtmlTextBox | TopologyRequestBox> = [];
    let topologies: TopologyRequestItem[] = [];


    const isFree = !((await License.checkTechnology('power')) || (await License.checkTechnology('san')));

    if (isFree) {
      content.push(
        Topology.getTopologyLicenseBox('IBM Power')
      );
    }
    else {

      let seas = await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: 'sea_cfg',
          parents: this.itemId ?
            {
              parent: this.itemId.toString()
            } : undefined
        },
        relations: {
          parents: true
        }
      });
      let sriov = await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: 'sriovlogical',
          parents: this.itemId ?
            {
              parent: this.itemId.toString()
            } : undefined
        },
        relations: {
          parents: true
        }
      });

      if (seas.length > 0 || sriov.length > 0) {
        if (seas.length) {
          topologies.push({
            label: 'Virtual Network',
            type: 'power-sea',
            hw_type: 'power',
            item_id: this.itemId ? this.itemId : undefined
          });
        }
        if (sriov.length) {
          topologies.push({
            label: 'SR-IOV',
            type: 'power-sriov',
            hw_type: 'power',
            item_id: this.itemId ? this.itemId : undefined
          });
        }
      }
      else {
        //// neutral empty
        //topologies.push({
        //  label: 'Topology',
        //  type: 'power-sea',
        //  hw_type: 'power',
        //  item_id: this.itemId ? this.itemId : undefined
        //});
      }

      topologies.push(
        {
          label: "SAN / NPIV",
          type: "switch-power",
          hw_type: 'power',
          item_id: this.itemId ? this.itemId : undefined
        }
      );

      content.push({
        type: BOX_TYPE.TopologyRequestBox,
        topologies: topologies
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

export class PowerSantopologyPage extends PowerPage {
  async getPage() {
    let title = 'SAN Topology';
    let tabs: Tab[] = [];

    let content: Array<HtmlTextBox | TopologyRequestBox> = [];
    const isFree = !((await License.checkTechnology('power')) || (await License.checkTechnology('san')));
    if (isFree) {
      content.push(
        Topology.getTopologyLicenseBox('IBM Power')
      );
    }
    else {
      content.push({
        type: BOX_TYPE.TopologyRequestBox,
        topologies: [
          {
            label: "Host - Switch",
            type: "switch-power",
            hw_type: 'power',
            item_id: this.itemId ? this.itemId : undefined
          }
        ]
      } as TopologyRequestBox);
    }

    tabs.push({
      title: 'SAN Topology',
      content: content,
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class PowerLogsPage extends PowerPage {
  async getPage() {
    const title = 'Logs';
    let tabs: Tab[] = [];

    //if (await LogWrapper.checkOsAgentLogPage(this.hwType)) {
    // keep even empty to show that we can do it
    const logPage = await LogWrapper.generateOsAgentLogPage(this.hwType);

    // TODO: check generateOsAgentLogPage usage -> default pages?
    const logtabNodata = [
      {
        title: 'AIX',
        content: [{
          type: BOX_TYPE.LogRequestBox,
          item_ids: [],
          show: {
            item: true,
            parent: true,
            severity: true
          },
          source: 'aix'
        } as LogRequestBox],
        help: {
          url: "https://xormon.com/error-log-monitoring.php",
          text: "How it works?",
        },
      },
      {
        title: 'Linux',
        content: [{
          type: BOX_TYPE.LogRequestBox,
          item_ids: [],
          show: {
            item: true,
            parent: true,
            severity: true
          },
          source: 'linux'
        } as LogRequestBox],
      }
    ];

    tabs.push({
      title: 'Agent Error',
      content: [],
      subTabs: logPage ? logPage.tabs : logtabNodata,
    });

    const hmcs = await getDataSource().getRepository(ObjectItem).find({
      where: {
        hw_type: 'power',
        subsystem: 'hmc'
      }
    });

    tabs.push({
      title: 'HMC',
      content: [{
        type: BOX_TYPE.LogRequestBox,
        item_ids: hmcs.map(item => item.item_id),
        text: "Only 30 days of logs are stored. For longer history, look into HMC.",
        show: {
          item: false,
          parent: false,
          severity: false
        },
        metadata: {
          "hmc": "HMC",
          "server": "Server",
          "lpar": "LPAR",
          "type": "Notification Type",
          "event_severity": "Severity",
        },
        source: 'custom',
        interval: 'month'
      } as LogRequestBox],
      help: hmc_log_help,
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class PowerServertopologyPage extends PowerTopologyPage { }

//export class PowerServersantopologyPage extends PowerSantopologyPage { }

export class PowerTopPage extends PowerPage {
  title: string = 'LPAR TOP';

  async getPage() {
    const top = new Top();
    top.setSubsystem(this.hwType, 'vm');
    top.setParentSubsystem('server');
    top.setAcl(this.request);

    const tabs = await top.genTabs();

    const customTop = CustomTop.generateRequestBox(
      this.hwType,
      'vm',
      undefined,
      ['server'],
      undefined,
      true,
      true
    );

    tabs.push({
      title: 'Custom',
      content: [customTop],
    });

    this.page = new Page(this.title, tabs);
    return this.page;
  }
}

export abstract class PowerSingleItemPage extends PowerPage {
  subsystem: string;
  parentSubsystem: string = 'server';
  parentId: string;
}

export class PowerHistoricalreportsPage extends PowerPage {
  async getPage() {
    return await generateHistoricalReportPage(this.request, 'virtualization', 'server', this.hwType);
  }
}

export class PowerOverviewPage extends PowerPage {
  title: string = 'Overview';

  async getPage() {
    let title = 'Overview';
    let tabs: Tab[] = [];

    const overview = new Overview(this.hwType);

    //Find all servers
    let servers = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'server'
      }
    });

    //ACL filter the servers
    if (this.request) {
      servers = await ACLCheck.filterObjectItemsWithRequest(this.request, servers);
    }
    //If there are some servers, add it to the overview form (category)
    if (servers.length) {
      overview.addCategory('Server', servers.map(item => {
        return {
          label: item.label,
          item_id: item.item_id
        };
      }));
    }

    //Find all vms with a parent
    let vms = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'vm'
      },
      relations: {
        parents: {
          _parent: true
        }
      }
    });

    //ACL filter the VMs to have only the available ones
    if (this.request) {
      vms = await ACLCheck.filterObjectItemsWithRequest(this.request, vms);
    }
    //If there are any VMs, foreach check its parent (to label the category) and add to the overview form
    if (vms.length) {
      let parentMap: { [server: string]: ObjectItem[]; } = {};
      vms.forEach(vm => {
        const parent = vm.parents.find(parent => parent?._parent?.subsystem === 'server');
        if (parent) {
          if (parentMap[parent?._parent?.label]) {
            parentMap[parent?._parent?.label].push(vm);
          } else {
            parentMap[parent?._parent?.label] = [vm];
          }
        }
      });

      for (const parent in parentMap) {
        overview.addCategory('LPAR: ' + parent, parentMap[parent].map(vm => {
          return {
            label: vm.label,
            item_id: vm.item_id
          };
        }));
      }
    }

    //Show the overview tab
    tabs.push({
      title: 'Server',
      content: [
        overview.form()
      ],
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}


export class PowerEstimatorPage extends PowerPage {
  title: string = 'Estimator';

  async getPage() {
    let title = 'Estimator';
    let tabs: Tab[] = [];

    let estimator = new Estimator(this.request);

    tabs.push({
      title: 'Server',
      content: [
        await estimator.form()
      ],
      help: estimator_help
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class PowerHeatmapPage extends PowerPage {
  title: string = 'Heatmap';

  async getPage() {
    let title = 'Heatmap';
    let tabs: Tab[] = [];

    const heatmapBox = await new Heatmap(this.hwType, 'vm', true)
      .virtHeatmapBox(this.request);

    // VM heatmap
    tabs.push({
      title: 'LPAR',
      content:
        Object.values(heatmapBox)
      ,
    });

    // VM table
    let vmTable = this.table()
      .addHeader({ value: 'LPAR' })
      .addHeader({ value: 'Server' })
      .addHeader({ value: 'CPU', unit: UNIT.percent, number: true, styleClass: 'heatmap' })
      .addHeader({ value: 'Memory', unit: UNIT.percent, number: true, styleClass: 'heatmap' });
    //.addHeader({ value: 'CPU phys', unit: UNIT.percent, number: true })

    let vms = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'vm'
      },
      relations: {
        parents: {
          _parent: true
        }
      }
    });

    let agentVMs = await this.objectItemsRepository.find({
      where: {
        hw_type: 'linux',
        subsystem: 'server',
        item_id: ILike("nohmc_%")
      },
    });

    //ACL filter
    if (this.request) {
      const ids = await ACLCheck.filterItemsWithRequest(this.request, vms.map(item => item.item_id));
      vms = vms.filter(item => ids.includes(item.item_id));
      agentVMs = await ACLCheck.filterObjectItemsWithRequest(this.request, agentVMs);
    }

    vms = [...vms, ...agentVMs];

    const cpuMetrics = (heatmapBox.heatmapBox as HeatmapBox).metrics.find(m => m.metric === 'cpu_utilization_percent')?.items;
    const memMetrics = (heatmapBox.heatmapBox as HeatmapBox).metrics.find(m => m.metric === 'mem_util')?.items;

    for (const vm of vms) {
      const cpu_utilization = cpuMetrics.find(i => i.url.includes(vm.item_id));
      const mem_utilization = memMetrics.find(i => i.url.includes(vm.item_id));

      //const cpu_usage = vm.heatmaps.find(heatmap => heatmap.metric === 'cpu_physical_percent');
      //const cpu_utilization = vm.heatmaps.find(heatmap => heatmap.metric === 'cpu_utilization_percent');
      //const mem_utilization = vm.heatmaps.find(heatmap => heatmap.metric === 'mem_util');
      let vmURL = vm ? URL.generate(this.hwType, vm?.subsystem, vm.item_id) : undefined;

      let server = vm.parents?.find(parent => parent?._parent?.subsystem === 'server');
      let parentLabel = server ? server?._parent?.label : null;
      let parentURL = server
        ?
        URL.generate(this.hwType, server?._parent?.subsystem, server?._parent?.item_id)
        :
        undefined;

      // standalone LPAR parent
      if (vm.item_id.startsWith('nohmc_')) {
        vmURL = URL.generate(this.hwType, 'agentstandalone', vm.item_id);
        parentLabel = vm.item_id.replace(/.*(....\-...)\-(.......).*/, "$1\*$2");
        parentURL = URL.generate(this.hwType, 'agentstandalone', vm.item_id);
      }

      vmTable.addRow([
        { order: 0, value: vm.label ? vm.label : null, url: vmURL },
        { order: 1, value: parentLabel, url: parentURL },
        { order: 2, value: cpu_utilization ? cpu_utilization.percent : null },
        { order: 3, value: mem_utilization ? mem_utilization.percent : null },
      ]);
    }

    vmTable.sortByIndex(2);
    vmTable.setBoxExport("power-vm-heatmap");
    tabs.push({
      title: 'LPAR table',
      content: [
        vmTable.generateBox(),
        {
          type: BOX_TYPE.HtmlTextBox,
          html: `To display the <b>memory</b> metric, you must have <a href="https://xormon.com/install-agent.php">OS agents</a> installed.`
        } as HtmlTextBox
      ],
    });

    // Server heatmap
    tabs.push({
      title: 'Server',
      content:
        Object.values(await new Heatmap(this.hwType, 'server', true)
          .virtHeatmapBox(this.request))
      ,
    });

    // Server table
    let serverTable = this.table()
      .addHeader({ value: 'Server' })
      .addHeader({ value: 'CPU', unit: UNIT.percent, number: true, styleClass: 'heatmap' });
    //.addHeader({ value: 'CPU phys', unit: UNIT.percent, number: true })


    let servers = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'server'
      },
      relations: {
        heatmaps: true,
        parents: {
          _parent: true
        }
      }
    });

    //ACL filter
    if (this.request) {
      const ids = await ACLCheck.filterItemsWithRequest(this.request, servers.map(item => item.item_id));
      servers = servers.filter(item => ids.includes(item.item_id));
    }

    for (const server of servers) {
      const cpu_usage = server.heatmaps.find(heatmap => heatmap.metric === 'cpu_physical_percent');
      const cpu_utilization = server.heatmaps.find(heatmap => heatmap.metric === 'cpu_utilization_percent');

      serverTable.addRow([
        { order: 0, value: server.label ? server.label : null, url: server ? URL.generate(this.hwType, server.subsystem, server.item_id) : undefined },
        //{ order: 1, value: cpu_usage ? cpu_usage.value : null },
        { order: 1, value: cpu_utilization ? cpu_utilization.value : null },
      ]);
    }
    serverTable.sortByIndex(1);
    serverTable.setBoxExport("power-server-heatmap");
    tabs.push({
      title: 'Server table',
      content: [serverTable.generateBox()],
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}


export class PowerConfigurationPage extends PowerPage {
  title: string = 'Configuration';

  async getPage() {
    let title = 'Configuration';
    let tabs: Tab[] = [];

    tabs.push({
      title: 'Server',
      lazyContent: createLazyContentURL('power', 'configuration', 'server')
    });
    tabs.push({
      title: 'LPAR',
      lazyContent: createLazyContentURL('power', 'configuration', 'lpar')
    });

    tabs.push({
      title: 'Shared CPU Pool',
      lazyContent: createLazyContentURL('power', 'configuration', 'pool')
    });

    tabs.push({
      title: 'Resource Group',
      lazyContent: createLazyContentURL('power', 'configuration', 'resourcegroup')
    });

    tabs.push({
      title: 'vSCSI',
      lazyContent: createLazyContentURL('power', 'configuration', 'genericvirtual')
    });

    tabs.push({
      title: 'NPIV',
      lazyContent: createLazyContentURL('power', 'configuration', 'virtualfibrenpiv')
    });

    tabs.push({
      title: 'Disk',
      lazyContent: createLazyContentURL('power', 'configuration', 'disk')
    });

    tabs.push({
      title: 'VLAN',
      lazyContent: createLazyContentURL('power', 'configuration', 'vlan')
    });

    tabs.push({
      title: 'vNIC',
      lazyContent: createLazyContentURL('power', 'configuration', 'vnic')
    });

    tabs.push({
      title: 'SR-IOV',
      lazyContent: createLazyContentURL('power', 'configuration', 'sriov')
    });

    tabs.push({
      title: 'SEA',
      lazyContent: createLazyContentURL('power', 'configuration', 'sea')
    });

    tabs.push({
      title: 'Link Aggr',
      lazyContent: createLazyContentURL('power', 'configuration', 'linkaggregation')
    });

    tabs.push({
      title: 'IO Slots',
      lazyContent: createLazyContentURL('power', 'configuration', 'ioslot')
    });
    tabs.push({
      title: 'Server Detail',
      lazyContent: createLazyContentURL('power', 'configuration', 'server_detail')
    });


    //// ling agg new method
    //let linkagg = await this.objectItemsRepository.find({
    //  where: {
    //    hw_type: this.hwType,
    //    subsystem: 'freelinkaggregation',
    //  },
    //  relations: {
    //    parents: true
    //  }
    //})
    //
    ////ACL filter
    //if (this.request) {
    //  const ids = await ACLCheck.filterItemsWithRequest(this.request, linkagg.map(item => item.item_id));
    //  linkagg = linkagg.filter(item => ids.includes(item.item_id));
    //}
    //
    //const linkaggTable = this.configTable(
    //  linkagg.map(item => item.item_id),
    //  ['DeviceName', 'DeviceType', 'PhysicalLocation', 'UniqueDeviceID', 'Description'],
    //  ['server']
    //);
    //linkaggTable.setItemLabel("Link");

    //tabs.push({
    // title: 'Free Adapters',
    // content: [await linkaggTable.generate()],
    //});
    // end new method free link adadpters



    // ioadapters agg new method
    /*
    let ioadapters = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'ioadapter',
      },
      relations:{
        parents: true
      }
    })

    //ACL filter
    if (this.request){
      const ids = await ACLCheck.filterItemsWithRequest(this.request, ioadapters.map(item => item.item_id));
      ioadapters = ioadapters.filter(item => ids.includes(item.item_id));
    }

    const ioadapterTable = this.configTable(
      ioadapters.map(item => item.item_id),
      ['PhysicalLocation', 'UniqueDeviceID', 'AdapterID', 'Description' ],
      ['server']
    );
    ioadapterTable.setItemLabel("IO Adapter");

    tabs.push({
      title: 'IO Adapters',
      content: [await ioadapterTable.generate()],
    });
    */
    // end new method ioadapters

    // iobuses agg new method
    /*
    let iobuses = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'iobus',
      },
      relations:{
        parents: true
      }
    })

    //ACL filter
    if (this.request){
      const ids = await ACLCheck.filterItemsWithRequest(this.request, iobuses.map(item => item.item_id));
      iobuses = iobuses.filter(item => ids.includes(item.item_id));
    }

    const iobusTable = this.configTable(
      iobuses.map(item => item.item_id),
      ['BusDynamicReconfigurationConnectorIndex', 'BusDynamicReconfigurationConnectorName', 'IOBusID' ],
      ['server']
    );
    iobusTable.setItemLabel("IO Bus");

    tabs.push({
      title: 'IO Buses',
      content: [await iobusTable.generate()],
    });
    */
    // end new method iobuses

    // profileioslotes agg new method
    /*
    let profileioslots = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'profileioslot',
      },
      relations:{
        parents: true
      }
    })

    //ACL filter
    if (this.request){
      const ids = await ACLCheck.filterItemsWithRequest(this.request, profileioslots.map(item => item.item_id));
      profileioslots = profileioslots.filter(item => ids.includes(item.item_id));
    }

    const profileioslotstable = this.configTable(
      profileioslots.map(item => item.item_id),
      ['IOUnitPhysicalLocation', 'PCAdapterID', 'PartitionName', 'PartitionType', 'SlotDynamicReconfigurationConnectorIndex', 'SlotDynamicReconfigurationConnectorName', 'Description'  ],
      ['server']
    );
    profileioslotstable.setItemLabel("Profile IO Slot");

    tabs.push({
      title: 'Profile IO Slots',
      content: [await profileioslotstable.generate()],
    });
    */
    // end new method profileioslots

    let mapping = new Mapping(undefined, MappingType.storage, HwTypeKey.POWER);
    if (await mapping.isExists()) {
      tabs.push({
        title: 'Volume Mapping',
        content: [
          await mapping.genTable()
        ],
      });
    }

    tabs.push({
      title: 'CFG Changes',
      content: [
        ConfigurationDetection.genConfigurationChangesBox('power')
      ],
    });

    this.page = new Page(title, tabs);
    return this.page;
  }

  async getTab(tab: string): Promise<Tab> {

    if (tab === 'server') {
      let servers = await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: 'server',
        }
      });

      //ACL filter
      if (this.request) {
        const ids = await ACLCheck.filterItemsWithRequest(this.request, servers.map(item => item.item_id));
        servers = servers.filter(item => ids.includes(item.item_id));
      }

      const serversTable = new ConfigurationTable(
        servers.map(item => item.item_id),
        [
          'State',
          'MachineType',
          'Model',
          'SerialNumber',
          'InstalledSystemProcessorUnits',
          'CurrentAvailableSystemProcessorUnits',
          'InstalledSystemMemory',
          'ConfigurableSystemMemory',
          'CurrentAvailableSystemMemory',
          'ConfigurableSystemProcessorUnits',
          //'SystemTime',
          'SystemFirmware'
        ],
      );
      serversTable.setItemLabel("Server");

      // Configuration Overview: Quick info + Detail
      //const serverTableModals = await this.generateServerModals(servers);

      return {
        title: 'Server',
        content: [
          await serversTable.generate(),
          //await serverTableModals.generateBox()
        ],
      };
    }
    if (tab === 'server_detail') {
      // TODO: async table
      // Configuration Overview: Quick info + Detail
      let servers = await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: 'server',
        }
      });

      if (this.request) {
        const ids = await ACLCheck.filterItemsWithRequest(this.request, servers.map(item => item.item_id));
        servers = servers.filter(item => ids.includes(item.item_id));
      }

      const serverTableModals = await this.generateServerModals(servers);

      return {
        title: 'Server Detail',
        content: [
          await serverTableModals.generateBox()
        ],
      };
    }
    else if (tab === 'lpar') {

      let vms = await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: 'vm',
        },
        relations: {
          parents: true
        }
      });

      //ACL filter
      if (this.request) {
        const ids = await ACLCheck.filterItemsWithRequest(this.request, vms.map(item => item.item_id));
        vms = vms.filter(item => ids.includes(item.item_id));
      }

      const vmTable = this.configTable(
        vms.map(vm => vm.item_id),
        [
          'PartitionState',
          'SimplifiedRemoteRestartCapable',
          'CurrentProcessingUnits',
          'CurrentProcessors',
          'DesiredProcessors',
          'DesiredVirtualProcessors',
          'AllocatedVirtualProcessors',
          'RunProcessors',
          'CurrentMemory',
          'MinimumMemory',
          'MaximumMemory',
          'CurrentSharingMode',
          'CurrentUncappedWeight',
          'SharedPoolLabel',
          'AssociatedResourceGroup',
          'OperatingSystemVersion'
        ],
        ['server']
      );
      vmTable.setItemLabel("LPAR");


      return {
        title: 'LPAR',
        content: [
          await vmTable.generate()
        ],
      };
    }
    else if (tab === 'pool') {
      let pools = await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: 'pool',
        },
        relations: {
          parents: true
        }
      });
      //ACL filter
      if (this.request) {
        const ids = await ACLCheck.filterItemsWithRequest(this.request, pools.map(item => item.item_id));
        pools = pools.filter(item => ids.includes(item.item_id));
      }
      const poolTable = this.configTable(
        pools.map(pool => pool.item_id),
        tableKeys(tableSystems.SPP),
        ['server']
      );
      poolTable.setItemLabel("Shared Pool");

      return {
        title: 'Shared CPU Pool',
        content: [
          await poolTable.generate()
        ],
      };
    }
    else if (tab === 'resourcegroup') {
      let resourceGroups = await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: 'resourcegroup',
        },
        relations: {
          parents: true
        }
      });
      //ACL filter
      if (this.request) {
        const ids = await ACLCheck.filterItemsWithRequest(this.request, resourceGroups.map(item => item.item_id));
        resourceGroups = resourceGroups.filter(item => ids.includes(item.item_id));
      }
      const resourceGroupTable = new ConfigurationTable(
        resourceGroups.map(rg => rg.item_id),
        tableKeys(tableSystems.ResourceGroup),
        ['server']
      );
      resourceGroupTable.setItemLabel("Resource Group");

      return {
        title: 'Resource Group',
        content: [
          await resourceGroupTable.generate()
        ],
      };
    }
    else if (tab === 'genericvirtual') {

      let genericsvirtual = await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: 'genericvirtual',
        },
        relations: {
          parents: true
        }
      });

      //ACL filter
      if (this.request) {
        const ids = await ACLCheck.filterItemsWithRequest(this.request, genericsvirtual.map(item => item.item_id));
        genericsvirtual = genericsvirtual.filter(item => ids.includes(item.item_id));
      }

      const genericvirtualTable = this.configTable(
        genericsvirtual.map(item => item.item_id),
        tableKeys(tableSystems.vSCSI),
        ['server']
      );
      genericvirtualTable.setItemLabel("vSCSI");

      return {
        title: 'vSCSI',
        content: [
          await genericvirtualTable.generate()
        ],
      };

    }
    else if (tab === 'virtualfibrenpiv') {

      let npiv_items = await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: 'virtualfibrenpiv',
        },
        relations: {
          parents: true
        }
      });

      //ACL filter
      if (this.request) {
        const ids = await ACLCheck.filterItemsWithRequest(this.request, npiv_items.map(item => item.item_id));
        npiv_items = npiv_items.filter(item => ids.includes(item.item_id));
      }

      const npivTable = this.configTable(
        npiv_items.map(item => item.item_id),
        tableKeys(tableSystems.NPIV),
        ['server']
      );
      npivTable.setItemLabel("NPIV");
      npivTable.sortByColumn(2, 'desc');

      return {
        title: 'NPIV',
        content: [
          await npivTable.generate()
        ],
      };

    }
    else if (tab === 'disk') {
      let physicalVolumes = await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: 'physicalvolume',
        },
        relations: {
          parents: true
        }
      });

      //ACL filter
      if (this.request) {
        const ids = await ACLCheck.filterItemsWithRequest(this.request, physicalVolumes.map(item => item.item_id));
        physicalVolumes = physicalVolumes.filter(item => ids.includes(item.item_id));
      }

      const physicalVolumesTable = this.configTable(
        physicalVolumes.map(item => item.item_id),
        tableKeys(tableSystems.DISK),
        ['server']
      );
      physicalVolumesTable.setItemLabel("Disk");

      return {
        title: 'Disk',
        content: [await physicalVolumesTable.generate()],
      };
    }
    else if (tab === 'vlan') {
      // - VLAN
      // - vSwitch
      // - Client Network Adapter
      //
      //
      // VLAN
      //
      let vlans = await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: 'virtual_network',
        },
        relations: {
          parents: true
        }
      });

      //ACL filter
      if (this.request) {
        const ids = await ACLCheck.filterItemsWithRequest(this.request, vlans.map(item => item.item_id));
        vlans = vlans.filter(item => ids.includes(item.item_id));
      }

      const vlanTable = this.configTable(
        vlans.map(item => item.item_id),
        tableKeys(tableSystems.VLAN),
        ['server']
      );
      vlanTable.setItemLabel("VLAN");

      //
      // Virtual Switch
      //
      let vswitches = await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: 'virtual_switch',
        },
        relations: {
          parents: true
        }
      });

      //ACL filter
      if (this.request) {
        const ids = await ACLCheck.filterItemsWithRequest(this.request, vswitches.map(item => item.item_id));
        vswitches = vswitches.filter(item => ids.includes(item.item_id));
      }

      const vswitchTable = this.configTable(
        vswitches.map(item => item.item_id),
        tableKeys(tableSystems.vSwitch),
        ['server']
      );
      vswitchTable.setItemLabel("vSwitch");

      //
      // Client Network Adapter
      //
      let clientNetworkAdapters = await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: 'client_network_adapter',
        },
        relations: {
          parents: true
        }
      });

      //ACL filter
      if (this.request) {
        const ids = await ACLCheck.filterItemsWithRequest(this.request, clientNetworkAdapters.map(item => item.item_id));
        clientNetworkAdapters = clientNetworkAdapters.filter(item => ids.includes(item.item_id));
      }

      const clientNetworkAdapterTable = this.configTable(
        clientNetworkAdapters.map(item => item.item_id),
        tableKeys(tableSystems.clientNetworkAdapter),
        ['server', 'vm']
      );
      clientNetworkAdapterTable.setItemLabel("Adapter");

      return {
        title: 'VLAN',
        content: [],
        subTabs: [
          {
            title: 'VLAN',
            content: [
              await vlanTable.generate()
            ],
          },
          {
            title: 'vSwitch',
            content: [
              await vswitchTable.generate()
            ],
          },
          {
            title: 'LPAR Adapter',
            content: [
              await clientNetworkAdapterTable.generate()
            ],
          },
        ]
      };
    }
    else if (tab === 'linkaggregation') {
      let linkAggs = await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: 'linkaggregation',
        },
        relations: {
          parents: true
        }
      });

      //ACL filter
      if (this.request) {
        const ids = await ACLCheck.filterItemsWithRequest(this.request, linkAggs.map(item => item.item_id));
        linkAggs = linkAggs.filter(item => ids.includes(item.item_id));
      }

      const laTable = this.configTable(
        linkAggs.map(item => item.item_id),
        tableKeys(tableSystems.Linkaggregation),
        ['server', 'vm']
      );
      laTable.setItemLabel("Link Aggregation");

      return {
        title: 'Link Aggregation',
        content: [
          await laTable.generate()
        ],
      };
    }
    else if (tab === 'sriov') {
      //
      // SR-IOV Adapter
      //
      let sriov = await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: 'sriov',
        },
        relations: {
          parents: true
        }
      });

      //ACL filter
      if (this.request) {
        const ids = await ACLCheck.filterItemsWithRequest(this.request, sriov.map(item => item.item_id));
        sriov = sriov.filter(item => ids.includes(item.item_id));
      }

      const sriovTable = this.configTable(
        sriov.map(item => item.item_id),
        tableKeys(tableSystems.SRIOV),
        ['server']
      );
      sriovTable.setItemLabel("SR-IOV Adapter");


      //
      // SR-IOV Physical
      //
      let sriovPhys = await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: 'sriovphysical',
        },
        relations: {
          parents: true
        }
      });
      if (this.request) {
        const ids = await ACLCheck.filterItemsWithRequest(this.request, sriovPhys.map(item => item.item_id));
        sriovPhys = sriovPhys.filter(item => ids.includes(item.item_id));
      }

      const sriovPhysTable = this.configTable(
        sriovPhys.map(item => item.item_id),
        tableKeys(tableSystems.SRIOVPhysical),
        ['server']
      );
      sriovPhysTable.setItemLabel("Physical Port");

      //
      // SR-IOV Logical
      //
      let sriovLogicalAdapters = await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: 'sriovlogical',
        },
        relations: {
          parents: true
        }
      });
      if (this.request) {
        const ids = await ACLCheck.filterItemsWithRequest(this.request, sriovLogicalAdapters.map(item => item.item_id));
        sriovLogicalAdapters = sriovLogicalAdapters.filter(item => ids.includes(item.item_id));
      }

      const sriovLogicalTable = this.configTable(
        sriovLogicalAdapters.map(item => item.item_id),
        tableKeys(tableSystems.SRIOVLogical),
        ['server']
      );
      sriovLogicalTable.setItemLabel("Logical Port");

      return {
        title: 'SR-IOV',
        content: [],
        subTabs: [
          {
            title: 'Physical',
            content: [
              await sriovPhysTable.generate()
            ],
          },
          {
            title: 'Logical',
            content: [
              await sriovLogicalTable.generate()
            ],
          },
          {
            title: 'Adapter',
            content: [
              await sriovTable.generate(),
            ],
          },
        ]
      };
    }
    else if (tab === 'sea') {
      let seas = await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: 'sea_cfg',
        },
        relations: {
          parents: true
        }
      });

      //ACL filter
      if (this.request) {
        const ids = await ACLCheck.filterItemsWithRequest(this.request, seas.map(item => item.item_id));
        seas = seas.filter(item => ids.includes(item.item_id));
      }

      const SeaTable = this.configTable(
        seas.map(item => item.item_id),
        tableKeys(tableSystems.SEA),
        ['server']
      );
      SeaTable.setItemLabel("SEA");

      ///////////////////////////////////////////////////////////////////////////

      let trunk = await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: 'sea_trunk',
        },
        relations: {
          parents: true
        }
      });

      //ACL filter
      if (this.request) {
        const ids = await ACLCheck.filterItemsWithRequest(this.request, trunk.map(item => item.item_id));
        trunk = trunk.filter(item => ids.includes(item.item_id));
      }

      const trunkTable = this.configTable(
        trunk.map(item => item.item_id),
        tableKeys(tableSystems.Trunk),
        ['server']
      );
      trunkTable.setItemLabel("SEA Trunk");

      ///////////////////////////////////////////////////////////////////////////

      let SEAPhys = await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: 'sea_physical',
        },
        relations: {
          parents: true
        }
      });

      //ACL filter
      if (this.request) {
        const ids = await ACLCheck.filterItemsWithRequest(this.request, SEAPhys.map(item => item.item_id));
        SEAPhys = SEAPhys.filter(item => ids.includes(item.item_id));
      }

      const backingSeaTable = this.configTable(
        SEAPhys.map(item => item.item_id),
        tableKeys(tableSystems.BackingSEA),
        ['server']
      );
      backingSeaTable.setItemLabel("SEA Phys");


      return {
        title: 'SEA',
        content: [],
        subTabs: [
          {
            title: 'SEA',
            content: [
              await SeaTable.generate(),
            ],
          },
          {
            title: 'Trunk',
            content: [
              await trunkTable.generate(),
            ],
          },
          {
            title: 'Physical',
            content: [
              await backingSeaTable.generate(),
            ],
          },
        ]
      };
    }
    else if (tab === 'vnic') {
      let vnics = await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: 'dedicated_vnic',
        },
        relations: {
          parents: true
        }
      });

      //ACL filter
      if (this.request) {
        const ids = await ACLCheck.filterItemsWithRequest(this.request, vnics.map(item => item.item_id));
        vnics = vnics.filter(item => ids.includes(item.item_id));
      }

      const confTable = this.configTable(
        vnics.map(item => item.item_id),
        tableKeys(tableSystems.vNIC),
        ['vm', 'server']
      );
      confTable.setItemLabel("vNIC");

      return {
        title: 'vNIC',
        content: [
          await confTable.generate()
        ],
      };
    }
    else if (tab === 'ioslot') {

      let ioslots = await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: 'ioslot',
        },
        relations: {
          parents: true
        }
      });

      //ACL filter
      if (this.request) {
        const ids = await ACLCheck.filterItemsWithRequest(this.request, ioslots.map(item => item.item_id));
        ioslots = ioslots.filter(item => ids.includes(item.item_id));
      }

      const ioslotTable = this.configTable(
        ioslots.map(item => item.item_id),
        [
          'Description',
          //'SlotPhysicalLocationCode', // This is in SlotDynamicReconfigurationConnectorName
          //'PCAdapterID',
          'PartitionName',
          'PartitionType',
          'SlotDynamicReconfigurationConnectorName'
        ],
        ['server']
      );
      ioslotTable.setItemLabel("IO Slot");

      return {
        title: 'IO Slots',
        content: [
          await ioslotTable.generate()
        ],
      };

    }
  }

  async generateServerModals(servers: ObjectItem[]): Promise<Table> {
    // TODO: optimize and make use async load
    // TODO: better item load
    //
    // Configuration overview - modal tables for server
    //
    let serverTableModals = this.table()
      .addHeader({ value: 'Server' })
      .addHeader({ value: 'Quick info', disable: { search: true, sort: true } })
      .addHeader({ value: 'Detail', disable: { search: true, sort: true } });

    for (const server of servers) {
      //
      // Configuration overview: Quick info
      //
      let srvsTable = this.table()
        .addHeader({ value: 'Server', property: 'SystemName', url: '{{this}}' })
        .addHeader({ value: 'CPU Installed', property: 'InstalledSystemProcessorUnits', number: true, unit: UNIT.cpu_core })
        .addHeader({ value: 'Cores Free', property: 'CurrentAvailableSystemProcessorUnits', number: true, unit: UNIT.cpu_core })
        .addHeader({ value: 'Memory Installed', property: 'InstalledSystemMemory', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.gibi, decimal: 0 })
        .addHeader({ value: 'Memory Free', property: 'CurrentAvailableSystemMemory', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.gibi, decimal: 0 });
      await srvsTable.addPropertiesItem(server.item_id);

      let shps = await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: 'pool',
          parents: {
            parent: server.item_id
          }
        },
        relations: {
          parents: true
        }
      });

      //ACL filter
      if (this.request) {
        const ids = await ACLCheck.filterItemsWithRequest(this.request, shps.map(item => item.item_id));
        shps = shps.filter(item => ids.includes(item.item_id));
      }

      let sharedPoolsTable = this.table()
        .addHeader({ value: 'Pool', property: 'PoolName', url: '{{this}}' })
        .addHeader({ value: 'Max', property: 'MaximumProcessingUnits', unit: UNIT.cpu_core })
        .addHeader({ value: 'Available', property: 'AvailableProcUnits', unit: UNIT.cpu_core })
        .addHeader({ value: 'Pending', property: 'PendingReservedProcessingUnits', unit: UNIT.cpu_core })
        .addHeader({ value: 'Reserved', property: 'CurrentReservedProcessingUnits', unit: UNIT.cpu_core });

      await sharedPoolsTable.addPropertiesItems(shps.map(item => item.item_id));

      let vms = await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: 'vm',
          parents: {
            parent: server.item_id
          }
        },
        relations: {
          parents: true
        }
      });

      //ACL filter
      if (this.request) {
        const ids = await ACLCheck.filterItemsWithRequest(this.request, vms.map(item => item.item_id));
        vms = vms.filter(item => ids.includes(item.item_id));
      }
      let vmsTable = this.table()
        .addHeader({ value: 'LPAR', property: 'PartitionName', url: '{{this}}' })
        .addHeader({ value: 'Processors', property: 'CurrentProcessors', number: true, unit: UNIT.cpu_core })
        .addHeader({ value: 'CPU Entitled', property: 'CurrentProcessingUnits', number: true, unit: UNIT.cpu_core })
        .addHeader({ value: 'Memory Installed', property: 'CurrentMemory', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.gibi, decimal: 0 })
        .addHeader({ value: 'OS', property: 'OperatingSystemVersion' });

      await vmsTable.addPropertiesItems(vms.map(item => item.item_id));
      //
      // Configuration overview: Detail
      //
      // TODO: add all to Virtualization.ts and completely redo this
      const detailMetrics = [
        "AIXCapable",
        "ActivatedLevel",
        "ActivatedServicePackNameAndLevel",
        "ActiveLogicalPartitionMobilityCapable",
        "ActiveLogicalPartitionSharedIdeProcessorsCapable",
        "ActiveMemoryDeduplicationCapable",
        "ActiveMemoryExpansionCapable",
        "ActiveMemoryMirroringCapable",
        "ActiveMemorySharingCapable",
        "AddressBroadcastPolicyCapable",
        "AdvancedBootListSupportCapable",
        "AllowedMemoryRegionSize",
        "AutorecoveryPowerOnCapable",
        "AvailableBarrierSynchronizationRegisterArrays",
        "AvailableWWPNs",
        "BarrierSynchronizationRegisterArraySize",
        "BarrierSynchronizationRegisterCapable",
        "CAPICapable",
        "CapacityOnDemandMemoryCapable",
        "CapacityOnDemandOnOffMemoryCapable",
        "CapacityOnDemandOnOffProcessorCapable",
        "CapacityOnDemandProcessorCapable",
        "CapacityOnDemandTrialMemoryCapable",
        "CapacityOnDemandTrialProcessorCapable",
        "CapacityOnDemandUtilityProcessorCapable",
        "CoDVSNCoExistCapable",
        "ConfigurableHugePages",
        "ConfigurableSystemMemory",
        "ConfigurableSystemProcessorUnits",
        "ConfiguredMirroredMemory",
        "CurrentAssignedMemoryToPartitions",
        "CurrentAvailableHugePages",
        "CurrentAvailableMirroredMemory",
        "CurrentAvailableSystemMemory",
        "CurrentAvailableSystemProcessorUnits",
        "CurrentLogicalMemoryBlockSize",
        "CurrentManufacturingDefaulConfigurationtBootMode",
        "CurrentManufacturingDefaultConfigurationSource",
        "CurrentMaximumAllowedProcessorsPerPartition",
        "CurrentMaximumPartitionsPerHostChannelAdapter",
        "CurrentMaximumProcessorsPerAIXOrLinuxPartition",
        "CurrentMaximumProcessorsPerIBMiPartition",
        "CurrentMaximumProcessorsPerVirtualIOServerPartition",
        "CurrentMaximumVirtualProcessorsPerAIXOrLinuxPartition",
        "CurrentMaximumVirtualProcessorsPerIBMiPartition",
        "CurrentMaximumVirtualProcessorsPerVirtualIOServerPartition",
        "CurrentMemoryMirroringMode",
        "CurrentMirroredMemory",
        "CurrentPowerOnSide",
        "CurrentPowerSavingMode",
        "CurrentProcessingUnitsTotal",
        "CurrentStealableMemory",
        "CurrentStealableProcUnits",
        "CurrentSystemKeylock",
        "CurrentTurbocoreEnabled",
        "CustomLogicalPartitionPlacementCapable",
        "CustomPhysicalPageTableRatioCapable",
        "DeconfiguredSystemMemory",
        "DeconfiguredSystemProcessorUnits",
        "DedicatedProcessorPartitionCapable",
        "DefaultHardwarePageTableRatio",
        "DefaultHardwarePagingTableRatioForDedicatedMemoryPartition",
        "DefaultPhysicalPageTableRatio",
        "DetailedState",
        "DynamicPlatformOptimizationCapable",
        "DynamicSimplifiedRemoteRestartToggleCapable",
        "ElectronicErrorReportingCapable",
        "ExternalIntrusionDetectionCapable",
        "FirmwarePowerSaverCapable",
        "HardwareAcceleratorCapable",
        "HardwareDiscoveryCapable",
        "HardwareMemoryCompressionCapable",
        "HardwareMemoryEncryptionCapable",
        "HardwarePowerSaverCapable",
        "HostChannelAdapterCapable",
        "Hostname",
        "HugePageCount",
        "HugePageMemoryCapable",
        "HugePageMemoryOverrideCapable",
        "HugePageSize",
        "IBMiCapable",
        "IBMiLogicalPartitionMobilityCapable",
        "IBMiLogicalPartitionSuspendCapable",
        "IBMiNetworkInstallCapable",
        "IBMiNetworkInstallVlanCapable",
        "IBMiRestrictedIOModeCapable",
        "InactiveLogicalPartitionMobilityCapable",
        "InstalledSystemMemory",
        "InstalledSystemProcessorUnits",
        "IntelligentPlatformManagementInterfaceCapable",
        "IsClassicHMCManagement",
        "IsHMCPowerVMManagementMaster",
        "IsManagementPartitionPowerVMManagementMaster",
        "IsNotPowerVMManagementMaster",
        "IsPowerVMManagementMaster",
        "IsPowerVMManagementNormalMaster",
        "IsPowerVMManagementPartitionEnabled",
        "IsPowerVMManagementPersistentMaster",
        "IsPowerVMManagementTemporaryMaster",
        "IsPowerVMManagementWithoutMaster",
        "LinuxCapable",
        "LogicalHostEthernetAdapterCapable",
        "LogicalPartitionAffinityGroupCapable",
        "LogicalPartitionAvailabilityPriorityCapable",
        "LogicalPartitionEnergyManagementCapable",
        "LogicalPartitionProcessorCompatibilityModeCapable",
        "LogicalPartitionRemoteRestartCapable",
        "LogicalPartitionSuspendCapable",
        "MachineType",
        "MajorBootType",
        "ManagementVLANForControlChannelCapable",
        "ManufacturingDefaultConfigurationEnabled",
        "MaximumAllowedVirtualProcessorsPerPartition",
        "MaximumBackingDevicesPerVNIC",
        "MaximumHugePages",
        "MaximumIOPools",
        "MaximumMemoryPoolCount",
        "MaximumMirroredMemoryDefragmented",
        "MaximumPagingVirtualIOServersPerSharedMemoryPool",
        "MaximumPartitions",
        "MaximumPowerControlPartitions",
        "MaximumProcessorUnitsPerIBMiPartition",
        "MaximumRemoteRestartPartitions",
        "MaximumSharedProcessorCapablePartitionID",
        "MaximumSuspendablePartitions",
        "MemoryDefragmentationState",
        "MemoryMirroringCapable",
        "MemoryMirroringState",
        "MemoryRegionSize",
        "MemoryUsedByHypervisor",
        "MicroLogicalPartitionCapable",
        "MinimumProcessorUnitsPerVirtualProcessor",
        "MinorBootType",
        "MirrorableMemoryWithDefragmentation",
        "MirrorableMemoryWithoutDefragmentation",
        "MirroredMemoryUsedByHypervisor",
        "Model",
        "PartitionKeyStoreCapable",
        "PartitionSecureBootCapable",
        "PendingAvailableHugePages",
        "PendingAvailableSystemMemory",
        "PendingAvailableSystemProcessorUnits",
        "PendingLogicalMemoryBlockSize",
        "PendingManufacturingDefaulConfigurationtBootMode",
        "PendingManufacturingDefaultConfigurationSource",
        "PendingMaximumPartitionsPerHostChannelAdapter",
        "PendingMemoryMirroringMode",
        "PendingMemoryRegionSize",
        "PendingPowerOnLogicalPartitionStartPolicy",
        "PendingPowerOnSide",
        "PendingSystemKeylock",
        "PendingTurbocoreEnabled",
        "PermanentSystemMemory",
        "PermanentSystemProcessors",
        "PersistentMemoryCapable",
        "PhysicalSystemAttentionLEDState",
        "PlatformMemoryMirroringCapabilityKnown",
        "PlatformMemoryMirroringCapableIfLicensed",
        "PlatformMemoryMirroringLicensed",
        "PowerOffWhenLastLogicalPartitionIsShutdown",
        "PowerOnLogicalPartitionStartPolicy",
        "PowerOnOption",
        "PowerOnSource",
        "PowerOnSpeed",
        "PowerOnSpeedOverride",
        "PowerVMLogicalPartitionSimplifiedRemoteRestartCapable",
        "PrimaryIPAddress",
        "ProcessorThrottling",
        "RedundantErrorPathReportingCapable",
        "RemoteRestartToggleCapable",
        "RequestedHugePages",
        "RequiredPowerSavingMode",
        "SRIOVCapable",
        "SRIOVMigrationCapable",
        "SRIOVRoCECapable",
        "SerialNumber",
        "ServiceProcessorAutonomicIPLCapable",
        "ServiceProcessorConcurrentMaintenanceCapable",
        "ServiceProcessorFailoverCapable",
        "ServiceProcessorFailoverEnabled",
        "ServiceProcessorFailoverReason",
        "ServiceProcessorFailoverState",
        "ServiceProcessorVersion",
        "SharedEthernetFailoverCapable",
        "SharedProcessorPoolCapable",
        "SharedProcessorPoolCount",
        "State",
        "SupportedPartitionProcessorCompatibilityModes",
        "SwitchNetworkInterfaceMessagePassingCapable",
        "SystemFirmware",
        "SystemName",
        "SystemPartitionProcessorLimitCapable",
        "SystemTime",
        "SystemType",
        "Telnet5250ApplicationCapable",
        "TemporaryMemoryForLogicalPartitionMobilityInUse",
        "TemporaryProcessorUnitsForLogicalPartitionMobilityInUse",
        "TotalBarrierSynchronizationRegisterArrays",
        "TurboCoreCapable",
        "TurboCoreSupport",
        "VLANStatisticsCapable",
        "VirtualEthernetAdapterDynamicLogicalPartitionCapable",
        "VirtualEthernetCustomMACAddressCapable",
        "VirtualEthernetQualityOfServiceCapable",
        "VirtualFiberChannelCapable",
        "VirtualIOServerCapable",
        "VirtualNICDedicatedSRIOVCapable",
        "VirtualNICFailOverCapable",
        "VirtualNICSharedSRIOVCapable",
        "VirtualSerialNumberCapable",
        "VirtualServerNetworkingPhase2Capable",
        "VirtualSwitchCapable",
        "VirtualSystemAttentionLEDState",
        "VirtualTrustedPlatformModuleCapable",
        "VirtualizationEngineTechnologiesActivationCapable",
        "WWPNPrefix"
      ];
      const memoryMetricsTera = [
        "ConfigurableSystemMemory",
        "ConfiguredMirroredMemory",
        "CurrentAssignedMemoryToPartitions",
        "CurrentAvailableMirroredMemory",
        "CurrentAvailableSystemMemory",
        "CurrentMirroredMemory",
        "CurrentStealableMemory",
        "DeconfiguredSystemMemory",
        "HugePageSize",
        "InstalledSystemMemory",
        "MaximumMirroredMemoryDefragmented",
        "MemoryUsedByHypervisor",
        "MirrorableMemoryWithDefragmentation",
        "MirrorableMemoryWithoutDefragmentation",
        "MirroredMemoryUsedByHypervisor",
        "PendingAvailableSystemMemory",
      ];
      const memorySizeMetrics = [
        "BarrierSynchronizationRegisterArraySize",
        "CurrentLogicalMemoryBlockSize",
        "HugePageSize",
        "MemoryRegionSize",
        "PendingLogicalMemoryBlockSize",
        "PendingMemoryRegionSize",
        "PermanentSystemMemory",
      ];
      const cpuMetricsNoDecimal = [
        "ConfigurableSystemProcessorUnits",
      ];
      const cpuMetrics = [
        "CurrentAvailableSystemProcessorUnits",
        "CurrentStealableProcUnits",
        "CurrentProcessingUnitsTotal",
        "DeconfiguredSystemProcessorUnits",
        "InstalledSystemProcessorUnits",
        "MaximumProcessorUnitsPerIBMiPartition",
        "MinimumProcessorUnitsPerVirtualProcessor",
        "PendingAvailableSystemProcessorUnits",
      ];

      let detailTable = this.table();
      for (const metric of detailMetrics) {
        if (memoryMetricsTera.includes(metric)) {
          detailTable.addHeader({ value: metric, property: metric, number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.gibi, decimal: 0 });
        }
        else if (memorySizeMetrics.includes(metric)) {
          detailTable.addHeader({ value: metric, property: metric, number: true, unit: UNIT.bytes, decimal: 0 });
        }
        else if (cpuMetrics.includes(metric)) {
          detailTable.addHeader({ value: metric, property: metric, number: true, unit: UNIT.cpu_core });
        }
        else if (cpuMetricsNoDecimal.includes(metric)) {
          detailTable.addHeader({ value: metric, property: metric, number: true, unit: UNIT.cpu_core, decimal: 0 });
        }
        else {
          detailTable.addHeader({ value: metric, property: metric });
        }
      }

      await detailTable.addPropertiesItems([server.item_id]);
      serverTableModals.addRow([
        {
          order: 0, value: server.label,
          url: server ? URL.generate(this.hwType, server.subsystem, server.item_id) : undefined
        },
        {
          order: 1, value: [],
          modal: [
            {
              type: BOX_TYPE.TextBox,
              styleClass: TEXT_STYLE_CLASS.h2,
              text: server.label + " - Quick Info"
            } as TextBox,
            srvsTable.generateBox(),
            sharedPoolsTable.generateBox(),
            vmsTable.generateBox()
          ]
        },
        {
          order: 1, value: [],
          modal: [
            {
              type: BOX_TYPE.TextBox,
              styleClass: TEXT_STYLE_CLASS.h2,
              text: server.label + " - Detail"
            } as TextBox,
            detailTable.generatePivotBox(),
          ]
        },
      ]);
    }

    return serverTableModals;
  }
  // End of Configuration Overview


}

export class PowerTotalPage extends PowerPage {

  async getPath(): Promise<MenuItem[]> {
    let root = new PowerRootFolder(this.itemId, this.request, this.group_id);
    let menuItems = await root.getChildren();
    for (const menuItem of menuItems) {
      if (menuItem.title === 'Totals') {
        const totalsFolder = new PowerTotalFolder(this.itemId, this.request, this.group_id);
        menuItem.children = await totalsFolder.getChildren();
      }
    }
    return menuItems;

  }
}


export class PowerFilesystemPage extends PowerTotalPage {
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
    let fsTable = this.table()
      .addHeader({ value: 'System' })
      .addHeader({ value: 'Filesystem' })
      .addHeader({ value: 'Total[GB]', number: true })
      .addHeader({ value: 'Used[GB]', number: true })
      .addHeader({ value: 'Available[GB]', number: true })
      .addHeader({ value: 'Usage[%]', number: true })
      .addHeader({ value: 'Mounted on' });

    const itemProperties = await this.itemPropertiesRepository.findBy([
      {
        property_name: 'FS',
        item_id: ILike("power_%")
      },
      {
        property_name: 'FS',
        item_id: ILike("nohmc_%")
      }
    ]);

    const powerVmItems = await this.objectItemsRepository.find({
      where: {
        hw_type: 'power',
        subsystem: 'vm',
      }
    });

    const remappedLinuxItems = await this.objectItemsRepository.find({
      where: {
        hw_type: 'linux',
        subsystem: 'server',
        item_id: ILike('power_%'),
      }
    });

    const standaloneLinuxItems = await this.objectItemsRepository.find({
      where: {
        hw_type: 'linux',
        subsystem: 'server',
        item_id: ILike('nohmc_%'),
      }
    });

    for (const itemProperty of itemProperties) {
      let fsLines: { [item_id: string]: { total: string; used: string; label: string; available: string; usage: string; mounted_on: string; }; } = JSON.parse(itemProperty.property_value);
      for (const itemId in fsLines) {
        const line = fsLines[itemId];

        let lparLabel: string;
        let lparUrl: string;

        if (itemProperty.item_id.startsWith('power_')) {
          const bareUuid = itemProperty.item_id.replace(/^power_/, '');
          const vmItem = powerVmItems.find(i => i.item_id === bareUuid);
          if (vmItem) {
            lparLabel = vmItem.label;
          } else {
            const linuxItem = remappedLinuxItems.find(i => i.item_id === itemProperty.item_id);
            lparLabel = linuxItem?.label ?? itemProperty.item_id;
          }
          lparUrl = URL.generate('power', 'vm', bareUuid);

        } else if (itemProperty.item_id.startsWith('nohmc_')) {
          const standaloneItem = standaloneLinuxItems.find(i => i.item_id === itemProperty.item_id);
          lparLabel = standaloneItem?.label ?? itemProperty.item_id;
          lparUrl = URL.generate('power', 'agentstandalone', itemProperty.item_id);

        } else {
          lparLabel = itemProperty.item_id;
          lparUrl = undefined;
        }

        if (!lparLabel || lparLabel === itemProperty.item_id) {
          continue;
        }

        fsTable.addRow([
          { order: 0, value: lparLabel, url: lparUrl },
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
      content: [
        fsTable.generateBox(),
      ],
      help: filesystem_help
    });

    const items_fs = await this.objectItemsRepository.find({
      where: {
        hw_type: 'linux',
        subsystem: 'server',
      }
    });

    if (fs_usage.length >= 1) {

      const itemIds = fs_usage.map(fs_usage_p => fs_usage_p.item_id);
      const powerItemIds = itemIds.filter(id => id.startsWith("power_"));
      //const mountedOn = await ItemPropertiesWrapper.getProperty(powerItemIds, 'mounted_on');
      const filesystem_label = await ItemPropertiesWrapper.getProperty(itemIds, 'filesystem');


      const lparLabels = powerItemIds.map(itemId => {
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
        tabId: 'fs-total',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              await new PowerMetrics.FsTotal().init()
            ],
            uuids: powerItemIds,
            interval: GRAPH_INTERVAL.day,
            aggregated: true,
            label: 'Mounted on',
            minInterval: 60,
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
                      powerItemIds[index],
                      {
                        value: item.label,
                        url: item.itemId !== "Unknown" ? URL.generate('power', "vm", item.itemId.replace("power_", "")) : undefined
                      }
                    ];
                  })
                ),
                showInGraph: true
              }
            ]
          } as unknown as FourGraphBox,
        ],
        help: filesystem_help
      });

      tabs.push({
        title: 'Used',
        tabId: 'fs-used',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              await new PowerMetrics.FsUsed().init()
            ],
            uuids: powerItemIds,
            interval: GRAPH_INTERVAL.day,
            aggregated: true,
            label: 'Mounted on',
            minInterval: 60,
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
                      powerItemIds[index],
                      {
                        value: item.label,
                        url: item.itemId !== "Unknown" ? URL.generate('power', "vm", item.itemId.replace("power_", "")) : undefined
                      }
                    ];
                  })
                ),
                showInGraph: true
              }
            ]
          } as unknown as FourGraphBox,
        ],
        help: filesystem_help
      });

      tabs.push({
        title: 'Available',
        tabId: 'fs-available',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              await new PowerMetrics.FsAvailable().init()
            ],
            uuids: powerItemIds,
            interval: GRAPH_INTERVAL.day,
            aggregated: true,
            label: 'Mounted on',
            minInterval: 60,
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
                      powerItemIds[index],
                      {
                        value: item.label,
                        url: item.itemId !== "Unknown" ? URL.generate('power', "vm", item.itemId.replace("power_", "")) : undefined
                      }
                    ];
                  })
                ),
                showInGraph: true
              }
            ]
          } as unknown as FourGraphBox,
        ],
        help: filesystem_help
      });

      tabs.push({
        title: 'Usage %',
        tabId: 'fs-usage',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              await new PowerMetrics.FsUsage().init()
            ],
            uuids: powerItemIds,
            interval: GRAPH_INTERVAL.day,
            aggregated: true,
            label: 'Mounted on',
            minInterval: 60,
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
                      powerItemIds[index],
                      {
                        value: item.label,
                        url: item.itemId !== "Unknown" ? URL.generate('power', "vm", item.itemId.replace("power_", "")) : undefined
                      }
                    ];
                  })
                ),
                showInGraph: true
              }
            ]
          } as unknown as FourGraphBox,
        ],
        help: filesystem_help
      });
    }

    this.page = new Page(title, tabs);
    return this.page;
  }
}
export class PowerRmccheckPage extends PowerTotalPage {
  title: string = 'RMC Check';

  async getPage() {
    let title = 'RMC Check';
    let tabs: Tab[] = [];

    // Vm
    let vms = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'vm'
      }
    });

    //ACL filter
    if (this.request) {
      const ids = await ACLCheck.filterItemsWithRequest(this.request, vms.map(item => item.item_id));
      vms = vms.filter(item => ids.includes(item.item_id));
    }

    const rmcTable = this.configTable(
      vms.map(vm => vm.item_id),
      ['ResourceMonitoringControlState', 'ResourceMonitoringIPAddress', 'ResourceMonitoringControlOperatingSystemShutdownCapable'],
      ['server']
    );
    rmcTable.setItemLabel("LPAR");
    rmcTable.sortByColumn(2, 'desc');

    tabs.push({
      title: 'RMC Check',
      content: [await rmcTable.generate()],
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}


// Server -> CPU
export class PowerServertotalPage extends PowerTotalPage {
  title: string = 'Total';
  subsystem: string = 'server';
  withItemId: boolean = true;

  async getPage() {
    let title = 'Server Total';

    let items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: this.subsystem
      }
    });

    let item_ids = [];
    for (let i of items) {
      item_ids.push(i.item_id);
    }

    let tabs: Tab[] = [];

    tabs.push({
      title: 'CPU',
      tabId: 'cpu',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.Servercpu_utilization_coresAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'Server',

        } as FourGraphBox,
      ],
      help: cpu_avg_help
    });
    /*issues/1374
    tabs.push({
      title: 'CPU Peak',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.Servercpu_utilization_coresMaxAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'Server',
        } as FourGraphBox,
      ],
      help: cpu_peak_help,
    });
    */

    tabs.push({
      title: 'CPU %',
      tabId: 'cpu-percent',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.Servercpu_utilization_percentAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
        } as FourGraphBox,
      ],
      help: cpu_avg_help,
    });

    tabs.push({
      title: 'CPU phys',
      tabId: 'cpu-phys',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.ServerutilizedProcUnitsAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'Server'
        } as FourGraphBox,
      ],
      help: cpu_avg_help,
    });
    /*issues/1374
    tabs.push({
      title: 'CPU phys max',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.ServerutilizedProcUnitsMaxAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'Server'
        } as FourGraphBox,
      ],
      help: cpu_avg_help,
    });
    */

    tabs.push({
      title: 'CPU phys %',
      tabId: 'cpu-phys-percent',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.ServertotalProcUnitsPercentMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
        } as FourGraphBox,
      ],
      help: cpu_avg_help,
    });

    //await new PowerMetrics.Servercpu_utilization_coresAggrMetric().init(),

    tabs.push({
      title: 'CPU pool phys',
      tabId: 'cpu-pool-phys',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.ServerutilizedProcUnitsPhysicalProcessorAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
        } as FourGraphBox,
      ],
      help: cpu_avg_help,
    });

    tabs.push({
      title: 'Memory used',
      tabId: 'memory-used',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.ServerassignedMemToLparsMetric().init(),
            //await new PowerMetrics.ServeravailableMemMetric().init(),
            //await new PowerMetrics.ServersystemFirmwareUtilAssignedMemMetric().init(),
            //await new PowerMetrics.ServertotalMemMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
        } as FourGraphBox,
      ],
    });

    tabs.push({
      title: 'Memory free',
      tabId: 'memory-free',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            //await new PowerMetrics.ServerassignedMemToLparsMetric().init(),
            await new PowerMetrics.ServeravailableMemMetric().init(),
            //await new PowerMetrics.ServersystemFirmwareUtilAssignedMemMetric().init(),
            //await new PowerMetrics.ServertotalMemMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
        } as FourGraphBox,
      ],
    });

    /*
    tabs.push({
      title: 'Memory firmware',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            //await new PowerMetrics.ServerassignedMemToLparsMetric().init(),
            //await new PowerMetrics.ServeravailableMemMetric().init(),
            await new PowerMetrics.ServersystemFirmwareUtilAssignedMemMetric().init(),
            //await new PowerMetrics.ServertotalMemMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
        } as FourGraphBox,
      ],
    });
    */

    /*
    tabs.push({
      title: 'Memory total',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            //await new PowerMetrics.ServerassignedMemToLparsMetric().init(),
            //await new PowerMetrics.ServeravailableMemMetric().init(),
            //await new PowerMetrics.ServersystemFirmwareUtilAssignedMemMetric().init(),
            await new PowerMetrics.ServertotalMemMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
        } as FourGraphBox,
      ],
    });
    */

    // new method vms
    let vms = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'vm'
      },
    });
    const vm_ids = await ACLCheck.filterItemsWithRequest(this.request, vms.map(item => item.item_id));
    tabs.push({
      title: 'Memory LPAR',
      tabId: 'memory-lpar',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.VmLogicalMemAggrMetric().init(),
          ],
          uuids: vm_ids,
          aggregated: true,
          label: 'LPAR',
          parent: {
            label: 'Server',
            subsystem: 'server'
          }
        } as FourGraphBox,
      ],
    });

    tabs.push({
      title: 'Power Consumption',
      tabId: 'power-consumption',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.ServerpowerReadingAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
        } as FourGraphBox,
      ],
    });

    let sans = await this.objectItemsRepository.find({
      where: {
        hw_type: HwTypeKey.LINUX,
        subsystem: 'san',
        item_id: ILike("power%"),
        label: ILike("fcs%")
      },
      relations: {
        parents: true
      }
    });

    tabs.push({
      title: 'SFP Power',
      tabId: 'sfp-power',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.SanRxPowerAggrMetric().init(),
            await new PowerMetrics.SanTxPowerAggrMetric().init(),
          ],
          uuids: sans.map(san => san.item_id),
          aggregated: true,
          label: 'SAN',
          parent: {
            label: 'LPAR',
            subsystem: 'server'
          },
          skipNull: true
        } as FourGraphBox,
      ],
      help: interface_help,
    });


    /*
    tabs.push({
      title: 'Phys Proc Pool',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            //await new PowerMetrics.ServerassignedProcUnitsPhysicalProcessorMetric().init(),
            //await new PowerMetrics.ServerborrowedProcUnitsPhysicalProcessorMetric().init(),
            await new PowerMetrics.ServerutilizedProcUnitsPhysicalProcessorMetric().init(),
            //await new PowerMetrics.ServeravailableProcUnitsPhysicalProcessorMetric().init(),
            //await new PowerMetrics.ServerconfiguredProcUnitsPhysicalProcessorMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
        } as FourGraphBox,
      ],
    });
    */



    this.page = new Page(title, tabs);
    return this.page;
  }
}
export class PowerVmtotalPage extends PowerTotalPage {
  title: string = 'Total';
  withItemId: boolean = true;

  async getPage() {
    let title = 'LPAR Total';

    let items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'vm'
      }
    });

    let item_ids = [];
    for (let i of items) {
      item_ids.push(i.item_id);
    }

    let tabs: Tab[] = [];

    tabs.push({
      title: 'CPU',
      tabId: 'cpu',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.Vmcpu_utilization_coresAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'LPAR',
          parent: {
            label: 'Server',
            subsystem: 'server'
          }
        } as FourGraphBox,
      ],
      help: cpu_avg_help,
    });
    /*issues/1374
    tabs.push({
      title: 'CPU Peak',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.Vmcpu_utilization_coresMaxAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'LPAR',
          parent:  {
            label: 'Server',
            subsystem: 'server'
          }
        } as FourGraphBox,
      ],
      help: cpu_peak_help,
    });
    */

    tabs.push({
      title: 'CPU %',
      tabId: 'cpu-percent',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [

            await new PowerMetrics.Vmcpu_utilization_percentAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'LPAR',
          parent: {
            label: 'Server',
            subsystem: 'server'
          }
        } as FourGraphBox,
      ],
      help: cpu_avg_help,
    });

    tabs.push({
      title: 'CPU phys',
      tabId: 'cpu-phys',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.VmutilizedProcUnitsAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'LPAR',
          parent: {
            label: 'Server',
            subsystem: 'server'
          }
        } as FourGraphBox,
      ],
      help: cpu_avg_help,
    });
    /*issues/1374
    tabs.push({
      title: 'CPU phys max',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.VmutilizedProcUnitsMaxAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'LPAR',
          parent: {
            label: 'Server',
            subsystem: 'server'
          }
        } as FourGraphBox,
      ],
      help: cpu_avg_help,
    });
    */

    tabs.push({
      title: 'CPU phys %',
      tabId: 'cpu-phys-percent',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.VmutilizedProcUnitsPercentAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'LPAR',
          parent: {
            label: 'Server',
            subsystem: 'server'
          }
        } as FourGraphBox,
      ],
      help: cpu_avg_help,
    });

    //do not show the memory allocation tab - only the os agent tab
    tabs.push({
      title: 'Memory',
      tabId: 'memory',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.VmLogicalMemAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'LPAR',
          parent: {
            label: 'Server',
            subsystem: 'server'
          }
        } as FourGraphBox,
      ],
    });

    //
    // Virtual Ethernet
    //
    let VEA = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'virtualethernet',
      },
      relations: {
        parents: true
      }
    });

    if (VEA.length) {
      let vea_ids = [];
      for (let i of VEA) {
        vea_ids.push(i.item_id);
      }
      tabs.push({
        title: 'vLAN',
        content: [],
        subTabs: [
          {
            title: 'Data',
            content: [
              {
                type: BOX_TYPE.FourGraphBox,
                metrics: [
                  await new PowerMetrics.VirtualethernetreceivedBytesAggrMetric().init(),
                  await new PowerMetrics.VirtualethernetsentBytesAggrMetric().init(),
                ],
                uuids: vea_ids,
                aggregated: true,
                label: 'Virtual Ethernet',
                parent: {
                  label: 'LPAR',
                  subsystem: 'vm'
                },
                properties: [
                  await GraphBuilder.addParentAsProperty("Server", VEA.map(v => v.item_id), "server")
                ],
              } as FourGraphBox
            ],
            help: interface_help,
          },
          {
            title: 'Packets',
            content: [
              {
                type: BOX_TYPE.FourGraphBox,
                metrics: [
                  await new PowerMetrics.VirtualethernetreceivedPacketsAggrMetric().init(),
                  await new PowerMetrics.VirtualethernetsentPacketsAggrMetric().init(),
                ],
                uuids: vea_ids,
                aggregated: true,
                label: 'Virtual Ethernet',
                parent: {
                  label: 'LPAR',
                  subsystem: 'vm'
                },
                properties: [
                  await GraphBuilder.addParentAsProperty("Server", VEA.map(v => v.item_id), "server")
                ],
              } as FourGraphBox
            ],
            help: interface_help,
          },
          //{
          //  title: 'Data Physical',
          //  content: [
          //    {
          //      type: BOX_TYPE.FourGraphBox,
          //      metrics: [
          //        await new PowerMetrics.VirtualethernetreceivedPhysicalBytesAggrMetric().init(),
          //        await new PowerMetrics.VirtualethernetsentPhysicalBytesAggrMetric().init(),
          //      ],
          //      uuids: vea_ids,
          //      aggregated: true,
          //      label: 'Virtual Ethernet',
          //      parent: {
          //        label: 'LPAR',
          //        subsystem: 'vm'
          //      },
          //      properties: [
          //        await GraphBuilder.addParentAsProperty("Server", VEA.map(v => v.item_id), "server")
          //      ],
          //    } as FourGraphBox
          //  ],
          //  help: interface_help,
          //},
          //{
          //  title: 'Packets Physical',
          //  content: [
          //    {
          //      type: BOX_TYPE.FourGraphBox,
          //      metrics: [
          //        await new PowerMetrics.VirtualethernetreceivedPhysicalPacketsAggrMetric().init(),
          //        await new PowerMetrics.VirtualethernetsentPhysicalPacketsAggrMetric().init(),
          //      ],
          //      uuids: vea_ids,
          //      aggregated: true,
          //      label: 'Virtual Ethernet',
          //      parent: {
          //        label: 'LPAR',
          //        subsystem: 'vm'
          //      },
          //      properties: [
          //        await GraphBuilder.addParentAsProperty("Server", VEA.map(v => v.item_id), "server")
          //      ],
          //    } as FourGraphBox
          //  ],
          //  help: interface_help,
          //}
        ]
      });
    }


    this.page = new Page(title, tabs);
    return this.page;
  }
}

export type LsDiskLineT = { disk_size: string; path_prop: string; label?: string; path_info: string; path_stat: string; status: string, statusColor?: string; };
export type Multilin = { wwid: string; alias?: string; attributes: string; paths: string, status: string, statusColor?: string; };

export class PowerMultipathPage extends PowerTotalPage {
  // NOTE: multipath is showed also under HS, so please check it during changes
  // TODO: refactor to share definitions
  //
  title: string = 'Multipath';
  async getPage() {
    let tabs: Tab[] = [];

    const items = await this.objectItemsRepository.find({
      relations: {
        properties: true
      }, where: {
        item_id: ILike("power_%"),
        hw_type: 'linux',
        subsystem: 'server',
        properties: {
          property_name: "LSDISK"
        }
      }
    });

    let lsdiskTable = this.table()
      .addHeader({ value: 'System' })
      .addHeader({ value: 'Disk name' })
      .addHeader({ value: 'Disk size[MB]' })
      .addHeader({ value: 'Disk ID', trim: false })
      .addHeader({ value: 'Path properties', trim: false, newLines: true })
      .addHeader({ value: 'Path info', trim: false, newLines: true })
      .addHeader({ value: 'Path status', trim: false, newLines: true })
      .addHeader({ value: 'Status' });



    for (const item of items) {

      if (item.properties[0]) {
        let lsdiskLines: { [item_id: string]: LsDiskLineT; } = JSON.parse(item.properties[0].property_value);

        let itemIdMultiLine: {
          [key: string]: LsDiskLineT;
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
            { order: 0, value: item.label, url: URL.generate('power', 'vm', item.item_id.replace("power_", "")) },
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

    const linuxItems = await this.objectItemsRepository.find({
      relations: {
        properties: true
      }, where: {
        hw_type: 'linux',
        subsystem: 'server',
        properties: {
          property_name: "MULTILIN"
        }
      }
    });

    for (const item of linuxItems) {

      if (item.properties[0]) {
        let lsdiskLines: { [item_id: string]: Multilin; } = JSON.parse(item.properties[0].property_value);

        let itemIdMultiLine: {
          [key: string]: Multilin;
        } = {};

        for (const itemId in lsdiskLines) {


          const line = lsdiskLines[itemId];
          itemIdMultiLine[line.alias] = itemIdMultiLine[line.alias] ? itemIdMultiLine[line.alias] : {
            attributes: "",
            paths: "",
            wwid: line.wwid,
            status: "",
            statusColor: "",
          };

          if (line && line.paths) {
            if (!line.status && (line.paths.includes('active') || line.paths.includes('ghost') || line.paths.includes('ready'))) {
              itemIdMultiLine[line.alias].statusColor = Color.status.ok;
              line.status = "Ok";
            }
            else {
              itemIdMultiLine[line.alias].statusColor = Color.status.critical;
              line.status = "Critical";
            }
          } else {
            line.status = "";
          }

          itemIdMultiLine[line.alias].attributes = !itemIdMultiLine[line.alias].attributes ? line.attributes : itemIdMultiLine[line.alias].attributes + "\n" + line.attributes;
          itemIdMultiLine[line.alias].paths = !itemIdMultiLine[line.alias].paths ? line.paths.replace(/\//g, '\n').trimEnd() : itemIdMultiLine[line.alias].paths + "\n" + line.paths.replace(/\//g, '\n').trimEnd();
          itemIdMultiLine[line.alias].status = line.status;
        }

        for (const key in itemIdMultiLine) {
          lsdiskTable.addRow([
            { order: 0, value: item.label, url: URL.generate('power', 'vm', item.item_id.replace("power_", "")) },
            { order: 1, value: key },
            { order: 2, value: null },
            { order: 3, value: itemIdMultiLine[key].wwid },
            { order: 4, value: itemIdMultiLine[key].attributes },
            { order: 5, value: itemIdMultiLine[key].paths },
            { order: 6, value: null },
            { order: 7, value: itemIdMultiLine[key].status.trim(), bgColor: itemIdMultiLine[key].statusColor },
          ]);
        }
      }
    }


    lsdiskTable.sortByValues(7, ['Critical', 'Warning', 'OK'], true);
    tabs.push({
      title: 'AIX / Linux',
      content: [
        lsdiskTable.generateBox(),
      ],
      help: multipath_help,
    });

    //
    // IBMi Multipath
    //
    const ibmiItems = await this.objectItemsRepository.find({
      relations: {
        properties: true
      }, where: {
        hw_type: 'as400',
        subsystem: 'server',
        properties: {
          property_name: "MultiPath"
        }
      }
    });
    if (ibmiItems.length > 0) {

      let ibmiMultipathTable = this.table()
        .addHeader({ value: 'System', trim: false })
        .addHeader({ value: 'Resource name', trim: false })
        .addHeader({ value: 'Serial number', trim: false })
        .addHeader({ value: 'Hardware status', trim: false })
        .addHeader({ value: 'Host WWPN', trim: false })
        .addHeader({ value: 'Protection status', trim: false })
        .addHeader({ value: 'Mirrored unit status', trim: false });

      for (const item of ibmiItems) {

        if (item.properties[0]) {
          let row: { [item_id: string]: { sql_hardware_status: string; sql_host_wwpn: string; sql_resource_name: string; sql_protection_status: string; sql_serial_number: string; sql_mirrored_unit_status: string; }; } = JSON.parse(item.properties[0].property_value);


          for (const itemId in row) {
            const line = row[itemId];
            ibmiMultipathTable.addRow([
              { order: 0, value: item.label, url: URL.generate('power', 'vm', item.item_id.replace("as400_", "")) },
              { order: 1, value: line.sql_resource_name },
              { order: 2, value: line.sql_serial_number },
              { order: 3, value: line.sql_hardware_status },
              { order: 4, value: line.sql_host_wwpn },
              { order: 5, value: line.sql_protection_status },
              { order: 6, value: line.sql_mirrored_unit_status },
            ]);
          }
        }
      }

      tabs.push({
        title: 'IBMi',
        content: [
          ibmiMultipathTable.generateBox(),
        ],
        help: multipath_help,
      });
    }

    this.page = new Page(this.title, tabs);
    return this.page;

  }

  async getPath() {
    let root = new PowerRootFolder(this.itemId, this.request, this.group_id);
    let menuItems = await root.getChildren();
    for (const menuItem of menuItems) {
      if (menuItem.title === 'Totals') {
        const totalsFolder = new PowerTotalFolder(this.itemId, this.request, this.group_id);
        menuItem.children = await totalsFolder.getChildren();
      }
    }
    return menuItems;
  }
}

export class PowerPooltotalPage extends PowerTotalPage {
  title: string = 'Total';
  withItemId: boolean = true;

  async getPage() {
    let title = 'Shared CPU Pool Total';

    let items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'pool'
      }
    });

    let item_ids = [];
    for (let i of items) {
      item_ids.push(i.item_id);
    }

    let tabs: Tab[] = [];
    tabs.push({
      title: 'CPU',
      tabId: 'cpu',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.PoolutilizedProcUnitsAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'Shared CPU Pool',
          parent: {
            label: 'Server',
            subsystem: 'server'
          }
        } as FourGraphBox,
      ],
      help: cpu_avg_help,
    });
    /*issues/1374
    tabs.push({
      title: 'CPU Peak',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.PoolutilizedProcUnitsMaxAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'Shared CPU Pool',
          parent:  {
            label: 'Server',
            subsystem: 'server'
          }
        } as FourGraphBox,
      ],
      help: cpu_peak_help,
    });
    */

    tabs.push({
      title: 'CPU %',
      tabId: 'cpu-percent',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.PoolutilizedProcUnitsPercentAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'Shared CPU Pool',
          parent: {
            label: 'Server',
            subsystem: 'server'
          }
        } as FourGraphBox,
      ],
      help: cpu_avg_help,
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class PowerResourcegrouptotalPage extends PowerTotalPage {
  title: string = 'Total';
  withItemId: boolean = true;

  async getPage() {
    let title = 'Resource Group Total';

    let items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'resourcegroup'
      }
    });

    let item_ids = [];
    for (let i of items) {
      item_ids.push(i.item_id);
    }

    let tabs: Tab[] = [];
    tabs.push({
      title: 'CPU',
      tabId: 'rg-total-cpu',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.ResourceGroupUtilizedProcUnitsAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'Resource Group',
          parent: {
            label: 'Server',
            subsystem: 'server'
          }
        } as FourGraphBox,
      ],
      help: cpu_avg_help,
    });
    tabs.push({
      title: 'CPU %',
      tabId: 'rg-total-cpu-pct',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.ResourceGrouputilizedProcUnitsPercent().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'Resource Group',
          parent: {
            label: 'Server',
            subsystem: 'server'
          }
        } as FourGraphBox,
      ],
    });
    /*
    tabs.push({
      title: 'CPU %',
      tabId: 'cpu-percent',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.PoolutilizedProcUnitsPercentAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'Shared CPU Pool',
          parent: {
            label: 'Server',
            subsystem: 'server'
          }
        } as FourGraphBox,
      ],
      help: cpu_avg_help,
    });
    */

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class PowerSeatotalPage extends PowerTotalPage {
  title: string = 'Total';
  withItemId: boolean = true;

  async getPage() {
    let title = 'SEA Total';

    let items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'sea'
      }
    });

    let item_ids = [];
    for (let i of items) {
      item_ids.push(i.item_id);
    }

    let tabs: Tab[] = [];
    tabs.push({
      title: 'Data',
      tabId: 'data',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.SeareceivedBytesAggrMetric().init(),
            await new PowerMetrics.SeasentBytesAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'SEA',
          parent: {
            label: 'Server',
            subsystem: 'server'
          }
        } as FourGraphBox,
      ],
      help: interface_help,
    });
    tabs.push({
      title: 'Packets',
      tabId: 'packets',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.SeareceivedPacketsAggrMetric().init(),
            await new PowerMetrics.SeasentPacketsAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'SEA',
          parent: {
            label: 'Server',
            subsystem: 'server'
          }
        } as FourGraphBox,
      ],
      help: interface_help,
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}
export class PowerFibertotalPage extends PowerTotalPage {
  title: string = 'Total';
  withItemId: boolean = true;

  async getPage() {
    let title = 'SAN Total';

    let items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'fiber'
      }
    });

    let item_ids = [];
    for (let i of items) {
      item_ids.push(i.item_id);
    }

    let tabs: Tab[] = [];
    tabs.push({
      title: 'Data',
      tabId: 'data',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.FiberreadBytesAggrMetric().init(),
            await new PowerMetrics.FiberwriteBytesAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'SAN',
          parent: {
            label: 'Server',
            subsystem: 'server'
          }
        } as FourGraphBox,
      ],
      help: interface_help,
    });
    tabs.push({
      title: 'IO',
      tabId: 'io',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.FibernumOfReadsAggrMetric().init(),
            await new PowerMetrics.FibernumOfWritesAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'SAN',
          parent: {
            label: 'Server',
            subsystem: 'server'
          }
        } as FourGraphBox,
      ],
      help: interface_help,
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}
export class PowerGenerictotalPage extends PowerTotalPage {
  title: string = 'Total';
  withItemId: boolean = true;

  async getPage() {
    let title = 'LAN Total';

    let items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'generic'
      }
    });

    let item_ids = [];
    for (let i of items) {
      item_ids.push(i.item_id);
    }

    let tabs: Tab[] = [];
    tabs.push({
      title: 'Data',
      tabId: 'data',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.GenericreceivedBytesAggrMetric().init(),
            await new PowerMetrics.GenericsentBytesAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'LAN',
          parent: {
            label: 'Server',
            subsystem: 'server'
          }
        } as FourGraphBox,
      ],
      help: interface_help,
    });
    tabs.push({
      title: 'Packets',
      tabId: 'packets',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.GenericreceivedPacketsAggrMetric().init(),
            await new PowerMetrics.GenericsentPacketsAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'LAN',
          parent: {
            label: 'Server',
            subsystem: 'server'
          }
        } as FourGraphBox,
      ],
      help: interface_help,
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}
export class PowerGenericvtotalPage extends PowerTotalPage {
  title: string = 'Total';
  withItemId: boolean = true;

  async getPage() {
    let title = 'vLAN Total';

    let items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'genericv'
      }
    });

    let item_ids = [];
    for (let i of items) {
      item_ids.push(i.item_id);
    }

    let tabs: Tab[] = [];
    tabs.push({
      title: 'Data',
      tabId: 'data',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.GenericvreceivedBytesAggrMetric().init(),
            await new PowerMetrics.GenericvsentBytesAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'vLAN',
          parent: {
            label: 'Server',
            subsystem: 'server'
          }
        } as FourGraphBox,
      ],
      help: interface_help,
    });
    tabs.push({
      title: 'Packets',
      tabId: 'packets',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.GenericvreceivedPacketsAggrMetric().init(),
            await new PowerMetrics.GenericvsentPacketsAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'vLAN',
          parent: {
            label: 'Server',
            subsystem: 'server'
          }
        } as FourGraphBox,
      ],
      help: interface_help,
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}
export class PowerGenericvirtualtotalPage extends PowerTotalPage {
  title: string = 'Total';
  withItemId: boolean = true;

  async getPage() {
    let title = 'vSCSI Total';

    let items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'genericvirtual'
      }
    });

    let item_ids = [];
    for (let i of items) {
      item_ids.push(i.item_id);
    }

    let tabs: Tab[] = [];
    tabs.push({
      title: 'Data',
      tabId: 'data',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.GenericvirtualreadBytesAggrMetric().init(),
            await new PowerMetrics.GenericvirtualwriteBytesAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'vSCSI',
          parent: {
            label: 'Server',
            subsystem: 'server'
          }
        } as FourGraphBox,
      ],
      help: interface_help,
    });
    tabs.push({
      title: 'IO',
      tabId: 'io',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.GenericvirtualnumOfReadsAggrMetric().init(),
            await new PowerMetrics.GenericvirtualnumOfWritesAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'vSCSI',
          parent: {
            label: 'Server',
            subsystem: 'server'
          }
        } as FourGraphBox,
      ],
      help: interface_help,
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}
export class PowerGenericphysicaltotalPage extends PowerTotalPage {
  title: string = 'Total';
  withItemId: boolean = true;

  async getPage() {
    let title = 'SAS Total';

    let items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'genericphysical'
      }
    });

    let item_ids = [];
    for (let i of items) {
      item_ids.push(i.item_id);
    }

    let tabs: Tab[] = [];
    tabs.push({
      title: 'Data',
      tabId: 'data',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.GenericphysicalreadBytesAggrMetric().init(),
            await new PowerMetrics.GenericphysicalwriteBytesAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'SAS',
          parent: {
            label: 'Server',
            subsystem: 'server'
          }
        } as FourGraphBox,
      ],
      help: interface_help,
    });
    tabs.push({
      title: 'IO',
      tabId: 'io',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.GenericphysicalnumOfReadsAggrMetric().init(),
            await new PowerMetrics.GenericphysicalnumOfWritesAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'SAS',
          parent: {
            label: 'Server',
            subsystem: 'server'
          }
        } as FourGraphBox,
      ],
      help: interface_help,
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}
export class PowerHeatotalPage extends PowerTotalPage {
  title: string = 'Total';
  withItemId: boolean = true;

  async getPage() {
    let title = 'HEA Total';

    let items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'hea'
      }
    });

    let item_ids = [];
    for (let i of items) {
      item_ids.push(i.item_id);
    }

    let tabs: Tab[] = [];
    tabs.push({
      title: 'Data',
      tabId: 'data',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.HeareceivedBytesAggrMetric().init(),
            await new PowerMetrics.HeasentBytesAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'HEA',
          parent: {
            label: 'Server',
            subsystem: 'server'
          }
        } as FourGraphBox,
      ],
      help: interface_help,
    });
    tabs.push({
      title: 'Packets',
      tabId: 'packets',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.HeareceivedPacketsAggrMetric().init(),
            await new PowerMetrics.HeasentPacketsAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'HEA',
          parent: {
            label: 'Server',
            subsystem: 'server'
          }
        } as FourGraphBox,
      ],
      help: interface_help,
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}
export class PowerSharedstoragepooltotalPage extends PowerTotalPage {
  title: string = 'Total';
  withItemId: boolean = true;

  async getPage() {
    let title = 'Shared Storage Pool Total';

    let items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'sharedstoragepool'
      }
    });

    let item_ids = [];
    for (let i of items) {
      item_ids.push(i.item_id);
    }

    let tabs: Tab[] = [];
    tabs.push({
      title: 'Data',
      tabId: 'data',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.SharedstoragepoolreadBytesAggrMetric().init(),
            await new PowerMetrics.SharedstoragepoolwriteBytesAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'Shared Storage Pool',
          parent: {
            label: 'Server',
            subsystem: 'server'
          }
        } as FourGraphBox,
      ],
      help: interface_help,
    });
    tabs.push({
      title: 'IO',
      tabId: 'io',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.SharedstoragepoolnumOfReadsAggrMetric().init(),
            await new PowerMetrics.SharedstoragepoolnumOfWritesAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'Shared Storage Pool',
          parent: {
            label: 'Server',
            subsystem: 'server'
          }
        } as FourGraphBox,
      ],
      help: interface_help,
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}
export class PowerVirtualethernettotalPage extends PowerTotalPage {
  title: string = 'Total';
  withItemId: boolean = true;

  async getPage() {
    let title = 'Virtual Ethernet Total';

    let items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'virtualethernet'
      }
    });

    let item_ids = [];
    for (let i of items) {
      item_ids.push(i.item_id);
    }

    let tabs: Tab[] = [];
    tabs.push({
      title: 'Data',
      tabId: 'data',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.VirtualethernetreceivedBytesAggrMetric().init(),
            await new PowerMetrics.VirtualethernetsentBytesAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'Virtual Ethernet',
          parent: {
            label: 'Server',
            subsystem: 'server'
          },
          properties: [
            await GraphBuilder.addParentAsProperty("LPAR", item_ids, "vm")
          ],
        } as FourGraphBox,
      ],
      help: interface_help,
    });
    tabs.push({
      title: 'Packets',
      tabId: 'packets',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.VirtualethernetreceivedPacketsAggrMetric().init(),
            await new PowerMetrics.VirtualethernetsentBytesAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'Virtual Ethernet',
          parent: {
            label: 'Server',
            subsystem: 'server'
          },
          properties: [
            await GraphBuilder.addParentAsProperty("LPAR", item_ids, "vm")
          ],
        } as FourGraphBox,
      ],
      help: interface_help,
    });
    //tabs.push({
    //  title: 'Data Physical',
    //  tabId: 'data-physical',
    //  content: [
    //    {
    //      type: BOX_TYPE.FourGraphBox,
    //      metrics: [
    //        await new PowerMetrics.VirtualethernetreceivedPhysicalBytesAggrMetric().init(),
    //        await new PowerMetrics.VirtualethernetsentPhysicalBytesAggrMetric().init(),
    //      ],
    //      uuids: item_ids,
    //      aggregated: true,
    //      label: 'Virtual Ethernet Data physical Total',
    //      parent: {
    //        label: 'Server',
    //        subsystem: 'server'
    //      },
    //      properties: [
    //        await GraphBuilder.addParentAsProperty("LPAR", item_ids, "vm")
    //      ],
    //    } as FourGraphBox,
    //  ],
    //  help: interface_help,
    //});
    //tabs.push({
    //  title: 'Packets Physical',
    //  tabId: 'packets-physical',
    //  content: [
    //    {
    //      type: BOX_TYPE.FourGraphBox,
    //      metrics: [
    //        await new PowerMetrics.VirtualethernetreceivedPhysicalPacketsAggrMetric().init(),
    //        await new PowerMetrics.VirtualethernetsentPhysicalPacketsAggrMetric().init(),
    //      ],
    //      uuids: item_ids,
    //      aggregated: true,
    //      label: 'Virtual Ethernet Packets physical Total',
    //      parent: {
    //        label: 'Server',
    //        subsystem: 'server'
    //      },
    //      properties: [
    //        await GraphBuilder.addParentAsProperty("LPAR", item_ids, "vm")
    //      ],
    //    } as FourGraphBox,
    //  ],
    //  help: interface_help,
    //});

    this.page = new Page(title, tabs);
    return this.page;
  }
}
export class PowerSriovlogicaltotalPage extends PowerTotalPage {
  title: string = 'Total';
  withItemId: boolean = true;

  async getPage() {
    let title = 'SR-IOV Logical Total';

    let items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'sriovlogical'
      }
    });

    let item_ids = [];
    for (let i of items) {
      item_ids.push(i.item_id);
    }

    let tabs: Tab[] = [];
    tabs.push({
      title: 'Data',
      tabId: 'data',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.SriovlogicalreceivedBytesAggrMetric().init(),
            await new PowerMetrics.SriovlogicalsentBytesAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'SR-IOV Logical',
          parent: {
            label: 'Server',
            subsystem: 'server'
          }
        } as FourGraphBox,
      ],
      help: interface_help,
    });
    tabs.push({
      title: 'Packets',
      tabId: 'packets',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.SriovlogicalreceivedPacketsAggrMetric().init(),
            await new PowerMetrics.SriovlogicalsentPacketsAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'SR-IOV Logical',
          parent: {
            label: 'Server',
            subsystem: 'server'
          }
        } as FourGraphBox,
      ],
      help: interface_help,
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}
export class PowerSriovphysicaltotalPage extends PowerTotalPage {
  title: string = 'Total';
  withItemId: boolean = true;

  async getPage() {
    let title = 'SR-IOV Physical Total';

    let items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'sriovphysical'
      }
    });

    let item_ids = [];
    for (let i of items) {
      item_ids.push(i.item_id);
    }

    let tabs: Tab[] = [];
    tabs.push({
      title: 'Data',
      tabId: 'data',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.SriovphysicalreceivedBytesAggrMetric().init(),
            await new PowerMetrics.SriovphysicalsentBytesAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'SR-IOV Physical',
          parent: {
            label: 'Server',
            subsystem: 'server'
          }
        } as FourGraphBox,
      ],
      help: interface_help,
    });
    tabs.push({
      title: 'Packets',
      tabId: 'packets',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.SriovphysicalreceivedPacketsAggrMetric().init(),
            await new PowerMetrics.SriovphysicalsentPacketsAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'SR-IOV Physical',
          parent: {
            label: 'Server',
            subsystem: 'server'
          }
        } as FourGraphBox,
      ],
      help: interface_help,
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class PowerHealthstatusPage extends PowerPage {
  title: string = 'Health Status';

  async getPage() {
    let title = 'Health Status';
    let tabs = [];

    // HS: Server
    let healthStatusServerTable = await new HealthStatus().setAcl(this.request).getCustomStatusTableHsBox('virtualization', 'power', 'server');
    //let healthStatusServer = new HealthStatus().setAcl(this.request).useLinkToItem(true).getStatusByParameters("server", "virtualization", "Server", "power");

    tabs.push({
      title: 'Server',
      //content: [await healthStatusServer],
      content: [healthStatusServerTable],
    });

    // HS: LPAR
    let healthStatusVm = new HealthStatus().setAcl(this.request).useLinkToItem(true).getHsTableBoxByParameters("vm", "virtualization", "LPAR", "power");
    tabs.push({
      title: 'LPAR',
      content: [await healthStatusVm],
    });

    //
    // ADDITIONAL TABS
    // - Multipath
    // - SFP Power
    // - RMC
    //
    // TODO: shared table definitions, check:
    // - rmccheck
    // - multipath
    //


    //
    // Multipath
    //
    let linuxItemsLsdisk = await this.objectItemsRepository.find({
      relations: {
        properties: true,
      }, where: {
        item_id: ILike("power_%"),
        hw_type: 'linux',
        subsystem: 'server',
        properties: {
          property_name: "LSDISK"
        }
      }
    });

    let linuxItemsMultilin = await this.objectItemsRepository.find({
      relations: {
        properties: true,
      }, where: {
        hw_type: 'linux',
        subsystem: 'server',
        properties: {
          property_name: "MULTILIN"
        }
      }
    });

    let ibmiItems = await this.objectItemsRepository.find({
      relations: {
        properties: true,
      }, where: {
        hw_type: 'as400',
        subsystem: 'server',
        properties: {
          property_name: "MultiPath"
        }
      }
    });

    const agentMapping = await getDataSource().getRepository(AgentMapping).findBy({
      agent_id: In([...linuxItemsLsdisk.map(i => i.item_id), ...linuxItemsMultilin.map(i => i.item_id), ...ibmiItems.map(i => i.item_id)]),
    });
    const agentMap: { [agent_id: string]: string; } = {};
    for (const agentMappingItem of agentMapping) {
      agentMap[agentMappingItem.agent_id] = agentMappingItem.item_id;
    }

    //ACL filter
    if (this.request) {
      let filteredIds = await ACLCheck.filterItemsWithRequest(this.request,
        linuxItemsLsdisk
          .filter(i => agentMap[i.item_id])
          .map(i => agentMap[i.item_id])
      );
      linuxItemsLsdisk = linuxItemsLsdisk.filter(i => agentMap[i.item_id] && filteredIds.includes(agentMap[i.item_id]));

      filteredIds = await ACLCheck.filterItemsWithRequest(this.request,
        linuxItemsMultilin
          .filter(i => agentMap[i.item_id])
          .map(i => agentMap[i.item_id])
      );
      linuxItemsMultilin = linuxItemsMultilin.filter(i => agentMap[i.item_id] && filteredIds.includes(agentMap[i.item_id]));

      filteredIds = await ACLCheck.filterItemsWithRequest(this.request,
        ibmiItems
          .filter(i => agentMap[i.item_id])
          .map(i => agentMap[i.item_id])
      );
      ibmiItems = ibmiItems.filter(i => agentMap[i.item_id] && filteredIds.includes(agentMap[i.item_id]));
    }

    // keep visible, even empty
    let lsdiskTable = this.table()
      .addHeader({ value: 'System' })
      .addHeader({ value: 'Disk name' })
      .addHeader({ value: 'Disk size[MB]' })
      .addHeader({ value: 'Disk ID', trim: false })
      .addHeader({ value: 'Path properties', trim: false, newLines: true })
      .addHeader({ value: 'Path info', trim: false, newLines: true })
      .addHeader({ value: 'Path status', trim: false, newLines: true })
      .addHeader({ value: 'Status' });

    let ibmiMultipathTable = this.table()
      .addHeader({ value: 'System', trim: false })
      .addHeader({ value: 'Resource name', trim: false })
      .addHeader({ value: 'Serial number', trim: false })
      .addHeader({ value: 'Hardware status', trim: false })
      .addHeader({ value: 'Host WWPN', trim: false })
      .addHeader({ value: 'Protection status', trim: false })
      .addHeader({ value: 'Mirrored unit status', trim: false });

    if (ibmiItems.length > 0 || linuxItemsMultilin.length > 0 || linuxItemsLsdisk.length > 0) {

      for (const item of linuxItemsLsdisk) {

        if (item.properties[0]) {
          let lsdiskLines: { [item_id: string]: LsDiskLineT; } = JSON.parse(item.properties[0].property_value);

          let itemIdMultiLine: {
            [key: string]: LsDiskLineT;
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
            }
            else {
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
              { order: 0, value: item.label, url: URL.generate('power', 'vm', item.item_id.replace("power_", "")) },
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


      for (const item of linuxItemsMultilin) {

        if (item.properties[0]) {
          let lsdiskLines: { [item_id: string]: Multilin; } = JSON.parse(item.properties[0].property_value);

          let itemIdMultiLine: {
            [key: string]: Multilin;
          } = {};

          for (const itemId in lsdiskLines) {
            const line = lsdiskLines[itemId];
            itemIdMultiLine[line.alias] = itemIdMultiLine[line.alias] ? itemIdMultiLine[line.alias] : {
              attributes: "",
              paths: "",
              wwid: line.wwid,
              status: "",
              statusColor: "",
            };

            if (line && line.paths) {
              if (!line.status && (line.paths.includes('active') || line.paths.includes('ghost') || line.paths.includes('ready'))) {
                itemIdMultiLine[line.alias].statusColor = Color.status.ok;
                line.status = "Ok";
              }
              else {
                itemIdMultiLine[line.alias].statusColor = Color.status.critical;
                line.status = "Critical";
              }
            } else {
              line.status = "";
            }

            itemIdMultiLine[line.alias].attributes = !itemIdMultiLine[line.alias].attributes ? line.attributes : itemIdMultiLine[line.alias].attributes + "\n" + line.attributes;
            itemIdMultiLine[line.alias].paths = !itemIdMultiLine[line.alias].paths ? line.paths?.replace(/\//g, '\n').trimEnd() : itemIdMultiLine[line.alias].paths + "\n" + line.paths?.replace(/\//g, '\n').trimEnd();
            itemIdMultiLine[line.alias].status = line.status;
          }

          for (const key in itemIdMultiLine) {
            lsdiskTable.addRow([
              { order: 0, value: item.label, url: URL.generate('power', 'vm', item.item_id.replace("power_", "")) },
              { order: 1, value: key },
              { order: 2, value: null },
              { order: 3, value: itemIdMultiLine[key].wwid },
              { order: 4, value: itemIdMultiLine[key].attributes },
              { order: 5, value: itemIdMultiLine[key].paths },
              { order: 6, value: null },
              { order: 7, value: itemIdMultiLine[key].status.trim(), bgColor: itemIdMultiLine[key].statusColor },
            ]);
          }
        }
      }
      lsdiskTable.sortByValues(7, ['Critical', 'Warning', 'OK'], true);

      //
      // IBMi Multipath
      //
      if (ibmiItems.length > 0) {

        for (const item of ibmiItems) {

          if (item.properties[0]) {
            let row: { [item_id: string]: { sql_hardware_status: string; sql_host_wwpn: string; sql_resource_name: string; sql_protection_status: string; sql_serial_number: string; sql_mirrored_unit_status: string; }; } = JSON.parse(item.properties[0].property_value);


            for (const itemId in row) {
              const line = row[itemId];
              ibmiMultipathTable.addRow([
                { order: 0, value: item.label, url: URL.generate('power', 'vm', item.item_id.replace("as400_", "")) },
                { order: 1, value: line.sql_resource_name },
                { order: 2, value: line.sql_serial_number },
                { order: 3, value: line.sql_hardware_status },
                { order: 4, value: line.sql_host_wwpn },
                { order: 5, value: line.sql_protection_status },
                { order: 6, value: line.sql_mirrored_unit_status },
              ]);
            }
          }
        }

      }
    }

    tabs.push({
      title: 'Multipath',
      content: [],
      subTabs: [
        {
          title: 'AIX / Linux',
          content: [
            lsdiskTable.generateBox(),
          ],
          help: multipath_help,
        },
        {
          title: 'IBMi',
          content: [
            ibmiMultipathTable.generateBox(),
          ],
          help: multipath_help,
        },
      ]
    });

    //
    // SFP Power
    //
    let sans = await this.objectItemsRepository.find({
      where: {
        hw_type: HwTypeKey.LINUX,
        subsystem: 'san',
        item_id: ILike("power%"),
        label: ILike("fcs%")
      },
      relations: {
        parents: true
      }
    });

    tabs.push({
      title: 'SFP Power',
      tabId: 'sfppower',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.SanRxPowerAggrMetric().init(),
            await new PowerMetrics.SanTxPowerAggrMetric().init(),
          ],
          uuids: sans.map(san => san.item_id),
          aggregated: true,
          label: 'SAN',
          parent: {
            label: 'LPAR',
            subsystem: 'server'
          },
          skipNull: true
        } as FourGraphBox,
      ],
      help: interface_help,
    });

    //
    // RMC
    //
    let vms = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'vm'
      }
    });

    //ACL filter
    if (this.request) {
      const ids = await ACLCheck.filterItemsWithRequest(this.request, vms.map(item => item.item_id));
      vms = vms.filter(item => ids.includes(item.item_id));
    }

    const rmcTable = this.configTable(
      vms.map(vm => vm.item_id),
      ['ResourceMonitoringControlState', 'ResourceMonitoringIPAddress', 'ResourceMonitoringControlOperatingSystemShutdownCapable'],
      ['server']
    );
    rmcTable.setItemLabel("LPAR");
    rmcTable.sortByColumn(2, 'desc');

    tabs.push({
      title: 'RMC',
      content: [await rmcTable.generate()],
    });


    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class PowerGroupconfigurationPage extends PowerPage {
  async getPage() {
    const menuFormPageItem: MenuFormPageItem = {
      hwType: "power",
      subsystem: "server",
      class: ClassKey.VIRTUALIZATION
    };
    this.page = new Page("Power Server Groups Configuration", [], { title: "Power Server", hwTypes: [menuFormPageItem] });
    return this.page;
  }
}

export class PowerGroupFolder extends PowerFolder {
  serverGroupRepository = getDataSource().getRepository(ServerGroup);
  subsystem: string = "group";

  async getChildren() {
    let menuItems = [];

    const sGroup = await this.serverGroupRepository.findOne({
      where: {
        server_group_id: this.itemId,
        server_group_items: {
          isPrimary: true,
          _item: {
            deletedAt: IsNull()
          }
        }
      },
      relations: {
        server_group_items: {
          _item: true
        }
      }
    });
    if (sGroup) {
      if (sGroup.server_group_items && sGroup.server_group_items.length) {
        menuItems.push(
          new MenuFolder(
            'Totals',
            this.hwType + '/group-totals?ids=' + this.itemId + "&group_id=" + this.itemId,
            'group-totals',
            "group",
            this.itemId,
            PowerGrouptotalsFolder
          )
        );
      }
      for (const { _item: item } of sGroup.server_group_items.filter(i => i._item?.item_id !== undefined)) {
        menuItems.push(
          new MenuFolder(
            item.label,
            item.hw_type + "/server?ids=" + item.item_id + "&group_id=" + this.itemId,
            item.hw_type,
            "server",
            item.item_id + '&group_id=' + this.itemId,
            PowerServerFolder
          )
        );
      }
    }

    this.children = menuItems;

    return menuItems;
  }
};

export class PowerGrouptotalsFolder extends PowerFolder {

  async getChildren() {
    return [
      new MenuLink(
        'Server',
        this.hwType + '/group-server-totals?item_id=' + this.itemId + '&group_id=' + this.itemId,
        'group-server-totals',
        this.itemId,
        true
      ),
      new MenuLink(
        'LPAR',
        this.hwType + '/group-vm-totals?item_id=' + this.itemId + '&group_id=' + this.itemId,
        'group-vm-totals',
        this.itemId
      ),
    ];
  }
}

export abstract class PowerGroupTotalsPage extends PowerPage {
  subsystem: string = 'group';
  withItemId: boolean = true;
  title: string = 'Total';
}

export class PowerGroupservertotalsPage extends PowerGroupTotalsPage {
  async getPage() {
    let title = 'Server Total';

    let items = await this.groupItemsRepository.find({
      where: {
        server_group_id: this.itemId,
        _item: {
          hw_type: this.hwType,
          subsystem: 'server',
          deletedAt: IsNull()
        }
      }
    });

    let item_ids = [];
    for (let i of items) {
      item_ids.push(i.item_id);
    }

    let tabs: Tab[] = [];

    tabs.push({
      title: 'CPU',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.Servercpu_utilization_coresAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'Server',

        } as FourGraphBox,
      ],
      help: cpu_avg_help
    });
    /*issues/1374
    tabs.push({
      title: 'CPU Peak',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.Servercpu_utilization_coresMaxAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'Server',
        } as FourGraphBox,
      ],
      help: cpu_peak_help,
    });
    */

    tabs.push({
      title: 'CPU %',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.Servercpu_utilization_percentAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
        } as FourGraphBox,
      ],
      help: cpu_avg_help,
    });

    tabs.push({
      title: 'CPU phys',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.ServerutilizedProcUnitsAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'Server'
        } as FourGraphBox,
      ],
      help: cpu_avg_help,
    });
    /*issues/1374
    tabs.push({
      title: 'CPU phys max',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.ServerutilizedProcUnitsMaxAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'Server'
        } as FourGraphBox,
      ],
      help: cpu_avg_help,
    });
    */

    tabs.push({
      title: 'CPU phys %',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.ServertotalProcUnitsPercentMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
        } as FourGraphBox,
      ],
      help: cpu_avg_help,
    });

    //await new PowerMetrics.Servercpu_utilization_coresAggrMetric().init(),

    tabs.push({
      title: 'CPU pool phys',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.ServerutilizedProcUnitsPhysicalProcessorAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
        } as FourGraphBox,
      ],
      help: cpu_avg_help,
    });

    tabs.push({
      title: 'Memory used',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.ServerassignedMemToLparsMetric().init(),
            //await new PowerMetrics.ServeravailableMemMetric().init(),
            //await new PowerMetrics.ServersystemFirmwareUtilAssignedMemMetric().init(),
            //await new PowerMetrics.ServertotalMemMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
        } as FourGraphBox,
      ],
    });

    tabs.push({
      title: 'Memory free',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            //await new PowerMetrics.ServerassignedMemToLparsMetric().init(),
            await new PowerMetrics.ServeravailableMemMetric().init(),
            //await new PowerMetrics.ServersystemFirmwareUtilAssignedMemMetric().init(),
            //await new PowerMetrics.ServertotalMemMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
        } as FourGraphBox,
      ],
    });

    /*
    tabs.push({
      title: 'Memory firmware',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            //await new PowerMetrics.ServerassignedMemToLparsMetric().init(),
            //await new PowerMetrics.ServeravailableMemMetric().init(),
            await new PowerMetrics.ServersystemFirmwareUtilAssignedMemMetric().init(),
            //await new PowerMetrics.ServertotalMemMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
        } as FourGraphBox,
      ],
    });
    */

    /*
    tabs.push({
      title: 'Memory total',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            //await new PowerMetrics.ServerassignedMemToLparsMetric().init(),
            //await new PowerMetrics.ServeravailableMemMetric().init(),
            //await new PowerMetrics.ServersystemFirmwareUtilAssignedMemMetric().init(),
            await new PowerMetrics.ServertotalMemMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
        } as FourGraphBox,
      ],
    });
    */

    // new method vms
    let vms = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'vm'
      },
    });
    const vm_ids = await ACLCheck.filterItemsWithRequest(this.request, vms.map(item => item.item_id));
    tabs.push({
      title: 'Memory LPAR',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.VmLogicalMemAggrMetric().init(),
          ],
          uuids: vm_ids,
          aggregated: true,
          label: 'LPAR',
          parent: {
            label: 'Server',
            subsystem: 'server'
          }
        } as FourGraphBox,
      ],
    });

    tabs.push({
      title: 'Power Consumption',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.ServerpowerReadingAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
        } as FourGraphBox,
      ],
    });

    let sans = await this.objectItemsRepository.find({
      where: {
        hw_type: HwTypeKey.LINUX,
        subsystem: 'san',
        item_id: ILike("power%"),
        label: ILike("fcs%")
      },
      relations: {
        parents: true
      }
    });

    tabs.push({
      title: 'SFP Power',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.SanRxPowerAggrMetric().init(),
            await new PowerMetrics.SanTxPowerAggrMetric().init(),
          ],
          uuids: sans.map(san => san.item_id),
          aggregated: true,
          label: 'SAN',
          parent: {
            label: 'LPAR',
            subsystem: 'server'
          },
          skipNull: true
        } as FourGraphBox,
      ],
      help: interface_help,
    });


    /*
    tabs.push({
      title: 'Phys Proc Pool',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            //await new PowerMetrics.ServerassignedProcUnitsPhysicalProcessorMetric().init(),
            //await new PowerMetrics.ServerborrowedProcUnitsPhysicalProcessorMetric().init(),
            await new PowerMetrics.ServerutilizedProcUnitsPhysicalProcessorMetric().init(),
            //await new PowerMetrics.ServeravailableProcUnitsPhysicalProcessorMetric().init(),
            //await new PowerMetrics.ServerconfiguredProcUnitsPhysicalProcessorMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
        } as FourGraphBox,
      ],
    });
    */



    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class PowerGroupvmtotalsPage extends PowerGroupTotalsPage {
  withItemId: boolean = true;
  async getPage() {
    let title = 'LPAR Total';

    let servers = await this.groupItemsRepository.find({
      where: {
        server_group_id: this.itemId,
        _item: {
          subsystem: 'server'
        }
      }
    });

    const items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'vm',
        parents: {
          parent: Any(servers.map(s => s.item_id))
        }
      }
    });

    let item_ids = [];
    for (let i of items) {
      item_ids.push(i.item_id);
    }

    let tabs: Tab[] = [];
    tabs.push({
      title: 'CPU',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.Vmcpu_utilization_coresAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'LPAR'
        } as FourGraphBox,
      ],
      help: cpu_avg_help,
    });
    /*issues/1374
    tabs.push({
      title: 'CPU Peak',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.Vmcpu_utilization_coresMaxAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'LPAR'
        } as FourGraphBox,
      ],
      help: cpu_peak_help,
    });
    */

    tabs.push({
      title: 'CPU %',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.Vmcpu_utilization_percentAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'LPAR'
        } as FourGraphBox,
      ],
      help: cpu_avg_help,
    });
    tabs.push({
      title: 'CPU phys',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.VmutilizedProcUnitsAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'LPAR'
        } as FourGraphBox,
      ],
      help: cpu_avg_help,
    });
    /*issues/1374
    tabs.push({
      title: 'CPU phys max',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.VmutilizedProcUnitsMaxAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'LPAR'
        } as FourGraphBox,
      ],
      help: cpu_avg_help,
    });
    */

    tabs.push({
      title: 'CPU phys %',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.VmutilizedProcUnitsPercentAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'LPAR'
        } as FourGraphBox,
      ],
      help: cpu_avg_help,
    });

    // do not show the memory tab, only os agent
    tabs.push({
      title: 'Memory',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.VmLogicalMemAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'LPAR'
        } as FourGraphBox,
      ],
    });

    let sans = await this.objectItemsRepository.find({
      where: {
        hw_type: HwTypeKey.LINUX,
        subsystem: 'san',
      },
      relations: {
        parents: true
      }
    });

    sans = sans.filter(san =>
      san.parents.some(parent =>
        item_ids.some(item_id => parent.parent.includes(item_id))
      )
    );

    tabs.push({
      title: 'SFP Power',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.SanRxPowerAggrMetric().init(),
            await new PowerMetrics.SanTxPowerAggrMetric().init(),
          ],
          uuids: sans.filter(san => san.label.startsWith("fcs")).map(san => san.item_id),
          aggregated: true,
          label: 'SAN',
          parent: {
            label: 'LPAR',
            subsystem: 'server'
          },
          skipNull: true
        } as FourGraphBox,
      ],
      help: interface_help,
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class PowerServersummaryPage extends PowerPage {
  subsystem = 'server';
  title: string = 'Summary';
  itemId: string;
  withItemId: boolean = true;

  async getPage() {
    let title = 'Server CPU';
    let tabs: Tab[] = [];

    const summary = await (new Summary(this.itemId, this.request, undefined, this.group_id)).gen();
    if (summary) {
      tabs.push(summary);
    }

    this.page = new Page(title, tabs);
    return this.page;
  }
}

//Power -–> Server -> CPU
export class PowerServerPage extends PowerPage {
  subsystem = 'server';
  title: string = 'Server CPU';
  itemId: string;
  withItemId: boolean = true;

  async getPage() {
    let title = 'Server CPU';
    let tabs: Tab[] = [];

    const metricsWrapper = await (new MetricsWrapper(['totalProcUnits'], [this.itemId])).getLastDailyValuesFromTable();
    const maxCpuCores = metricsWrapper[this.itemId]?.['totalProcUnits'];

    tabs.push({
      title: 'CPU',
      tabId: 'cpu',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            //utilization, counting even the idle cycles as utilized. When CPU dedicated, this is total proc units
            await new PowerMetrics.cpu_physical_cores().init(),
            //utilization, deduct the idle cycles. When CPU dedicated, this is in range from 0 to number of total proc units
            await new PowerMetrics.ServerCpu_utilization_coresMetric().init(),
            //total proc units
            //await new PowerMetrics.ServertotalProcUnitsMetric().init(),
            await new PowerMetrics.ServerassignedProcUnitsMetric().init(),
            //vcpu
            await new PowerMetrics.ServerconfigurableProcUnitsMetric().init(),
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,

        await Prediction.generatePredictionBox({
          item_id: this.itemId,
          metric: new PowerMetrics.ServerCpu_utilization_coresMetric().init(),
          other_metrics: [],
          frequency: '6h',
          command: 'predict_cpu',
          interval: 'year',
          max: maxCpuCores
        }),
        await Prediction.generatePredictionBox({
          item_id: this.itemId,
          metric: new PowerMetrics.ServerCpu_utilization_coresMetric().init(),
          other_metrics: [],
          frequency: '5m',
          command: 'predict_cpu',
          interval: 'month',
          max: maxCpuCores
        }),
      ],
      help: cpu_avg_help,
    });

    tabs.push({
      title: 'CPU Peak',
      tabId: 'cpu-peak',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            //utilization max, counting even the idle cycles as utilized. When CPU dedicated, this is total proc units
            await new PowerMetrics.cpu_physical_cores_max().init(),

            await new PowerMetrics.ServerCpu_utilization_coresMaxMetric().init(),

            //total proc units
            //await new PowerMetrics.ServertotalProcUnitsMetric().init(),
            await new PowerMetrics.ServerassignedProcUnitsMetric().init(),

            //vcpu
            await new PowerMetrics.ServerconfigurableProcUnitsMetric().init(),
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
      help: cpu_peak_help,
    });

    tabs.push({
      title: 'CPU %',
      tabId: 'cpu-percent',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [

            //utilization in %, counting even the idle cycles as utilized. When CPU dedicated, this is 100 %
            await new PowerMetrics.ServertotalProcUnitsPercentMetric().init(),

            //utilization in %, deduct the idle cycles. When CPU dedicated, this is in range from 0 to number of 100%
            await new PowerMetrics.ServerCpu_utilization_percentMetric().init(),
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
      help: cpu_avg_help,
    });

    // Physical Processor, these are metrics from API that we do not use now. It might be enabled in future.

    tabs.push({
      title: 'CPU pool phys',
      tabId: 'cpu-pool-phys',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            //usage physical processor
            await new PowerMetrics.ServerutilizedProcUnitsPhysicalProcessorMetric().init(),
            //assigned
            await new PowerMetrics.ServerassignedProcUnitsPhysicalProcessorMetric().init(),
            //configured
            //await new PowerMetrics.ServerassignedMinusBorrowedMetric().init(),
            //await new PowerMetrics.ServerconfiguredProcUnitsPhysicalProcessorMetric().init(),

          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
      help: cpu_avg_help,
    });

    //
    // Resource Group
    //
    let items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'resourcegroup',
        parents: {
          parent: this.itemId.toString()
        }
      },
      relations: {
        parents: true
      }
    });

    if (items.length > 0) {

      let item_ids = [];
      for (let i of items) {
        item_ids.push(i.item_id);
      }

      //
      // CPU
      let metric = await new PowerMetrics.ResourceGroupUtilizedProcUnitsAggrMetric().init();
      metric.stacked = true;
      metric.aggregate = METRIC_AGGREGATE.items;
      metric.type = CHART_TYPE.area;

      let metricAssigned = await new PowerMetrics.ResourceGroupassignedProcUnits().init();
      metricAssigned.aggregate = METRIC_AGGREGATE.sum;
      metricAssigned.type = CHART_TYPE.line;
      metricAssigned.order = 0;
      metricAssigned.legendTop = true;

      tabs.push({
        title: 'Resource Group',
        tabId: 'cpu-resgrp',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              metricAssigned,
              metric,
            ],
            uuids: item_ids,
            aggregated: true,
            label: 'Resource Group',
            //parent:  {
            //  label: 'Pool',
            //  subsystem: 'cmcpool'
            //}
          } as FourGraphBox,
        ],
      });
    }

    tabs.push({
      title: 'Power Consumption',
      tabId: 'power-consumption',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            //power consumption
            await new PowerMetrics.ServerpowerreadingMetric().init(),
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });

    //do not show the memory allocation tab - only the os agent tab

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class PowerServermemoryPage extends PowerPage {
  subsystem = 'server';
  title: string = 'Server Memory';
  itemId: string;
  withItemId: boolean = true;

  async getPage() {
    let title = 'Server Memory';
    let tabs: Tab[] = [];

    // new method vms
    let vms = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'vm',
        parents: {
          parent: this.itemId.toString()
        }

      },
      relations: {
        parents: true
      }
    });
    const vm_ids = await ACLCheck.filterItemsWithRequest(this.request, vms.map(item => item.item_id));

    tabs.push({
      title: 'Memory Server',
      tabId: 'memory-server',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.ServerassignedMemToLparsMetric().init(),
            await new PowerMetrics.ServeravailableMemMetric().init(),
            await new PowerMetrics.ServersystemFirmwareUtilAssignedMemMetric().init(),
            //await new PowerMetrics.ServertotalMemMetric().init(),
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });

    tabs.push({
      title: 'Memory LPAR',
      tabId: 'memory-lpar',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.VmLogicalMemAggrMetric().init(),
          ],
          uuids: vm_ids,
          aggregated: true,
          label: 'LPAR',
          parent: {
            label: 'Server',
            subsystem: 'server'
          }
        } as FourGraphBox,
      ],
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

/**
 *
 * CMC
 *
 */
export class PowerCmcinstallPage extends PowerPage {
  title: string = 'CMC';
  subsystem = 'cmc';

  async getPage() {
    let title = 'PEP2';
    let tabs: Tab[] = [];

    let cmcInstallLink: string = "https://xormon.com/IBM-Power-monitoring-installation.php#CMC";

    let content: Array<HtmlTextBox> = [];

    content.push({
      type: BOX_TYPE.HtmlTextBox,
      html: `IBM Power Enterprise Pools 2.0 are not configured. <br> <a href="${cmcInstallLink}">Installation Documentation</a>`
    } as HtmlTextBox);

    tabs.push({
      title: 'CMC',
      content: content,
    });

    this.page = new Page(title, tabs);
    return this.page;
  }

}


export class PowerCmcconfigurationPage extends PowerPage {
  title: string = 'CMC';
  subsystem = 'cmc';

  async getPage() {
    let title = 'PEP2';
    let tabs: Tab[] = [];

    let pools = await this.objectItemsRepository.findBy({
      hw_type: this.hwType,
      subsystem: 'cmcpool',
    });

    let consoles = await this.objectItemsRepository.findBy({
      hw_type: this.hwType,
      subsystem: 'cmc', // not perfect
    });


    /**
     * NOTE: checkout lpar power cmc data wrapper => reuse lists
     */

    // situation: console -> pools -> configurations
    const consolePoolsTable = this.configTable(
      pools.map(item => item.item_id),
      [
        'CurrentRemainingCreditBalance',
        //'number_of_partitions',
        'base_core_any_os',
        'base_core_linuxvios',
        'proc_available',
        'proc_installed',
        'mem_available',
        'mem_installed',
        'base_memory',
      ],
      ['cmc']
    );
    consolePoolsTable.setItemLabel("PEP2");
    consolePoolsTable.setAcl(this.request);

    tabs.push({
      title: 'PEP2',
      content: [await consolePoolsTable.generate()],
    });

    //----------------------------------------------------------

    let servers = await this.objectItemsRepository.findBy({
      hw_type: this.hwType,
      subsystem: 'cmcserver',
    });

    const consoleServersTable = this.configTable(
      servers.map(item => item.item_id),
      [
        //'pool_name',
        'hmc_names',
        'State',
        //'number_of_partitions',
        'base_core_any_os',
        'base_core_linuxvios',
        'proc_available',
        'proc_installed',
        'mem_available',
        'mem_installed',
        'base_memory',
      ],
      ['cmcpool', 'cmc']
    );

    consoleServersTable.setItemLabel("Server");
    consoleServersTable.setAcl(this.request);

    tabs.push({
      title: 'Server',
      content: [await consoleServersTable.generate()],
    });
    //----------------------------------------------------------

    const poolsBaseTable = this.configTable(
      pools.map(item => item.item_id),
      [
        "base_core_any_os",
        "base_core_linuxvios",
        "base_core_aix",
        "base_core_ibmi",
        "base_core_rhel",
        "base_core_rhcos",
        "base_core_sles"
      ],
      ['cmc']
    );

    poolsBaseTable.setItemLabel("Pool");
    poolsBaseTable.setAcl(this.request);

    tabs.push({
      title: 'Base Cores',
      content: [await poolsBaseTable.generate()],
    });
    //----------------------------------------------------------


    // END
    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class PowerCmctotalPage extends PowerPage {
  title: string = 'CMC';
  subsystem = 'cmc';

  //subsystem = 'cmcpool';
  //title: string = 'Pool';
  //withItemId: boolean = true;

  async getPage() {
    let tabs: Tab[] = [];

    let pools = await this.objectItemsRepository.findBy({
      hw_type: this.hwType,
      subsystem: 'cmcpool',
    });

    const pool_ids = pools.map(item => item.item_id);

    //
    // CPU
    let metric = await new PowerMetrics.CmcPoolcpuUtilization().init();
    metric.stacked = true;
    metric.aggregate = METRIC_AGGREGATE.items;
    metric.type = CHART_TYPE.area;

    let metricBase = await new PowerMetrics.cmcPoolbaseAnyOS().init();
    metricBase.aggregate = METRIC_AGGREGATE.sum;
    metricBase.type = CHART_TYPE.line;

    let metricInstalled = await new PowerMetrics.cmcPoolcpuInstalled().init();
    metricInstalled.aggregate = METRIC_AGGREGATE.sum;
    metricInstalled.type = CHART_TYPE.line;


    tabs.push({
      title: 'CPU',
      tabId: 'cpu',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            //await new PowerMetrics.utilizedProcUnits().init(),
            //metricBase,
            metric,
            //metricInstalled
          ],
          uuids: pool_ids,
          aggregated: true,
          label: 'Pool',
          parent: {
            label: 'CMC',
            subsystem: 'cmc'
          }
        } as FourGraphBox,
      ],
    });

    //
    // Memory
    let metricMem = await new PowerMetrics.cmcPoolMemoryMinutes().init();
    metricMem.stacked = true;
    metricMem.aggregate = METRIC_AGGREGATE.items;
    metricMem.type = CHART_TYPE.area;

    //let metricMemBase = await new PowerMetrics.cmcServerBaseMemory().init();
    //metricMemBase.aggregate = METRIC_AGGREGATE.sum;
    //metricMemBase.type =  CHART_TYPE.line;
    //
    //let metricMemInstalled= await new PowerMetrics.cmcServerInstalledMemory().init();
    //metricMemInstalled.aggregate = METRIC_AGGREGATE.sum;
    //metricMemInstalled.type =  CHART_TYPE.line;

    tabs.push({
      title: 'Memory',
      tabId: 'memory',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            //await new PowerMetrics.utilizedProcUnits().init(),
            //metricBase,
            metricMem,
            //metricInstalled
          ],
          uuids: pool_ids,
          aggregated: true,
          label: 'Pool',
          parent: {
            label: 'CMC',
            subsystem: 'cmc'
          }
        } as FourGraphBox,
      ],
    });

    this.page = new Page(this.title, tabs);

    return this.page;
  }
}

export class PowerCmcconsoleconfigurationPage extends PowerPage {
  title: string = 'CMC';
  subsystem = 'cmc';
  itemId: string;
  withItemId: boolean = true;

  /*
   * NOTE: checkout lpar power cmc data wrapper => reuse lists
   */

  async getPage() {
    let title = 'CMC';
    let tabs: Tab[] = [];

    //----------------------------------------------------------

    let pools = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'cmcpool',
        parents: {
          parent: this.itemId.toString()
        }
      },
      relations: {
        parents: true
      }
    });

    let servers = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'cmcserver',
        parents: {
          parent: this.itemId.toString()
        }
      },
      relations: {
        parents: true
      }
    });

    //----------------------------------------------------------
    // situation: console -> pools -> configurations
    const consolePoolsTable = this.configTable(
      servers.map(item => item.item_id),
      [
        'hmc_names',
        'State',
        //'number_of_partitions',
        'base_core_any_os',
        'base_core_linuxvios',
        'proc_available',
        'proc_installed',
        'mem_available',
        'mem_installed',
        'base_memory',
      ],
      ['cmcpool']
    );

    consolePoolsTable.setItemLabel("Server");
    consolePoolsTable.setAcl(this.request);

    tabs.push({
      title: 'Server',
      content: [await consolePoolsTable.generate()],
    });

    //----------------------------------------------------------

    const poolsBaseTable = this.configTable(
      pools.map(item => item.item_id),
      [
        "base_core_any_os",
        "base_core_linuxvios",
        "base_core_aix",
        "base_core_ibmi",
        "base_core_rhel",
        "base_core_rhcos",
        "base_core_sles"
      ],
    );

    poolsBaseTable.setItemLabel("Pool");
    poolsBaseTable.setAcl(this.request);

    tabs.push({
      title: 'Base Cores',
      content: [await poolsBaseTable.generate()],
    });

    //----------------------------------------------------------

    // END
    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class PowerServerconfigurationPage extends PowerPage {
  title: string = 'Server';
  subsystem = 'server';
  withItemId: boolean = true;

  async getPage() {
    let title = 'Server';
    let tabs: Tab[] = [];

    //
    // Server
    //
    let servers = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'server',
        item_id: this.itemId,
      }
    });

    //ACL filter
    if (this.request) {
      const ids = await ACLCheck.filterItemsWithRequest(this.request, servers.map(item => item.item_id));
      servers = servers.filter(item => ids.includes(item.item_id));
    }

    const serversTable = this.configTable(
      servers.map(item => item.item_id),
      [
        'State',
        'MachineType',
        'Model',
        'SerialNumber',
        'InstalledSystemProcessorUnits',
        'CurrentAvailableSystemProcessorUnits',
        'InstalledSystemMemory',
        'ConfigurableSystemMemory',
        'CurrentAvailableSystemMemory',
        'ConfigurableSystemProcessorUnits',
        //'SystemTime',
        'SystemFirmware'
      ],
    );
    serversTable.setItemLabel("Server");

    tabs.push({
      title: 'Server',
      content: [await serversTable.generate()],
    });

    //
    // LPAR
    //
    let vms = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'vm',
        parents: {
          parent: this.itemId.toString()
        }

      },
      relations: {
        parents: true
      }
    });
    //ACL filter
    if (this.request) {
      const ids = await ACLCheck.filterItemsWithRequest(this.request, vms.map(item => item.item_id));
      vms = vms.filter(item => ids.includes(item.item_id));
    }

    const vmTable = this.configTable(
      vms.map(vm => vm.item_id),
      [
        'PartitionState',
        'SimplifiedRemoteRestartCapable',
        'CurrentProcessingUnits',
        'CurrentProcessors',
        'DesiredProcessors',
        'DesiredVirtualProcessors',
        'AllocatedVirtualProcessors',
        'RunProcessors',
        'CurrentMemory',
        'MinimumMemory',
        'MaximumMemory',
        'CurrentSharingMode',
        'CurrentUncappedWeight',
        'SharedPoolLabel',
        'AssociatedResourceGroup',
        'OperatingSystemVersion'
      ],
      ['server']
    );
    vmTable.setItemLabel("LPAR");
    tabs.push({
      title: 'LPAR',
      content: [await vmTable.generate()],


    });
    // end LPAR

    //
    // Shared CPU Pool
    //
    let pools = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'pool',
        parents: {
          parent: this.itemId.toString()
        }
      },
      relations: {
        parents: true
      }
    });
    //ACL filter
    if (this.request) {
      const ids = await ACLCheck.filterItemsWithRequest(this.request, pools.map(item => item.item_id));
      pools = pools.filter(item => ids.includes(item.item_id));
    }
    const poolTable = this.configTable(
      pools.map(pool => pool.item_id),
      tableKeys(tableSystems.SPP),
      ['server']
    );
    poolTable.setItemLabel("Shared Pool");
    tabs.push({
      title: 'Shared CPU Pools',
      content: [await poolTable.generate()],
    });
    // end pool
    //
    // Resource Group
    //
    let resourceGroups = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'resourcegroup',
        parents: {
          parent: this.itemId.toString()
        }
      },
      relations: {
        parents: true
      }
    });
    //ACL filter
    if (this.request) {
      const ids = await ACLCheck.filterItemsWithRequest(this.request, resourceGroups.map(item => item.item_id));
      resourceGroups = resourceGroups.filter(item => ids.includes(item.item_id));
    }
    const resourceGroupTable = new ConfigurationTable(
      resourceGroups.map(rg => rg.item_id),
      tableKeys(tableSystems.ResourceGroup),
      ['server']
    );
    resourceGroupTable.setItemLabel("Resource Group");
    tabs.push({
      title: 'Resource Group',
      content: [
        await resourceGroupTable.generate()
      ],
    });

    //
    // vSCSI
    //
    let vscsis = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'genericvirtual',
        parents: {
          parent: this.itemId.toString()
        }
      },
      relations: {
        parents: true
      }
    });

    //ACL filter
    if (this.request) {
      const ids = await ACLCheck.filterItemsWithRequest(this.request, vscsis.map(item => item.item_id));
      vscsis = vscsis.filter(item => ids.includes(item.item_id));
    }

    const genericvirtualTable = this.configTable(
      vscsis.map(item => item.item_id),
      tableKeys(tableSystems.vSCSI),
      ['server']
    );
    genericvirtualTable.setItemLabel("vSCSI");

    tabs.push({
      title: 'vSCSI',
      content: [await genericvirtualTable.generate()],
    });
    // end vSCSI

    //
    // NPIV
    //
    let npiv_items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'virtualfibrenpiv',
        parents: {
          parent: this.itemId.toString()
        }
      },
      relations: {
        parents: true
      }
    });

    //ACL filter
    if (this.request) {
      const ids = await ACLCheck.filterItemsWithRequest(this.request, npiv_items.map(item => item.item_id));
      npiv_items = npiv_items.filter(item => ids.includes(item.item_id));
    }

    const npivTable = this.configTable(
      npiv_items.map(item => item.item_id),
      tableKeys(tableSystems.NPIV),
      ['server']
    );
    npivTable.setItemLabel("NPIV");
    npivTable.sortByColumn(2, 'desc');

    tabs.push({
      title: 'NPIV',
      content: [
        await npivTable.generate()
      ],
    });
    // end NPIV

    //
    // Physical Volumes - Disks
    //
    let physicalVolumes = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'physicalvolume',
        parents: {
          parent: this.itemId.toString()
        }
      },
      relations: {
        parents: true
      }
    });

    //ACL filter
    if (this.request) {
      const ids = await ACLCheck.filterItemsWithRequest(this.request, physicalVolumes.map(item => item.item_id));
      physicalVolumes = physicalVolumes.filter(item => ids.includes(item.item_id));
    }

    const physicalVolumesTable = this.configTable(
      physicalVolumes.map(item => item.item_id),
      tableKeys(tableSystems.DISK),
      ['server']
    );
    physicalVolumesTable.setItemLabel("Disk");

    tabs.push({
      title: 'Disk',
      content: [await physicalVolumesTable.generate()],
    });
    // end physical volumes - disks

    //
    // VLAN
    //
    // - Network
    // - vSwitch
    // - Client Network Adapter
    //
    // VLAN/Network
    let vlans = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'virtual_network',
        parents: {
          parent: this.itemId.toString()
        }
      },
      relations: {
        parents: true
      }
    });

    //ACL filter
    if (this.request) {
      const ids = await ACLCheck.filterItemsWithRequest(this.request, vlans.map(item => item.item_id));
      vlans = vlans.filter(item => ids.includes(item.item_id));
    }

    const vlanTable = this.configTable(
      vlans.map(item => item.item_id),
      tableKeys(tableSystems.VLAN),
      []
    );
    vlanTable.setItemLabel("VLAN");

    //
    // Virtual Switch
    //
    let vswitches = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'virtual_switch',
        parents: {
          parent: this.itemId.toString()
        }
      },
      relations: {
        parents: true
      }
    });

    //ACL filter
    if (this.request) {
      const ids = await ACLCheck.filterItemsWithRequest(this.request, vswitches.map(item => item.item_id));
      vswitches = vswitches.filter(item => ids.includes(item.item_id));
    }

    const vswitchTable = this.configTable(
      vswitches.map(item => item.item_id),
      tableKeys(tableSystems.vSwitch),
      []
    );
    vswitchTable.setItemLabel("vSwitch");

    //
    // VLAN/Client Network Adapter
    //
    let clientNetworkAdapters = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'client_network_adapter',
        parents: {
          parent: this.itemId.toString()
        }
      },
      relations: {
        parents: true
      }
    });

    //ACL filter
    if (this.request) {
      const ids = await ACLCheck.filterItemsWithRequest(this.request, clientNetworkAdapters.map(item => item.item_id));
      clientNetworkAdapters = clientNetworkAdapters.filter(item => ids.includes(item.item_id));
    }

    const clientNetworkAdapterTable = this.configTable(
      clientNetworkAdapters.map(item => item.item_id),
      tableKeys(tableSystems.clientNetworkAdapter),
      ['vm']
    );
    clientNetworkAdapterTable.setItemLabel("Adapter");

    tabs.push({
      title: 'VLAN',
      content: [],
      subTabs: [
        {
          title: 'VLAN',
          content: [
            await vlanTable.generate()
          ],
        },
        {
          title: 'vSwitch',
          content: [
            await vswitchTable.generate()
          ],
        },
        {
          title: 'LPAR Adapter',
          content: [
            await clientNetworkAdapterTable.generate()
          ],
        },
      ]
    });
    // end VLAN

    //
    // vNIC
    //
    let vnics = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'dedicated_vnic',
        parents: {
          parent: this.itemId.toString()
        }
      },
      relations: {
        parents: true
      }
    });

    //ACL filter
    if (this.request) {
      const ids = await ACLCheck.filterItemsWithRequest(this.request, vnics.map(item => item.item_id));
      vnics = vnics.filter(item => ids.includes(item.item_id));
    }

    const vNICConfTable = this.configTable(
      vnics.map(item => item.item_id),
      tableKeys(tableSystems.vNIC),
      ['vm']
    );
    vNICConfTable.setItemLabel("vNIC");

    tabs.push({
      title: 'vNIC',
      content: [
        await vNICConfTable.generate()
      ],
    });
    // end vNIC

    //
    // SR-IOV
    //
    let sriov = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'sriov',
        parents: {
          parent: this.itemId.toString()
        }
      },
      relations: {
        parents: true
      }
    });

    if (sriov.length > 0) {
      //ACL filter
      if (this.request) {
        const ids = await ACLCheck.filterItemsWithRequest(this.request, sriov.map(item => item.item_id));
        sriov = sriov.filter(item => ids.includes(item.item_id));
      }

      const sriovTable = this.configTable(
        sriov.map(item => item.item_id),
        tableKeys(tableSystems.SRIOV),
        //['server']
      );
      sriovTable.setItemLabel("SR-IOV Adapter");

      /////////////////////////////////////
      let sriovPhys = await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: 'sriovphysical',
          parents: {
            parent: this.itemId.toString()
          }
        },
        relations: {
          parents: true
        }
      });
      if (this.request) {
        const ids = await ACLCheck.filterItemsWithRequest(this.request, sriovPhys.map(item => item.item_id));
        sriovPhys = sriovPhys.filter(item => ids.includes(item.item_id));
      }

      const sriovPhysTable = this.configTable(
        sriovPhys.map(item => item.item_id),
        tableKeys(tableSystems.SRIOVPhysical),
        //['server']
      );
      sriovPhysTable.setItemLabel("Physical Port");
      /////////////////////////////////////////////////////////
      //
      // SR-IOV Logical
      //
      let sriovLogicalAdapters = await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: 'sriovlogical',
          parents: {
            parent: this.itemId.toString()
          }
        },
        relations: {
          parents: true
        }
      });
      if (this.request) {
        const ids = await ACLCheck.filterItemsWithRequest(this.request, sriovLogicalAdapters.map(item => item.item_id));
        sriovLogicalAdapters = sriovLogicalAdapters.filter(item => ids.includes(item.item_id));
      }

      const sriovLogicalTable = this.configTable(
        sriovLogicalAdapters.map(item => item.item_id),
        tableKeys(tableSystems.SRIOVLogical),
        ['server']
      );
      sriovLogicalTable.setItemLabel("Logical Port");

      tabs.push({
        title: 'SR-IOV',
        content: [],
        subTabs: [
          {
            title: 'Physical',
            content: [
              await sriovPhysTable.generate()
            ],
          },
          {
            title: 'Logical',
            content: [
              await sriovLogicalTable.generate(),
            ],
          },
          {
            title: 'Adapter',
            content: [
              await sriovTable.generate(),
            ],
          },
        ]
      });
    }
    // end SR-IOV

    //
    // SEA
    //
    // - Adapter
    // - Trunk
    // - Physical
    //
    let seas = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'sea_cfg',
        parents: {
          parent: this.itemId.toString()
        }
      },
      relations: {
        parents: true
      }
    });

    // SEA Trunk
    let trunk = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'sea_trunk',
        parents: {
          parent: this.itemId.toString()
        }
      },
      relations: {
        parents: true
      }
    });

    // SEA Physical == Backing SEA
    let SEAPhys = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'sea_physical',
        parents: {
          parent: this.itemId.toString()
        }
      },
      relations: {
        parents: true
      }
    });

    //ACL filter
    if (this.request) {
      const ids = await ACLCheck.filterItemsWithRequest(this.request, seas.map(item => item.item_id));
      seas = seas.filter(item => ids.includes(item.item_id));
    }
    if (this.request) {
      const ids = await ACLCheck.filterItemsWithRequest(this.request, trunk.map(item => item.item_id));
      trunk = trunk.filter(item => ids.includes(item.item_id));
    }
    if (this.request) {
      const ids = await ACLCheck.filterItemsWithRequest(this.request, SEAPhys.map(item => item.item_id));
      SEAPhys = SEAPhys.filter(item => ids.includes(item.item_id));
    }

    if (seas.length > 0) {
      const SeaTable = this.configTable(
        seas.map(item => item.item_id),
        tableKeys(tableSystems.SEA),
        ['server']
      );
      SeaTable.setItemLabel("SEA");


      const trunkTable = this.configTable(
        trunk.map(item => item.item_id),
        tableKeys(tableSystems.Trunk),
        ['server']
      );
      trunkTable.setItemLabel("SEA Trunk");


      const backingSeaTable = this.configTable(
        SEAPhys.map(item => item.item_id),
        tableKeys(tableSystems.BackingSEA),
        ['server']
      );
      backingSeaTable.setItemLabel("SEA Phys");


      tabs.push({
        title: 'SEA',
        content: [],
        subTabs: [
          {
            title: 'SEA',
            content: [
              await SeaTable.generate(),
            ],
          },
          {
            title: 'Trunk',
            content: [
              await trunkTable.generate(),
            ],
          },
          {
            title: 'Physical',
            content: [
              await backingSeaTable.generate()
            ],
          }
        ]
      });
    }
    // end SEA

    //
    // Link Aggregation
    //
    let linkAggs = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'linkaggregation',
        parents: {
          parent: this.itemId.toString()
        }
      },
      relations: {
        parents: true
      }
    });

    //ACL filter
    if (this.request) {
      const ids = await ACLCheck.filterItemsWithRequest(this.request, linkAggs.map(item => item.item_id));
      linkAggs = linkAggs.filter(item => ids.includes(item.item_id));
    }

    const laTable = this.configTable(
      linkAggs.map(item => item.item_id),
      tableKeys(tableSystems.Linkaggregation),
      ['server', 'vm']
    );
    laTable.setItemLabel("Link Aggregation");

    tabs.push({
      title: 'Link Aggr',
      content: [
        await laTable.generate()
      ],
    });
    // end Link Aggregation Table


    //
    // Free Link Aggregation
    //

    //let linkagg = await this.objectItemsRepository.find({
    //  where: {
    //    hw_type: this.hwType,
    //    subsystem: 'freelinkaggregation',
    //    parents: {
    //      parent: this.itemId.toString()
    //    }
    //  },
    //  relations: {
    //    parents: true
    //  }
    //})
    ////ACL filter
    //if (this.request) {
    //  const ids = await ACLCheck.filterItemsWithRequest(this.request, linkagg.map(item => item.item_id));
    //  linkagg = linkagg.filter(item => ids.includes(item.item_id));
    //}
    //const linkaggTable = this.configTable(
    //  linkagg.map(item => item.item_id),
    //  tableKeys(tableSystems.FreeLinkaggregation),
    //  ['server']
    //);
    //linkaggTable.setItemLabel("Link")
    //tabs.push({
    //  title: 'Free Adapters',
    //  content: [await linkaggTable.generate()],
    //});



    // ioadapters agg new method
    /*
    let ioadapters = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'ioadapter',
        parents: {
          parent: this.itemId.toString()
        }
      },
      relations:{
        parents: true
      }
    })

    //ACL filter
    if (this.request){
      const ids = await ACLCheck.filterItemsWithRequest(this.request, ioadapters.map(item => item.item_id));
      ioadapters = ioadapters.filter(item => ids.includes(item.item_id));
    }

    const ioadapterTable = this.configTable(
      ioadapters.map(item => item.item_id),
      ['DeviceName', 'PhysicalLocation', 'DynamicReconfigurationConnectorName', 'UniqueDeviceID', 'AdapterID', 'Description' ],
      ['server']
    );
    ioadapterTable.setItemLabel("IO Adapter");

    tabs.push({
      title: 'IO Adapters',
      content: [await ioadapterTable.generate()],
    });
    */
    // end new method ioadapters

    //
    // IO Slot
    //
    let ioslots = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'ioslot',
        parents: {
          parent: this.itemId.toString()
        }
      },
      relations: {
        parents: true
      }
    });

    //ACL filter
    if (this.request) {
      const ids = await ACLCheck.filterItemsWithRequest(this.request, ioslots.map(item => item.item_id));
      ioslots = ioslots.filter(item => ids.includes(item.item_id));
    }

    const ioslotTable = this.configTable(
      ioslots.map(item => item.item_id),
      [
        'Description',
        //'IOUnitPhysicalLocation',
        //'PCAdapterID',
        //'PCIDeviceID',
        'PartitionName',
        'PartitionType',
        'SlotDynamicReconfigurationConnectorName',
        //'SlotPhysicalLocationCode' // This is in SlotDynamicReconfigurationConnectorName
      ],
      ['server']
    );
    ioslotTable.setItemLabel("IO Slot");

    tabs.push({
      title: 'IO Slots',
      content: [await ioslotTable.generate()],
    });
    // end IO Slots

    // iobuses agg new method
    /*
    let iobuses = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'iobus',
        parents: {
          parent: this.itemId.toString()
        }
      },
      relations:{
        parents: true
      }
    })

    //ACL filter
    if (this.request){
      const ids = await ACLCheck.filterItemsWithRequest(this.request, iobuses.map(item => item.item_id));
      iobuses = iobuses.filter(item => ids.includes(item.item_id));
    }

    const iobusTable = this.configTable(
      iobuses.map(item => item.item_id),
      ['BackplanePhysicalLocation', 'BusDynamicReconfigurationConnectorIndex', 'BusDynamicReconfigurationConnectorName', 'IOBusID' ],
      ['server']
    );
    iobusTable.setItemLabel("IO bus");

    tabs.push({
      title: 'IO Buses',
      content: [await iobusTable.generate()],
    });

    */

    // end new method iobuses

    // profileioslotes agg new method
    /*
    let profileioslots = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'profileioslot',
        parents: {
          parent: this.itemId.toString()
        }
      },
      relations:{
        parents: true
      }
    })

    //ACL filter
    if (this.request){
      const ids = await ACLCheck.filterItemsWithRequest(this.request, profileioslots.map(item => item.item_id));
      profileioslots = profileioslots.filter(item => ids.includes(item.item_id));
    }

    const profileioslotstable = this.configTable(
      profileioslots.map(item => item.item_id),
      ['IOUnitPhysicalLocation', 'SlotPhysicalLocationCode', 'PCAdapterID', 'PartitionName', 'PartitionType', 'SlotDynamicReconfigurationConnectorIndex', 'SlotDynamicReconfigurationConnectorName', 'Description'  ],
      ['server']
    );
    profileioslotstable.setItemLabel("Profile IO Slot");

    tabs.push({
      title: 'Profile IO Slots',
      content: [await profileioslotstable.generate()],
    });
    */
    // end new method profileioslots

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class PowerVmPage extends PowerSingleItemPage {
  subsystem: string = 'vm';
  title: string = 'LPAR CPU';
  withItemId: boolean = true;

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      item_id: this.itemId,
    });

    let title = 'LPAR ' + (item !== null ? item.label : this.itemId);
    let tabs: Tab[] = [];

    //
    // VIOS or LPAR
    // - use to select configuration scheme and topology
    const LPARType = (await this.itemPropertiesRepository.findOne({
      relations: {
        _item: true
      },
      where: [
        {
          property_name: 'PartitionType',
          item_id: this.itemId
        },
      ]
    }))?.property_value == 'Virtual IO Server' ? 'vios' : 'lpar'; // first runs = no conf = LPAR page fails on this => ?


    const metricsWrapper = await (new MetricsWrapper(['currentVirtualProcessors'], [this.itemId])).getLastDailyValuesFromTable();
    const maxCpuCores = metricsWrapper[this.itemId]?.['currentVirtualProcessors'];

    const summary = await (new Summary(this.itemId, this.request, undefined, this.group_id)).gen();
    if (summary) {
      tabs.push(summary);
    }

    const cpuTab = {
      title: 'CPU',
      subTabs: [],
      content: []
    };

    cpuTab.subTabs.push({
      title: 'CPU',
      tabId: 'cpu-cores',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.VmUtilizedProcUnitsMetric().init(),
            await new PowerMetrics.VmCpu_utilization_coresMetric().init(),
            await new PowerMetrics.VmCurrentVirtualProcessorsMetric().init(),
            await new PowerMetrics.VmEntitledProcUnitsMetric().init(),

          ],
          uuids: [
            this.itemId
          ],
          aggregated: false,
        } as FourGraphBox,
        await Prediction.generatePredictionBox({
          item_id: this.itemId,
          metric: new PowerMetrics.VmCpu_utilization_coresMetric().init(),
          other_metrics: [],
          frequency: '6h',
          command: 'predict_vm',
          interval: 'year',
          max: maxCpuCores
        }),
        await Prediction.generatePredictionBox({
          item_id: this.itemId,
          metric: new PowerMetrics.VmCpu_utilization_coresMetric().init(),
          other_metrics: [],
          frequency: '5m',
          command: 'predict_vm',
          interval: 'month',
          max: maxCpuCores
        }),
      ],
      help: cpu_avg_help,
    });

    cpuTab.subTabs.push({
      title: 'CPU Peak',
      tabId: 'cpu-cores-peak',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.VmUtilizedProcUnitsMaxMetric().init(),
            await new PowerMetrics.VmCpu_utilization_coresMaxMetric().init(),
            await new PowerMetrics.VmCurrentVirtualProcessorsMetric().init(),
            await new PowerMetrics.VmEntitledProcUnitsMetric().init(),
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
      help: cpu_peak_help,
    });

    cpuTab.subTabs.push({
      title: 'CPU %',
      tabId: 'cpu-percent',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.VmTotalProcUnitsPercentMetric().init(),
            await new PowerMetrics.VmCpu_utilization_percentMetric().init(),
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
      help: cpu_avg_help,
    });

    tabs.push(cpuTab);

    //
    // LPM
    //
    const serverVms = await this.objectItemsRepository.find({
      relations: {
        parents: true
      },
      where: {
        hw_type: 'power',
        subsystem: 'server_vm',
        parents: {
          parent: this.itemId
        }
      },
      withDeleted: true
    });

    if (Object.keys(serverVms).length > 1) {
      // No migration = no tab
      // VIOS is subsystem VM, no LPM
      // NOTE: there is still an issue: short-lived LPARs could be invisible due to aggregation interval
      tabs.push({
        title: 'LPM',
        tabId: 'lpm',
        content: [
          new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.POWER, 'server_vm')
            .addItems(serverVms.map(item => item.item_id))
            .addMetric('cpu_physical_percent', CHART_TYPE.line, false, 0)
            .setAggregated()
            .setParent({
              label: 'Server',
              subsystem: 'server'
            })
            .setLabel('LPAR')
            .generateGraph()
        ],
      });
    }

    //
    // Virtual Ethernet
    //
    let VEA = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'virtualethernet',
        parents: {
          parent: this.itemId.toString()
        }
      },
      relations: {
        parents: true
      }
    });

    if (VEA.length) {
      let vea_ids = [];
      for (let i of VEA) {
        vea_ids.push(i.item_id);
      }
      tabs.push({
        title: 'vLAN',
        content: [],
        subTabs: [
          {
            title: 'Data',
            content: [
              {
                type: BOX_TYPE.FourGraphBox,
                metrics: [
                  await new PowerMetrics.VirtualethernetreceivedBytesAggrMetric().init(),
                  await new PowerMetrics.VirtualethernetsentBytesAggrMetric().init(),
                ],
                uuids: vea_ids,
                aggregated: true,
                label: 'Virtual Ethernet',
              } as FourGraphBox
            ],
            help: interface_help,
          },
          {
            title: 'Packets',
            content: [
              {
                type: BOX_TYPE.FourGraphBox,
                metrics: [
                  await new PowerMetrics.VirtualethernetreceivedPacketsAggrMetric().init(),
                  await new PowerMetrics.VirtualethernetsentPacketsAggrMetric().init(),
                ],
                uuids: vea_ids,
                aggregated: true,
                label: 'Virtual Ethernet',
              } as FourGraphBox
            ],
            help: interface_help,
          },
          //{
          //  title: 'Data Physical',
          //  content: [
          //    {
          //      type: BOX_TYPE.FourGraphBox,
          //      metrics: [
          //        await new PowerMetrics.VirtualethernetreceivedPhysicalBytesAggrMetric().init(),
          //        await new PowerMetrics.VirtualethernetsentPhysicalBytesAggrMetric().init(),
          //      ],
          //      uuids: vea_ids,
          //      aggregated: true,
          //      label: 'Virtual Ethernet',
          //    } as FourGraphBox
          //  ],
          //  help: interface_help,
          //},
          //{
          //  title: 'Packets Physical',
          //  content: [
          //    {
          //      type: BOX_TYPE.FourGraphBox,
          //      metrics: [
          //        await new PowerMetrics.VirtualethernetreceivedPhysicalPacketsAggrMetric().init(),
          //        await new PowerMetrics.VirtualethernetsentPhysicalPacketsAggrMetric().init(),
          //      ],
          //      uuids: vea_ids,
          //      aggregated: true,
          //      label: 'Virtual Ethernet',
          //    } as FourGraphBox
          //  ],
          //  help: interface_help,
          //}
        ]
      });
    }

    //
    // Disk
    //
    let mapping = new Mapping(this.itemId, MappingType.storage);
    if (await mapping.isExists()) {
      tabs.push({
        title: 'Disks',
        content: [await mapping.genTable()],
      });
    }

    //
    // Topology
    //
    // LAN / SEA
    // LAN / SR-IOV
    // SAN / NPIV
    // LVM / Filesystem
    //
    let topologies = [];
    const isFree = !(await License.checkTechnology('power'));

    if (!isFree) {
      //
      // Topology: LAN / SEA
      //
      let seaCheck = false;

      if (LPARType === 'lpar') {
        seaCheck = (await this.objectItemsRepository.find({
          where: {
            hw_type: this.hwType,
            subsystem: 'client_network_adapter',
            parents: {
              parent: this.itemId.toString()
            }
          },
          relations: {
            parents: true,
            properties: true,
          }
        })).length > 0;
      } else {
        seaCheck = (await this.objectItemsRepository.find({
          where: {
            hw_type: this.hwType,
            subsystem: 'sea_trunk',
            parents: {
              parent: this.itemId.toString()
            }
          },
          relations: {
            parents: true,
            properties: true,
          }
        })).length > 0;
      }

      if (!isFree) {
        if (seaCheck) {
          topologies.push({
            label: "LAN / SEA",
            type: "power-sea",
            hw_type: 'power',
            item_id: this.itemId,
            level: LPARType
          });
        }
      }

      //
      // Topology: LAN / SR-IOV
      //
      let sriovCheck = false;

      if (LPARType === 'lpar') {
        sriovCheck = (await this.objectItemsRepository.find({
          where: {
            hw_type: this.hwType,
            subsystem: 'sriovlogical',
            properties: [
              {
                property_name: 'related_lpar',
                property_value: this.itemId.toString(),
              }
            ]
          },
          relations: {
            parents: true,
            properties: true,
          }
        })).length > 0;
      } else {
        sriovCheck = (await this.objectItemsRepository.find({
          where: {
            hw_type: this.hwType,
            subsystem: 'sriovlogical',
            parents: {
              parent: this.itemId.toString()
            }
          },
          relations: {
            parents: true,
            properties: true,
          }
        })).length > 0;
      }

      if (!isFree) {
        if (sriovCheck) {
          topologies.push({
            label: "SR-IOV",
            type: "power-sriov",
            hw_type: 'power',
            item_id: this.itemId,
            level: LPARType
          });
        }
      }

      //
      // Topology: SAN / NPIV
      //
      const npivCheck = await this.itemPropertiesRepository.findOne({
        relations: {
          _item: true
        },
        where: [
          {
            property_name: 'PartitionType',
            property_value: 'Virtual IO Server',
            item_id: this.itemId
          },
          {
            property_name: 'AssociatedLogicalPartition',
            property_value: this.itemId,
            _item: {
              hw_type: 'power',
              subsystem: 'virtualfibrenpiv'
            }
          }
        ]
      });

      if (npivCheck) {
        if (!isFree) {
          topologies.push({
            label: "SAN / NPIV",
            type: "switch-power",
            hw_type: 'power',
            item_id: this.itemId
          });
        }
      }

      //
      // Topology: LVM / Filesystem
      //
      const agentMapping = await getDataSource().getRepository(AgentMapping).findOneBy({
        item_id: this.itemId,
      });

      if (agentMapping && await getDataSource().getRepository(ItemProperty).findOneBy({
        item_id: agentMapping.agent_id,
        property_name: In(['volgroup_list', 'linux_volgroup_list']),
      })) {
        if (!isFree) {
          topologies.push({
            label: "LVM / Filesystem",
            type: "linux-volume",
            hw_type: 'linux',
            item_id: agentMapping.agent_id,
          });
        }
      }
    }

    //
    // Topologies loaded -> add to tab
    //
    let topologyContent: Array<HtmlTextBox | TopologyRequestBox> = [];
    if (isFree) {
      topologyContent.push(
        Topology.getTopologyLicenseBox('IBM Power')
      );
      tabs.push({
        title: 'Topology',
        content: topologyContent,
      });
    }
    else if (topologies.length > 0) {
      topologyContent.push({
        type: BOX_TYPE.TopologyRequestBox,
        topologies: topologies
      } as TopologyRequestBox);

      tabs.push({
        title: 'Topology',
        content: topologyContent,
      });
    }

    //
    // Configuration
    //
    //  - all         CPU + Memory + simple conf + CFG tracker
    //  - Disk        agent
    //  - VEA         lpar
    //  - SEA Trunk   vios
    //  - SR-IOV      vios
    //
    // CFG Detection
    //
    tabs.push(await this.generateConfigurationTab(item, LPARType));

    this.page = new Page(title, tabs);
    return this.page;
  }

  async generateConfigurationTab(item, LPARType) {
    let subtabs = [];

    const configurationBaseTab = await ConfigurationDetection.genConfigurationDetectionTab(item.item_id);
    subtabs.push(configurationBaseTab);

    {
      let dTab = await this.generateDiskConfigurationTab(item);
      if (dTab) {
        subtabs.push(dTab);
      }
    }

    if (LPARType === "vios") {
      let vSCSIConfigurationTab = await this.generatevSCSIConfigurationTab();
      if (vSCSIConfigurationTab) {
        subtabs.push(vSCSIConfigurationTab);
      }
      let NPIVConfigurationTab = await this.generateNPIVConfigurationTab();
      if (NPIVConfigurationTab) {
        subtabs.push(NPIVConfigurationTab);
      }
      let SEATab = await this.generateSEAConfigurationTab();
      if (SEATab) {
        subtabs.push(SEATab);
      }
      let linkAggregationTab = await this.generateLinkAggregationConfigurationTab();
      if (linkAggregationTab) {
        subtabs.push(linkAggregationTab);
      }
    }
    // TODO: vNIC for LPAR instead
    let SRIOVTab = await this.generateSRIOVConfigurationTab(LPARType);
    if (SRIOVTab) {
      subtabs.push(SRIOVTab);
    }

    if (LPARType === "lpar") {
      let VEATab = await this.generateVEAConfigurationTab();
      if (VEATab) {
        subtabs.push(VEATab);
      }
    }

    let confTabs = {
      title: 'Configuration',
      content: [],
      subTabs: subtabs
    };

    return await confTabs;
  }

  async generateDiskConfigurationTab(item) {
    const diskProp = await getDataSource()
      .getRepository(ItemProperty)
      .findOne({
        where: [
          { item_id: `Linux_${item.item_id}`, property_name: 'disk_table' },
          { item_id: `power_${item.item_id}`, property_name: 'disk_table' },
        ],
      });

    if (diskProp?.property_value) {
      let parsed: any = {};
      try {
        parsed = JSON.parse(diskProp.property_value);
      } catch {
        parsed = null;
      }
      if (parsed && typeof parsed === 'object') {

        const diskTable = this.table();
        diskTable.addHeader({ value: 'Disk Name', number: false });
        diskTable.addHeader({ value: 'Disk Space [GiB]', number: true });
        diskTable.addHeader({ value: 'Disk ID', number: false });

        for (const key in parsed) {
          const disk = parsed[key];
          const name = disk.path_disk ?? '-';
          const sizeGiB = disk.disk_space
            ? (disk.disk_space / 1024 ** 3).toFixed(1)
            : '-';
          const wwn = disk.wwn_id ?? '-';
          diskTable.addRow([
            { order: 0, value: name },
            { order: 1, value: sizeGiB },
            { order: 2, value: wwn },
          ]);
        }

        return {
          title: 'Disk',
          content: [
            {
              type: BOX_TYPE.HtmlTextBox,
              html: '<h3 style="margin: 1em 0 0 0">Disks</h3>',
            } as HtmlTextBox,
            diskTable.generateBox()
          ],
        };
      }
    }
    else {
      return null;
    }
  }

  async generateSEAConfigurationTab() {

    let seas = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'sea_cfg',
        parents: {
          parent: this.itemId.toString()
        }
      },
      relations: {
        parents: true
      }
    });

    //ACL filter
    if (this.request) {
      const ids = await ACLCheck.filterItemsWithRequest(this.request, seas.map(item => item.item_id));
      seas = seas.filter(item => ids.includes(item.item_id));
    }

    const SeaTable = this.configTable(
      seas.map(item => item.item_id),
      tableKeys(tableSystems.SEA).filter(it => it !== 'related_vios'),
      []
    );
    SeaTable.setItemLabel("SEA");

    ///////////////////////////////////////////////////////////////////////////

    let trunk = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'sea_trunk',
        parents: {
          parent: this.itemId.toString()
        }
      },
      relations: {
        parents: true
      }
    });

    //ACL filter
    if (this.request) {
      const ids = await ACLCheck.filterItemsWithRequest(this.request, trunk.map(item => item.item_id));
      trunk = trunk.filter(item => ids.includes(item.item_id));
    }

    const trunkTable = this.configTable(
      trunk.map(item => item.item_id),
      tableKeys(tableSystems.Trunk).filter(it => it !== 'related_vios'),
      []
    );
    trunkTable.setItemLabel("SEA Trunk");

    ///////////////////////////////////////////////////////////////////////////

    let SEAPhys = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'sea_physical',
        parents: {
          parent: this.itemId.toString()
        }
      },
      relations: {
        parents: true
      }
    });

    //ACL filter
    if (this.request) {
      const ids = await ACLCheck.filterItemsWithRequest(this.request, SEAPhys.map(item => item.item_id));
      SEAPhys = SEAPhys.filter(item => ids.includes(item.item_id));
    }

    const backingSeaTable = this.configTable(
      SEAPhys.map(item => item.item_id),
      tableKeys(tableSystems.BackingSEA).filter(it => it !== 'related_vios'),
      []
    );
    backingSeaTable.setItemLabel("SEA Phys");


    if (trunk.length > 0) {

      return {
        title: 'SEA',
        content: [
          //{
          //  type: BOX_TYPE.HtmlTextBox,
          //  html: '<h3 style="margin: 1em 0 0 0">SEA Trunk</h3>',
          //} as HtmlTextBox,
          await SeaTable.generate(),
          {
            type: BOX_TYPE.HtmlTextBox,
            html: '<h3 style="margin: 1em 0 0 0">SEA Trunk</h3>',
          } as HtmlTextBox,
          await trunkTable.generate(),
          {
            type: BOX_TYPE.HtmlTextBox,
            html: '<h3 style="margin: 1em 0 0 0">Physical Adapter</h3>',
          } as HtmlTextBox,
          await backingSeaTable.generate(),
        ],
      };
    }
    else {
      return null;
    }
  }

  async generateLinkAggregationConfigurationTab() {
    let linkAggregations = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'linkaggregation',
        parents: {
          parent: this.itemId.toString()
        }
      },
      relations: {
        parents: true
      }
    });

    if (this.request) {
      const ids = await ACLCheck.filterItemsWithRequest(this.request, linkAggregations.map(item => item.item_id));
      linkAggregations = linkAggregations.filter(item => ids.includes(item.item_id));
    }

    if (linkAggregations.length > 0) {
      const confTable = this.configTable(
        linkAggregations.map(itemx => itemx.item_id),
        tableKeys(tableSystems.Linkaggregation),
        []
      );
      confTable.setItemLabel("Link Aggregation");

      return {
        title: 'Link Aggregation',
        content: [
          await confTable.generate()
        ],
      };
    }
    else {
      return null;
    }
  }

  async generateSRIOVConfigurationTab(LPARType) {
    let sriovs = [];
    if (LPARType === "vios") {
      sriovs = await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: 'sriovlogical',
          parents: {
            parent: this.itemId.toString()
          }
        },
        relations: {
          parents: true
        }
      });
    } else {
      sriovs = await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: 'sriovlogical',
          properties: [
            {
              property_name: 'related_lpar',
              property_value: this.itemId.toString(),
            }
          ]
        },
        relations: {
          parents: true,
          properties: true,
        }
      });
    }

    if (this.request) {
      const ids = await ACLCheck.filterItemsWithRequest(this.request, sriovs.map(item => item.item_id));
      sriovs = sriovs.filter(item => ids.includes(item.item_id));
    }

    if (sriovs.length > 0) {
      const confTable = this.configTable(
        sriovs.map(itemx => itemx.item_id),
        tableKeys(tableSystems.SRIOVLogical),
        []
      );
      confTable.setItemLabel("Logical Port");

      return {
        title: 'SR-IOV',
        content: [
          await confTable.generate()
        ],
      };
    }
    else {
      return null;
    }
  }

  async generatevSCSIConfigurationTab() {
    let vscsis = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'genericvirtual',
        parents: {
          parent: this.itemId.toString()
        }
      },
      relations: {
        parents: true
      }
    });

    //ACL filter
    if (this.request) {
      const ids = await ACLCheck.filterItemsWithRequest(this.request, vscsis.map(item => item.item_id));
      vscsis = vscsis.filter(item => ids.includes(item.item_id));
    }

    if (vscsis.length > 0) {
      const genericvirtualTable = this.configTable(
        vscsis.map(item => item.item_id),
        tableKeys(tableSystems.vSCSI),
        []
      );
      genericvirtualTable.setItemLabel("vSCSI");

      return {
        title: 'vSCSI',
        content: [await genericvirtualTable.generate()],
      };

    } else {
      return null;
    }
  }


  async generateNPIVConfigurationTab() {
    let npiv_items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'virtualfibrenpiv',
        parents: {
          parent: this.itemId.toString()
        }
      },
      relations: {
        parents: true
      }
    });

    //ACL filter
    if (this.request) {
      const ids = await ACLCheck.filterItemsWithRequest(this.request, npiv_items.map(item => item.item_id));
      npiv_items = npiv_items.filter(item => ids.includes(item.item_id));
    }

    if (npiv_items.length > 0) {
      const npivTable = this.configTable(
        npiv_items.map(item => item.item_id),
        tableKeys(tableSystems.NPIV),
        []
      );
      npivTable.setItemLabel("NPIV");
      npivTable.sortByColumn(2, 'desc');

      return {
        title: 'NPIV',
        content: [
          await npivTable.generate()
        ],
      };

    } else {
      return null;
    }
  }

  async generateVEAConfigurationTab() {
    let clientNetworkAdapters = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'client_network_adapter',
        parents: {
          parent: this.itemId.toString()
        }
      },
      relations: {
        parents: true
      }
    });
    //ACL filter
    if (this.request) {
      const ids = await ACLCheck.filterItemsWithRequest(this.request, clientNetworkAdapters.map(item => item.item_id));
      clientNetworkAdapters = clientNetworkAdapters.filter(item => ids.includes(item.item_id));
    }

    if (clientNetworkAdapters.length > 0) {
      const clientNetworkAdapterTable = this.configTable(
        clientNetworkAdapters.map(itemx => itemx.item_id),
        tableKeys(tableSystems.clientNetworkAdapter),
        []
      );
      clientNetworkAdapterTable.setItemLabel("Adapter");
      let vlanTable = await clientNetworkAdapterTable.generate();

      return {
        title: 'Network Adapter',
        content: [
          {
            type: BOX_TYPE.HtmlTextBox,
            html: '<h3 style="margin: 1em 0 0 0">Client Network Adapter</h3>',
          } as HtmlTextBox,
          await vlanTable,
        ],
      };
    } else {
      return null;
    }
  }

}


export class PowerServervmtotalsPage extends PowerServerTotalsPage {
  withItemId: boolean = true;
  async getPage() {
    let title = 'LPAR Total';

    let items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'vm',
        parents: {
          parent: this.itemId.toString()
        }
      },
      relations: {
        parents: true
      }
    });

    let item_ids = [];
    for (let i of items) {
      item_ids.push(i.item_id);
    }

    let tabs: Tab[] = [];
    tabs.push({
      title: 'CPU',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.Vmcpu_utilization_coresAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'LPAR'
        } as FourGraphBox,
      ],
      help: cpu_avg_help,
    });
    /*issues/1374
    tabs.push({
      title: 'CPU Peak',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.Vmcpu_utilization_coresMaxAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'LPAR'
        } as FourGraphBox,
      ],
      help: cpu_peak_help,
    });
    */

    tabs.push({
      title: 'CPU %',
      tabId: 'cpu-percent',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.Vmcpu_utilization_percentAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'LPAR'
        } as FourGraphBox,
      ],
      help: cpu_avg_help,
    });
    tabs.push({
      title: 'CPU phys',
      tabId: 'cpu-phys',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.VmutilizedProcUnitsAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'LPAR'
        } as FourGraphBox,
      ],
      help: cpu_avg_help,
    });
    /*issues/1374
    tabs.push({
      title: 'CPU phys max',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.VmutilizedProcUnitsMaxAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'LPAR'
        } as FourGraphBox,
      ],
      help: cpu_avg_help,
    });
    */

    tabs.push({
      title: 'CPU phys %',
      tabId: 'cpu-phys-percent',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.VmutilizedProcUnitsPercentAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'LPAR'
        } as FourGraphBox,
      ],
      help: cpu_avg_help,
    });

    // do not show the memory tab, only os agent
    tabs.push({
      title: 'Memory',
      tabId: 'memory',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.VmLogicalMemAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'LPAR'
        } as FourGraphBox,
      ],
    });

    let VEA = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'virtualethernet',
        parents: {
          parent: this.itemId.toString()
        }
      },
      relations: {
        parents: true
      }
    });

    if (VEA.length) {
      let vea_ids = [];
      for (let i of VEA) {
        vea_ids.push(i.item_id);
      }
      tabs.push({
        title: 'vLAN',
        content: [],
        subTabs: [
          {
            title: 'Data',
            content: [
              {
                type: BOX_TYPE.FourGraphBox,
                metrics: [
                  await new PowerMetrics.VirtualethernetreceivedBytesAggrMetric().init(),
                  await new PowerMetrics.VirtualethernetsentBytesAggrMetric().init(),
                ],
                uuids: vea_ids,
                aggregated: true,
                label: 'Virtual Ethernet',
                parent: {
                  label: "LPAR",
                  subsystem: "vm"
                }
              } as FourGraphBox
            ],
            help: interface_help,
          },
          {
            title: 'Packets',
            content: [
              {
                type: BOX_TYPE.FourGraphBox,
                metrics: [
                  await new PowerMetrics.VirtualethernetreceivedPacketsAggrMetric().init(),
                  await new PowerMetrics.VirtualethernetsentPacketsAggrMetric().init(),
                ],
                uuids: vea_ids,
                aggregated: true,
                label: 'Virtual Ethernet',
                parent: {
                  label: "LPAR",
                  subsystem: "vm"
                }
              } as FourGraphBox
            ],
            help: interface_help,
          },
          //{
          //  title: 'Data Physical',
          //  content: [
          //    {
          //      type: BOX_TYPE.FourGraphBox,
          //      metrics: [
          //        await new PowerMetrics.VirtualethernetreceivedPhysicalBytesAggrMetric().init(),
          //        await new PowerMetrics.VirtualethernetsentPhysicalBytesAggrMetric().init(),
          //      ],
          //      uuids: vea_ids,
          //      aggregated: true,
          //      label: 'Virtual Ethernet',
          //      parent: {
          //        label: "LPAR",
          //        subsystem: "vm"
          //      }
          //    } as FourGraphBox
          //  ],
          //  help: interface_help,
          //},
          //{
          //  title: 'Packets Physical',
          //  content: [
          //    {
          //      type: BOX_TYPE.FourGraphBox,
          //      metrics: [
          //        await new PowerMetrics.VirtualethernetreceivedPhysicalPacketsAggrMetric().init(),
          //        await new PowerMetrics.VirtualethernetsentPhysicalPacketsAggrMetric().init(),
          //      ],
          //      uuids: vea_ids,
          //      aggregated: true,
          //      label: 'Virtual Ethernet',
          //      parent: {
          //        label: "LPAR",
          //        subsystem: "vm"
          //      }
          //    } as FourGraphBox
          //  ],
          //  help: interface_help,
          //}
        ]
      });
    }


    let sans = await this.objectItemsRepository.find({
      where: {
        hw_type: HwTypeKey.LINUX,
        subsystem: 'san',
      },
      relations: {
        parents: true
      }
    });

    sans = sans.filter(san =>
      san.parents.some(parent =>
        item_ids.some(item_id => parent.parent.includes(item_id))
      )
    );

    tabs.push({
      title: 'SFP Power',
      tabId: 'san-power',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.SanRxPowerAggrMetric().init(),
            await new PowerMetrics.SanTxPowerAggrMetric().init(),
          ],
          uuids: sans.filter(san => san.label.startsWith("fcs")).map(san => san.item_id),
          aggregated: true,
          label: 'SAN',
          parent: {
            label: 'LPAR',
            subsystem: 'server'
          },
          skipNull: true
        } as FourGraphBox,
      ],
      help: interface_help,
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class PowerServerpooltotalsPage extends PowerServerTotalsPage {
  async getPage() {
    let title = 'Pool Totals';

    let items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'pool',
        parents: {
          parent: this.itemId.toString()
        }
      },
      relations: {
        parents: true
      }
    });


    let item_ids = [];
    for (let i of items) {
      item_ids.push(i.item_id);
    }

    let tabs: Tab[] = [];
    tabs.push({
      title: 'CPU',
      tabId: 'cpu',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.PoolutilizedProcUnitsAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'Shared CPU Pool'
        } as FourGraphBox,
      ],
      help: cpu_avg_help,
    });
    /*issues/1374
    tabs.push({
      title: 'CPU Peak',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.PoolutilizedProcUnitsMaxAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
        } as FourGraphBox,
      ],
      help: cpu_peak_help,
    });
    */
    tabs.push({
      title: 'CPU %',
      tabId: 'cpu-percent',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.PooltotalUtilizedProcUnitsPercentMetric().init(),
            //await new PowerMetrics.PooltotalUtilizedProcUnitsPercentMaxMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'Shared CPU Pool'
        } as FourGraphBox,
      ],
      help: cpu_avg_help,
    });
    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class PowerServerresourcegrouptotalsPage extends PowerServerTotalsPage {
  async getPage() {
    let title = 'Resource Group Totals';

    let items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'resourcegroup',
        parents: {
          parent: this.itemId.toString()
        }
      },
      relations: {
        parents: true
      }
    });


    let item_ids = [];
    for (let i of items) {
      item_ids.push(i.item_id);
    }

    let tabs: Tab[] = [];

    tabs.push({
      title: 'CPU',
      tabId: 'cpu',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.ResourceGroupUtilizedProcUnitsAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'Resource Group'
        } as FourGraphBox,
      ],
      help: cpu_avg_help,
    });

    tabs.push({
      title: 'CPU %',
      tabId: 'cpu-pct',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.ResourceGrouputilizedProcUnitsPercent().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'Resource Group'
        } as FourGraphBox,
      ],
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class PowerServerseatotalsPage extends PowerServerTotalsPage {
  async getPage() {
    let title = 'SEA Totals';

    let items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'sea',
        parents: {
          parent: this.itemId.toString()
        }
      },
      relations: {
        parents: true
      }
    });

    let item_ids = [];
    for (let i of items) {
      item_ids.push(i.item_id);
    }

    let tabs: Tab[] = [];
    tabs.push({
      title: 'Data',
      tabId: 'sea-data',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new PowerMetrics.SeareceivedBytesAggrMetric().init(), await new PowerMetrics.SeasentBytesAggrMetric().init()],
          uuids: item_ids,
          aggregated: true,
          label: 'SEA'
        } as FourGraphBox,
      ],
      help: interface_help,
    });
    tabs.push({
      title: 'Packets',
      tabId: 'sea-packets',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new PowerMetrics.SeareceivedPacketsAggrMetric().init(), await new PowerMetrics.SeasentPacketsAggrMetric().init()],
          uuids: item_ids,
          aggregated: true,
          label: 'SEA'
        } as FourGraphBox,
      ],
      help: interface_help,
    });
    this.page = new Page(title, tabs);
    return this.page;
  }
}
export class PowerServerfibertotalsPage extends PowerServerTotalsPage {
  async getPage() {
    let title = 'Fiber Totals';

    let items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'fiber',
        parents: {
          parent: this.itemId.toString()
        }
      },
      relations: {
        parents: true
      }
    });

    let item_ids = [];
    for (let i of items) {
      item_ids.push(i.item_id);
    }
    let tabs: Tab[] = [];
    tabs.push({
      title: 'Data',
      tabId: 'fiber-data',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new PowerMetrics.FiberreadBytesAggrMetric().init(), await new PowerMetrics.FiberwriteBytesAggrMetric().init()],
          uuids: item_ids,
          aggregated: true,
          label: 'SAN'
        } as FourGraphBox,
      ],
      help: interface_help,
    });

    tabs.push({
      title: 'IO',
      tabId: 'fiber-io',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new PowerMetrics.FibernumOfReadsAggrMetric().init(), await new PowerMetrics.FibernumOfWritesAggrMetric().init()],
          uuids: item_ids,
          aggregated: true,
          label: 'SAN'
        } as FourGraphBox,
      ],
      help: interface_help,
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}
export class PowerServergenericvirtualtotalsPage extends PowerServerTotalsPage {
  async getPage() {
    let title = 'Generic Virtual Totals';

    let items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'genericvirtual',
        parents: {
          parent: this.itemId.toString()
        }
      },
      relations: {
        parents: true
      }
    });

    let item_ids = [];
    for (let i of items) {
      item_ids.push(i.item_id);
    }
    let tabs: Tab[] = [];
    tabs.push({
      title: 'Data',
      tabId: 'genericvirtual-data',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.GenericvirtualreadBytesAggrMetric().init(),
            await new PowerMetrics.GenericvirtualwriteBytesAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'vSCSI'
        } as FourGraphBox,
      ],
      help: interface_help,
    });
    tabs.push({
      title: 'IO',
      tabId: 'genericvirtual-io',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.GenericvirtualnumOfReadsAggrMetric().init(),
            await new PowerMetrics.GenericvirtualnumOfWritesAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'vSCSI'
        } as FourGraphBox,
      ],
      help: interface_help,
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}
export class PowerServergenericphysicaltotalsPage extends PowerServerTotalsPage {
  async getPage() {
    let title = 'Generic Physical Totals';

    let items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'genericphysical',
        parents: {
          parent: this.itemId.toString()
        }
      },
      relations: {
        parents: true
      }
    });

    let item_ids = [];
    for (let i of items) {
      item_ids.push(i.item_id);
    }
    let tabs: Tab[] = [];
    tabs.push({
      title: 'Data',
      tabId: 'genericphysical-data',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.GenericphysicalreadBytesAggrMetric().init(),
            await new PowerMetrics.GenericphysicalwriteBytesAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'SAS'
        } as FourGraphBox,
      ],
      help: interface_help,
    });
    tabs.push({
      title: 'IO',
      tabId: 'genericphysical-io',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.GenericphysicalnumOfReadsAggrMetric().init(),
            await new PowerMetrics.GenericphysicalnumOfWritesAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'SAS'
        } as FourGraphBox,
      ],
      help: interface_help,
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}
export class PowerServergenerictotalsPage extends PowerServerTotalsPage {
  async getPage() {
    let title = 'Generic Totals';

    let items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'generic',
        parents: {
          parent: this.itemId.toString()
        }
      },
      relations: {
        parents: true
      }
    });

    let item_ids = [];
    for (let i of items) {
      item_ids.push(i.item_id);
    }
    let tabs: Tab[] = [];
    tabs.push({
      title: 'Data',
      tabId: 'generic-data',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.GenericreceivedBytesAggrMetric().init(),
            await new PowerMetrics.GenericsentBytesAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'LAN'
        } as FourGraphBox,
      ],
      help: interface_help,
    });
    tabs.push({
      title: 'Packets',
      tabId: 'generic-packets',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.GenericreceivedPacketsAggrMetric().init(),
            await new PowerMetrics.GenericsentPacketsAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'LAN'
        } as FourGraphBox,
      ],
      help: interface_help,
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}
export class PowerServergenericvtotalsPage extends PowerServerTotalsPage {
  async getPage() {
    let title = 'vLAN Adapter Totals';

    let items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'genericv',
        parents: {
          parent: this.itemId.toString()
        }
      },
      relations: {
        parents: true
      }
    });

    let item_ids = [];
    for (let i of items) {
      item_ids.push(i.item_id);
    }
    let tabs: Tab[] = [];
    tabs.push({
      title: 'Data',
      tabId: 'genericv-data',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.GenericvreceivedBytesAggrMetric().init(),
            await new PowerMetrics.GenericvsentBytesAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'vLAN Adapter'
        } as FourGraphBox,
      ],
      help: interface_help,
    });
    tabs.push({
      title: 'IO',
      tabId: 'genericv-io',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.GenericvreceivedPacketsAggrMetric().init(),
            await new PowerMetrics.GenericvsentPacketsAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'vLAN Adapter'
        } as FourGraphBox,
      ],
      help: interface_help,
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}
export class PowerServerheatotalsPage extends PowerServerTotalsPage {
  async getPage() {
    let title = 'Hea Totals';

    let items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'hea',
        parents: {
          parent: this.itemId.toString()
        }
      },
      relations: {
        parents: true
      }
    });

    let item_ids = [];
    for (let i of items) {
      item_ids.push(i.item_id);
    }
    let tabs: Tab[] = [];
    tabs.push({
      title: 'Data',
      tabId: 'hea-data',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new PowerMetrics.HeareceivedBytesAggrMetric().init(), await new PowerMetrics.HeasentBytesAggrMetric().init()],
          uuids: item_ids,
          aggregated: true,
          label: 'HEA'
        } as FourGraphBox,
      ],
      help: interface_help,
    });
    tabs.push({
      title: 'Packets',
      tabId: 'hea-packets',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new PowerMetrics.HeareceivedPacketsAggrMetric().init(), await new PowerMetrics.HeasentPacketsAggrMetric().init()],
          uuids: item_ids,
          aggregated: true,
          label: 'HEA'
        } as FourGraphBox,
      ],
      help: interface_help,
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}
export class PowerServersharedstoragepooltotalsPage extends PowerServerTotalsPage {
  async getPage() {
    let title = 'Shared Storage Pool Totals';

    let items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'sharedstoragepool',
        parents: {
          parent: this.itemId.toString()
        }
      },
      relations: {
        parents: true
      }
    });

    let item_ids = [];
    for (let i of items) {
      item_ids.push(i.item_id);
    }
    let tabs: Tab[] = [];
    tabs.push({
      title: 'Data',
      tabId: 'sharedstoragepool-data',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.SharedstoragepoolreadBytesAggrMetric().init(),
            await new PowerMetrics.SharedstoragepoolwriteBytesAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'Storage Pool'
        } as FourGraphBox,
      ],
      help: interface_help,
    });
    tabs.push({
      title: 'IO',
      tabId: 'sharedstoragepool-io',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.SharedstoragepoolnumOfReadsAggrMetric().init(),
            await new PowerMetrics.SharedstoragepoolnumOfWritesAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'Storage Pool'
        } as FourGraphBox,
      ],
      help: interface_help,
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}
export class PowerServervirtualethernettotalsPage extends PowerServerTotalsPage {
  async getPage() {
    let title = 'Virtual Ethernet Totals';

    let items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'virtualethernet',
        parents: {
          parent: this.itemId.toString()
        }
      },
      relations: {
        parents: true
      }
    });

    let item_ids = [];
    for (let i of items) {
      item_ids.push(i.item_id);
    }
    let tabs: Tab[] = [];
    tabs.push({
      title: 'Data',
      tabId: 'virtualethernet-data',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.VirtualethernetreceivedBytesAggrMetric().init(),
            await new PowerMetrics.VirtualethernetsentBytesAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'Virtual Ethernet',
          parent: {
            label: "LPAR",
            subsystem: "vm"
          }
        } as FourGraphBox
      ],
      help: interface_help,
    });
    tabs.push({
      title: 'Packets',
      tabId: 'virtualethernet-packets',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.VirtualethernetreceivedPacketsAggrMetric().init(),
            await new PowerMetrics.VirtualethernetsentPacketsAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'Virtual Ethernet',
          parent: {
            label: "LPAR",
            subsystem: "vm"
          }
        } as FourGraphBox
      ],
      help: interface_help,
    });
    //tabs.push({
    //  title: 'Data Physical',
    //  tabId: 'virtualethernet-physical-data',
    //  content: [
    //    {
    //      type: BOX_TYPE.FourGraphBox,
    //      metrics: [
    //        await new PowerMetrics.VirtualethernetreceivedPhysicalBytesAggrMetric().init(),
    //        await new PowerMetrics.VirtualethernetsentPhysicalBytesAggrMetric().init(),
    //      ],
    //      uuids: item_ids,
    //      aggregated: true,
    //      label: 'Virtual Ethernet',
    //      parent: {
    //        label: "LPAR",
    //        subsystem: "vm"
    //      }
    //    } as FourGraphBox
    //  ],
    //  help: interface_help,
    //});
    //tabs.push({
    //  title: 'Packets Physical',
    //  tabId: 'virtualethernet-physical-packets',
    //  content: [
    //    {
    //      type: BOX_TYPE.FourGraphBox,
    //      metrics: [
    //        await new PowerMetrics.VirtualethernetreceivedPhysicalPacketsAggrMetric().init(),
    //        await new PowerMetrics.VirtualethernetsentPhysicalPacketsAggrMetric().init(),
    //      ],
    //      uuids: item_ids,
    //      aggregated: true,
    //      label: 'Virtual Ethernet',
    //      parent: {
    //        label: "LPAR",
    //        subsystem: "vm"
    //      }
    //    } as FourGraphBox
    //  ],
    //  help: interface_help,
    //});

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class PowerServersriovlogicaltotalsPage extends PowerServerTotalsPage {
  async getPage() {
    let title = 'SR-IOV Logical Totals';

    let items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'sriovlogical',
        parents: {
          parent: this.itemId.toString()
        }
      },
      relations: {
        parents: true
      }
    });

    let item_ids = [];
    for (let i of items) {
      item_ids.push(i.item_id);
    }
    let tabs: Tab[] = [];

    tabs.push({
      title: 'Data',
      tabId: 'sriovlogical-data',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            new PowerMetrics.SriovlogicalreceivedBytesAggrMetric().init(),
            new PowerMetrics.SriovlogicalsentBytesAggrMetric().init()
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'SR-IOV Logical'
        } as FourGraphBox,
      ],
      help: interface_help,
    });

    tabs.push({
      title: 'Packets',
      tabId: 'sriovlogical-packets',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.SriovlogicalreceivedPacketsAggrMetric().init(),
            await new PowerMetrics.SriovlogicalsentPacketsAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'SR-IOV Logical'
        } as FourGraphBox,
      ],
      help: interface_help,
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}
export class PowerServersriovphysicaltotalsPage extends PowerServerTotalsPage {
  async getPage() {
    let title = 'SR-IOV Physical Totals';

    let items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'sriovphysical',
        parents: {
          parent: this.itemId.toString()
        }
      },
      relations: {
        parents: true
      }
    });

    let item_ids = [];
    for (let i of items) {
      item_ids.push(i.item_id);
    }
    let tabs: Tab[] = [];
    tabs.push({
      title: 'Data',
      tabId: 'sriovphysical-data',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.SriovphysicalreceivedBytesAggrMetric().init(),
            await new PowerMetrics.SriovphysicalsentBytesAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'SR-IOV Physical'
        } as FourGraphBox,
      ],
      help: interface_help,
    });
    tabs.push({
      title: 'Packets',
      tabId: 'sriovphysical-packets',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.SriovphysicalreceivedPacketsAggrMetric().init(),
            await new PowerMetrics.SriovphysicalsentPacketsAggrMetric().init(),
          ],
          uuids: item_ids,
          aggregated: true,
          label: 'SR-IOV Physical'
        } as FourGraphBox,
      ],
      help: interface_help,
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class PowerPoolPage extends PowerSingleItemPage {
  subsystem: string = 'pool';
  title: string = 'Shared CPU Pool';

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'Shared Pool ' + (item !== null ? item.label : this.itemId);
    let tabs: Tab[] = [];

    let extraMetrics = [];
    if (item.label != "DefaultPool") {
      // TODO: use metric indications?
      extraMetrics = [
        await new PowerMetrics.PoolMaximumProcessingUnits().init(),
        await new PowerMetrics.PoolReservedProcessingUnits().init(),
      ];
    }

    tabs.push({
      title: 'CPU',
      tabId: 'cpu',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            ...extraMetrics,
            await new PowerMetrics.PoolconfiguredProcUnitsMetric().init(),
            await new PowerMetrics.PoolassignedProcUnitsMetric().init(), // allocated
            await new PowerMetrics.PoolutilizedProcUnitsMetric().init(),
            //await new PowerMetrics.PoolavailableProcUnitsMetric().init(),
            //await new PowerMetrics.PoolborrowedProcUnitsMetric().init(),
          ],
          uuids: [
            this.itemId
          ],
          aggregated: false,
        } as FourGraphBox,
      ],
      help: cpu_avg_help,
    });

    tabs.push({
      title: 'CPU Peak',
      tabId: 'cpu-peak',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            ...extraMetrics,
            await new PowerMetrics.PoolconfiguredProcUnitsMetric().init(),
            await new PowerMetrics.PoolassignedProcUnitsMetric().init(), // allocated
            await new PowerMetrics.PoolutilizedProcUnitsMetric().init(),
            //await new PowerMetrics.PoolconfiguredProcUnitsMetric().init(),
            //await new PowerMetrics.PoolborrowedProcUnitsMetric().init(),
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
      help: cpu_peak_help,
    });
    tabs.push({
      title: 'CPU %',
      tabId: 'cpu-percent',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.PooltotalUtilizedProcUnitsPercentMetric().init(),
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
      help: cpu_avg_help,
    });

    let vms = await this.objectItemsRepository.findBy({
      hw_type: this.hwType,
      subsystem: 'vm',
      properties: {
        property_name: "SharedPoolUUID",
        property_value: item.item_id
      }
    });

    tabs.push({
      title: 'LPAR',
      tabId: 'lpar-cpu',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.Vmcpu_utilization_coresAggrMetric().init()
          ],
          uuids: vms.map(item => item.item_id),
          aggregated: true,
          label: 'LPAR'
        } as FourGraphBox,
      ],
    });

    // CPU Phys for lpars in the shared pool
    tabs.push({
      title: 'LPAR Phys',
      tabId: 'lpar-phys',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.VmutilizedProcUnitsAggrMetric().init()
          ],
          uuids: vms.map(item => item.item_id),
          aggregated: true,
          label: 'LPAR'
        } as FourGraphBox,
      ],
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class PowerResourcegroupPage extends PowerSingleItemPage {
  subsystem: string = 'resourcegroup';
  title: string = 'Resource Group';

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'Resource Group ' + (item !== null ? item.label : this.itemId);
    let tabs: Tab[] = [];

    tabs.push({
      title: 'CPU',
      tabId: 'rg-cpu',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            //await new PowerMetrics.ResourceGroupavailableProcUnits().init(),
            await new PowerMetrics.ResourceGroupborrowedProcUnits().init(),
            await new PowerMetrics.ResourceGroupconfiguredProcUnits().init(),
            await new PowerMetrics.ResourceGrouputilizedProcUnits().init(),
            await new PowerMetrics.ResourceGroupassignedProcUnits().init(),
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
      help: cpu_peak_help,
    });

    tabs.push({
      title: 'CPU %',
      tabId: 'rg-cpu-pct',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.ResourceGrouputilizedProcUnitsPercent().init(),
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
      help: cpu_peak_help,
    });

    let vms = await this.objectItemsRepository.findBy({
      hw_type: this.hwType,
      subsystem: 'vm',
      properties: {
        property_name: "AssociatedResourceGroup",
        property_value: item.item_id
      }
    });

    tabs.push({
      title: 'LPAR',
      tabId: 'rg-lpar-cpu',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.Vmcpu_utilization_coresAggrMetric().init()
          ],
          uuids: vms.map(item => item.item_id),
          aggregated: true,
          label: 'LPAR'
        } as FourGraphBox,
      ],
    });

    // CPU Phys for lpars in the shared pool
    tabs.push({
      title: 'LPAR Phys',
      tabId: 'rg-lpar-phys',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.VmutilizedProcUnitsAggrMetric().init()
          ],
          uuids: vms.map(item => item.item_id),
          aggregated: true,
          label: 'LPAR'
        } as FourGraphBox,
      ],
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class PowerMempoolPage extends PowerSingleItemPage {
  subsystem: string = 'mempool';
  title: string = 'Shared Memory Pool';
  withItemId: boolean = true;

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'Shared Memory Pool ' + (item !== null ? item.label : this.itemId);
    let tabs: Tab[] = [];

    tabs.push({
      title: 'Memory',
      tabId: 'memory',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.MempoolmappedIOMemToLparsMetric().init(),
            await new PowerMetrics.MempooltotalMemMetric().init(),
            await new PowerMetrics.MempooltotalIOMemMetric().init(),
            await new PowerMetrics.MempoolassignedMemToLparsMetric().init(),
            await new PowerMetrics.MempoolassignedMemToSysFirmwareMetric().init(),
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
export class PowerSeaPage extends PowerSingleItemPage {
  subsystem: string = 'sea';
  title: string = 'Shared Adapter';

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'Shared Adapter ' + (item !== null ? item.label : this.itemId);
    let tabs: Tab[] = [];

    tabs.push({
      title: 'Data',
      tabId: 'sea-data',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [await new PowerMetrics.SeareceivedBytesMetric().init(), await new PowerMetrics.SeasentBytesMetric().init()],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
      help: interface_help,
    });
    tabs.push({
      title: 'Packets',
      tabId: 'sea-packets',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.SeareceivedPacketsMetric().init(),
            await new PowerMetrics.SeasentPacketsMetric().init()
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
      help: interface_help,
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class PowerSriovlogicalPage extends PowerSingleItemPage {
  subsystem: string = 'sriovlogical';
  title: string = 'SR-IOV Logical Port';

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'SR-IOV Logical Port ' + (item !== null ? item.label : this.itemId);
    let tabs: Tab[] = [];

    tabs.push({
      title: 'Data',
      tabId: 'sriovlogical-data',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.SriovlogicalreceivedBytesMetric().init(),
            await new PowerMetrics.SriovlogicalsentBytesMetric().init()
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
      help: interface_help,
    });
    tabs.push({
      title: 'Packets',
      tabId: 'sriovlogical-packets',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.SriovlogicalreceivedPacketsMetric().init(),
            await new PowerMetrics.SriovlogicalsentPacketsMetric().init()
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
      help: interface_help,
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}
export class PowerSriovphysicalPage extends PowerSingleItemPage {
  subsystem: string = 'sriovphysical';
  title: string = 'SR-IOV Physical Port';

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'SR-IOV Physical Port ' + (item !== null ? item.label : this.itemId);
    let tabs: Tab[] = [];

    tabs.push({
      title: 'Data',
      tabId: 'sriovphysical-data',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.SriovphysicalreceivedBytesMetric().init(),
            await new PowerMetrics.SriovphysicalsentBytesMetric().init(),
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
      help: interface_help,
    });
    tabs.push({
      title: 'Packets',
      tabId: 'sriovphysical-packets',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.SriovphysicalreceivedPacketsMetric().init(),
            await new PowerMetrics.SriovphysicalsentPacketsMetric().init()
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
      help: interface_help,
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}
export class PowerVirtualethernetPage extends PowerSingleItemPage {
  subsystem: string = 'virtualethernet';
  title: string = 'Virtual Ethernet Adapter';

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'Virtual Ethernet Adapter ' + (item !== null ? item.label : this.itemId);
    let tabs: Tab[] = [];

    tabs.push({
      title: 'Data',
      tabId: 'virtualethernet-data',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.VirtualethernetreceivedBytesMetric().init(),
            await new PowerMetrics.VirtualethernetsentBytesMetric().init()
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
      help: interface_help,
    });
    tabs.push({
      title: 'Packets',
      tabId: 'virtualethernet-packets',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.VirtualethernetreceivedPacketsMetric().init(),
            await new PowerMetrics.VirtualethernetsentPacketsMetric().init(),
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
      help: interface_help,
    });
    //tabs.push({
    //  title: 'Data Physical',
    //  tabId: 'virtualethernet-physical-data',
    //  content: [
    //    {
    //      type: BOX_TYPE.FourGraphBox,
    //      metrics: [
    //        await new PowerMetrics.VirtualethernetreceivedPhysicalBytesMetric().init(),
    //        await new PowerMetrics.VirtualethernetsentPhysicalBytesMetric().init(),
    //      ],
    //      uuids: [this.itemId],
    //      aggregated: false,
    //    } as FourGraphBox,
    //  ],
    //  help: interface_help,
    //});
    //tabs.push({
    //  title: 'Packets Physical',
    //  tabId: 'virtualethernet-physical-packets',
    //  content: [
    //    {
    //      type: BOX_TYPE.FourGraphBox,
    //      metrics: [
    //        await new PowerMetrics.VirtualethernetreceivedPhysicalPacketsMetric().init(),
    //        await new PowerMetrics.VirtualethernetsentPhysicalPacketsMetric().init(),
    //      ],
    //      uuids: [this.itemId],
    //      aggregated: false,
    //    } as FourGraphBox,
    //  ],
    //  help: interface_help,
    //});

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class PowerHeaPage extends PowerSingleItemPage {
  subsystem: string = 'hea';
  title: string = 'Shared Adapter';

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'Shared Adapter ' + (item !== null ? item.label : this.itemId);
    let tabs: Tab[] = [];

    tabs.push({
      title: 'Data',
      tabId: 'hea-data',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.HeareceivedBytesMetric().init(),
            await new PowerMetrics.HeasentBytesMetric().init()
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
      help: interface_help,
    });
    tabs.push({
      title: 'Packets',
      tabId: 'hea-packets',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.HeareceivedPacketsMetric().init(),
            await new PowerMetrics.HeasentPacketsMetric().init()
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
      help: interface_help,
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}
export class PowerGenericPage extends PowerSingleItemPage {
  subsystem: string = 'generic';
  title: string = 'Generic Adapter';

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'Generic Adapter ' + (item !== null ? item.label : this.itemId);
    let tabs: Tab[] = [];

    tabs.push({
      title: 'Data',
      tabId: 'generic-data',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.GenericreceivedBytesMetric().init(),
            await new PowerMetrics.GenericsentBytesMetric().init()
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
      help: interface_help,
    });
    tabs.push({
      title: 'Packets',
      tabId: 'generic-packets',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.GenericreceivedPacketsMetric().init(),
            await new PowerMetrics.GenericsentPacketsMetric().init()
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
      help: interface_help,
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}
export class PowerGenericvPage extends PowerSingleItemPage {
  subsystem: string = 'genericv';
  title: string = 'vLAN Adapter';

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'vLAN Adapter ' + (item !== null ? item.label : this.itemId);
    let tabs: Tab[] = [];

    tabs.push({
      title: 'Data',
      tabId: 'genericv-data',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.GenericvreceivedBytesMetric().init(),
            await new PowerMetrics.GenericvsentBytesMetric().init()
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
      help: interface_help,
    });
    tabs.push({
      title: 'Packets',
      tabId: 'genericv-packets',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.GenericvreceivedPacketsMetric().init(),
            await new PowerMetrics.GenericvsentPacketsMetric().init()
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
      help: interface_help,
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}
export class PowerFiberPage extends PowerSingleItemPage {
  subsystem: string = 'fiber';
  title: string = 'Fiber Adapter';

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'Fiber Adapter ' + (item !== null ? item.label : this.itemId);
    let tabs: Tab[] = [];

    tabs.push({
      title: 'Data',
      tabId: 'fiber-data',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.FiberreadBytesMetric().init(),
            await new PowerMetrics.FiberwriteBytesMetric().init()
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
      help: interface_help,
    });
    tabs.push({
      title: 'IO',
      tabId: 'fiber-io',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.FibernumOfReadsMetric().init(),
            await new PowerMetrics.FibernumOfWritesMetric().init()
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
      help: interface_help,
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class PowerSharedstoragepoolPage extends PowerSingleItemPage {
  subsystem: string = 'sharedstoragepool';
  title: string = 'Shared Storage Pool';

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'Shared Storage Pool ' + (item !== null ? item.label : this.itemId);
    let tabs: Tab[] = [];

    tabs.push({
      title: 'Data',
      tabId: 'sharedstoragepool-data',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.SharedstoragepoolreadBytesMetric().init(),
            await new PowerMetrics.SharedstoragepoolwriteBytesMetric().init(),
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'IO',
      tabId: 'sharedstoragepool-io',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.SharedstoragepoolnumOfReadsMetric().init(),
            await new PowerMetrics.SharedstoragepoolnumOfWritesMetric().init(),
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

export class PowerGenericvirtualPage extends PowerSingleItemPage {
  subsystem: string = 'genericvirtual';
  title: string = 'vLAN Adapter';

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'vLAN Adapter ' + (item !== null ? item.label : this.itemId);
    let tabs: Tab[] = [];

    tabs.push({
      title: 'Data',
      tabId: 'genericvirtual-data',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.GenericvirtualreadBytesMetric().init(),
            await new PowerMetrics.GenericvirtualwriteBytesMetric().init(),
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
      help: interface_help,
    });
    tabs.push({
      title: 'IO',
      tabId: 'genericvirtual-io',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.GenericvirtualnumOfReadsMetric().init(),
            await new PowerMetrics.GenericvirtualnumOfWritesMetric().init(),
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
      help: interface_help,
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}
export class PowerGenericphysicalPage extends PowerSingleItemPage {
  subsystem: string = 'genericphysical';
  title: string = 'GP Adapter';

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'GP Adapter ' + (item !== null ? item.label : this.itemId);
    let tabs: Tab[] = [];

    tabs.push({
      title: 'Data',
      tabId: 'genericphysical-data',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.GenericphysicalreadBytesMetric().init(),
            await new PowerMetrics.GenericphysicalwriteBytesMetric().init(),
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
      help: interface_help,
    });
    tabs.push({
      title: 'IO',
      tabId: 'genericphysical-io',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new PowerMetrics.GenericphysicalnumOfReadsMetric().init(),
            await new PowerMetrics.GenericphysicalnumOfWritesMetric().init(),
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
      help: interface_help,
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}



export class PowerMetrics {

  static Metric = class extends Metric {
    subsystem: string;
    init() {

      let hwTypeKey = HwTypeKey.POWER;

      if (['rx_power', 'tx_power', 'fs_usage', 'fs_total', 'fs_available', 'fs_used'].includes(this.metric)) { // Linux power
        hwTypeKey = HwTypeKey.LINUX;
      }

      const metric = MetricsWrapper.getMetric(ClassKey.VIRTUALIZATION, hwTypeKey, this.subsystem, this.metric);
      if (metric) {
        Object.assign(this, metric);
      }

      return this;
    }
  };


  // TOTALS
  // AGGR metrics class
  static AggrMetric = class extends this.Metric {
    aggregate: MetricAggregate = METRIC_AGGREGATE.items;
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
  };
  static AggrMetricPercent = class extends this.Metric {
    aggregate: MetricAggregate = METRIC_AGGREGATE.items;
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
  };
  static AggrSumMetric = class extends this.Metric {
    aggregate: MetricAggregate = METRIC_AGGREGATE.sum;
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
  };
  static AggrPowerMetric = class extends this.Metric {
    aggregate: MetricAggregate = METRIC_AGGREGATE.items;
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
  };

  //Totals server
  static ServerAggrMetric = class extends this.AggrMetric {
    subsystem: string = 'server';
  };
  static ServerAggrMetricPercent = class extends this.AggrMetricPercent {
    subsystem: string = 'server';
  };

  static ServerutilizedProcUnitsAggrMetric = class extends this.ServerAggrMetric {
    metric: string = 'cpu_physical_cores';
  };
  static ServerutilizedProcUnitsMaxAggrMetric = class extends this.ServerAggrMetric {
    metric: string = 'cpu_physical_cores_max';
  };
  static Servercpu_utilization_coresAggrMetric = class extends this.ServerAggrMetric {
    metric: string = 'cpu_utilization_cores';
  };
  static Servercpu_utilization_coresMaxAggrMetric = class extends this.ServerAggrMetric {
    metric: string = 'cpu_utilization_cores_max';
  };
  static Servercpu_utilization_percentAggrMetric = class extends this.ServerAggrMetricPercent {
    metric: string = 'cpu_utilization_percent';
  };
  static Servercpu_utilization_percentMaxAggrMetric = class extends this.ServerAggrMetricPercent {
    metric: string = 'cpu_utilization_percent_max';
  };
  static ServerutilizedProcUnitsPhysicalProcessorAggrMetric = class extends this.ServerAggrMetric {
    metric: string = 'utilizedProcUnitsPhysicalProcessor';
  };
  static ServerpowerReadingAggrMetric = class extends this.ServerAggrMetric {
    metric: string = 'powerReading';
  };


  //TOTALS vm
  static VmAggrMetric = class extends this.AggrMetric {
    subsystem: string = 'vm';
  };
  static VmAggrPercentMetric = class extends this.AggrMetricPercent {
    subsystem: string = 'vm';
  };
  static VmAggrSumMetric = class extends this.AggrSumMetric {
    subsystem: string = 'vm';
  };


  static VmutilizedProcUnitsAggrMetric = class extends this.VmAggrMetric {
    metric: string = 'cpu_physical_cores';
  };
  static VmutilizedProcUnitsMaxAggrMetric = class extends this.VmAggrMetric {
    metric: string = 'cpu_physical_cores_max';
  };
  static VmutilizedProcUnitsPercentAggrMetric = class extends this.VmAggrPercentMetric {
    metric: string = 'cpu_physical_percent';
  };
  static VmLogicalMemAggrMetric = class extends this.VmAggrMetric {
    metric: string = 'logicalMem';
  };
  static VmAssignedMemAggrMetric = class extends this.VmAggrMetric {
    metric: string = 'assignedMem';
  };
  static VmBackedPhysicalMemAggrMetric = class extends this.VmAggrMetric {
    metric: string = 'backedPhysicalMem';
  };
  static Vmcpu_utilization_coresAggrMetric = class extends this.VmAggrMetric {
    metric: string = 'cpu_utilization_cores';
  };
  static Vmcpu_utilization_coresMaxAggrMetric = class extends this.VmAggrMetric {
    metric: string = 'cpu_utilization_cores_max';
  };
  static Vmcpu_utilization_percentAggrMetric = class extends this.VmAggrPercentMetric {
    metric: string = 'cpu_utilization_percent';
  };


  // Totals sent/received bytes & packets
  static ReceivedBytesAggrMetric = class extends this.AggrMetric {
    metric: string = 'receivedBytes';
    order: number = -1;
  };
  static SentBytesAggrMetric = class extends this.AggrMetric {
    metric: string = 'sentBytes';
    order: number = 1;
  };
  static ReceivedPacketsAggrMetric = class extends this.AggrMetric {
    metric: string = 'receivedPackets';
    order: number = -1;
  };
  static SentPacketsAggrMetric = class extends this.AggrMetric {
    metric: string = 'sentPackets';
    order: number = 1;
  };
  // Totals write/read bytes & numofreads/numofwrites
  static ReadBytesAggrMetric = class extends this.AggrMetric {
    metric: string = 'readBytes';
    order: number = -1;
  };
  static WriteBytesAggrMetric = class extends this.AggrMetric {
    metric: string = 'writeBytes';
    order: number = 1;
  };
  static NumofreadsAggrMetric = class extends this.AggrMetric {
    metric: string = 'numOfReads';
    order: number = -1;
  };
  static NumofwritesAggrMetric = class extends this.AggrMetric {
    metric: string = 'numOfWrites';
    order: number = 1;
  };
  static RxPowerAggrMetric = class extends this.AggrPowerMetric {
    metric: string = 'rx_power';
    order: number = 1;
  };
  static TxPowerAggrMetric = class extends this.AggrPowerMetric {
    metric: string = 'tx_power';
    order: number = 1;
  };

  // Total sent/received physical bytes & packets (virtual ethernet)
  static ReceivedPhysicalBytesAggrMetric = class extends this.AggrMetric {
    metric: string = 'receivedPhysicalBytes';
    order: number = -1;
  };
  static SentPhysicalBytesAggrMetric = class extends this.AggrMetric {
    metric: string = 'sentPhysicalBytes';
    order: number = 1;
  };
  static ReceivedPhysicalPacketsAggrMetric = class extends this.AggrMetric {
    metric: string = 'receivedPhysicalPackets';
    order: number = -1;
  };
  static SentPhysicalPacketsAggrMetric = class extends this.AggrMetric {
    metric: string = 'sentPhysicalPackets';
    order: number = 1;
  };

  // TOTAL sea
  static SeasentBytesAggrMetric = class extends this.SentBytesAggrMetric {
    subsystem: string = 'sea';
  };
  static SeareceivedBytesAggrMetric = class extends this.ReceivedBytesAggrMetric {
    subsystem: string = 'sea';
  };
  static SeasentPacketsAggrMetric = class extends this.SentPacketsAggrMetric {
    subsystem: string = 'sea';
  };
  static SeareceivedPacketsAggrMetric = class extends this.ReceivedPacketsAggrMetric {
    subsystem: string = 'sea';
  };

  // TOTAL Fiber
  static FiberwriteBytesAggrMetric = class extends this.WriteBytesAggrMetric {
    subsystem: string = 'fiber';
  };
  static FiberreadBytesAggrMetric = class extends this.ReadBytesAggrMetric {
    subsystem: string = 'fiber';
  };
  static FibernumOfReadsAggrMetric = class extends this.NumofreadsAggrMetric {
    subsystem: string = 'fiber';
  };
  static FibernumOfWritesAggrMetric = class extends this.NumofwritesAggrMetric {
    subsystem: string = 'fiber';
  };
  static SanRxPowerAggrMetric = class extends this.RxPowerAggrMetric {
    subsystem: string = 'san';
  };
  static SanTxPowerAggrMetric = class extends this.TxPowerAggrMetric {
    subsystem: string = 'san';
  };

  // TOTAL Generic virtual
  static GenericvirtualwriteBytesAggrMetric = class extends this.WriteBytesAggrMetric {
    subsystem: string = 'genericvirtual';
  };
  static GenericvirtualreadBytesAggrMetric = class extends this.ReadBytesAggrMetric {
    subsystem: string = 'genericvirtual';
  };
  static GenericvirtualnumOfReadsAggrMetric = class extends this.NumofreadsAggrMetric {
    subsystem: string = 'genericvirtual';
  };
  static GenericvirtualnumOfWritesAggrMetric = class extends this.NumofwritesAggrMetric {
    subsystem: string = 'genericvirtual';
  };
  // TOTAL Generic physical
  static GenericphysicalwriteBytesAggrMetric = class extends this.WriteBytesAggrMetric {
    subsystem: string = 'genericphysical';
  };
  static GenericphysicalreadBytesAggrMetric = class extends this.ReadBytesAggrMetric {
    subsystem: string = 'genericphysical';
  };
  static GenericphysicalnumOfReadsAggrMetric = class extends this.NumofreadsAggrMetric {
    subsystem: string = 'genericphysical';
  };
  static GenericphysicalnumOfWritesAggrMetric = class extends this.NumofwritesAggrMetric {
    subsystem: string = 'genericphysical';
  };
  // TOTAL generic
  static GenericsentBytesAggrMetric = class extends this.SentBytesAggrMetric {
    subsystem: string = 'generic';
  };
  static GenericreceivedBytesAggrMetric = class extends this.ReceivedBytesAggrMetric {
    subsystem: string = 'generic';
  };
  static GenericsentPacketsAggrMetric = class extends this.SentPacketsAggrMetric {
    subsystem: string = 'generic';
  };
  static GenericreceivedPacketsAggrMetric = class extends this.ReceivedPacketsAggrMetric {
    subsystem: string = 'generic';
  };
  // TOTAL genericv
  static GenericvsentBytesAggrMetric = class extends this.SentBytesAggrMetric {
    subsystem: string = 'genericv';
  };
  static GenericvreceivedBytesAggrMetric = class extends this.ReceivedBytesAggrMetric {
    subsystem: string = 'genericv';
  };
  static GenericvsentPacketsAggrMetric = class extends this.SentPacketsAggrMetric {
    subsystem: string = 'genericv';
  };
  static GenericvreceivedPacketsAggrMetric = class extends this.ReceivedPacketsAggrMetric {
    subsystem: string = 'genericv';
  };
  // TOTAL hea
  static HeasentBytesAggrMetric = class extends this.SentBytesAggrMetric {
    subsystem: string = 'hea';
  };
  static HeareceivedBytesAggrMetric = class extends this.ReceivedBytesAggrMetric {
    subsystem: string = 'hea';
  };
  static HeasentPacketsAggrMetric = class extends this.SentPacketsAggrMetric {
    subsystem: string = 'hea';
  };
  static HeareceivedPacketsAggrMetric = class extends this.ReceivedPacketsAggrMetric {
    subsystem: string = 'hea';
  };
  // TOTAL Shared storage pools
  static SharedstoragepoolwriteBytesAggrMetric = class extends this.WriteBytesAggrMetric {
    subsystem: string = 'sharedstoragepool';
  };
  static SharedstoragepoolreadBytesAggrMetric = class extends this.ReadBytesAggrMetric {
    subsystem: string = 'sharedstoragepool';
  };
  static SharedstoragepoolnumOfReadsAggrMetric = class extends this.NumofreadsAggrMetric {
    subsystem: string = 'sharedstoragepool';
  };
  static SharedstoragepoolnumOfWritesAggrMetric = class extends this.NumofwritesAggrMetric {
    subsystem: string = 'sharedstoragepool';
  };
  // TOTAL virtualethernet
  static VirtualethernetsentBytesAggrMetric = class extends this.SentBytesAggrMetric {
    subsystem: string = 'virtualethernet';
  };
  static VirtualethernetreceivedBytesAggrMetric = class extends this.ReceivedBytesAggrMetric {
    subsystem: string = 'virtualethernet';
  };
  static VirtualethernetsentPacketsAggrMetric = class extends this.SentPacketsAggrMetric {
    subsystem: string = 'virtualethernet';
  };
  static VirtualethernetreceivedPacketsAggrMetric = class extends this.ReceivedPacketsAggrMetric {
    subsystem: string = 'virtualethernet';
  };
  static VirtualethernetsentPhysicalBytesAggrMetric = class extends this.SentPhysicalBytesAggrMetric {
    subsystem: string = 'virtualethernet';
  };
  static VirtualethernetreceivedPhysicalBytesAggrMetric = class extends this.ReceivedPhysicalBytesAggrMetric {
    subsystem: string = 'virtualethernet';
  };
  static VirtualethernetsentPhysicalPacketsAggrMetric = class extends this.SentPhysicalPacketsAggrMetric {
    subsystem: string = 'virtualethernet';
  };
  static VirtualethernetreceivedPhysicalPacketsAggrMetric = class extends this.ReceivedPhysicalPacketsAggrMetric {
    subsystem: string = 'virtualethernet';
  };
  // TOTAL SRIOV LOGICAL
  static SriovlogicalsentBytesAggrMetric = class extends this.SentBytesAggrMetric {
    subsystem: string = 'sriovlogical';
  };
  static SriovlogicalreceivedBytesAggrMetric = class extends this.ReceivedBytesAggrMetric {
    subsystem: string = 'sriovlogical';
  };
  static SriovlogicalsentPacketsAggrMetric = class extends this.SentPacketsAggrMetric {
    subsystem: string = 'sriovlogical';
  };
  static SriovlogicalreceivedPacketsAggrMetric = class extends this.ReceivedPacketsAggrMetric {
    subsystem: string = 'sriovlogical';
  };
  // TOTAL SRIOV Physical
  static SriovphysicalsentBytesAggrMetric = class extends this.SentBytesAggrMetric {
    subsystem: string = 'sriovphysical';
  };
  static SriovphysicalreceivedBytesAggrMetric = class extends this.ReceivedBytesAggrMetric {
    subsystem: string = 'sriovphysical';
  };
  static SriovphysicalsentPacketsAggrMetric = class extends this.SentPacketsAggrMetric {
    subsystem: string = 'sriovphysical';
  };
  static SriovphysicalreceivedPacketsAggrMetric = class extends this.ReceivedPacketsAggrMetric {
    subsystem: string = 'sriovphysical';
  };

  // Filesystem
  static FsTotal = class extends this.Metric {
    subsystem: string = 'fs';
    hw_type: HwTypeKey.LINUX;
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = 'fs_total';
    order: number = 1;
  };
  static FsUsed = class extends this.Metric {
    subsystem: string = 'fs';
    hw_type: HwTypeKey.LINUX;
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = 'fs_used';
    order: number = 1;
  };
  static FsAvailable = class extends this.Metric {
    subsystem: string = 'fs';
    hw_type: HwTypeKey.LINUX;
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = 'fs_available';
    order: number = 1;
  };
  static FsUsage = class extends this.Metric {
    subsystem: string = 'fs';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'fs_usage';
    order: number = 1;
  };


  // NOT Totals

  // sentBytes&receivedBytes,sentPackets&receivedPackets
  static ReceivedBytesMetric = class extends this.Metric {
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'receivedBytes';
    order: number = 0;
    color = Color.metric.network.throughput.read;
  };
  static SentBytesMetric = class extends this.Metric {
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'sentBytes';
    order: number = -1;
    color = Color.metric.network.throughput.write;
  };
  static ReceivedPacketsMetric = class extends this.Metric {
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'receivedPackets';
    order: number = 0;
    color = Color.metric.network.throughput.read;
  };
  static SentPacketsMetric = class extends this.Metric {
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'sentPackets';
    order: number = -1;
    color = Color.metric.network.throughput.write;
  };

  // sent/received physical bytes and packets (virtual ethernet)
  static ReceivedPhysicalBytesMetric = class extends this.Metric {
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'receivedPhysicalBytes';
    order: number = 0;
    color = Color.metric.network.throughput.read;
  };
  static SentPhysicalBytesMetric = class extends this.Metric {
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'sentPhysicalBytes';
    order: number = -1;
    color = Color.metric.network.throughput.write;
  };
  static ReceivedPhysicalPacketsMetric = class extends this.Metric {
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'receivedPhysicalPackets';
    order: number = 0;
    color = Color.metric.network.throughput.read;
  };
  static SentPhysicalPacketsMetric = class extends this.Metric {
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'sentPhysicalPackets';
    order: number = -1;
    color = Color.metric.network.throughput.write;
  };

  // read&write, numofreads&numofwrites
  static ReadBytesMetric = class extends this.Metric {
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'readBytes';
    order: number = -1;
    color = Color.metric.data.throughput.read;
  };
  static WriteBytesMetric = class extends this.Metric {
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'writeBytes';
    order: number = 1;
    color = Color.metric.data.throughput.write;
  };
  static NumOfReadsMetric = class extends this.Metric {
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'numOfReads';
    order: number = -1;
    color = Color.metric.data.throughput.read;

  };
  static NumOfWritesMetric = class extends this.Metric {
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'numOfWrites';
    order: number = 1;
    color = Color.metric.data.throughput.write;
  };

  // CPU Server
  //usage
  static cpu_physical_cores = class extends this.Metric {
    subsystem: string = 'server';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'cpu_physical_cores';
    order: number = 0;
    color = Color.power.server.cpuPhysicalCores;
  };
  //usage peak
  static cpu_physical_cores_max = class extends this.Metric {
    subsystem: string = 'server';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'cpu_physical_cores_max';
    order: number = 1;
    color = Color.power.server.cpuPhysicalCoresMax;
  };
  //utilization
  static ServerCpu_utilization_coresMetric = class extends this.Metric {
    subsystem: string = 'server';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'cpu_utilization_cores';
    order: number = 0;
    color = Color.power.server.cpuUtilizationCores;
  };
  //utilization peak
  static ServerCpu_utilization_coresMaxMetric = class extends this.Metric {
    subsystem: string = 'server';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'cpu_utilization_cores_max';
    order: number = 1;
    color = Color.power.server.cpuUtilizationCoresMax;
  };
  //utilization percent
  static ServerCpu_utilization_percentMetric = class extends this.Metric {
    subsystem: string = 'server';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'cpu_utilization_percent';
    order: number = 0;
    color = Color.power.server.cpuUtilizationPercent;
  };
  //utilization peak percent
  static ServerCpu_utilization_percentMaxMetric = class extends this.Metric {
    subsystem: string = 'server';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'cpu_utilization_percent_max';
    order: number = 1;
    color = Color.power.server.cpuUtilizationPercentMax;
  };
  static ServertotalProcUnitsMetric = class extends this.Metric {
    subsystem: string = 'server';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'totalProcUnits';
    order: number = 2;
    color = Color.power.server.totalProcUnits;
  };
  static ServertotalProcUnitsPercentMetric = class extends this.Metric {
    subsystem: string = 'server';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'cpu_physical_percent';
    order: number = 3;
    color = Color.power.server.cpuPhysicalPercent;
  };
  //
  static ServertotalProcUnitsPercentMetricMax = class extends this.Metric {
    subsystem: string = 'server';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'cpu_physical_percent_max';
    order: number = 4;
    color = Color.power.server.cpuPhysicalPercentMax;
  };
  // vcpu
  static ServerconfigurableProcUnitsMetric = class extends this.Metric {
    subsystem: string = 'server';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'configurableProcUnits';
    order: number = 6;
    color = Color.power.server.configurableProcUnits;
  };
  //entitled
  static ServerassignedProcUnitsMetric = class extends this.Metric {
    subsystem: string = 'server';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'assignedProcUnits';
    order: number = 5;
    color = Color.power.server.assignedProcUnits;
  };
  //free
  static ServeravailableProcUnitsMetric = class extends this.Metric {
    subsystem: string = 'server';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'availableProcUnits';
    order: number = 8;
    color = Color.power.server.availableProcUnits;
  };

  // Physical Processor, these are metrics from API that we do not use now. It might be enabled in future.

  static ServerassignedProcUnitsPhysicalProcessorMetric = class extends this.Metric {
    subsystem: string = 'server';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'assignedProcUnitsPhysicalProcessor';
    color = Color.power.server.assignedProcUnitsPhysicalProcessor;
  };
  static ServerutilizedProcUnitsPhysicalProcessorMetric = class extends this.Metric {
    subsystem: string = 'server';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'utilizedProcUnitsPhysicalProcessor';
    color = Color.power.server.utilizedProcUnitsPhysicalProcessor;
  };
  static ServerconfiguredProcUnitsPhysicalProcessorMetric = class extends this.Metric {
    subsystem: string = 'server';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'configuredProcUnitsPhysicalProcessor';
    color = Color.power.server.configuredProcUnitsPhysicalProcessor;
  };
  static ServerborrowedProcUnitsPhysicalProcessorMetric = class extends this.Metric {
    subsystem: string = 'server';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'borrowedProcUnitsPhysicalProcessor';
    color = Color.power.server.borrowedProcUnitsPhysicalProcessor;
  };
  static ServeravailableProcUnitsPhysicalProcessorMetric = class extends this.Metric {
    subsystem: string = 'server';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'availableProcUnitsPhysicalProcessor';
    color = Color.power.server.availableProcUnitsPhysicalProcessor;
  };
  static ServerpowerreadingMetric = class extends this.Metric {
    subsystem: string = 'server';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'powerReading';
    color = Color.power.server.powerReading;
  };
  static ServerassignedMinusBorrowedMetric = class extends this.Metric {
    subsystem: string = 'server';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'assignedMinusBorrowed';
    color = Color.power.server.assignedMinusBorrowed;
  };

  //
  // START: CMC PART
  //
  //
  static utilizedProcUnits = class extends this.Metric {
    subsystem: string = 'cmcserver';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'utilizedProcUnits';
    order: number = 0;
    color = Color.power.cmcserver.utilizedProcUnits;
  };
  static baseAnyOS = class extends this.Metric {
    subsystem: string = 'cmcserver';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'baseAnyOS';
    order: number = 1;
    color = Color.power.cmcserver.baseAnyOs;
  };
  static cmcServercpuInstalled = class extends this.Metric {
    subsystem: string = 'cmcserver';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'proc_installed';
    order: number = 2;
    color = Color.power.cmcserver.procInstalled;
  };
  //
  // MEMORY
  static cmcServerMemoryTotal = class extends this.Metric {
    subsystem: string = 'cmcserver';
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = false;
    metric: string = 'mem_total';
    order: number = 0;
    color = Color.power.cmcserver.memTotal;
  };
  static cmcServerBaseMemory = class extends this.Metric {
    subsystem: string = 'cmcserver';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'base_memory';
    order: number = 1;
    color = Color.power.cmcserver.baseMemory;
  };
  static cmcServerInstalledMemory = class extends this.Metric {
    subsystem: string = 'cmcserver';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'mem_installed';
    order: number = 2;
    color = Color.power.cmcserver.memInstalled;
  };
  //
  // AIX
  static cmcServerUtilizationAix = class extends this.Metric {
    subsystem: string = 'cmcserver';
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = false;
    metric: string = 'core_aix';
    order: number = 0;
    color = Color.power.cmcserver.coreAix;
  };
  static cmcServerBaseAix = class extends this.Metric {
    subsystem: string = 'cmcserver';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'base_core_aix';
    order: number = 1;
    color = Color.power.cmcserver.baseCoreAix;
  };
  //
  // IBMi
  static cmcServerUtilizationIbmi = class extends this.Metric {
    subsystem: string = 'cmcserver';
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = false;
    metric: string = 'core_ibmi';
    order: number = 0;
    color = Color.power.cmcserver.coreIbmi;
  };
  static cmcServerBaseIbmi = class extends this.Metric {
    subsystem: string = 'cmcserver';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'base_core_ibmi';
    order: number = 1;
    color = Color.power.cmcserver.baseCoreIbmi;
  };
  //
  // Linux/VIOS
  static cmcServerUtilizationLinux = class extends this.Metric {
    subsystem: string = 'cmcserver';
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = false;
    metric: string = 'core_other_linux';
    order: number = 0;
    color = Color.power.cmcserver.coreOtherLinux;
  };
  static cmcServerUtilizationVios = class extends this.Metric {
    subsystem: string = 'cmcserver';
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = false;
    metric: string = 'core_vios';
    order: number = 0;
    color = Color.power.cmcserver.coreVios;
  };
  static cmcServerBaseLinuxvios = class extends this.Metric {
    subsystem: string = 'cmcserver';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'base_core_linuxvios';
    order: number = 1;
    color = Color.power.cmcserver.baseCoreLinuxvios;
  };
  //
  // RHEL
  static cmcServerUtilizationRhel = class extends this.Metric {
    subsystem: string = 'cmcserver';
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = false;
    metric: string = 'core_rhel';
    order: number = 0;
    color = Color.power.cmcserver.coreRhel;
  };
  static cmcServerBaseRhel = class extends this.Metric {
    subsystem: string = 'cmcserver';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'base_core_rhel';
    order: number = 1;
    color = Color.power.cmcserver.baseCoreRhel;
  };
  //
  // RHCOS
  static cmcServerUtilizationRhcos = class extends this.Metric {
    subsystem: string = 'cmcserver';
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = false;
    metric: string = 'core_rhelcoreos';
    order: number = 0;
    color = Color.power.cmcserver.coreRhelcoreos;
  };
  static cmcServerBaseRhcos = class extends this.Metric {
    subsystem: string = 'cmcserver';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'base_core_rhcos';
    order: number = 1;
    color = Color.power.cmcserver.baseCoreRhcos;
  };
  //
  // SLES
  static cmcServerUtilizationSles = class extends this.Metric {
    subsystem: string = 'cmcserver';
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = false;
    metric: string = 'core_sles';
    order: number = 0;
    color = Color.power.cmcserver.coreSles;
  };
  static cmcServerBaseSles = class extends this.Metric {
    subsystem: string = 'cmcserver';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'base_core_sles';
    order: number = 1;
    color = Color.power.cmcserver.baseCoreSles;
  };


  //
  // CMC::POOL
  //
  static cmcPoolbaseAnyOS = class extends this.Metric {
    subsystem: string = 'cmcpool';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'base_core_any_os';
    order: number = 2;
    color = Color.power.cmcpool.baseCoreAnyOs;
  };
  static cmcPoolcpuInstalled = class extends this.Metric {
    subsystem: string = 'cmcpool';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'base_core_any_os';
    order: number = 1;
    color = Color.power.cmcpool.baseCoreAnyOs;
  };
  static CmcPoolcpuUtilization = class extends this.Metric {
    subsystem: string = 'cmcpool';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'cm_total';
    order: number = 0;
    color = Color.power.cmcpool.cmTotal;
  };

  //
  // MEMORY
  static cmcPoolMeteredMemoryMinutes = class extends this.Metric {
    subsystem: string = 'cmcpool';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'mm_minutes';
    order: number = 0;
    color = Color.power.cmcpool.mmMinutes;
  };
  static cmcPoolMemoryMinutes = class extends this.Metric {
    subsystem: string = 'cmcpool';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'mm_total';
    order: number = 0;
    color = Color.power.cmcpool.mmTotal;
  };
  //static cmcPoolMemoryTotal = class extends this.Metric {
  //  subsystem: string = 'cmcpool';
  //  type: ChartType = CHART_TYPE.line;
  //  stacked: boolean = false;
  //  metric: string = 'mem_total';
  //  order: number = 0;
  //  color = Color.power.cmcpool.memTotal;
  //};
  //
  // AIX
  static cmcPoolUtilizationAix = class extends this.Metric {
    subsystem: string = 'cmcpool';
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = false;
    metric: string = 'cm_aix';
    order: number = 0;
    color = Color.power.cmcpool.cmAix;
  };
  static cmcPoolBaseAix = class extends this.Metric {
    subsystem: string = 'cmcpool';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'base_core_aix';
    order: number = 1;
    color = Color.power.cmcpool.baseCoreAix;
  };
  static cmcPoolMeteredCoreMinutesAix = class extends this.Metric {
    subsystem: string = 'cmcpool';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'cmm_aix';
    order: number = 0;
    color = Color.power.cmcpool.cmmAix;
  };
  static cmcPoolMeteredMemoryMinutesAix = class extends this.Metric {
    subsystem: string = 'cmcpool';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'mmm_aix';
    order: number = 0;
    color = Color.power.cmcpool.mmmAix;
  };
  //
  // IBMi
  static cmcPoolUtilizationIbmi = class extends this.Metric {
    subsystem: string = 'cmcpool';
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = false;
    metric: string = 'cm_ibmi';
    order: number = 0;
    color = Color.power.cmcpool.cmIbmi;
  };
  static cmcPoolBaseIbmi = class extends this.Metric {
    subsystem: string = 'cmcpool';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'base_core_ibmi';
    order: number = 1;
    color = Color.power.cmcpool.baseCoreIbmi;
  };
  static cmcPoolMeteredCoreMinutesIbmi = class extends this.Metric {
    subsystem: string = 'cmcpool';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'cmm_ibmi';
    order: number = 0;
    color = Color.power.cmcpool.cmmIbmi;
  };
  static cmcPoolMeteredMemoryMinutesIbmi = class extends this.Metric {
    subsystem: string = 'cmcpool';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'mmm_ibmi';
    order: number = 0;
    color = Color.power.cmcpool.mmmIbmi;
  };
  //
  // Linux/VIOS
  static cmcPoolUtilizationLinux = class extends this.Metric {
    subsystem: string = 'cmcpool';
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = false;
    metric: string = 'cm_otherlinux';
    order: number = 0;
    color = Color.power.cmcpool.cmOtherlinux;
  };
  static cmcPoolBaseLinuxvios = class extends this.Metric {
    subsystem: string = 'cmcpool';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'base_core_linuxvios';
    order: number = 1;
    color = Color.power.cmcpool.baseCoreLinuxvios;
  };
  static cmcPoolMeteredCoreMinutesLinux = class extends this.Metric {
    subsystem: string = 'cmcpool';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'cmm_linux';
    order: number = 0;
    color = Color.power.cmcpool.cmmLinux;
  };
  static cmcPoolMeteredMemoryMinutesLinux = class extends this.Metric {
    subsystem: string = 'cmcpool';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'mmm_linux';
    order: number = 0;
    color = Color.power.cmcpool.mmmLinux;
  };

  static cmcPoolMeteredCoreMinutesLinuxVios = class extends this.Metric {
    subsystem: string = 'cmcpool';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'cmm_linuxvios';
    order: number = 0;
    color = Color.power.cmcpool.cmmLinuxvios;
  };
  //
  // VIOS
  static cmcPoolUtilizationVios = class extends this.Metric {
    subsystem: string = 'cmcpool';
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = false;
    metric: string = 'cm_vios';
    order: number = 0;
    color = Color.power.cmcpool.cmVios;
  };
  static cmcPoolBaseVios = class extends this.Metric {
    subsystem: string = 'cmcpool';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'base_vios';
    order: number = 1;
    color = Color.power.cmcpool.baseVios;
  };
  static cmcPoolMeteredCoreMinutesVios = class extends this.Metric {
    subsystem: string = 'cmcpool';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'cmm_vios';
    order: number = 0;
    color = Color.power.cmcpool.cmmVios;
  };
  static cmcPoolMeteredMemoryMinutesVios = class extends this.Metric {
    subsystem: string = 'cmcpool';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'mmm_vios';
    order: number = 0;
    color = Color.power.cmcpool.mmmVios;
  };
  //
  // RHEL
  static cmcPoolUtilizationRhel = class extends this.Metric {
    subsystem: string = 'cmcpool';
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = false;
    metric: string = 'cm_rhel';
    order: number = 0;
    color = Color.power.cmcpool.cmRhel;
  };
  static cmcPoolBaseRhel = class extends this.Metric {
    subsystem: string = 'cmcpool';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'base_core_rhel';
    order: number = 1;
    color = Color.power.cmcpool.baseCoreRhel;
  };
  static cmcPoolMeteredCoreMinutesRhel = class extends this.Metric {
    subsystem: string = 'cmcpool';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'cmm_rhel';
    order: number = 0;
    color = Color.power.cmcpool.cmmRhel;
  };
  static cmcPoolMeteredMemoryMinutesRhel = class extends this.Metric {
    subsystem: string = 'cmcpool';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'mmm_rhel';
    order: number = 0;
    color = Color.power.cmcpool.mmmRhel;
  };
  //
  // RHCOS
  static cmcPoolUtilizationRhcos = class extends this.Metric {
    subsystem: string = 'cmcpool';
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = false;
    metric: string = 'cm_rhelcoreos';
    order: number = 0;
    color = Color.power.cmcpool.cmRhelcoreos;
  };
  static cmcPoolBaseRhcos = class extends this.Metric {
    subsystem: string = 'cmcpool';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'base_core_rhcos';
    order: number = 1;
    color = Color.power.cmcpool.baseCoreRhcos;
  };
  static cmcPoolMeteredCoreMinutesRhcos = class extends this.Metric {
    subsystem: string = 'cmcpool';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'cmm_rhelcoreos';
    order: number = 0;
    color = Color.power.cmcpool.cmmRhelcoreos;
  };
  static cmcPoolMeteredMemoryMinutesRhcos = class extends this.Metric {
    subsystem: string = 'cmcpool';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'mmm_rhcos';
    order: number = 0;
    color = Color.power.cmcpool.mmmRhcos;
  };
  //
  // SLES
  static cmcPoolUtilizationSles = class extends this.Metric {
    subsystem: string = 'cmcpool';
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = false;
    metric: string = 'cm_sles';
    order: number = 0;
    color = Color.power.cmcpool.cmSles;
  };
  static cmcPoolBaseSles = class extends this.Metric {
    subsystem: string = 'cmcpool';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'base_core_sles';
    order: number = 1;
    color = Color.power.cmcpool.baseCoreSles;
  };
  static cmcPoolMeteredCoreMinutesSles = class extends this.Metric {
    subsystem: string = 'cmcpool';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'cmm_sles';
    order: number = 0;
    color = Color.power.cmcpool.cmmSles;
  };
  static cmcPoolMeteredMemoryMinutesSles = class extends this.Metric {
    subsystem: string = 'cmcpool';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'mmm_sles';
    order: number = 0;
    color = Color.power.cmcpool.mmmSles;
  };
  //
  // END: CMC PART
  //

  //
  // CPU VMs
  static VmUtilizedProcUnitsMetric = class extends this.Metric {
    subsystem: string = 'vm';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'cpu_physical_cores';
    order: number = 1;
    color = Color.power.vm.cpuPhysicalCores;
  };
  static VmCpu_utilization_coresMetric = class extends this.Metric {
    subsystem: string = 'vm';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'cpu_utilization_cores';
    order: number = 1;
    color = Color.power.vm.cpuUtilizationCores;
  };
  static VmCpu_utilization_percentMetric = class extends this.Metric {
    subsystem: string = 'vm';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'cpu_utilization_percent';
    order: number = 1;
    color = Color.power.vm.cpuUtilizationPercent;
  };
  static VmCpu_utilization_coresMaxMetric = class extends this.Metric {
    subsystem: string = 'vm';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'cpu_utilization_cores_max';
    order: number = 1;
    color = Color.power.vm.cpuUtilizationCoresMax;
  };
  static VmCpu_utilization_percentMaxMetric = class extends this.Metric {
    subsystem: string = 'vm';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'cpu_utilization_percent_max';
    order: number = 1;
    color = Color.power.vm.cpuUtilizationPercentMax;
  };
  static VmUtilizedProcUnitsMaxMetric = class extends this.Metric {
    subsystem: string = 'vm';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'cpu_physical_cores_max';
    order: number = 1;
    color = Color.power.vm.cpuPhysicalCoresMax;
  };
  static VmEntitledProcUnitsMetric = class extends this.Metric {
    subsystem: string = 'vm';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'entitledProcUnits';
    order: number = 2;
    color = Color.power.vm.entitledProcUnits;
  };
  static VmMaxVirtualProcessorsMetric = class extends this.Metric {
    subsystem: string = 'vm';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'maxVirtualProcessors';
    order: number = 2;
    color = Color.power.vm.maxVirtualProcessors;
  };
  static VmCurrentVirtualProcessorsMetric = class extends this.Metric {
    subsystem: string = 'vm';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'currentVirtualProcessors';
    order: number = 2;
    color = Color.power.vm.currentVirtualProcessors;
  };
  static VmEntitledProcUnitsPercentMetric = class extends this.Metric {
    subsystem: string = 'vm';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'entitledProcUnitsPercent';
    order: number = 0;
    color = Color.power.vm.entitledProcUnitsPercent;
  };
  static VmTotalProcUnitsPercentMetric = class extends this.Metric {
    subsystem: string = 'vm';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'cpu_physical_percent';
    order: number = 2;
    color = Color.power.vm.cpuPhysicalPercent;
  };
  static VmTotalProcUnitsPercentMaxMetric = class extends this.Metric {
    subsystem: string = 'vm';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'cpu_physical_percent_max';
    order: number = 2;
    color = Color.power.vm.cpuPhysicalPercentMax;
  };

  static VmRperfMetric = class extends this.Metric {
    subsystem: string = 'vm';
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = 'cpu_rperf';
    order: number = 2;
    //color = Color.palette.redDark;
    //metric = 'cpu_rperf';
    longLabel = 'CPU rPerf';
    label = 'CPU rPerf';
    metricTypeLabel = 'CPU rPerf';
    metricType = 'cpu_rperf';
    unitLabel = 'CPU rPerf';
    unit = UNIT.cpu_rperf;
    shortcut = SHORTCUT.cpu_rperf;
    defaultPrecision = 1;
  };

  static VmCPWMetric = class extends this.Metric {
    subsystem: string = 'vm';
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = 'cpu_cpw';
    order: number = 2;
    longLabel = 'CPU CPW';
    label = 'CPU CPW';
    metricTypeLabel = 'CPU CPW';
    metricType = 'cpu_cpw';
    unitLabel = 'CPU CPW';
    unit = UNIT.cpu_cpw;
    shortcut = SHORTCUT.cpu_cpw;
    defaultPrecision = 1;
  };


  // MEM vms
  static VmBackedPhysicalMemMetric = class extends this.Metric {
    subsystem: string = 'vm';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'backedPhysicalMem';
    order: number = 0;
    color = Color.power.vm.backedPhysicalMem;
  };
  static VmLogicalMemMetric = class extends this.Metric {
    subsystem: string = 'vm';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'logicalMem';
    order: number = 1;
    color = Color.power.vm.logicalMem;
  };
  static VmUtilizedMemMetric = class extends this.Metric {
    subsystem: string = 'vm';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'utilizedMem';
    order: number = 1;
    color = Color.power.vm.utilizedMem;
  };
  static VmAssignedMemMetric = class extends this.Metric {
    subsystem: string = 'vm';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'assignedMem';
    order: number = 1;
    color = Color.power.vm.assignedMem;
  };
  static VmVirtualpersistentMemMetric = class extends this.Metric {
    subsystem: string = 'vm';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'utilizedMem';
    order: number = 1;
    color = Color.power.vm.virtualPersistentMem;
  };

  // MEMORY Server
  static ServerconfigurableMemMetric = class extends this.Metric {
    subsystem: string = 'server';
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = false;
    metric: string = 'configurableMem';
    order: number = 0;
  };
  static ServerassignedMemToLparsMetric = class extends this.Metric {
    subsystem: string = 'server';
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = 'assignedMemToLpars';
    order: number = 2;
    color = Color.power.server.assignedMemToLpars;
  };
  static ServeravailableMemMetric = class extends this.Metric {
    subsystem: string = 'server';
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = 'availableMem';
    order: number = 3;
    color = Color.power.server.availableMem;
  };
  static ServertotalMemMetric = class extends this.Metric {
    subsystem: string = 'server';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'totalMem';
    order: number = 3;
    color = Color.power.server.totalMem;
  };
  static ServersystemFirmwareUtilAssignedMemMetric = class extends this.Metric {
    subsystem: string = 'server';
    type: ChartType = CHART_TYPE.area;
    stacked: boolean = true;
    metric: string = 'systemFirmwareUtilAssignedMem';
    order: number = 1;
    color = Color.power.server.systemFirmwareUtilAssignedMem;
  };

  // Shared Pools CPU
  static PoolutilizedProcUnitsMetric = class extends this.Metric {
    subsystem: string = 'pool';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'utilizedProcUnits';
    order: number = 1;
    color = Color.power.pool.utilizedProcUnits;
  };
  static PoolutilizedProcUnitsMaxMetric = class extends this.Metric {
    subsystem: string = 'pool';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'utilizedProcUnits_max';
    order: number = 2;
    color = Color.power.pool.utilizedProcUnitsMax;
  };
  static PoolReservedProcessingUnits = class extends this.Metric {
    subsystem: string = 'pool';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'reservedProcessingUnits';
    order: number = 3;
    color = Color.power.pool.reservedProcessingUnits;
  };
  static PoolconfiguredProcUnitsMetric = class extends this.Metric {
    subsystem: string = 'pool';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'configuredProcUnits';
    order: number = 4;
    color = Color.power.pool.configuredProcUnits;
  };
  static PoolassignedProcUnitsMetric = class extends this.Metric {
    subsystem: string = 'pool';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'assignedProcUnits';
    order: number = 5;
    color = Color.power.pool.assignedProcUnits;
  };
  static PoolMaximumProcessingUnits = class extends this.Metric {
    subsystem: string = 'pool';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'maximumProcessingUnits';
    order: number = 6;
    color = Color.power.pool.maximumProcessingUnits;
  };
  static PoolavailableProcUnitsMetric = class extends this.Metric {
    subsystem: string = 'pool';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'availableProcUnits';
    order: number = 7;
    color = Color.power.pool.availableProcUnits;
  };
  static PoolborrowedProcUnitsMetric = class extends this.Metric {
    subsystem: string = 'pool';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'borrowedProcUnits';
    order: number = 8;
    color = Color.power.pool.borrowedProcUnits;
  };
  static PooltotalUtilizedProcUnitsPercentMetric = class extends this.Metric {
    subsystem: string = 'pool';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'totalUtilizedProcUnitsPercent';
    order: number = 9;
    color = Color.power.pool.totalUtilizedProcUnitsPercent;
  };
  static PooltotalUtilizedProcUnitsPercentMaxMetric = class extends this.Metric {
    subsystem: string = 'pool';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'totalUtilizedProcUnitsPercent_max';
    order: number = 10;
    color = Color.power.pool.totalUtilizedProcUnitsPercentMax;
  };

  // pool aggregated

  static PoolAggrPercentMetric = class extends this.AggrMetricPercent {
    subsystem: string = 'pool';
  };
  static PoolAggrMetric = class extends this.AggrMetric {
    subsystem: string = 'pool';
  };
  static PoolutilizedProcUnitsAggrMetric = class extends this.PoolAggrMetric {
    metric: string = 'utilizedProcUnits';
  };
  static PoolutilizedProcUnitsMaxAggrMetric = class extends this.PoolAggrMetric {
    metric: string = 'utilizedProcUnits_max';
  };
  static PoolutilizedProcUnitsPercentAggrMetric = class extends this.PoolAggrPercentMetric {
    metric: string = 'totalUtilizedProcUnitsPercent';
  };

  // Resource Group

  static ResourceGrouputilizedProcUnits = class extends this.Metric {
    subsystem: string = 'resourcegroup';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'utilizedProcUnits';
    order: number = 1;
    color = Color.power.pool.totalUtilizedProcUnitsPercentMax;
  };
  static ResourceGrouputilizedProcUnitsPercent = class extends this.Metric {
    subsystem: string = 'resourcegroup';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'utilizedProcUnitsPercent';
    order: number = 1;
    color = Color.power.pool.totalUtilizedProcUnitsPercentMax;
  };
  static ResourceGroupavailableProcUnits = class extends this.Metric {
    subsystem: string = 'resourcegroup';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'availableProcUnits';
    order: number = 2;
    color = Color.power.pool.availableProcUnits;
  };
  static ResourceGroupconfiguredProcUnits = class extends this.Metric {
    subsystem: string = 'resourcegroup';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'configuredProcUnits';
    order: number = 3;
    color = Color.power.pool.configuredProcUnits;
  };
  static ResourceGroupborrowedProcUnits = class extends this.Metric {
    subsystem: string = 'resourcegroup';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'borrowedProcUnits';
    order: number = 4;
    color = Color.power.pool.borrowedProcUnits;
  };
  static ResourceGroupassignedProcUnits = class extends this.Metric {
    subsystem: string = 'resourcegroup';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'assignedProcUnits';
    order: number = 5;
    color = Color.power.pool.maximumProcessingUnits;
  };

  // Resource Group Aggregated Metrics

  static ResourceGroupAggrMetric = class extends this.AggrMetric {
    subsystem: string = 'resourcegroup';
  };
  static ResourceGroupUtilizedProcUnitsAggrMetric = class extends this.PoolAggrMetric {
    metric: string = 'utilizedProcUnits';
  };

  // Shared Memory Pools
  static MempoolmappedIOMemToLparsMetric = class extends this.Metric {
    subsystem: string = 'mempool';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'mappedIOMemToLpars';
    order: number = 0;
  };
  static MempooltotalMemMetric = class extends this.Metric {
    subsystem: string = 'mempool';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'totalMem';
    order: number = 1;
  };
  static MempooltotalIOMemMetric = class extends this.Metric {
    subsystem: string = 'mempool';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'totalIOMem';
    order: number = 2;
  };
  static MempoolassignedMemToLparsMetric = class extends this.Metric {
    subsystem: string = 'mempool';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'assignedMemToLpars';
    order: number = 3;
  };
  static MempoolassignedMemToSysFirmwareMetric = class extends this.Metric {
    subsystem: string = 'mempool';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'assignedMemToSysFirmware';
    order: number = 4;
  };

  // sea
  static SeasentBytesMetric = class extends this.SentBytesMetric {
    subsystem: string = 'sea';
  };
  static SeareceivedBytesMetric = class extends this.ReceivedBytesMetric {
    subsystem: string = 'sea';
  };
  static SeasentPacketsMetric = class extends this.SentPacketsMetric {
    subsystem: string = 'sea';
  };
  static SeareceivedPacketsMetric = class extends this.ReceivedPacketsMetric {
    subsystem: string = 'sea';
  };

  // sriovlogical
  static SriovlogicalsentBytesMetric = class extends this.SentBytesMetric {
    subsystem: string = 'sriovlogical';
  };
  static SriovlogicalreceivedBytesMetric = class extends this.ReceivedBytesMetric {
    subsystem: string = 'sriovlogical';
  };
  static SriovlogicalsentPacketsMetric = class extends this.SentPacketsMetric {
    subsystem: string = 'sriovlogical';
  };
  static SriovlogicalreceivedPacketsMetric = class extends this.ReceivedPacketsMetric {
    subsystem: string = 'sriovlogical';
  };

  // sriovphysical
  static SriovphysicalsentBytesMetric = class extends this.SentBytesMetric {
    subsystem: string = 'sriovphysical';
  };
  static SriovphysicalreceivedBytesMetric = class extends this.ReceivedBytesMetric {
    subsystem: string = 'sriovphysical';
  };
  static SriovphysicalsentPacketsMetric = class extends this.SentPacketsMetric {
    subsystem: string = 'sriovphysical';
  };
  static SriovphysicalreceivedPacketsMetric = class extends this.ReceivedPacketsMetric {
    subsystem: string = 'sriovphysical';
  };
  // hea
  static HeasentBytesMetric = class extends this.SentBytesMetric {
    subsystem: string = 'hea';
  };
  static HeareceivedBytesMetric = class extends this.ReceivedBytesMetric {
    subsystem: string = 'hea';
  };
  static HeasentPacketsMetric = class extends this.SentPacketsMetric {
    subsystem: string = 'hea';
  };
  static HeareceivedPacketsMetric = class extends this.ReceivedPacketsMetric {
    subsystem: string = 'hea';
  };
  // generic ADAPTERS
  static GenericsentBytesMetric = class extends this.SentBytesMetric {
    subsystem: string = 'generic';
  };
  static GenericreceivedBytesMetric = class extends this.ReceivedBytesMetric {
    subsystem: string = 'generic';
  };
  static GenericsentPacketsMetric = class extends this.SentPacketsMetric {
    subsystem: string = 'generic';
  };
  static GenericreceivedPacketsMetric = class extends this.ReceivedPacketsMetric {
    subsystem: string = 'generic';
  };
  // genericv ADAPTERS
  static GenericvsentBytesMetric = class extends this.SentBytesMetric {
    subsystem: string = 'genericv';
  };
  static GenericvreceivedBytesMetric = class extends this.ReceivedBytesMetric {
    subsystem: string = 'genericv';
  };
  static GenericvsentPacketsMetric = class extends this.SentPacketsMetric {
    subsystem: string = 'genericv';
  };
  static GenericvreceivedPacketsMetric = class extends this.ReceivedPacketsMetric {
    subsystem: string = 'genericv';
  };
  // virtualethernet
  static VirtualethernetsentBytesMetric = class extends this.SentBytesMetric {
    subsystem: string = 'virtualethernet';
  };
  static VirtualethernetreceivedBytesMetric = class extends this.ReceivedBytesMetric {
    subsystem: string = 'virtualethernet';
  };
  static VirtualethernetsentPacketsMetric = class extends this.SentPacketsMetric {
    subsystem: string = 'virtualethernet';
  };
  static VirtualethernetreceivedPacketsMetric = class extends this.ReceivedPacketsMetric {
    subsystem: string = 'virtualethernet';
  };
  static VirtualethernetsentPhysicalBytesMetric = class extends this.SentPhysicalBytesMetric {
    subsystem: string = 'virtualethernet';
  };
  static VirtualethernetreceivedPhysicalBytesMetric = class extends this.ReceivedPhysicalBytesMetric {
    subsystem: string = 'virtualethernet';
  };
  static VirtualethernetsentPhysicalPacketsMetric = class extends this.SentPhysicalPacketsMetric {
    subsystem: string = 'virtualethernet';
  };
  static VirtualethernetreceivedPhysicalPacketsMetric = class extends this.ReceivedPhysicalPacketsMetric {
    subsystem: string = 'virtualethernet';
  };
  // fiber ADAPTERS
  static FiberwriteBytesMetric = class extends this.WriteBytesMetric {
    subsystem: string = 'fiber';
  };
  static FiberreadBytesMetric = class extends this.ReadBytesMetric {
    subsystem: string = 'fiber';
  };
  static FibernumOfReadsMetric = class extends this.NumOfReadsMetric {
    subsystem: string = 'fiber';
  };
  static FibernumOfWritesMetric = class extends this.NumOfWritesMetric {
    subsystem: string = 'fiber';
  };
  // SHARED STORAGE poolS
  static SharedstoragepoolwriteBytesMetric = class extends this.WriteBytesMetric {
    subsystem: string = 'sharedstoragepool';
  };
  static SharedstoragepoolreadBytesMetric = class extends this.ReadBytesMetric {
    subsystem: string = 'sharedstoragepool';
  };
  static SharedstoragepoolnumOfReadsMetric = class extends this.NumOfReadsMetric {
    subsystem: string = 'sharedstoragepool';
  };
  static SharedstoragepoolnumOfWritesMetric = class extends this.NumOfWritesMetric {
    subsystem: string = 'sharedstoragepool';
  };
  // genericvirtual ADAPTERS
  static GenericvirtualwriteBytesMetric = class extends this.WriteBytesMetric {
    subsystem: string = 'genericvirtual';
  };
  static GenericvirtualreadBytesMetric = class extends this.ReadBytesMetric {
    subsystem: string = 'genericvirtual';
  };
  static GenericvirtualnumOfReadsMetric = class extends this.NumOfReadsMetric {
    subsystem: string = 'genericvirtual';
  };
  static GenericvirtualnumOfWritesMetric = class extends this.NumOfWritesMetric {
    subsystem: string = 'genericvirtual';
  };
  // genericphysical ADAPTERS
  static GenericphysicalwriteBytesMetric = class extends this.WriteBytesMetric {
    subsystem: string = 'genericphysical';
  };
  static GenericphysicalreadBytesMetric = class extends this.ReadBytesMetric {
    subsystem: string = 'genericphysical';
  };
  static GenericphysicalnumOfReadsMetric = class extends this.NumOfReadsMetric {
    subsystem: string = 'genericphysical';
  };
  static GenericphysicalnumOfWritesMetric = class extends this.NumOfWritesMetric {
    subsystem: string = 'genericphysical';
  };
}

export class PowerAdvisorPage extends PowerPage {
  protected advisor: Advisor;
  title: string = 'Advisor';

  constructor(itemId: string, request: Request, group_id: string) {
    super(itemId, request, group_id);
    this.advisor = new Advisor(this.hwType);
  }

  async getPage() {
    return this.advisor.getPage({ vm: 'LPAR', pool: 'POOL' });
  }

  async getTab(tabName: string): Promise<Tab> {
    return await this.advisor.getTab(tabName, this.request, this.objectItemsRepository);
  }
}
