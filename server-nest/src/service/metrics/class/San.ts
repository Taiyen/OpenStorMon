import { IMetrics, IStorageSubsystem, ITabsDefinitions, ITechnology, ITopology, ITopologyDefinition } from "../Classes";
import { MetricGranularity } from "@const/metricGranularity.constants";
import { MenuLink } from "@dto/menuResponse.dto";
import { sanMetrics } from './san/common/metrics';
import { sanTabs } from './san/common/tabs';
import { sanbrcd } from './san/sanbrcd';
import { sanbrcdrestapi } from './san/sanbrcdrestapi';
import { sancisco } from './san/sancisco';
import { sannav } from './san/sannav';

const defaultPortTopologies: ITopology = {
  'san-overview': {
    label: 'SAN All',
    subsystems: ['device']
  },
  'switch-storage': {
    label: 'SAN Switch - Storage',
    subsystems: ['device', 'sanport']
  },
  'server-switch-topology': {
    label: 'SAN Switch - Server',
    subsystems: ['device', 'sanport']
  },
  // 'vmware-esxi-topology': {
  //   label: 'ESXi - Switch',
  //   subsystems: ['device', 'sanport']
  // },
};

export class San {

  static label: string = "SAN";

  static order: number = 3;

  static defaultGranularity = MetricGranularity.FIVE_MINUTES;

  static metrics: IMetrics = sanMetrics;

  static tabs: ITabsDefinitions = sanTabs;

  static topology: ITopologyDefinition = {
    isRootLevel: true,
    menuItem: new MenuLink('SAN', 'san/santopology', 'santopology'),
    topologies: {
      ...defaultPortTopologies
    },
  };

  static technology: ITechnology<IStorageSubsystem> = {
    sanbrcd,
    sanbrcdrestapi,
    sancisco,
    sannav,
  };
}

