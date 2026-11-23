import { StoragePages } from '@xormon/service/menu/menu/Stor';
import { IConfiguration, ITechnology, IClassCMDBConfiguration, ITopologyDefinition, ITopology } from '../Classes';
import { MetricGranularity } from '@const/metricGranularity.constants';
import { MenuLink } from "@dto/menuResponse.dto";
import { IMetrics, ITabsDefinitions, IPagesDefinitions, IStorageSubsystem } from './storage/common/types';
import { storageMetrics } from './storage/common/metrics';
import { storageTabs } from './storage/common/tabs';
import { storageConfigurations, storagePages, storageDefaultConfiguration, storageDefaultPoolConfiguration } from './storage/common/configurations';
import { isilon } from './storage/isilon';
import { eseries } from './storage/eseries';
import { vmax } from './storage/vmax';
import { ecs } from './storage/ecs';
import { xtremio } from './storage/xtremio';
import { swiz } from './storage/swiz';
import { swizflash } from './storage/swizflash';
import { xiv } from './storage/xiv';
import { _3par } from './storage/3par';
import { storeonce } from './storage/storeonce';
import { gpfs } from './storage/gpfs';
import { macrosan } from './storage/macrosan';
import { oraclezfs } from './storage/oraclezfs';
import { ceph } from './storage/ceph';
import { compellent } from './storage/compellent';
import { datacore } from './storage/datacore';
import { datadomain } from './storage/datadomain';
import { ddnintelliflash } from './storage/ddnintelliflash';
import { dothill } from './storage/dothill';
import { ds5k } from './storage/ds5k';
import { ds8k } from './storage/ds8k';
import { eternus } from './storage/eternus';
import { falconstor } from './storage/falconstor';
import { truenas } from './storage/truenas';
import { truenascale } from './storage/truenascale';
import { hcp } from './storage/hcp';
import { hnas } from './storage/hnas';
import { hus } from './storage/hus';
import { infinibox } from './storage/infinibox';
import { metronode } from './storage/metronode';
import { netapp } from './storage/netapp';
import { nimble } from './storage/nimble';
import { oceanstor } from './storage/oceanstor';
import { oceanstorpacificnas } from './storage/oceanstorpacificnas';
import { oceanstorpacific } from './storage/oceanstorpacific';
import { oceanstornas } from './storage/oceanstornas';
import { pure } from './storage/pure';
import { cloudian } from './storage/cloudian';
import { pureblade } from './storage/pureblade';
import { qnap } from './storage/qnap';
import { qumulo } from './storage/qumulo';
import { raidix } from './storage/raidix';
import { scalityring } from './storage/scalityring';
import { solidfire } from './storage/solidfire';
import { storevirtual } from './storage/storevirtual';
import { synology } from './storage/synology';
import { vnx } from './storage/vnx';
import { vnxe } from './storage/vnxe';
import { vnxf } from './storage/vnxf';
import { vplex } from './storage/vplex';
import { vspg } from './storage/vspg';
import { unity } from './storage/unity';
import { storagegrid } from './storage/storagegrid';
import { powerstore } from './storage/powerstore';
import { powerflex } from './storage/powerflex';
import { rubrik } from './storage/rubrik';
import { cohesity } from './storage/cohesity';
import { ibmcoss } from './storage/ibmcoss';
import { exagrid } from './storage/exagrid';

export * from './storage/common/types';

export class Storage {

  static order: number = 2;

  static defaultGranularity = MetricGranularity.FIVE_MINUTES;

  static metrics: IMetrics = storageMetrics;

  static tabs: ITabsDefinitions = storageTabs;

  static defaultVolumeTopologies: ITopology = {
    'storage-vm-topology': {
      label: 'Storage - Server/VM',
      subsystems: ['device', 'volume']
    },
    'storage-backend-topology': {
      label: 'Storage - Backend Storage/Volume',
      subsystems: ['volume'],
    },
  };

  static configurations: IConfiguration = storageConfigurations;

  static pages: IPagesDefinitions = storagePages;

  static defaultConfiguration: IConfiguration = storageDefaultConfiguration;

  // Common properties for selects in UI (Exporter, Alerting)
  static mandatoryPropertiesBySubsystem: Record<string, string[]> = {
    device: Object.keys(storageDefaultConfiguration),
  };

  static defaultPoolConfiguration: IConfiguration = storageDefaultPoolConfiguration;

  /*
    example of CMDB configuration override
  */
  static cmdbConfiguration: IClassCMDBConfiguration = {
    /*subsystems: {
      device: {
        cmdbLabel: 'Storage System',
        autoConfiguration: ['model', 'serial', 'version', 'ip_address']
      }
    },*/
    subsystems: {
      volume_copy: {
        parentSubsystem: ['volume', 'pool', 'child_pool'],
      }
    },
    excludedSubsystems: ["device"]
  };

  static topology: ITopologyDefinition = {
    isRootLevel: true,
    menuItem: new MenuLink('Storage', 'storage' + '/san-topology', 'san-topology'),
    topologies: {
      'switch-storage': {
        label: "Storage - SAN Switch",
        subsystems: ['device', 'port', 'fcport', 'feport'],
        // TrueNAS ports are Ethernet NICs (iSCSI/NFS/SMB) with no FC WWN — a SAN-switch
        // topology can never match, so don't offer the (permanently empty) tab.
        excludeHwType: ['truenas', 'truenascale']
      },
      ...this.defaultVolumeTopologies,
      'storage-backend-topology': {
        label: 'Storage - Backend Storage/Volume',
        subsystems: ['device', 'mdisk'],
        includeHwType: ['swiz'],
      },
    }
  };

  static technology: ITechnology<IStorageSubsystem> = {
    isilon,
    eseries,
    vmax,
    ecs,
    xtremio,
    swiz,
    swizflash,
    xiv,
    '3par': _3par,
    storeonce,
    gpfs,
    macrosan,
    oraclezfs,
    ceph,
    compellent,
    datacore,
    datadomain,
    ddnintelliflash,
    dothill,
    ds5k,
    ds8k,
    eternus,
    falconstor,
    truenas,
    truenascale,
    hcp,
    hnas,
    hus,
    infinibox,
    metronode,
    netapp,
    nimble,
    oceanstor,
    oceanstorpacificnas,
    oceanstorpacific,
    oceanstornas,
    pure,
    cloudian,
    pureblade,
    qnap,
    qumulo,
    raidix,
    scalityring,
    solidfire,
    storevirtual,
    synology,
    vnx,
    vnxe,
    vnxf,
    vplex,
    vspg,
    unity,
    storagegrid,
    powerstore,
    powerflex,
    rubrik,
    cohesity,
    ibmcoss,
    exagrid,
  };

  // DataWrapper
  private hwType: string;

  constructor(hwType: string) {
    this.hwType = hwType;
  }

  hasHeatmap(): boolean {
    return Storage.technology[this.hwType]['pages'] && Storage.technology[this.hwType]['pages'].includes(StoragePages.heatmap) ? true : false;
    //return Storage.technology[this.hwType]['heatmap'] ? Storage.technology[this.hwType]['heatmap'] : false;
  }
}

