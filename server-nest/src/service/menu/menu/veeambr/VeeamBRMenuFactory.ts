import { Request } from 'express';
import { Newable, MenuItem } from '@xormon/common/menuResponse.dto';
import { VeeamBRFolder } from './base/VeeamBRFolder';
import { VeeamBRPage } from './base/VeeamBRPage';
import { VeeamBRRootFolder } from './folders/VeeamBRRootFolder';
import { VeeamBRDeviceFolder } from './folders/VeeamBRDeviceFolder';
import { VeeamBRJobsFolder } from './folders/VeeamBRJobsFolder';
import { VeeamBRRepositoriesFolder, VeeamBRRepositoryCategoryFolder } from './folders/VeeamBRRepositoriesFolder';
import { VeeamBRJobTypeFolder } from './folders/VeeamBRJobTypeFolder';
import { VeeamBRJobItemsFolder } from './folders/VeeamBRJobItemsFolder';
import { VeeamBRRepositoryItemsFolder } from './folders/VeeamBRRepositoryItemsFolder';
import { VeeamBRDeviceSummaryPage } from './pages/device/VeeamBRDeviceSummaryPage';
import { VeeamBRDeviceConfigurationPage } from './pages/device/VeeamBRDeviceConfigurationPage';
import { VeeamBRDeviceHealthStatusPage } from './pages/device/VeeamBRDeviceHealthStatusPage';
import { VeeamBRHealthStatusPage } from './pages/health/VeeamBRHealthStatusPage';
import { VeeamBRItemPage } from './pages/item/VeeamBRItemPage';
import { VeeamBRGraphPage } from './pages/graph/VeeamBRGraphPage';

// Import config - single source of truth
import {
  deviceConfig,
  jobCategories,
  repositoryCategories,
  getAllSubsystemNames
} from './config/menu.config';

/**
 * Map of custom page handler names to their classes.
 * Used by createPage() when deviceConfig.pages has type: 'custom'
 */
const CUSTOM_PAGE_MAP: Record<string, new (itemId?: string, request?: Request, groupId?: string) => VeeamBRPage> = {
  'VeeamBRDeviceSummaryPage': VeeamBRDeviceSummaryPage,
  'VeeamBRDeviceConfigurationPage': VeeamBRDeviceConfigurationPage,
  'VeeamBRDeviceHealthStatusPage': VeeamBRDeviceHealthStatusPage,
  'VeeamBRHealthStatusPage': VeeamBRHealthStatusPage
};

/**
 * Factory for creating VeeamBR folders and pages dynamically.
 * Routing is driven by menu.config.ts - no hardcoded type lists.
 * Used by MenuHandler.ts
 */
export class VeeamBRMenuFactory {
  /**
   * Create folder instance from URL path
   */
  /**
   * `_new` factory for parametric folders so menu search can expand them
   * (folderWalkTree only passes itemId/request, not categoryKey/jobType).
   */
  static routableFolder(urlPath: string): Newable<VeeamBRFolder> {
    return class extends VeeamBRFolder {
      protected async getLinks(): Promise<MenuItem[]> {
        if (!this.itemId) {
          return [];
        }
        return VeeamBRMenuFactory.createFolder(urlPath, this.itemId, this.request, this.group_id).getChildren();
      }
    };
  }

  static createFolder(
    urlPath: string,
    itemId: string,
    request?: Request,
    groupId?: string
  ): VeeamBRFolder {
    const pathParts = urlPath.split('-');

    // Single-segment folder paths (device, jobs, repositories, proxies, etc.)
    if (pathParts.length === 1) {
      switch (pathParts[0]) {
        case 'device':
          return new VeeamBRDeviceFolder(itemId, request, groupId);
        case 'jobs':
          return new VeeamBRJobsFolder(itemId, request, groupId);
        case 'repositories':
          return new VeeamBRRepositoriesFolder(itemId, request, groupId);
      }
    }

    // Repository category folders (repositories-backup, repositories-objectstorage, repositories-scaleout)
    if (pathParts.length === 2 && pathParts[0] === 'repositories') {
      const categoryKey = pathParts[1];
      if (repositoryCategories[categoryKey]) {
        return new VeeamBRRepositoryCategoryFolder(itemId, request, groupId, categoryKey);
      }
      // Legacy 'items' path
      if (categoryKey === 'items') {
        return new VeeamBRRepositoryItemsFolder(itemId, request, groupId);
      }
    }

    // Repository items folders (repositories-backup-items, repositories-objectstorage-items)
    if (pathParts.length === 3 && pathParts[0] === 'repositories' && pathParts[2] === 'items') {
      const categoryKey = pathParts[1];
      if (repositoryCategories[categoryKey]) {
        return new VeeamBRRepositoryItemsFolder(itemId, request, groupId, categoryKey);
      }
    }

    // Job items folders (jobs-vmbackup-items, jobs-agentbackup-items)
    if (pathParts.length === 3 && pathParts[0] === 'jobs' && pathParts[2] === 'items') {
      const jobType = pathParts[1];
      if (jobCategories[jobType]) {
        return new VeeamBRJobItemsFolder(itemId, request, groupId, jobType);
      }
    }

    // Job type folders (jobs-vmbackup, jobs-agentbackup, etc.) - driven by config
    if (pathParts.length === 2 && pathParts[0] === 'jobs') {
      const jobType = pathParts[1];
      const jobConfig = jobCategories[jobType];
      if (jobConfig) {
        return new VeeamBRJobTypeFolder(itemId, request, groupId, jobType, jobConfig.label);
      }
    }

    throw new Error(`Unknown folder type: ${urlPath}`);
  }

