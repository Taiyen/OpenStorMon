import { HwTypeKey } from "./hwTypeKey.constants";

export interface Device {
  label: string;
  helpUrl?: string;
  hwType?: HwTypeKey;
}
export interface Vendor {
  label: string;
  helpUrl: string;
  devices: Record<string, Device>;
}

export type Vendors = Record<string, Vendor>;

export const vendorsBackup: Vendors = {
  IBM: {
    label: 'IBM',
    helpUrl: 'https://xormon.com/install-backup.php#IBMSpectrumProtect',
    devices: {
      TSM: { label: 'Storage Protect (TSM)', hwType: HwTypeKey.IBMTSM }
    }
  },
  COHESITY: {
    label: 'Cohesity (Veritas)',
    helpUrl: 'https://xormon.com/install-backup.php#VeritasNetBackup',
    devices: {
      NET_BACKUP: { label: 'NetBackup', hwType: HwTypeKey.NETBACKUP }
    }
  },
  VEEAM: {
    label: 'Veeam',
    helpUrl: 'https://xormon.com/install-backup.php#Veeam',
    devices: {
      VEEAM: { label: 'Backup & Replication (Veeam One)', hwType: HwTypeKey.VEEAM },
      VEEAM_BR: { label: 'Backup & Replication v13', hwType: HwTypeKey.VEEAMBR }
    }
  },
  COMMVAULT: {
    label: 'Commvault',
    helpUrl: 'https://xormon.com/install-backup.php#Commvault',
    devices: {
      COMMVAULT: { label: 'Commvault', hwType: HwTypeKey.COMMVAULT }
    }
  }
} as const;

export const vendorsTape: Vendors = {
  IBM: {
    label: 'IBM',
    helpUrl: 'https://xormon.com/install-tape-library.php#IBM',
    devices: {
      TS2900: { label: 'TS2k Tape Library', hwType: HwTypeKey.IBMTS2900, helpUrl: 'https://xormon.com/install-tape-library.php#IBMTS2k' },
      TS3500: { label: 'TS3k Tape Library', hwType: HwTypeKey.IBMTS3500, helpUrl: 'https://xormon.com/install-tape-library.php#IBMTS3k' },
      TS4300: { label: 'TS4300 Tape Library', hwType: HwTypeKey.IBMTS4300 },
      TS4500: { label: 'TS4500 Tape Library', hwType: HwTypeKey.IBMTS4500 }
    }
  },
  IMATION: {
    label: 'Imation',
    helpUrl: 'https://xormon.com/install-tape-library.php#Imation',
    devices: {
      IMATION: { label: 'LR1200/LR1400 Tape Library', hwType: HwTypeKey.IBMTS2900 }
    }
  },
  QUANTUM: {
    label: 'Quantum',
    helpUrl: 'https://xormon.com/install-tape-library.php#Quantum',
    devices: {
      QUANTUMSCALAR: { label: 'Scalar Tape Library', hwType: HwTypeKey.QUANTUMSCALAR }
    }
  },
  CYBERNETICS: {
    label: 'Cybernetics',
    helpUrl: 'https://xormon.com/install-tape-library.php#Cybernetics',
    devices: {
      VTL: { label: 'Virtual Tape Library', hwType: HwTypeKey.CYBERNETICSVTL }
    }
  },
  DELL: {
    label: 'Dell',
    helpUrl: 'https://xormon.com/install-tape-library.php#Dell',
    devices: {
      DELLTS4300: { label: 'EMC ML3 Tape Library', hwType: HwTypeKey.IBMTS4300 },
      DELLTL2000: { label: 'PowerVault TL2000/TL4000 Tape Library', hwType: HwTypeKey.IBMTS2900, helpUrl: 'https://xormon.com/install-tape-library.php#DellPowerVault' },
    }
  },
  //Overland Storage NEO 200s/400s G2
  OVERLAND: {
    label: 'Overland Storage NEO',
    helpUrl: 'https://xormon.com/install-tape-library.php#OverlandNEO',
    devices: {
      OVERLANDNEO2000: { label: '200s/400s G2 Tape Library', hwType: HwTypeKey.IBMTS2900 },

    }
  },
  HPE: {
    label: 'HPE',
    helpUrl: 'https://xormon.com/install-tape-library.php#HPE',
    devices: {
      HPEESLG3: { label: 'ESL G3 Tape Library', hwType: HwTypeKey.QUANTUMSCALAR }
    }
  },
  FUJITSU: {
    label: 'Fujitsu',
    helpUrl: 'https://xormon.com/install-tape-library.php#Fujitsu',
    devices: {
      FUJISTUSCALAR: { label: 'Storage Scalar Tape Library', hwType: HwTypeKey.QUANTUMSCALAR }
    }
  }
} as const;

