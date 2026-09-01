import { VeeamPage } from './VeeamPage';
import { Request } from 'express';
import { Tab, Box, TextBox } from "@xormon/common/pageResponse.dto";
import { UNIT } from '@xormon/common/constants/subsystemMetricsResponse.constants';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { ItemRelation } from '@xormon/entity/itemRelation.entity';
import { VeeamProtectedDataRepository } from '../repositories/VeeamProtectedDataRepository';
import { VeeamJobRepository } from '../repositories/VeeamJobRepository';
import { URL } from '../../URL';
import { Table } from '@xormon/service/menu/menu/Table';
import { getDataSource } from '@xormon/config/dataSource';
import { BOX_TYPE, TEXT_STYLE_CLASS } from "@xormon/common/constants/pageResponse.constants";
import { StatusHelper, JobStatusEnum } from '../helpers/StatusHelper';
import { FormatHelper } from '../helpers/FormatHelper';
import { TypeMappings } from '../constants/types';
import { ServerApiVersion } from 'typeorm';

const HWTYPE = HwTypeKey.VEEAM;

/**
 * Abstract base class for Veeam job pages
 * Contains common functionality for job-related pages
 */
export abstract class VeeamJobBasePage extends VeeamPage {
  public objectItem: ObjectItem;
  public itemRelation: ItemRelation;
  protected protectedDataRepository: VeeamProtectedDataRepository;
  protected jobRepository: VeeamJobRepository;

  constructor(
    itemId?: string,
    request?: Request,
    group_id?: string
  ) {
    super(itemId, request, group_id);

    // Initialize repositories after super() to ensure objectItemsRepository is available
    if (!this.objectItemsRepository) {
      console.error('objectItemsRepository is not initialized! Attempting to initialize...');
      this.objectItemsRepository = getDataSource().getRepository(ObjectItem);

      if (!this.objectItemsRepository) {
        console.error('Failed to initialize objectItemsRepository!');
        throw new Error('Failed to initialize objectItemsRepository');
      }
    }

    // console.log(`Initializing repositories for itemId: ${itemId}`);

    try {
      this.protectedDataRepository = new VeeamProtectedDataRepository(this.objectItemsRepository);
      this.jobRepository = new VeeamJobRepository(this.objectItemsRepository);
      // console.log('Successfully initialized Veeam repositories');
    } catch (error) {
      console.error('Failed to initialize Veeam repositories:', error);
      throw error;
    }

    // Initialize itemRelationsRepository if not already initialized in parent class
    if (!this.itemRelationsRepository) {
      // console.log('Initializing itemRelationsRepository');
      this.itemRelationsRepository = getDataSource().getRepository(ItemRelation);
    }
  }

  /**
   * Get the subsystem name for the page
   */
  protected abstract getSubsystem(): string;

  /**
   * Create a basic job table with common columns
   * @returns Table instance with basic job columns
   */
  protected createBasicJobTable(): Table {
    const table = new Table();
    table
      .addHeader({ value: 'Job Name', property: 'jobName', trim: true })
      .addHeader({ value: 'Start Time', property: 'startTime', number: true, unit: UNIT.timestamp, trim: true })
      .addHeader({ value: 'End Time', property: 'endTime', number: true, unit: UNIT.timestamp, trim: true })
      .addHeader({ value: 'Status', property: 'status', trim: true });
    return table;
  }

  /**
   * Create a table for average duration information
   * @returns Table instance with average duration columns
   */
  protected createAvgDurationTable(): Table {
    const table = new Table();
    table
      .addHeader({ value: 'Job Name', property: 'jobName', trim: true })
      .addHeader({ value: 'Status', property: 'status', trim: true })
      .addHeader({ value: 'Last Run', property: 'lastRun', number: true, unit: UNIT.timestamp, trim: true })
      .addHeader({ value: 'Avg Duration', property: 'avgDuration', trim: true })
      .addHeader({ value: 'Last Duration', property: 'lastDuration', trim: true });
    return table;
  }

