/**
 * VeeamBR Menu Module
 * Main export file for VeeamBR menu system
 */

// Import all classes
import { VeeamBRMenuFactory } from './VeeamBRMenuFactory';
import { VeeamBRPage } from './base/VeeamBRPage';
import { VeeamBRFolder } from './base/VeeamBRFolder';
import { VeeamBRRootFolder } from './folders/VeeamBRRootFolder';
import { VeeamBRDeviceFolder } from './folders/VeeamBRDeviceFolder';
import { VeeamBRJobsFolder } from './folders/VeeamBRJobsFolder';
import { VeeamBRRepositoriesFolder } from './folders/VeeamBRRepositoriesFolder';
import { VeeamBRDeviceSummaryPage } from './pages/device/VeeamBRDeviceSummaryPage';
import { VeeamBRDeviceConfigurationPage } from './pages/device/VeeamBRDeviceConfigurationPage';
import { VeeamBRDeviceHealthStatusPage } from './pages/device/VeeamBRDeviceHealthStatusPage';
import { VeeamBRHealthStatusPage } from './pages/health/VeeamBRHealthStatusPage';
import { VeeamBRItemPage } from './pages/item/VeeamBRItemPage';
import { VeeamBRRepository } from './repositories/VeeamBRRepository';
import { allSubsystems } from './config/subsystems';
import { searchExcludedSubsystems } from './config/menu.config';

// Technology definition for registration
export const veeambrTechnology = {
  key: 'veeambr',
  label: 'Veeam B&R 13',
  order: 6,
  cmdbConf: {
    excludedSubsystems: [...searchExcludedSubsystems],
  },
  subsystems: allSubsystems
};

export const Veeambr = {
  // Factory (required by MenuHandler)
  VeeamBRMenuFactory,

  // Folders
  RootFolder: VeeamBRRootFolder,
  DeviceFolder: VeeamBRDeviceFolder,
  JobsFolder: VeeamBRJobsFolder,
  RepositoriesFolder: VeeamBRRepositoriesFolder,
  // Pages
  DeviceSummaryPage: VeeamBRDeviceSummaryPage,
  DeviceConfigurationPage: VeeamBRDeviceConfigurationPage,
  DeviceHealthStatusPage: VeeamBRDeviceHealthStatusPage,
  HealthStatusPage: VeeamBRHealthStatusPage,
  ItemPage: VeeamBRItemPage,

  // Base classes
  Page: VeeamBRPage,
  Folder: VeeamBRFolder,

  // Repositories
  Repository: VeeamBRRepository
};

// Also export everything individually for direct imports
export { VeeamBRMenuFactory };
export { VeeamBRPage, VeeamBRFolder };
export { VeeamBRRootFolder, VeeamBRDeviceFolder, VeeamBRJobsFolder, VeeamBRRepositoriesFolder };
export { VeeamBRDeviceSummaryPage, VeeamBRDeviceConfigurationPage, VeeamBRDeviceHealthStatusPage, VeeamBRHealthStatusPage, VeeamBRItemPage };
export { VeeamBRRepository };
export { allSubsystems };
export * from './config';