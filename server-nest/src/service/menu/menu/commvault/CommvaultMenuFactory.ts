import { CommvaultFolder } from './base/CommvaultFolder';
import { CommvaultPage } from './base/CommvaultPage';
import { CommvaultVirtualFolder } from './base/CommvaultVirtualFolder';
import { CommvaultVirtualPage } from './base/CommvaultVirtualPage';
import { CommvaultAggregatePage } from './base/CommvaultAggregatePage';
import { CommvaultItemPage } from './base/CommvaultItemPage';
import { storageCategories, simpleItemCategories, deviceConfig, healthConfig, jobsCategories, mediaAgentsConfig } from './config/menu.config.v2';
import { Request } from 'express';
import { Newable, MenuItem } from '@xormon/common/menuResponse.dto';
import { CommvaultDevicesummaryPage } from './pages/device/CommvaultDevicesummaryPage';
import { CommvaultHealthstatusPage } from './pages/health/CommvaultHealthstatusPage';
import { CommvaultDeviceFolder } from './folders/CommvaultDeviceFolder';
import { CommvaultStorageFolder } from './folders/CommvaultStorageFolder';
import { CommvaultStorageCategoryFolder } from './folders/CommvaultStorageCategoryFolder';
import { CommvaultStorageItemsFolder } from './folders/CommvaultStorageItemsFolder';
import { CommvaultConfigurationPage } from './base/CommvaultConfigurationPage';
import { CommvaultClientsFolder } from './folders/CommvaultClientsFolder';
import { CommvaultClientsItemsFolder } from './folders/CommvaultClientsItemsFolder';
import { CommvaultMediaAgentsFolder } from './folders/CommvaultMediaAgentsFolder';
import { CommvaultJobsFolder } from './folders/CommvaultJobsFolder';
import { CommvaultJobTypeCategoryFolder } from './folders/CommvaultJobTypeCategoryFolder';
import { CommvaultJobTypeItemsFolder } from './folders/CommvaultJobTypeItemsFolder';

/**
 * Factory for creating Commvault folders and pages dynamically
 * Used by MenuHandler.ts
 */
export class CommvaultMenuFactory {
  /**
   * Create folder instance from URL path
   * e.g., 'device' => CommvaultDeviceFolder
   * e.g., 'storage' => CommvaultStorageFolder
   * e.g., 'storage-mediaagents' => CommvaultStorageCategoryFolder('mediaagents')
   * e.g., 'storage-mediaagents-items' => CommvaultStorageItemsFolder('mediaagents')
   */
  /**
   * `_new` factory for parametric folders so menu search can expand them
   * (folderWalkTree only passes itemId/request, not categoryKey).
   */
  static routableFolder(urlPath: string): Newable<CommvaultFolder> {
    return class extends CommvaultFolder {
      protected async getLinks(): Promise<MenuItem[]> {
        if (!this.itemId) {
          return [];
        }
        return CommvaultMenuFactory.createFolder(urlPath, this.itemId, this.request, this.group_id).getChildren();
      }
    };
  }

  static createFolder(
    urlPath: string,
    itemId: string,
    request?: Request,
    groupId?: string
  ): CommvaultFolder {
    const pathParts = urlPath.split('-');

    // Handle explicit folder types
    if (pathParts.length === 1) {
      switch (pathParts[0]) {
        case 'device':
          return new CommvaultDeviceFolder(itemId, request, groupId);
        case 'storage':
          return new CommvaultStorageFolder(itemId, request, groupId);
        case 'clients':
          return new CommvaultClientsFolder(itemId, request, groupId);
        case 'mediaagents':
          return new CommvaultMediaAgentsFolder(itemId, request, groupId);
        case 'jobs':
          return new CommvaultJobsFolder(itemId, request, groupId);
      }
    }

    // Handle clients-items folder
    if (pathParts.length === 2 && pathParts[0] === 'clients' && pathParts[1] === 'items') {
      return new CommvaultClientsItemsFolder(itemId, request, groupId);
    }

    // Handle storage category folders (storage-mediaagents, storage-diskstorages)
    if (pathParts[0] === 'storage' && pathParts.length === 2) {
      const categoryKey = pathParts[1]; // e.g., 'mediaagents', 'diskstorages'
      return new CommvaultStorageCategoryFolder(itemId, request, groupId, categoryKey);
    }

    // Handle storage items folders (storage-mediaagents-items, storage-diskstorages-items)
    if (pathParts[0] === 'storage' && pathParts.length === 3 && pathParts[2] === 'items') {
      const categoryKey = pathParts[1]; // e.g., 'mediaagents', 'diskstorages'
      return new CommvaultStorageItemsFolder(itemId, request, groupId, categoryKey);
    }

    // Handle job type category folders (jobs-vmbackup, jobs-sqlbackup)
    if (pathParts[0] === 'jobs' && pathParts.length === 2) {
      const categoryKey = pathParts[1]; // e.g., 'vmbackup', 'sqlbackup'
      return new CommvaultJobTypeCategoryFolder(itemId, request, groupId, categoryKey);
    }

    // Handle job type items folders (jobs-vmbackup-items, jobs-sqlbackup-items)
    if (pathParts[0] === 'jobs' && pathParts.length === 3 && pathParts[2] === 'items') {
      const categoryKey = pathParts[1]; // e.g., 'vmbackup', 'sqlbackup'
      return new CommvaultJobTypeItemsFolder(itemId, request, groupId, categoryKey);
    }

    // Default: Unknown folder type
    throw new Error(`Unknown folder type: ${urlPath}`);
  }

