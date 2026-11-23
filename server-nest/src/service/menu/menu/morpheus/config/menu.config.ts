import { MorpheusAppliancePage } from '../pages/device/MorpheusAppliancePage';
import { MorpheusDeviceConfigurationPage } from '../pages/device/MorpheusDeviceConfigurationPage';
import { MorpheusDeviceHealthStatusPage } from '../pages/device/MorpheusDeviceHealthStatusPage';
import { MorpheusHealthStatusPage } from '../pages/health/MorpheusHealthStatusPage';
import { MorpheusGraphPage } from '../pages/graph/MorpheusGraphPage';
import { MorpheusItemPage } from '../pages/item/MorpheusItemPage';
import { MorpheusRootFolder } from '../folders/MorpheusRootFolder';
import { MorpheusDeviceFolder } from '../folders/MorpheusDeviceFolder';
import { MorpheusSubsystemFolder } from '../folders/MorpheusSubsystemFolder';
import { MorpheusClusterSummaryPage } from '../pages/item/MorpheusClusterSummaryPage';
import { MorpheusHostDetailPage } from '../pages/item/MorpheusHostDetailPage';
import { MorpheusHeatmapPage } from '../pages/device/MorpheusHeatmapPage';
import { MorpheusTopPage } from '../pages/device/MorpheusTopPage';
import { MorpheusVmperformancePage } from '../pages/device/MorpheusVmperformancePage';
import { MorpheusCloudTopPage } from '../pages/device/MorpheusCloudTopPage';
import { MorpheusCloudHostTopPage } from '../pages/device/MorpheusCloudHostTopPage';
import { MorpheusClustersTotalsPage } from '../pages/totals/MorpheusClustersTotalsPage';
import { MorpheusClusterTotalsPage } from '../pages/totals/MorpheusClusterTotalsPage';
import { MorpheusClusterHostsTotalsPage } from '../pages/totals/MorpheusClusterHostsTotalsPage';
import { MorpheusClusterVmsTotalsPage } from '../pages/totals/MorpheusClusterVmsTotalsPage';
import { MorpheusClusterStorageTotalsPage } from '../pages/totals/MorpheusClusterStorageTotalsPage';
import { MorpheusClustersHostsTotalsPage } from '../pages/totals/MorpheusClustersHostsTotalsPage';
import { MorpheusClustersVmsTotalsPage } from '../pages/totals/MorpheusClustersVmsTotalsPage';
import { MorpheusClustersStorageTotalsPage } from '../pages/totals/MorpheusClustersStorageTotalsPage';
import { MorpheusClustersInstancesTotalsPage } from '../pages/totals/MorpheusClustersInstancesTotalsPage';
import { MorpheusDatastorePage } from '../pages/item/MorpheusDatastorePage';
import { MorpheusConfigurationPage } from '../pages/configuration/MorpheusConfigurationPage';

export const morpheusPageTypes: Record<string, new (...args: unknown[]) => unknown> = {
  appliance: MorpheusAppliancePage,
  configuration: MorpheusConfigurationPage,
  'device-configuration': MorpheusDeviceConfigurationPage,
  'device-health': MorpheusDeviceHealthStatusPage,
  'health-status': MorpheusHealthStatusPage,
  'cluster-summary': MorpheusClusterSummaryPage,
  'host-detail': MorpheusHostDetailPage,
  'clusters-totals': MorpheusClustersTotalsPage,
  'clusters-hosts-totals': MorpheusClustersHostsTotalsPage,
  'clusters-vms-totals': MorpheusClustersVmsTotalsPage,
  'clusters-storage-totals': MorpheusClustersStorageTotalsPage,
  'clusters-instances-totals': MorpheusClustersInstancesTotalsPage,
  'cluster-totals': MorpheusClusterTotalsPage,
  'cluster-hosts-totals': MorpheusClusterHostsTotalsPage,
  'cluster-vms-totals': MorpheusClusterVmsTotalsPage,
  'cluster-storage-totals': MorpheusClusterStorageTotalsPage,
  heatmap: MorpheusHeatmapPage,
  top: MorpheusTopPage,
  'vm-performance': MorpheusVmperformancePage,
  'cloud-top': MorpheusCloudTopPage,
  'cloud-host-top': MorpheusCloudHostTopPage,
  graph: MorpheusGraphPage,
  item: MorpheusItemPage,
  datastore: MorpheusDatastorePage,
};

export const morpheusFolderTypes: Record<string, new (...args: unknown[]) => unknown> = {
  root: MorpheusRootFolder,
  device: MorpheusDeviceFolder,
  subsystem: MorpheusSubsystemFolder,
};