  /**
   * Create a table for protected virtual machines
   * @returns Table instance with VM columns
   */
  protected createVMTable(): Table {
    const table = new Table();
    table
      .addHeader({ value: 'VM Name', property: 'vmName', trim: true, sort: 'asc' })
      .addHeader({ value: 'Platform', property: 'platform', trim: true })
      .addHeader({ value: 'Parent Host', property: 'parentHost', trim: true })
      .addHeader({ value: 'Used Size [GB]', property: 'usedSize', number: true, unit: UNIT.gibibytes, trim: true })
      .addHeader({ value: 'Provisioned Size [GB]', property: 'provisionedSize', number: true, unit: UNIT.gibibytes, trim: true })
      .addHeader({ value: 'Last Protected', property: 'lastProtected', number: true, unit: UNIT.timestamp, trim: true })
      .addHeader({ value: 'IP Addresses', property: 'ipAddresses', trim: true });
    return table;
  }

  /**
   * Create a table for backup information
   * @returns Table instance with backup columns
   */
  protected createBackupTable(): Table {
    const table = new Table();
    table
      .addHeader({ value: 'VM Name', property: 'vmId', trim: true })
      .addHeader({ value: 'Type', property: 'type', trim: true })
      .addHeader({ value: 'Total Size [GB]', property: 'totalSize', number: true, unit: UNIT.gibibytes, trim: true, sort: 'desc' })
      .addHeader({ value: 'Latest Size [GB]', property: 'latestSize', number: true, unit: UNIT.gibibytes, trim: true })
      .addHeader({ value: 'Restore Points', property: 'restorePoints', number: true, trim: true })
      .addHeader({ value: 'Last Protected', property: 'lastProtected', number: true, unit: UNIT.timestamp, trim: true })
      .addHeader({ value: 'Repository', property: 'repository', trim: true });
    return table;
  }

  /**
   * Generate URL for repository based on its subsystem
   * @param repository Repository object with subsystem and item_id
   * @returns URL string or empty string if repository data is incomplete
   */
  protected generateRepositoryUrl(repository: any): string {
    // Return empty string if repository is missing or doesn't have required fields
    if (!repository || !repository.subsystem || !repository.item_id) {
      return '';
    }
    return URL.generate(HWTYPE, repository.subsystem, repository.item_id);
  }

