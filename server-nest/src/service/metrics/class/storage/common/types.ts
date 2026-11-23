import { IConfiguration, IDefaultSubsystem, IFullMetric, IMetric, IOverviewDefinition } from '@metrics/Classes';
import { GraphTableSort } from "@dto/pageResponse.dto";

export interface IMetrics {
  [metric: string]: IMetric;
}

export interface ITabsDefinitions {
  totals: {
    [category: string]: {
      [tab: string]: {
        label: string;
        wrappedLabel?: string;
        metrics: IFullMetric[];
      };
    };
  };
  single: {
    [category: string]: {
      [tab: string]: {
        label: string;
        metrics: IFullMetric[];
      };
    };
  };
}

export interface IPagesDefinitions {
  totals: {
    [page: string]: {
      label: string;
      tabs: {
        [tab: string]: {
          label: string;
          metrics: IFullMetric[];
        };
      };
    };
  };
}

// A tab may declare subTabs instead of metrics - it then renders as a nested tab
// row with one graph per subTab, see StorItemPage.getSubTabs(). With
// childSubsystem the graph aggregates over the children of that subsystem
// instead of over the item itself.
export interface IStorageSubTab {
  label: string;
  tabId?: string;
  metrics: IFullMetric[];
  childSubsystem?: string;
}

export interface IStorageSubsystem extends IDefaultSubsystem {
  totals: {
    [page: string]: {
      label: string;
      single?: boolean;
      tabs: {
        [tab: string]: {
          label: string;
          metrics?: IFullMetric[];
          skipNull?: boolean;
          sort?: GraphTableSort;
          subTabs?: IStorageSubTab[];
        };
      };
    };
  };
  single: {
    [tab: string]: {
      skipNull?: boolean;
      label: string;
      metrics?: IFullMetric[];
      childSubsystem?: string;
      customTableSubsystem?: string;
      customTableParentSubsystem?: string;
      sort?: GraphTableSort;
      subTabs?: IStorageSubTab[];
    };
  };
  configuration?: IConfiguration;
  overview?: IOverviewDefinition;
  // Capacity metrics for predictions and capacity table generation
  prediction?: {
    capacity?: {
      free: string;
      used: string;
      total: string;
      tabName?: string; // optional tab name with item capacity for URL generation
    };
  };
}
