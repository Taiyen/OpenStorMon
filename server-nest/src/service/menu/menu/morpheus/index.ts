import { MorpheusMenuFactory } from './MorpheusMenuFactory';
import { MorpheusPage } from './base/MorpheusPage';
import { MorpheusFolder } from './base/MorpheusFolder';
import { MorpheusRootFolder } from './folders/MorpheusRootFolder';
import { MorpheusDeviceFolder } from './folders/MorpheusDeviceFolder';
import { MorpheusSubsystemFolder } from './folders/MorpheusSubsystemFolder';
import { MorpheusClusterFolder } from './folders/MorpheusClusterFolder';
import { MorpheusHostFolder } from './folders/MorpheusHostFolder';
import { MorpheusCloudFolder } from './folders/MorpheusCloudFolder';
import { MorpheusInstanceFolder } from './folders/MorpheusInstanceFolder';
import { MorpheusDatastoreItemsFolder } from './folders/MorpheusDatastoreItemsFolder';
import { MorpheusAppliancePage } from './pages/device/MorpheusAppliancePage';
import { MorpheusDeviceConfigurationPage } from './pages/device/MorpheusDeviceConfigurationPage';
import { MorpheusDeviceHealthStatusPage } from './pages/device/MorpheusDeviceHealthStatusPage';
import { MorpheusHealthStatusPage } from './pages/health/MorpheusHealthStatusPage';
import { MorpheusClusterSummaryPage } from './pages/item/MorpheusClusterSummaryPage';
import { MorpheusHostDetailPage } from './pages/item/MorpheusHostDetailPage';
import { MorpheusGraphPage } from './pages/graph/MorpheusGraphPage';
import { MorpheusItemPage } from './pages/item/MorpheusItemPage';
import { MorpheusDatastorePage } from './pages/item/MorpheusDatastorePage';
import { MorpheusConfigurationPage } from './pages/configuration/MorpheusConfigurationPage';
import { MorpheusHeatmapPage } from './pages/device/MorpheusHeatmapPage';
import { MorpheusTopPage } from './pages/device/MorpheusTopPage';
import { MorpheusClustersTotalsPage } from './pages/totals/MorpheusClustersTotalsPage';
import { MorpheusClusterTotalsPage } from './pages/totals/MorpheusClusterTotalsPage';
import { MorpheusRepository } from './repositories/MorpheusRepository';
import { morpheusTechnologyDefinition } from './config/technology';

export const morpheusTechnology = {
  key: 'morpheus',
  ...morpheusTechnologyDefinition,
};

export const Morpheus = {
  MenuFactory: MorpheusMenuFactory,
  RootFolder: MorpheusRootFolder,
  DeviceFolder: MorpheusDeviceFolder,
  SubsystemFolder: MorpheusSubsystemFolder,
  ClusterFolder: MorpheusClusterFolder,
  HostFolder: MorpheusHostFolder,
  CloudFolder: MorpheusCloudFolder,
  InstanceFolder: MorpheusInstanceFolder,
  DatastoreItemsFolder: MorpheusDatastoreItemsFolder,
  AppliancePage: MorpheusAppliancePage,
  DeviceConfigurationPage: MorpheusDeviceConfigurationPage,
  DevicehealthPage: MorpheusDeviceHealthStatusPage,
  HealthstatusPage: MorpheusHealthStatusPage,
  ClustersummaryPage: MorpheusClusterSummaryPage,
  HostdetailPage: MorpheusHostDetailPage,
  HeatmapPage: MorpheusHeatmapPage,
  TopPage: MorpheusTopPage,
  ClusterstotalsPage: MorpheusClustersTotalsPage,
  ClustertotalsPage: MorpheusClusterTotalsPage,
  GraphPage: MorpheusGraphPage,
  ItemPage: MorpheusItemPage,
  DatastorePage: MorpheusDatastorePage,
  ConfigurationPage: MorpheusConfigurationPage,
  Page: MorpheusPage,
  Folder: MorpheusFolder,
  Repository: MorpheusRepository,
};

export { MorpheusMenuFactory };
export { MorpheusPage, MorpheusFolder };
export {
  MorpheusRootFolder,
  MorpheusDeviceFolder,
  MorpheusSubsystemFolder,
  MorpheusClusterFolder,
  MorpheusHostFolder,
  MorpheusCloudFolder,
  MorpheusInstanceFolder,
  MorpheusDatastoreItemsFolder,
};
export {
  MorpheusAppliancePage,
  MorpheusDeviceConfigurationPage,
  MorpheusDeviceHealthStatusPage,
  MorpheusHealthStatusPage,
  MorpheusClusterSummaryPage,
  MorpheusHostDetailPage,
  MorpheusHeatmapPage,
  MorpheusTopPage,
  MorpheusClustersTotalsPage,
  MorpheusClusterTotalsPage,
  MorpheusGraphPage,
  MorpheusItemPage,
  MorpheusDatastorePage,
  MorpheusConfigurationPage,
};
export { MorpheusRepository };
export * from './config/index';