  /**
   * Create page instance from URL path
   *
   * Examples:
   * - 'storage-mediaagents-healthstatus' => CommvaultAggregatePage (shows all MediaAgents)
   * - 'storage-mediaagents-totals' => CommvaultAggregatePage (empty TODO page)
   * - 'mediaagent' (with itemId from query) => CommvaultItemPage (shows tabs for one MediaAgent)
   * - 'storage-mediaagent-overview' => CommvaultVirtualPage (legacy)
   */
  static createPage(
    urlPath: string,
    itemId: string,
    request?: Request,
    groupId?: string
  ): CommvaultPage {
    const pathParts = urlPath.split('-');
    const pageKey = pathParts.pop();

    // Handle configuration pages (storage-mediaagents-configuration)
    // Format: storage-{category}-configuration
    if (pathParts.length === 2 && pathParts[0] === 'storage' && pageKey === 'configuration') {
      const categoryKey = pathParts[1]; // e.g., 'mediaagents'
      const categoryConfig = storageCategories[categoryKey];

      if (categoryConfig) {
        return new CommvaultConfigurationPage(
          categoryConfig.subsystem,
          itemId,
          request,
          groupId,
          categoryKey
        );
      }
    }

    // Handle aggregate pages (storage-mediaagents-healthstatus, storage-mediaagents-capacity)
    if (pathParts.length === 2 && pathParts[0] === 'storage') {
      const categoryKey = pathParts[1]; // e.g., 'mediaagents'
      const categoryConfig = storageCategories[categoryKey];

      if (categoryConfig && (pageKey === 'healthstatus' || pageKey === 'totals' || pageKey === 'capacity')) {
        return new CommvaultAggregatePage(
          categoryKey,
          categoryConfig.subsystem,
          pageKey as 'healthstatus' | 'totals' | 'capacity',
          itemId,
          request,
          groupId
        );
      }
    }

    // Handle jobs totals page (jobs-totals) - aggregated for all job types
    // Uses 'jobs' subsystem which maps to 'job' metric set
    // CommvaultAggregatePage will load all jobs across all job types
    if (pathParts.length === 1 && pathParts[0] === 'jobs' && pageKey === 'totals') {
      return new CommvaultAggregatePage(
        'jobs',
        'jobs',  // Changed from 'device' to 'jobs' - now loads job-level metrics
        'totals',
        itemId,
        request,
        groupId
      );
    }

    // Handle job type aggregate pages (jobs-vmbackup-totals, jobs-sqlbackup-totals)
    if (pathParts.length === 2 && pathParts[0] === 'jobs') {
      const categoryKey = pathParts[1]; // e.g., 'vmbackup', 'sqlbackup'
      const categoryConfig = jobsCategories[categoryKey];

      if (categoryConfig && pageKey === 'totals') {
        return new CommvaultAggregatePage(
          categoryKey,
          categoryConfig.subsystem,
          'totals',
          itemId,
          request,
          groupId
        );
      }
    }

    // Handle media agents configuration page (mediaagents-configuration)
    if (pathParts.length === 1 && pathParts[0] === 'mediaagents' && pageKey === mediaAgentsConfig.pageKey) {
      return new CommvaultAggregatePage(
        'mediaagents',
        mediaAgentsConfig.subsystem,
        mediaAgentsConfig.pageType,
        itemId,
        request,
        groupId
      );
    }

    // Handle device pages (device-summary, device-configuration, device-healthstatus)
    if (pathParts.length === 1 && pathParts[0] === 'device') {
      const devicePageConfig = deviceConfig.pages.find(p => p.key === pageKey);

      if (devicePageConfig) {
        // Check if custom handler is specified
        if (devicePageConfig.handler) {
          return this.createCustomPage(devicePageConfig.handler, itemId, request, groupId);
        }

        // Use VirtualPage for standard views (e.g., configuration)
        if (devicePageConfig.view) {
          return new CommvaultVirtualPage(
            deviceConfig.subsystem,
            devicePageConfig as any,
            pathParts,
            itemId,
            request,
            groupId
          );
        }
      }
    }

    // Handle top-level health status (health-status)
    if (pathParts.length === 1 && pathParts[0] === 'health' && pageKey === 'status') {
      return this.createCustomPage(healthConfig.handler, itemId, request, groupId);
    }

    // Handle item pages (mediaagent, diskstorage, client, job, etc.) - single subsystem name
    // URL format: 'mediaagent' (no dashes), itemId comes from query parameter 'item_id'
    // After split('-') and pop(), pathParts will be empty [] and pageKey will be the subsystem name
    if (pathParts.length === 0 && pageKey && itemId) {
      // Check storage categories first
      const storageCategoryConfig = Object.values(storageCategories).find(
        c => c.subsystem === pageKey
      );

      if (storageCategoryConfig && storageCategoryConfig.itemTabs) {
        // This is a storage item page - create with tabs from config
        return new CommvaultItemPage(
          storageCategoryConfig.subsystem,
          storageCategoryConfig.itemTabs,
          itemId,
          request,
          groupId
        );
      }

      // Check simple item categories (clients)
      const simpleCategoryConfig = Object.values(simpleItemCategories).find(
        c => c.subsystem === pageKey
      );

      if (simpleCategoryConfig && simpleCategoryConfig.itemTabs) {
        // Special handling for 'client' subsystem - needs custom page
        if (pageKey === 'client') {
          const { CommvaultClientItemPage } = require('./pages/client/CommvaultClientItemPage');
          return new CommvaultClientItemPage(itemId, request, groupId);
        }

        // This is a simple item page - create with tabs from config
        return new CommvaultItemPage(
          simpleCategoryConfig.subsystem,
          simpleCategoryConfig.itemTabs,
          itemId,
          request,
          groupId
        );
      }

      // Check job categories (vmbackup, sqlbackup, etc.)
      const jobCategoryConfig = Object.values(jobsCategories).find(
        c => c.subsystem === pageKey
      );

      if (jobCategoryConfig && jobCategoryConfig.itemTabs) {
        // This is a job item page - create with tabs from config
        return new CommvaultItemPage(
          jobCategoryConfig.subsystem,
          jobCategoryConfig.itemTabs,
          itemId,
          request,
          groupId
        );
      }
    }

    // No matching config found
    throw new Error(`No page configuration found for: ${urlPath}`);
  }

  /**
   * Create custom page (for special cases like HealthStatus, Summary)
   */
  private static createCustomPage(
    handlerName: string,
    itemId: string,
    request?: Request,
    groupId?: string
  ): CommvaultPage {
    // Import custom pages
    const { CommvaultDevicehealthstatusPage } = require('./pages/device/CommvaultDevicehealthstatusPage');

    // Map handler names to actual classes
    const customPageMap: Record<string, new (itemId?: string, request?: Request, groupId?: string) => CommvaultPage> = {
      'CommvaultDevicesummaryPage': CommvaultDevicesummaryPage,
      'CommvaultHealthstatusPage': CommvaultHealthstatusPage,
      'CommvaultDevicehealthstatusPage': CommvaultDevicehealthstatusPage
    };

    const CustomClass = customPageMap[handlerName];

    if (!CustomClass) {
      throw new Error(`Custom page class ${handlerName} not found. Available: ${Object.keys(customPageMap).join(', ')}`);
    }

    return new CustomClass(itemId, request, groupId);
  }
}

