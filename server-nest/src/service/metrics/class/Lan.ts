import { IMetrics, IStorageSubsystem, ITabsDefinitions, ITechnology, ITopologyDefinition } from "../Classes";
import { MetricGranularity } from "@const/metricGranularity.constants";
import { MenuLink } from "@dto/menuResponse.dto";
import { lanMetrics } from './lan/common/metrics';
import { lanTabs } from './lan/common/tabs';
import { defaultTopologies } from './lan/common/shared';
import { lancisco } from './lan/lancisco';
import { netflow } from './lan/netflow';
import { lanothers } from './lan/lanothers';
import { firewallcisco } from './lan/firewallcisco';
import { paloalto } from './lan/paloalto';
import { fortigate } from './lan/fortigate';
import { f5loadbalancer } from './lan/f5loadbalancer';
import { fortiswitch } from './lan/fortiswitch';
import { juniper } from './lan/juniper';

export class Lan {

  static label: string = "LAN";

  static order: number = 4;

  static defaultGranularity = MetricGranularity.FIVE_MINUTES;

  static metrics: IMetrics = lanMetrics;

  static tabs: ITabsDefinitions = lanTabs;

  static topology: ITopologyDefinition = {
    isRootLevel: true,
    menuItem: new MenuLink('LAN', 'lan/topology', 'topology'),
    topologies: {
      ...defaultTopologies
    },
  };

  static technology: ITechnology<IStorageSubsystem> = {
    lancisco,
    netflow,
    lanothers,
    firewallcisco,
    paloalto,
    fortigate,
    f5loadbalancer,
    fortiswitch,
    juniper,
  };
}

