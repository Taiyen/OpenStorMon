import { VeeamPage } from './VeeamPage';
import { Box, Tab } from "@xormon/common/pageResponse.dto";
import { Request } from 'express';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { ClassKey } from '@xormon/common/constants/class.constants';
import { TabFactory, MPDefault } from '../../TabFactory';
import { Color } from '@const/color.constants';
import { VeeamBackupRepository } from '../repositories/VeeamBackupRepository';
import { VeeamProtectedDataRepository } from '../repositories/VeeamProtectedDataRepository';
import { METRIC_AGGREGATE } from '@xormon/common/constants/pageResponse.constants';

const HWTYPE = HwTypeKey.VEEAM;

/**
 * Base class for Veeam totals pages (device totals, backup server totals)
 * Implements aggregated graphs for jobs and repositories
 */
export abstract class VeeamTotalsBase extends VeeamPage {
  protected backupRepository: VeeamBackupRepository;
  protected protectedDataRepository: VeeamProtectedDataRepository;

  constructor(itemId?: string, request?: Request, groupId?: string) {
    super(itemId, request, groupId);
    this.backupRepository = new VeeamBackupRepository(this.objectItemsRepository);
    this.protectedDataRepository = new VeeamProtectedDataRepository(this.objectItemsRepository);
  }

  /**
   * Abstract method to get items for graphs
   * Each implementation should return object with IDs for different types of graphs
   */
  protected abstract getGraphItems(): Promise<{
    deviceIds?: string[],
    repositories?: string[],
    jobs?: string[]
  }>;

  /**
   * Creates tabs with repository graphs
   */
  protected async createRepositoryTabs(graphItems: { repositories: string[] }): Promise<Tab<Box>[]> {
    // Create tab factory for repositories
    const tabFactory = new TabFactory(ClassKey.BACKUP, HWTYPE, "backuprepositoryinfo", graphItems.repositories);

    // // Add repository metrics tabs
    // tabFactory.addTab("Total Capacity", [
    //   { metric: "capacity_free", color: Color.palette.green, default: MPDefault.AREA_STACKED },
    //   { metric: "capacity_used", color: Color.palette.red, default: MPDefault.AREA_STACKED }
    // ], undefined, undefined, true);

    tabFactory.addTab("Capacity free",
      { metric: "capacity_free", color: Color.metric.data.capacity.free, default: MPDefault.AREA_STACKED },
      undefined, undefined, true
    );

    tabFactory.addTab("Capacity Used",
      { metric: "capacity_used", color: Color.metric.data.capacity.used, default: MPDefault.AREA_STACKED },
      undefined, undefined, true
    );

    tabFactory.addTab("Capacity Used %",
      { metric: "capacity_used_percent", color: Color.metric.secondary, default: MPDefault.LINE },
      undefined, undefined, true
    );

    return tabFactory.getTabs();
  }

  /**
   * Creates tabs with job graphs
   */
  protected async createJobTabs(graphItems: { jobs: string[] }): Promise<Tab<Box>[]> {
    const tabFactory = new TabFactory(ClassKey.BACKUP, HWTYPE, "jobactivity", graphItems.jobs);

    // Running jobs tab with sum and max
    tabFactory.addTab("Job Activities", [
      {
        metric: "jobs_success",
        color: Color.veeam.job.success,
        default: MPDefault.LINE
      },
      {
        metric: "jobs_warning",
        color: Color.veeam.job.warning,
        default: MPDefault.LINE
      },
      {
        metric: "jobs_fail",
        color: Color.veeam.job.fail,
        default: MPDefault.LINE
      },
      {
        metric: "jobs_active",
        color: Color.veeam.job.active,
        default: MPDefault.LINE
      }
    ], undefined, undefined, false);

    tabFactory.addTab("Transferred Data", [
      {
        metric: "jobs_transferred",
        color: Color.veeam.job.transferred,
        default: MPDefault.AREA_STACKED
      }
    ], undefined, undefined, false);

    return tabFactory.getTabs();
  }

  /**
   * Creates tabs with device metrics graphs
   */
  protected async createDeviceTabs(graphItems: { deviceIds: string[] }): Promise<Tab<Box>[]> {
    // Create tab factory for devices
    const tabFactory = new TabFactory(ClassKey.BACKUP, HWTYPE, "device", graphItems.deviceIds);

    // Capacity tabs
    tabFactory.addTab("Capacity free",
      { metric: "capacity_free", color: Color.metric.data.capacity.free, default: MPDefault.AREA_STACKED },
      undefined, undefined, true
    );

    tabFactory.addTab("Capacity Used",
      { metric: "capacity_used", color: Color.metric.data.capacity.used, default: MPDefault.AREA_STACKED },
      undefined, undefined, true
    );

    tabFactory.addTab("Capacity Used %",
      { metric: "capacity_used_percent", color: Color.metric.secondary, default: MPDefault.LINE },
      undefined, undefined, true
    );

    tabFactory.addTab("Transferred Data",
      { metric: "jobs_transferred", color: Color.veeam.job.transferred, default: MPDefault.AREA_STACKED },
      undefined, undefined, true
    );

    // Job status tabs
    const jobTabFactory = new TabFactory(ClassKey.BACKUP, HWTYPE, "jobactivity", [this.itemId + "_job_activity"]);

    jobTabFactory.addTab("Job Activities", [
      {
        metric: "jobs_success",
        color: Color.veeam.job.success,
        default: MPDefault.LINE
      },
      {
        metric: "jobs_warning",
        color: Color.veeam.job.warning,
        default: MPDefault.LINE
      },
      {
        metric: "jobs_fail",
        color: Color.veeam.job.fail,
        default: MPDefault.LINE
      },
      {
        metric: "jobs_active",
        color: Color.veeam.job.active,
        default: MPDefault.LINE
      }
    ], undefined, undefined, false);

    // Combine capacity tabs and job tabs
    const tabs = [...tabFactory.getTabs(), ...jobTabFactory.getTabs()];
    return tabs;
  }

  /**
   * Renders the page content
   */
  protected async renderContent(): Promise<Tab<Box>[]> {
    // Get items for graphs
    const graphItems = await this.getGraphItems();
    let tabs: Tab<Box>[] = [];

    // Create tabs based on the returned items
    if (graphItems.deviceIds && graphItems.deviceIds.length > 0) {
      // Use device metrics
      tabs = await this.createDeviceTabs(graphItems as { deviceIds: string[] });
    } else if (graphItems.repositories && graphItems.jobs) {
      // Use repository and job metrics (original approach)
      const repoTabs = await this.createRepositoryTabs(graphItems as { repositories: string[] });
      const jobTabs = await this.createJobTabs(graphItems as { jobs: string[] });
      tabs = [...repoTabs, ...jobTabs];
    }

    return tabs;
  }
}