  /**
   * Create a tab with job timeline table
   * @param items Array of job items
   * @returns Tab with job timeline table
   */
  protected async createJobTimelineTableTab(items: ObjectItem[], serverId?: string, title?: string): Promise<Tab<Box>> {
    const content: Box[] = [];
    const subTabs: Tab<Box>[] = [];
    let hasData = false;

    const itemIds = items.map(item => item.item_id);
    const jobData = await this.protectedDataRepository.getJobData(serverId ? serverId : this.itemId);
    const protectedData = await this.protectedDataRepository.getProtectedData(serverId ? serverId : this.itemId);

    if (jobData?.items) {
      const filteredJobs = jobData.items.filter(job => itemIds.includes(job.item_id));
      if (filteredJobs.length > 0) {
        hasData = true;
        // Jobs Timeline subtab
        const jobsTable = this.createBasicJobTable();
        for (const job of filteredJobs) {
          const startTime = job.lastRun ? new Date(job.lastRun).getTime() : null;
          let endTime: number | null = null;

          if (job.lastRunDurationSec && StatusHelper.getStatusEnum(job.status) !== JobStatusEnum.Running && startTime) {
            endTime = startTime + (job.lastRunDurationSec * 1000);
          }

          jobsTable.addRow([
            { order: 0, value: job.name, url: URL.generate(HWTYPE, job.subsystem, job.item_id) },
            { order: 1, value: startTime ? startTime / 1000 : null },
            { order: 2, value: endTime ? endTime / 1000 : null },
            { order: 3, value: job.status }
          ]);
        }
        // Sort table by Start Time (column index 1) in ascending order
        jobsTable.sortByIndex(1, false, false);

        subTabs.push({
          title: 'Backup Jobs Summary',
          content: [
            {
              type: BOX_TYPE.TextBox,
              text: "Backup Jobs Summary",
              styleClass: TEXT_STYLE_CLASS.h3
            } as TextBox,
            jobsTable.generateBox()
          ]
        });
      }

      if (protectedData) {
        try {
          // Map for looking up VM names by ID
          const vmIdToNameMap = new Map<string, string>();

          // Virtual Machines subtab
          if (protectedData.virtualMachines && protectedData.virtualMachines.length > 0) {
            const vmTable = this.createVMTable();
            let hasVMs = false;

            for (const job of filteredJobs) {
              const jobVMs = protectedData.virtualMachines.filter(vm => vm.jobUid === job.item_id);

              for (const vm of jobVMs) {
                // Store vmId -> name mapping for later use in the backup table
                const vmAny = vm as any;
                if (vmAny.id && typeof vmAny.id === 'string') {
                  vmIdToNameMap.set(vmAny.id, vm.name);
                }

                hasVMs = true;
                vmTable.addRow([
                  { order: 0, value: vm.name },
                  { order: 1, value: TypeMappings.platform[vm.platform] || vm.platform },
                  { order: 2, value: vm.parentHostName },
                  { order: 3, value: FormatHelper.bytesToGB(vm.usedSourceSizeBytes) },
                  { order: 4, value: FormatHelper.bytesToGB(vm.provisionedSourceSizeBytes) },
                  { order: 5, value: FormatHelper.dateToTimestamp(vm.lastProtectedDate) },
                  { order: 6, value: vm.ipAddresses?.join(', ') || 'N/A' }
                ]);
              }
            }

            if (hasVMs) {
              // Sort table by Vm name (column index 0) in ascending order
              vmTable.sortByIndex(0, false, true);

              subTabs.push({
                title: 'Virtual Machines',
                content: [
                  {
                    type: BOX_TYPE.TextBox,
                    text: "Protected Virtual Machines",
                    styleClass: TEXT_STYLE_CLASS.h3
                  } as TextBox,
                  vmTable.generateBox()
                ]
              });
            }
          }

          // Backups subtab
          if (protectedData.backups && protectedData.backups.length > 0) {
            const backupsTable = this.createBackupTable();
            let hasBackups = false;

            for (const job of filteredJobs) {
              const jobBackups = protectedData.backups.filter(backup => backup.jobUid === job.item_id);

              for (const backup of jobBackups) {
                hasBackups = true;

                // Use the map to get VM name from ID or display "N/A" if not available
                const vmName = vmIdToNameMap.get(backup.vmId) || "N/A";

                backupsTable.addRow([
                  { order: 0, value: vmName },
                  { order: 1, value: backup.type },
                  { order: 2, value: FormatHelper.bytesToGB(backup.totalRestorePointSizeBytes) },
                  { order: 3, value: FormatHelper.bytesToGB(backup.latestRestorePointSizeBytes) },
                  { order: 4, value: backup.restorePoints },
                  { order: 5, value: FormatHelper.dateToTimestamp(backup.lastProtectedDate) },
                  {
                    order: 6,
                    value: backup.repository?.name || 'N/A',
                    url: this.generateRepositoryUrl(backup.repository)
                  }
                ]);
              }
            }

            if (hasBackups) {
              // Sort table by Total Size (column index 2) in descending order
              backupsTable.sortByIndex(2, true, false);

              subTabs.push({
                title: 'VM Backups',
                content: [
                  {
                    type: BOX_TYPE.TextBox,
                    text: "VM Backups",
                    styleClass: TEXT_STYLE_CLASS.h3
                  } as TextBox,
                  backupsTable.generateBox()
                ]
              });
            }
          }

          // Computers subtab
          if (protectedData.computers && protectedData.computers.length > 0) {
            const computersTable = new Table();
            computersTable
              .addHeader({ value: 'Job Name', property: 'jobName' })
              .addHeader({ value: 'Computer Name', property: 'name' })
              .addHeader({ value: 'Job Type', property: 'jobType' })
              .addHeader({ value: 'Used Size [GB]', property: 'usedSourceSizeBytes', number: true, unit: UNIT.gibibytes })
              .addHeader({ value: 'Provisioned Size [GB]', property: 'provisionedSourceSizeBytes', number: true, unit: UNIT.gibibytes })
              .addHeader({ value: 'Last Protected', property: 'lastProtectedDate', number: true, unit: UNIT.timestamp })
              .addHeader({ value: 'Restore Points', property: 'restorePoints', number: true })
              .addHeader({ value: 'Repository', property: 'repository' });

            let hasComputers = false;
            for (const job of filteredJobs) {
              const jobComputers = protectedData.computers.filter(comp => comp.jobUid === job.item_id);

              for (const computer of jobComputers) {
                hasComputers = true;
                computersTable.addRow([
                  { order: 0, value: job.name, url: URL.generate(HWTYPE, job.subsystem, job.item_id) },
                  { order: 1, value: computer.name },
                  { order: 2, value: computer.jobType },
                  { order: 3, value: FormatHelper.bytesToGB(computer.usedSourceSizeBytes) },
                  { order: 4, value: FormatHelper.bytesToGB(computer.provisionedSourceSizeBytes) },
                  { order: 5, value: FormatHelper.dateToTimestamp(computer.lastProtectedDate) },
                  { order: 6, value: computer.restorePoints },
                  {
                    order: 7,
                    value: computer.repository?.name || 'N/A',
                    url: this.generateRepositoryUrl(computer.repository)
                  }
                ]);
              }
            }

            if (hasComputers) {
              subTabs.push({
                title: 'Computers',
                content: [
                  {
                    type: BOX_TYPE.TextBox,
                    text: "Protected Computers Backups",
                    styleClass: TEXT_STYLE_CLASS.h3
                  } as TextBox,
                  computersTable.generateBox()
                ]
              });
            }
          }

          // File Shares subtab
          if (protectedData.fileShares && protectedData.fileShares.length > 0) {
            const fileSharesTable = new Table();
            fileSharesTable
              .addHeader({ value: 'Job Name', property: 'jobName' })
              .addHeader({ value: 'Job Type', property: 'jobType' })
              .addHeader({ value: 'Last Protected', property: 'lastProtectedDate', number: true, unit: UNIT.timestamp })
              .addHeader({ value: 'Latest Size [GB]', property: 'archiveSize', number: true, unit: UNIT.gibibytes })
              .addHeader({ value: 'Total Size [GB]', property: 'backupSize', number: true, unit: UNIT.gibibytes, sort: 'desc' })
              .addHeader({ value: 'Restore Points', property: 'restorePoints', number: true })
              .addHeader({ value: 'Repository', property: 'repository' });

            let hasShares = false;
            for (const job of filteredJobs) {
              const jobShares = protectedData.fileShares.filter(share => share.jobUid === job.item_id);

              for (const share of jobShares) {
                hasShares = true;
                fileSharesTable.addRow([
                  { order: 0, value: job.name, url: URL.generate(HWTYPE, job.subsystem, job.item_id) },
                  { order: 1, value: share.jobType },
                  { order: 2, value: FormatHelper.dateToTimestamp(share.lastProtectedDate) },
                  { order: 3, value: FormatHelper.bytesToGB(share.archiveSize) },
                  { order: 4, value: FormatHelper.bytesToGB(share.backupSize) },
                  { order: 5, value: share.restorePoints },
                  {
                    order: 6,
                    value: share.repository?.name || 'N/A',
                    url: this.generateRepositoryUrl(share.repository)
                  }
                ]);
              }
            }

            if (hasShares) {
              // Sort table by Total Size (column index 4) in descending order
              fileSharesTable.sortByIndex(4, true, false);

              subTabs.push({
                title: 'File Shares',
                content: [
                  {
                    type: BOX_TYPE.TextBox,
                    text: "Protected File Shares Backups",
                    styleClass: TEXT_STYLE_CLASS.h3
                  } as TextBox,
                  fileSharesTable.generateBox()
                ]
              });
            }
          }

          // Object Storages subtab
          if (protectedData.objectStorages && protectedData.objectStorages.length > 0) {
            const objectStoragesTable = new Table();
            objectStoragesTable
              .addHeader({ value: 'Job Name', property: 'jobName' })
              .addHeader({ value: 'Last Backup', property: 'lastBackupTime', number: true, unit: UNIT.timestamp })
              .addHeader({ value: 'Last Backup Size [GB]', property: 'lastBackupSize', number: true, unit: UNIT.gibibytes })
              .addHeader({ value: 'Total Size [GB]', property: 'totalBackupSize', number: true, unit: UNIT.gibibytes, sort: 'desc' });

            let hasStorages = false;
            for (const job of filteredJobs) {
              const jobStorages = protectedData.objectStorages.filter(storage => storage.jobUid === job.item_id);

              for (const storage of jobStorages) {
                hasStorages = true;
                objectStoragesTable.addRow([
                  { order: 0, value: job.name, url: URL.generate(HWTYPE, job.subsystem, job.item_id) },
                  { order: 1, value: FormatHelper.dateToTimestamp(storage.lastBackupTime) || 'N/A' },
                  { order: 2, value: FormatHelper.bytesToGB(storage.lastBackupSize) },
                  { order: 3, value: FormatHelper.bytesToGB(storage.totalBackupSize) }
                ]);
              }
            }

            if (hasStorages) {
              // Sort table by Total Size (column index 3) in descending order
              objectStoragesTable.sortByIndex(3, true, false);

              subTabs.push({
                title: 'Object Storage',
                content: [
                  {
                    type: BOX_TYPE.TextBox,
                    text: "Protected Object Storages Backups",
                    styleClass: TEXT_STYLE_CLASS.h3
                  } as TextBox,
                  objectStoragesTable.generateBox()
                ]
              });
            }
          }

          // Databases subtab
          if (protectedData.databases && protectedData.databases.length > 0) {
            const databasesTable = new Table();
            databasesTable
              .addHeader({ value: 'Job Name', property: 'jobName' })
              .addHeader({ value: 'Database Name', property: 'name' })
              .addHeader({ value: 'Application Name', property: 'applicationName' })
              .addHeader({ value: 'Application Platform', property: 'applicationPlatform' })
              .addHeader({ value: 'Last Database Protection', property: 'lastDatabaseProtectionDate', number: true, unit: UNIT.timestamp })
              .addHeader({ value: 'Last Log Protection', property: 'lastLogProtectionDate', number: true, unit: UNIT.timestamp })
              .addHeader({ value: 'Session Tasks', property: 'sessionTasks', number: true })
              .addHeader({ value: 'Success/Failed/Warning', property: 'taskStatus' });

            let hasDatabases = false;
            for (const job of filteredJobs) {
              const jobDatabases = protectedData.databases.filter(db => db.jobUid === job.item_id);

              for (const database of jobDatabases) {
                hasDatabases = true;
                databasesTable.addRow([
                  { order: 0, value: job.name, url: URL.generate(HWTYPE, job.subsystem, job.item_id) },
                  { order: 1, value: database.name },
                  { order: 2, value: database.applicationName },
                  { order: 3, value: database.applicationPlatform },
                  { order: 4, value: FormatHelper.dateToTimestamp(database.lastDatabaseProtectionDate) },
                  { order: 5, value: FormatHelper.dateToTimestamp(database.lastLogProtectionDate) },
                  { order: 6, value: database.sessionTasks },
                  { order: 7, value: `${database.successSessionTasks || 0}/${database.failedSessionTasks || 0}/${database.warningSessiontasks || 0}` }
                ]);
              }
            }

            if (hasDatabases) {
              subTabs.push({
                title: 'Databases',
                content: [
                  {
                    type: BOX_TYPE.TextBox,
                    text: "Protected Databases Backups",
                    styleClass: TEXT_STYLE_CLASS.h3
                  } as TextBox,
                  databasesTable.generateBox()
                ]
              });
            }
          }

        } catch (error) {
          console.error('Error processing protected data:', error);
        }
      }
    }

    // If there is only one subtab, move its content to the main tab
    if (subTabs.length === 1) {
      return {
        title: title ? title : 'Jobs Timeline',
        content: subTabs[0].content
      };
    }

    // If there are no subtabs (no data), return empty tab
    if (!hasData) {
      return {
        title: title ? title : 'Jobs Timeline',
        content: [{
          type: BOX_TYPE.TextBox,
          text: "No data available",
          styleClass: TEXT_STYLE_CLASS.h3
        } as TextBox]
      };
    }

    // Return tab with subtabs
    return {
      title: title ? title : 'Jobs Timeline',
      content: content,
      subTabs: subTabs
    };
  }