export const vendorsSan: Vendors = {
  BROADCOM: {
    label: '',//'Broadcom',
    helpUrl: 'https://xormon.com/install-network.php',
    devices: {
      BROCADE: { label: 'Brocade', hwType: HwTypeKey.SANBRCD },
      BROCADE_REST: { label: 'Brocade REST API', hwType: HwTypeKey.SANBRCDRESTAPI }
    }
  },
  CISCO: {
    label: '',
    helpUrl: 'https://xormon.com/install-network.php',
    devices: {
      CISCO: { label: 'Cisco', hwType: HwTypeKey.SANCISCO }
    }
  },
  SANNAV: {
    label: '',
    helpUrl: 'https://xormon.com/install-network.php#SANnav',
    devices: {
      SANNAV: { label: 'SANnav', hwType: HwTypeKey.SANNAV }
    }
  }
} as const;


export const vendorsLan: Vendors = {
  CISCO_LAN: {
    label: '',
    helpUrl: 'https://xormon.com/install-network-LAN.php#LAN',
    devices: {
      CISCO: { label: 'Cisco', hwType: HwTypeKey.LANCISCO },
      CISCO_ARUBA: { label: 'HPE Aruba', hwType: HwTypeKey.LANCISCO },
      CISCO_HUAWEI: { label: 'Huawei', hwType: HwTypeKey.LANCISCO },
      CISCO_COMPAT: { label: 'Cisco compatible', hwType: HwTypeKey.LANCISCO }
    }
  },
  CISCO_FIREWALL: {
    label: '',
    helpUrl: 'https://xormon.com/install-network-LAN.php#CiscoFirewall',
    devices: {
      CISCO_ASA: { label: 'Cisco ASA', hwType: HwTypeKey.FIREWALLCISCO },
      CISCO_FTD: { label: 'Cisco Secure Firewall / FTD', hwType: HwTypeKey.FIREWALLCISCO },
    }
  },
  OTHERS_LAN: {
    label: '',
    helpUrl: 'https://xormon.com/install-network-LAN.php#LAN',
    devices: {
      OTHER: { label: 'Cisco incompatible', hwType: HwTypeKey.LANOTHERS }
    }
  },
  FORTINET: {
    label: 'Fortinet',
    helpUrl: 'https://xormon.com/install-network-LAN.php#FortiGate',
    devices: {
      FORTIGATE: { label: 'FortiGate', hwType: HwTypeKey.FORTIGATE }
    }
  },
  F5: {
    label: 'F5',
    helpUrl: 'https://xormon.com/install-network-LAN.php#F5',
    devices: {
      F5LOADBALANCER: { label: 'F5 BIG-IP', hwType: HwTypeKey.F5LOADBALANCER }
    }
  },
  PALO_ALTO: {
    label: 'Palo Alto Networks',
    helpUrl: 'https://xormon.com/install-network-LAN.php#PaloAlto',
    devices: {
      PALOALTO: { label: 'Palo Alto Firewall', hwType: HwTypeKey.PALOALTO }
    }
  },
  JUNIPER: {
    label: 'HPE',
    helpUrl: 'https://xormon.com/install-network-LAN.php',
    devices: {
      Juniper: { label: 'Juniper', hwType: HwTypeKey.JUNIPER }
    }
  }
} as const;