  /**
   * Create page instance from URL path
   */
  static createPage(
    urlPath: string,
    itemId: string,
    request?: Request,
    groupId?: string
  ): VeeamBRPage {
    const pathParts = urlPath.split('-');
    const pageKey = pathParts.pop();

    // Device pages (device-totals, device-summary, device-configuration, device-healthstatus)
    if (pathParts.length === 1 && pathParts[0] === 'device' && pageKey) {
      const pageConfig = deviceConfig.pages.find(p => p.key === pageKey);
      if (pageConfig) {
        switch (pageConfig.type) {
          case 'graph':
            return new VeeamBRGraphPage('device', itemId, request, groupId);
          case 'custom':
            if (pageConfig.handler) {
              return this.createCustomPage(pageConfig.handler, itemId, request, groupId);
            }
            break;
          case 'item':
            return new VeeamBRItemPage(deviceConfig.subsystem, itemId, request, groupId);
        }
      }
    }

    // Global health status page (health-status)
    if (pathParts.length === 1 && pathParts[0] === 'health' && pageKey === 'status') {
      return this.createCustomPage('VeeamBRHealthStatusPage', itemId, request, groupId);
    }

    // Jobs totals page (jobs-totals)
    if (pathParts.length === 1 && pathParts[0] === 'jobs' && pageKey === 'totals') {
      return new VeeamBRGraphPage('jobs', itemId, request, groupId);
    }

    // Repository aggregate pages (repositories-backup-capacity, repositories-objectstorage-capacity)
    if (pathParts.length === 2 && pathParts[0] === 'repositories' && pageKey) {
      const categoryKey = pathParts[1];
      if (repositoryCategories[categoryKey]) {
        if (pageKey === 'capacity') {
          return new VeeamBRGraphPage('repository', itemId, request, groupId, categoryKey);
        }
      }
    }

    // Simple folder pages (proxies-totals, proxies-healthstatus, infrastructure-configuration, etc.)
    if (pathParts.length === 1 && pageKey) {
      const folderKey = pathParts[0];

      // Map folder keys to their configs and subsystems
      const simpleFolderMap: Record<string, { subsystem: string; }> = {
        'repositories': { subsystem: 'repository' }
      };

      const folderConfig = simpleFolderMap[folderKey];
      if (folderConfig) {
        return new VeeamBRItemPage(folderConfig.subsystem, itemId, request, groupId);
      }
    }

    // Job type totals pages (jobs-vmbackup-totals, jobs-agentbackup-totals)
    if (pathParts.length === 2 && pathParts[0] === 'jobs' && pageKey === 'totals') {
      const jobType = pathParts[1];
      if (jobCategories[jobType]) {
        return new VeeamBRGraphPage(jobType, itemId, request, groupId);
      }
    }

    // Individual item pages (single subsystem name: 'repository', 'proxy', 'vmbackup', etc.)
    if (pathParts.length === 0 && pageKey && itemId) {
      const knownSubsystems = getAllSubsystemNames();
      if (knownSubsystems.includes(pageKey)) {
        return new VeeamBRItemPage(pageKey, itemId, request, groupId);
      }
    }

    throw new Error(`No page configuration found for: ${urlPath}`);
  }

  /**
   * Create custom page instance from handler name
   */
  private static createCustomPage(
    handlerName: string,
    itemId: string,
    request?: Request,
    groupId?: string
  ): VeeamBRPage {
    const CustomClass = CUSTOM_PAGE_MAP[handlerName];

    if (!CustomClass) {
      throw new Error(
        `Custom page class '${handlerName}' not found. Available: ${Object.keys(CUSTOM_PAGE_MAP).join(', ')}`
      );
    }

    return new CustomClass(itemId, request, groupId);
  }
}