  /**
   * Create a tab with average duration table
   * @param items Array of job items
   * @returns Tab with average duration table
   */
  protected async createAvgDurationTableTab(items: ObjectItem[], serverId?: string, title?: string): Promise<Tab<Box>> {
    const table = this.createAvgDurationTable();
    const itemIds = items.map(item => item.item_id);
    const jobData = await this.protectedDataRepository.getJobData(serverId ? serverId : this.itemId);

    if (jobData?.items) {
      const filteredJobs = jobData.items.filter(job => itemIds.includes(job.item_id));
      filteredJobs.forEach(job => {
        if (job) {
          const lastDuration = job.lastRun && job.lastRunDurationSec && StatusHelper.getStatusEnum(job.status) !== JobStatusEnum.Running
            ? FormatHelper.formatDuration(job.lastRunDurationSec)
            : null;

          table.addRow([
            { order: 0, value: job.name, url: URL.generate(HWTYPE, job.subsystem, job.item_id) },
            { order: 1, value: job.status },
            { order: 2, value: FormatHelper.dateToTimestamp(job.lastRun) },
            { order: 3, value: FormatHelper.formatDuration(job.avgDurationSec) },
            { order: 4, value: lastDuration }
          ]);
        }
      });
    }

    return {
      title: title ? title : 'Avg Durations',
      content: [table.generateBox()]
    };
  }
}