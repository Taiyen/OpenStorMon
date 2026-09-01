/**
 * Commvault Menu Module
 * Main export file for Commvault menu system
 */

// Import all classes
import { CommvaultMenuFactory } from './CommvaultMenuFactory';
import { CommvaultPage } from './base/CommvaultPage';
import { CommvaultFolder } from './base/CommvaultFolder';
import { CommvaultVirtualPage } from './base/CommvaultVirtualPage';
import { CommvaultVirtualFolder } from './base/CommvaultVirtualFolder';
import { CommvaultRootFolder } from './folders/CommvaultRootFolder';
import { CommvaultDeviceFolder } from './folders/CommvaultDeviceFolder';
import { CommvaultStorageFolder } from './folders/CommvaultStorageFolder';
import { CommvaultStorageCategoryFolder } from './folders/CommvaultStorageCategoryFolder';
import { CommvaultStorageItemsFolder } from './folders/CommvaultStorageItemsFolder';
import { CommvaultConfigurationPage } from './base/CommvaultConfigurationPage';
import { CommvaultAggregatePage } from './base/CommvaultAggregatePage';
import { CommvaultItemPage } from './base/CommvaultItemPage';
import { CommvaultClientsFolder } from './folders/CommvaultClientsFolder';
import { CommvaultMediaAgentsFolder } from './folders/CommvaultMediaAgentsFolder';
import { CommvaultClientItemPage } from './pages/client/CommvaultClientItemPage';
import { CommvaultJobsFolder } from './folders/CommvaultJobsFolder';
import { CommvaultDevicesummaryPage } from './pages/device/CommvaultDevicesummaryPage';
import { CommvaultDevicehealthstatusPage } from './pages/device/CommvaultDevicehealthstatusPage';
import { CommvaultHealthstatusPage } from './pages/health/CommvaultHealthstatusPage';
import { CommvaultRepository } from './repositories/CommvaultRepository';
import { CommvaultDataLoaderFactory } from './loaders/CommvaultDataLoaderFactory';
import { BaseDataLoader } from './loaders/BaseDataLoader';
import { CommvaultConfigurationHelper } from './helpers/CommvaultConfigurationHelper';
import { CommvaultTransformHelper } from './helpers/CommvaultTransformHelper';
import { ModalGeneratorHelper } from './helpers/ModalGeneratorHelper';
import { commvaultTechnology } from './config';

// Create namespace export for MenuHandler compatibility
export const Commvault = {
  // Factory (required by MenuHandler)
  CommvaultMenuFactory,

  // Folders
  RootFolder: CommvaultRootFolder,
  DeviceFolder: CommvaultDeviceFolder,
  StorageFolder: CommvaultStorageFolder,
  StorageCategoryFolder: CommvaultStorageCategoryFolder,
  StorageItemsFolder: CommvaultStorageItemsFolder,
  ClientsFolder: CommvaultClientsFolder,
  MediaAgentsFolder: CommvaultMediaAgentsFolder,
  JobsFolder: CommvaultJobsFolder,

  // Pages
  DevicesummaryPage: CommvaultDevicesummaryPage,
  DevicehealthstatusPage: CommvaultDevicehealthstatusPage,
  HealthstatusPage: CommvaultHealthstatusPage,

  // Base classes
  Page: CommvaultPage,
  Folder: CommvaultFolder,
  VirtualPage: CommvaultVirtualPage,
  VirtualFolder: CommvaultVirtualFolder,
  ConfigurationPage: CommvaultConfigurationPage,
  AggregatePage: CommvaultAggregatePage,
  ItemPage: CommvaultItemPage,

  // Repositories and loaders
  Repository: CommvaultRepository,
  DataLoaderFactory: CommvaultDataLoaderFactory,
  BaseDataLoader: BaseDataLoader,

  // Helpers
  ConfigurationHelper: CommvaultConfigurationHelper,
  TransformHelper: CommvaultTransformHelper,
  ModalGeneratorHelper: ModalGeneratorHelper
};

// Also export everything individually for direct imports
export { CommvaultMenuFactory };
export { CommvaultPage, CommvaultFolder, CommvaultVirtualPage, CommvaultVirtualFolder, CommvaultConfigurationPage, CommvaultAggregatePage, CommvaultItemPage, CommvaultClientItemPage };
export { CommvaultRootFolder, CommvaultDeviceFolder, CommvaultStorageFolder, CommvaultStorageCategoryFolder, CommvaultStorageItemsFolder, CommvaultClientsFolder, CommvaultMediaAgentsFolder, CommvaultJobsFolder };
export { CommvaultDevicesummaryPage, CommvaultDevicehealthstatusPage, CommvaultHealthstatusPage };
export { CommvaultRepository, CommvaultDataLoaderFactory, BaseDataLoader };
export { CommvaultConfigurationHelper, CommvaultTransformHelper };
export { commvaultTechnology };