// DO NOT MODIFY KEY NAMES
export const vendorsStorage: Vendors = {
  CEPH: {
    label: 'CEPH',
    helpUrl: 'https://xormon.com/Ceph-monitoring.php',
    devices: {
      CEPH: { label: 'Ceph', hwType: HwTypeKey.CEPH }
    }
  },
  COHESITY: {
    label: 'Cohesity',
    helpUrl: 'https://xormon.com/Cohesity-monitoring.php',
    devices: {
      DATAPROTECT: { label: 'DataProtect', hwType: HwTypeKey.COHESITY }
    }
  },
  DATA_CORE: {
    label: 'DataCore',
    helpUrl: 'https://xormon.com/DataCore-SANsymphony-monitoring.php',
    devices: {
      SAN_SYMPHONY: { label: 'SANsymphony', hwType: HwTypeKey.DATACORE }
    }
  },
  DDN: {
    label: 'DDN',
    helpUrl: 'https://xormon.com/DDN-monitoring.php',
    devices: {
      INTELLI_FLASH: { label: 'EXAScaler', hwType: HwTypeKey.DDNINTELLIFLASH }
    }
  },
  DELL_EMC: {
    label: 'Dell EMC²',
    helpUrl: 'https://xormon.com/EMC-PowerMax-VMAX-VNX-Unity-VPLEX-DataDomain-Isilon-XtremIO-CLARiiON-Celerra-monitoring.php',
    devices: {
      CLARION: {
        label: "CLARiiON CX4", hwType: HwTypeKey.VNX,
        helpUrl: "https://xormon.com/EMC-PowerMax-VMAX-VNX-Unity-VPLEX-DataDomain-Isilon-XtremIO-CLARiiON-Celerra-monitoring.php#VNX"
      },
      DATADOMAIN: { label: "DataDomain", hwType: HwTypeKey.DATADOMAIN, helpUrl: 'https://xormon.com/EMC-PowerMax-VMAX-VNX-Unity-VPLEX-DataDomain-Isilon-XtremIO-CLARiiON-Celerra-monitoring.php#DATADOMAIN' },
      ELASTIC: { label: "Elastic Cloud Storage", hwType: HwTypeKey.ECS, helpUrl: 'https://xormon.com/EMC-PowerMax-VMAX-VNX-Unity-VPLEX-DataDomain-Isilon-XtremIO-CLARiiON-Celerra-monitoring.php#ECS' },
      EQUALOGIC: { label: "EqualLogic", hwType: HwTypeKey.EQUALOGIC },
      ISILON: { label: 'Isilon', hwType: HwTypeKey.ISILON, helpUrl: 'https://xormon.com/EMC-PowerMax-VMAX-VNX-Unity-VPLEX-DataDomain-Isilon-XtremIO-CLARiiON-Celerra-monitoring.php#ISILON' },
      METRO_NODE: { label: 'Metro node', hwType: HwTypeKey.METRONODE, helpUrl: 'https://xormon.com/storage/monitoring/EMC/EMC-PowerMax-VMAX-VNX-Unity-VPLEX-DataDomain-Isilon-XtremIO-CLARiiON-Celerra-monitoring.php#Metronode' },
      POWERFLEX: { label: "PowerFlex", hwType: HwTypeKey.POWERFLEX, helpUrl: 'https://xormon.com/EMC-PowerMax-VMAX-VNX-Unity-VPLEX-DataDomain-Isilon-XtremIO-CLARiiON-Celerra-monitoring.php#POWERFLEX' },
      POWERMAX: { label: "PowerMAX", hwType: HwTypeKey.VMAX, helpUrl: 'https://xormon.com/EMC-PowerMax-VMAX-VNX-Unity-VPLEX-DataDomain-Isilon-XtremIO-CLARiiON-Celerra-monitoring.php#VMAX' },
      POWERSCALE: { label: "PowerScale", hwType: HwTypeKey.ISILON, helpUrl: 'https://xormon.com/EMC-PowerMax-VMAX-VNX-Unity-VPLEX-DataDomain-Isilon-XtremIO-CLARiiON-Celerra-monitoring.php#ISILON' },
      POWERSTORE: { label: "PowerStore", hwType: HwTypeKey.POWERSTORE, helpUrl: 'https://xormon.com/EMC-PowerMax-VMAX-VNX-Unity-VPLEX-DataDomain-Isilon-XtremIO-CLARiiON-Celerra-monitoring.php#POWERSTORE' },
      POWERVAULT_MD3K: { label: "PowerVault MD3000", hwType: HwTypeKey.ESERIES, helpUrl: 'https://xormon.com/EMC-PowerMax-VMAX-VNX-Unity-VPLEX-DataDomain-Isilon-XtremIO-CLARiiON-Celerra-monitoring.php#ME4' },
      POWERVAULT_ME4: { label: "PowerVault ME4", hwType: HwTypeKey.DOTHILL, helpUrl: 'https://xormon.com/EMC-PowerMax-VMAX-VNX-Unity-VPLEX-DataDomain-Isilon-XtremIO-CLARiiON-Celerra-monitoring.php#ME4-WBI' },
      POWERVAULT_ME5: { label: "PowerVault ME5", hwType: HwTypeKey.DOTHILL, helpUrl: 'https://xormon.com/EMC-PowerMax-VMAX-VNX-Unity-VPLEX-DataDomain-Isilon-XtremIO-CLARiiON-Celerra-monitoring.php#ME4' },
      SCS_COMPELLENT: { label: "SC Series (Compellent)", hwType: HwTypeKey.COMPELLENT, helpUrl: 'https://xormon.com/EMC-PowerMax-VMAX-VNX-Unity-VPLEX-DataDomain-Isilon-XtremIO-CLARiiON-Celerra-monitoring.php#Compellent' },
      UNITY: { label: "Unity", hwType: HwTypeKey.UNITY, helpUrl: 'https://xormon.com/EMC-PowerMax-VMAX-VNX-Unity-VPLEX-DataDomain-Isilon-XtremIO-CLARiiON-Celerra-monitoring.php#UNITY' },
      VMAX: { label: "VMAX", hwType: HwTypeKey.VMAX, helpUrl: 'https://xormon.com/EMC-PowerMax-VMAX-VNX-Unity-VPLEX-DataDomain-Isilon-XtremIO-CLARiiON-Celerra-monitoring.php#VMAX' },
      VNX_BLOCK: { label: "VNX block", hwType: HwTypeKey.VNX },
      VNXE: { label: "VNXe", hwType: HwTypeKey.VNXE, helpUrl: 'https://xormon.com/EMC-PowerMax-VMAX-VNX-Unity-VPLEX-DataDomain-Isilon-XtremIO-CLARiiON-Celerra-monitoring.php#VNXE' },
      VNX_CELERRA: { label: "VNX for file (Celerra)", hwType: HwTypeKey.VNXF, helpUrl: 'https://xormon.com/EMC-PowerMax-VMAX-VNX-Unity-VPLEX-DataDomain-Isilon-XtremIO-CLARiiON-Celerra-monitoring.php#VNXF' },
      VPLEX: { label: "VPLEX", hwType: HwTypeKey.VPLEX, helpUrl: 'https://xormon.com/EMC-PowerMax-VMAX-VNX-Unity-VPLEX-DataDomain-Isilon-XtremIO-CLARiiON-Celerra-monitoring.php#VPLEX' },
      XTREMIO: { label: "XtremIO", hwType: HwTypeKey.XTREMIO, helpUrl: 'https://xormon.com/EMC-PowerMax-VMAX-VNX-Unity-VPLEX-DataDomain-Isilon-XtremIO-CLARiiON-Celerra-monitoring.php#XTREMIO' }
    }
  },
  DOTHILL: {
    label: 'Dothill',
    helpUrl: 'https://xormon.com/DotHill-monitoring.php',
    devices: {
      ASSURED_SAN: { label: 'AssuredSAN', hwType: HwTypeKey.DOTHILL }
    }
  },
  EXAGRID: {
    label: 'ExaGrid;',
    helpUrl: 'https://xormon.com/ExaGrid-Tiered-Backup-Storage-monitoring.php',
    devices: {
      EXAGRID: { label: 'ExaGrid Tiered Backup Storage', hwType: HwTypeKey.EXAGRID }
    }
  },
  FALCON_STOR: {
    label: 'FalconStor',
    helpUrl: 'https://xormon.com/FalconStor-FreeStor-monitoring.php',
    devices: {
      FREE_STOR: { label: 'FreeStor', hwType: HwTypeKey.FALCONSTOR }
    }
  },
  FUJITSU: {
    label: 'Fujitsu',
    helpUrl: 'https://xormon.com/Fujitsu-ETERNUS-monitoring.php',
    devices: {
      ETERNUM: { label: 'Eternus', hwType: HwTypeKey.ETERNUS }
    }
  },
  HITACHI: {
    label: 'Hitachi',
    helpUrl: 'https://xormon.com/Hitachi-VSPG-VSP-HUS-AMS-HNAS-monitoring.php',
    devices: {
      ASM: { label: 'ASM', hwType: HwTypeKey.HUS, helpUrl: 'https://xormon.com/Hitachi-VSPG-VSP-HUS-AMS-HNAS-monitoring.php#HUS' },
      HCP: { label: 'HCP', hwType: HwTypeKey.HCP, helpUrl: 'https://xormon.com/Hitachi-VSPG-VSP-HUS-AMS-HNAS-monitoring.php#HCP' },
      HNAS: { label: 'HNAS', hwType: HwTypeKey.HNAS, helpUrl: 'https://xormon.com/Hitachi-VSPG-VSP-HUS-AMS-HNAS-monitoring.php#HNAS' },
      HUS: { label: 'HUS', hwType: HwTypeKey.HUS, helpUrl: 'https://xormon.com/Hitachi-VSPG-VSP-HUS-AMS-HNAS-monitoring.php#HUS' },
      HUS_VM: { label: 'HUS-VM', hwType: HwTypeKey.VSPG },
      VSP_E: { label: 'VSP-E', hwType: HwTypeKey.VSPG },
      VSP_F: { label: 'VSP-F', hwType: HwTypeKey.VSPG },
      VSP_G: { label: 'VSP-G', hwType: HwTypeKey.VSPG },
      VSP_ONE: { label: 'VSP One Block', hwType: HwTypeKey.VSPG },
      VSP: { label: 'VSP', hwType: HwTypeKey.VSPG },
      VSP_5K: { label: 'VSP 5000', hwType: HwTypeKey.VSPG }
    }
  },
  HPE: {
    label: 'HPE',
    helpUrl: 'https://xormon.com/HPE-3PAR-MSA-XP7-NIMBLE-StoreOnce-monitoring.php',
    devices: {
      ALLETRA_6K: { label: 'Alletra 6XXX', hwType: HwTypeKey.NIMBLE, helpUrl: 'https://xormon.com/HPE-3PAR-MSA-XP7-NIMBLE-StoreOnce-monitoring.php#NIMBLE' },
      ALLETRA_9K: { label: 'Alletra 9XXX', hwType: HwTypeKey._3PAR },
      ALLETRA_MP: { label: 'Alletra MP', hwType: HwTypeKey._3PAR },
      LEFT_HAND: { label: 'LeftHand', hwType: HwTypeKey.STOREVIRTUAL },
      MSA_P2K: { label: 'MSA', hwType: HwTypeKey.DOTHILL, helpUrl: 'https://xormon.com/HPE-3PAR-MSA-XP7-NIMBLE-StoreOnce-monitoring.php#MSA-WBI' },
      NIMBLE: { label: 'Nimble', hwType: HwTypeKey.NIMBLE, helpUrl: 'https://xormon.com/HPE-3PAR-MSA-XP7-NIMBLE-StoreOnce-monitoring.php#NIMBLE' },
      PRIMERA: { label: 'Primera', hwType: HwTypeKey._3PAR },
      STORE_ONCE: { label: 'StoreOnce', hwType: HwTypeKey.STOREONCE, helpUrl: 'https://xormon.com/HPE-3PAR-MSA-XP7-NIMBLE-StoreOnce-monitoring.php#STOREONCE' },
      STORE_VIRTUAL: { label: 'StoreVirtual', hwType: HwTypeKey.STOREVIRTUAL, helpUrl: 'https://xormon.com/HPE-3PAR-MSA-XP7-NIMBLE-StoreOnce-monitoring.php#STOREVIRTUAL' },
      XP7: { label: 'XP7', hwType: HwTypeKey.VSPG, helpUrl: 'https://xormon.com/HPE-3PAR-MSA-XP7-NIMBLE-StoreOnce-monitoring.php#XP7' },
      PAR3: { label: '3PAR', hwType: HwTypeKey._3PAR }
    }
  },
  HUAWEI: {
    label: 'Huawei',
    helpUrl: 'https://xormon.com/Huawei-OceanStor-Dorado-monitoring.php',
    devices: {
      DORADO: { label: 'Dorado', hwType: HwTypeKey.OCEANSTOR },
      OCEAN_DISK: { label: 'OceanDisk', hwType: HwTypeKey.OCEANSTOR },
      OCEAN_PROTECT: { label: 'OceanProtect Backup Storage', hwType: HwTypeKey.OCEANSTOR },
      OCEAN_STOR: { label: 'OceanStor', hwType: HwTypeKey.OCEANSTOR },
      OCEAN_STOR_A_SERIES: { label: 'OceanStor A series', hwType: HwTypeKey.OCEANSTOR },
      OCEAN_STOR_PACIFIC_SERIES: { label: 'OceanStor Pacific Series', hwType: HwTypeKey.OCEANSTORPACIFIC },
      OCEAN_STOR_PACIFIC_SERIES_NAS: { label: 'OceanStor Pacific Series NAS', hwType: HwTypeKey.OCEANSTORPACIFICNAS },
      OCEAN_STOR_9000_V5_SCALE_NAS: { label: 'OceanStor 9000 V5 Scale-out NAS', hwType: HwTypeKey.OCEANSTORNAS }
    }
  },
  IBM: {
    label: 'IBM',
    helpUrl: 'https://xormon.com/IBM-SVC-Storwize-XIV-DS8000-monitoring.php',
    devices: {
      COSS: { label: 'Cloud Object Storage System', hwType: HwTypeKey.IBMCOSS, helpUrl: 'https://xormon.com/IBM-SVC-Storwize-XIV-DS8000-monitoring.php#COS' },
      CEPH: { label: 'Storage Ceph', hwType: HwTypeKey.CEPH, helpUrl: 'https://xormon.com/storage/monitoring/IBM/IBM-SVC-Storwize-XIV-DS8000-monitoring.php#CEPH' },
      DS_3_4_5_DSC_37: { label: 'DS3000/4000/5000 DSC3700', hwType: HwTypeKey.ESERIES, helpUrl: 'https://xormon.com/IBM-SVC-Storwize-XIV-DS8000-monitoring.php#ESERIES' },
      DS8K: { label: 'DS8000', hwType: HwTypeKey.DS8K, helpUrl: 'https://xormon.com/IBM-SVC-Storwize-XIV-DS8000-monitoring.php#DS8000' },
      FS_A9K: { label: 'FlashSystem A9000', hwType: HwTypeKey.XIV, helpUrl: 'https://xormon.com/IBM-SVC-Storwize-XIV-DS8000-monitoring.php#XIV' },
      FS_C: { label: 'FlashSystem Cxxx', hwType: HwTypeKey.SWIZ, helpUrl: 'https://xormon.com/IBM-SVC-Storwize-XIV-DS8000-monitoring.php#SVC' },
      FS_V9K: { label: 'FlashSystem V9000/V8400', hwType: HwTypeKey.SWIZ, helpUrl: 'https://xormon.com/IBM-SVC-Storwize-XIV-DS8000-monitoring.php#IBMV9000' },
      FS_5K_7K_9K: { label: 'FlashSystem 5/7/9XXX', hwType: HwTypeKey.SWIZ, helpUrl: 'https://xormon.com/IBM-SVC-Storwize-XIV-DS8000-monitoring.php#IBMV9000' },
      FS_900: { label: 'FlashSystem 900/840', hwType: HwTypeKey.SWIZFLASH, helpUrl: 'https://xormon.com/IBM-SVC-Storwize-XIV-DS8000-monitoring.php#IBMFLASH' },
      FS_9100: { label: 'FlashSystem 9100', hwType: HwTypeKey.SWIZ, helpUrl: 'https://xormon.com/IBM-SVC-Storwize-XIV-DS8000-monitoring.php#IBMV9000' },
      FS_9K_7K_5K: { label: 'FlashSystem 9000, 7000, 5000', hwType: HwTypeKey.SWIZ, helpUrl: 'https://xormon.com/IBM-SVC-Storwize-XIV-DS8000-monitoring.php#IBMV9000' },
      SPECTRUM_ACCELERATE: { label: 'Spectrum Accelerate (XIV)', hwType: HwTypeKey.XIV, helpUrl: 'https://xormon.com/IBM-SVC-Storwize-XIV-DS8000-monitoring.php#XIV' },
      SPECTRUM_SCALE: { label: 'Spectrum Scale', hwType: HwTypeKey.GPFS, helpUrl: 'https://xormon.com/IBM-SVC-Storwize-XIV-DS8000-monitoring.php#SPECTRUMSCALE' },
      SPECTRUM_VIRTUALIZE: { label: 'Spectrum Virtualize (SVC)', hwType: HwTypeKey.SWIZ, helpUrl: 'https://xormon.com/IBM-SVC-Storwize-XIV-DS8000-monitoring.php#SVC' },
      STORAGE_ACCELERATE: { label: 'Storage Accelerate', hwType: HwTypeKey.XIV, helpUrl: 'https://xormon.com/IBM-SVC-Storwize-XIV-DS8000-monitoring.php#XIV' },
      STORAGE_DEFENDER: { label: 'Storage Defender Data Protect', hwType: HwTypeKey.COHESITY, helpUrl: 'https://xormon.com/storage/monitoring/IBM/IBM-SVC-Storwize-XIV-DS8000-monitoring.php#StorageDefender' },
      STORAGE_SCALE: { label: 'Storage Scale', hwType: HwTypeKey.GPFS, helpUrl: 'https://xormon.com/IBM-SVC-Storwize-XIV-DS8000-monitoring.php#SPECTRUMSCALE' },
      STORAGE_VIRTUALIZE: { label: 'Storage Virtualize', hwType: HwTypeKey.SWIZ, helpUrl: 'https://xormon.com/IBM-SVC-Storwize-XIV-DS8000-monitoring.php#SVC' },
      STORWIZE_FAMILY: { label: 'Storwize family', hwType: HwTypeKey.SWIZ },
    }
  },
  INFINIDAT: {
    label: 'Infinidat',
    helpUrl: 'https://xormon.com/INFINIDAT-Infinibox-monitoring.php',
    devices: {
      INFINI_BOX: { label: 'InfiniBox', hwType: HwTypeKey.INFINIBOX },
      INFINI_GUARD: { label: 'InfiniGuard', hwType: HwTypeKey.INFINIGUARD, helpUrl: "https://xormon.com/INFINIDAT-Infinibox-monitoring.php#InfiniGuard" }
    }
  },
  INSPUR: {
    label: 'Inspur',
    helpUrl: 'https://xormon.com/Inspur-monitoring.php',
    devices: {
      AS_55_53_26_22: { label: 'AS5500/5300/2600/2200', hwType: HwTypeKey.SWIZ }
    }
  },
  IXSYSTEMS: {
    label: 'iXsystems',
    helpUrl: 'https://xormon.com/storage/monitoring/iXsystems/FreeNAS-TrueNAS-monitoring.php',
    devices: {
      FREE_NAS: { label: 'FreeNAS', hwType: HwTypeKey.TRUENAS },
      TRUE_NAS: { label: 'TrueNAS Core', hwType: HwTypeKey.TRUENAS },
      TRUE_NAS_SCALE: { label: 'TrueNAS SCALE', hwType: HwTypeKey.TRUENAS_SCALE }
    }
  },
  LENOVO: {
    label: "Lenovo",
    helpUrl: 'https://xormon.com/Lenovo-Storwize-S3200-S2200-monitoring.php',
    devices: {
      CEPH: { label: 'Ceph Storage Solutions', hwType: HwTypeKey.CEPH, helpUrl: 'https://xormon.com/storage/monitoring/Lenovo/Lenovo-storage-monitoring.php#CEPH' },
      STORAGE_S_SERIES: { label: 'Storage S Series (S2200/S3200)', hwType: HwTypeKey.DOTHILL, helpUrl: 'https://xormon.com/Lenovo-storage-monitoring.php#S2200-WBI' },
      STORAGE_V_SERIES: { label: 'Storage V Series (V5030/V3700)', hwType: HwTypeKey.SWIZ },
      TS_DE_SERIES: { label: 'ThinkSystem DE series', hwType: HwTypeKey.ESERIES, helpUrl: 'https://xormon.com/Lenovo-storage-monitoring.php#DEseries' },
      TS_DS_SERIES: { label: 'ThinkSystem DS Series', hwType: HwTypeKey.DOTHILL, helpUrl: 'https://xormon.com/Lenovo-storage-monitoring.php#DS-WBI' },
      TS_DM_SERIES: { label: 'ThinkSystem DM / DG Series', hwType: HwTypeKey.NETAPP, helpUrl: 'https://xormon.com/Lenovo-storage-monitoring.php#DM-RESTAPI' }
    }
  },
  MACRO_SAN: {
    label: 'MacroSAN',
    helpUrl: 'https://xormon.com/MacroSAN-monitoring.php',
    devices: {
      MACRO_SAN: { label: 'MacroSAN', hwType: HwTypeKey.MACROSAN }
    }
  },
  NETAPP: {
    label: 'NetApp',
    helpUrl: 'https://xormon.com/NetApp-monitoring.php',
    devices: {
      AFF_ASERIES: { label: 'AFF A-series', hwType: HwTypeKey.NETAPP, helpUrl: 'https://xormon.com/NetApp-monitoring.php#NETAPPC-RESTAPI' },
      EF_SERIES: { label: 'E/EF series', hwType: HwTypeKey.ESERIES, helpUrl: 'https://xormon.com/NetApp-monitoring.php#Eseries' },
      FAS_CDOT: { label: 'FAS CDOT', hwType: HwTypeKey.NETAPP, helpUrl: 'https://xormon.com/NetApp-monitoring.php#NETAPPC-RESTAPI' },
      ASA_ASERIES: { label: 'ASA A-series', hwType: HwTypeKey.NETAPP },
      // FAS_7MODE: { label: 'FAS 7-mode', hwType: HwTypeKey.NETAPP },
      ONTAP_SELECT: { label: 'ONTAP Select', hwType: HwTypeKey.NETAPP, helpUrl: 'https://xormon.com/NetApp-monitoring.php#ONTAPSelect' },
      SOLID_FIRE: { label: 'SolidFire', hwType: HwTypeKey.SOLIDFIRE, helpUrl: 'https://xormon.com/NetApp-monitoring.php#SolidFire' },
      STORAGE_GRID: { label: 'StorageGrid', hwType: HwTypeKey.STORAGEGRID, helpUrl: 'https://xormon.com/NetApp-monitoring.php#StorageGRID' },
      AFF_CSERIES: { label: 'AFF C-Series', hwType: HwTypeKey.NETAPP, helpUrl: 'https://xormon.com/NetApp-monitoring.php#NETAPP7' }
    }
  },
  PROMISE_TECHNO: {
    label: 'Promise Technology',
    helpUrl: 'https://xormon.com/Promise-monitoring.php',
    devices: {
      VTRAK: { label: 'VTrak', hwType: HwTypeKey.VTRAK }
    }
  },
  PURE_STORAGE: {
    label: 'Pure Storage',
    helpUrl: 'https://xormon.com/PureStorage-monitoring.php',
    devices: {
      FLASH_ARRAY: { label: 'FlashArray', hwType: HwTypeKey.PURE },
      FLASH_BLADE: { label: 'FlashBlade', hwType: HwTypeKey.PUREBLADE, helpUrl: 'https://xormon.com/PureStorage-monitoring.php#FlashBlade' }
    }
  },
  ORACLE: {
    label: 'Oracle',
    helpUrl: 'https://xormon.com/Oracle-ZFS-monitoring.php',
    devices: {
      ZFS: { label: 'ZFS', hwType: HwTypeKey.ORACLEZFS }
    }
  },
  QNAP_SYSTEMS: {
    label: 'QNAP Systems',
    helpUrl: 'https://xormon.com/QNAP-monitoring.php',
    devices: {
      QNAP: { label: 'QNAP', hwType: HwTypeKey.QNAP }
    }
  },
  QUANTUM: {
    label: 'Quantum',
    helpUrl: 'https://xormon.com/Quantum-StorNext-monitoring.php',
    devices: {
      STOR_NEXT: { label: 'StorNext', hwType: HwTypeKey.DOTHILL }
    }
  },
  QUMULO: {
    label: 'Qumulo',
    helpUrl: 'https://xormon.com/storage/monitoring/Qumulo/Qumulo-monitoring.php',
    devices: {
      QUMULO: { label: 'Qumulo', hwType: HwTypeKey.QUMULO }
    }
  },
  REDHAT: {
    label: 'Red Hat',
    helpUrl: 'https://xormon.com/RedHat/RedHat-monitoring.php',
    devices: {
      CEPH: { label: 'Ceph Storage', hwType: HwTypeKey.CEPH, helpUrl: 'https://xormon.com/storage/monitoring/RedHat/RedHat-Ceph.php' },
    }
  },
  RUBRIK: {
    label: 'Rubrik',
    helpUrl: 'https://xormon.com/Rubrik-monitoring.php',
    devices: {
      RUBRIK_CDM: { label: 'Cloud Data Management (CDM)', hwType: HwTypeKey.RUBRIK }
    }
  },
  SCALITY: {
    label: 'Scality',
    helpUrl: 'https://xormon.com/storage/monitoring/Scality/Scality-monitoring.php',
    devices: {
      SCALITYRING: { label: 'RING', hwType: HwTypeKey.SCALITYRING }
    }
  },
  SEAGATE: {
    label: 'Seagate',
    helpUrl: 'https://xormon.com/Seagate-monitoring.php',
    devices: {
      EXOS_X: { label: 'Exos X', hwType: HwTypeKey.DOTHILL }
    }
  },
  SYNOLOGY: {
    label: 'Synology Inc.',
    helpUrl: 'https://xormon.com/Synology-monitoring.php',
    devices: {
      SYNOLOGY: { label: 'Synology', hwType: HwTypeKey.SYNOLOGY }
    }
  },


} as const; // TODO: satisfies Vendors;

export const vendorsServerSP: Vendors = {
  DELL: {
    label: '',
    helpUrl: 'https://xormon.com/Server-service-processor-monitoring-installation.php#DelliDRAC',
    devices: {
      IDRAC: { label: 'Dell iDRAC', hwType: HwTypeKey.DIDRAC },
      OPENMANAGE: { label: 'Dell OpenManage', hwType: HwTypeKey.DELLOME, helpUrl: 'https://xormon.com/Server-service-processor-monitoring-installation.php#DellOpenManage' }
    }
  },
  HPE: {
    label: '',
    helpUrl: 'https://xormon.com/Server-service-processor-monitoring-installation.php#HPiLO',
    devices: {
      ILO: { label: 'HPE iLO', hwType: HwTypeKey.HPEILO },
      ONEVIEW: { label: 'HPE OneView', hwType: HwTypeKey.HPEONEVIEW, helpUrl: 'https://xormon.com/Server-service-processor-monitoring-installation.php#HPEOneView' }
    }
  },
  LENOVO: {
    label: '',
    helpUrl: 'https://xormon.com/Server-service-processor-monitoring-installation.php#Xclarity',
    devices: {
      XCLARITY: { label: 'Lenovo XClarity', hwType: HwTypeKey.LXCLARITY }
    }
  },
  SUPERMICRO: {
    label: 'Supermicro',
    helpUrl: 'https://xormon.com/Server-service-processor-monitoring-installation.php#Supermicro',
    devices: {
      SUPERMICRO: { label: 'Supermicro', hwType: HwTypeKey.SUPERMICRO }
    }
  },
  CISCO: {
    label: 'Cisco',
    helpUrl: 'https://xormon.com/Server-service-processor-monitoring-installation.php#CiscoUCS',
    devices: {
      CUCSMANAGER: { label: 'Cisco UCS Manager', hwType: HwTypeKey.CUCSMANAGER }
    }
  }

} as const;
