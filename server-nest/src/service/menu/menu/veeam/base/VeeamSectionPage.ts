import { Box, Page, Tab, TextBox, TableBox } from "@xormon/common/pageResponse.dto";
import { BOX_TYPE, TABLE_STYLE_CLASS, TEXT_STYLE_CLASS } from '@xormon/common/constants/pageResponse.constants';
import { VeeamPage } from './VeeamPage';
import { Request } from 'express';
import { getDataSource } from '@xormon/config/dataSource';
import { ItemProperty } from '@xormon/entity/itemProperty.entity';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { SectionDefinition, ServerWithDevice, RenderContext, TypeMappings } from '../constants/types';
import { DataType } from '../constants/enums';
import { UNIT } from '@xormon/common/constants/subsystemMetricsResponse.constants';
import { Table } from '../../Table';
import { URL } from '../../URL';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { VeeamBackupRepository } from '../repositories/VeeamBackupRepository';
import { VeeamProtectedDataRepository } from '../repositories/VeeamProtectedDataRepository';
import { VeeamJobRepository } from '../repositories/VeeamJobRepository';
import { StatusHelper } from '../helpers/StatusHelper';
import { VeeamItemPropertiesRepository } from '../repositories/VeeamItemPropertiesRepository';
import {
  OverallData,
  BackupServerData,
  ProxyData,
  JobData,
  RepositoryData,
  AlarmData,
  TapeServerData,
  VeeamDataResponse
} from '../repositories/VeeamProtectedDataRepository';

const HWTYPE = HwTypeKey.VEEAM;

export abstract class VeeamSectionPage extends VeeamPage {
  // List of section definitions to be rendered
  protected sections: SectionDefinition[] = [];
  protected backupRepository: VeeamBackupRepository;
  protected protectedDataRepository: VeeamProtectedDataRepository;
  protected jobRepository: VeeamJobRepository;
  protected veeamItemPropertiesRepository: VeeamItemPropertiesRepository;
  protected statusHelper: StatusHelper;

  constructor(itemId?: string, request?: Request, groupId?: string) {
    super(itemId, request, groupId);
    this.backupRepository = new VeeamBackupRepository(this.objectItemsRepository);
    this.protectedDataRepository = new VeeamProtectedDataRepository(this.objectItemsRepository);
    this.jobRepository = new VeeamJobRepository(this.objectItemsRepository);
    this.veeamItemPropertiesRepository = new VeeamItemPropertiesRepository(this.objectItemsRepository);
    this.statusHelper = new StatusHelper();
  }

  // Flag determining whether this is a health view or config view
  protected isHealthView: boolean = true;

  /**
   * Type guard to check if a server object has device information
   * @param server Server object to check
   * @returns True if the server has device information
   */
  protected isServerWithDevice(server: ObjectItem | ServerWithDevice): server is ServerWithDevice {
    return 'device' in server && 'device_item_id' in server;
  }

  /**
   * Initialize sections with default implementation
   * Can be overridden by child classes if needed
   */
  protected initSections(): void {
    // Overview section - only for health view
    this.sections.push({
      id: 'overview',
      title: 'Overview',
      healthView: true,
      priority: 10,
      renderFn: async (context) => {
        const table = new Table();

        if (context.includeDevice) {
          table.addHeader({ value: 'Device', property: 'device' });
        }

        if (context.includeServer) {
          table.addHeader({ value: 'Server', property: 'server' });
        }

        table
          .addHeader({ value: 'Status', property: 'status', styleClass: TABLE_STYLE_CLASS.healthStatus })
          .addHeader({ value: 'Last Update', property: 'lastUpdate', number: true, unit: UNIT.timestamp })
          .addHeader({ value: 'Status reason', property: 'data' });

        let hasData = false;

        for (const server of context.servers) {
          const data = await this.protectedDataRepository.getDataFromRepository<OverallData>(DataType.Overall, server.item_id);
          if (data && data.status) {
            hasData = true;
            const rowData = [];
            if (context.includeDevice) {
              rowData.push({
                order: rowData.length,
                value: this.isServerWithDevice(server) ? server.device : 'N/A',
                // url: this.isServerWithDevice(server) ?
                //   URL.generate(HWTYPE, `device-healthstatutes`, server.device_item_id) : undefined
              });
            }

            if (context.includeServer) {
              rowData.push({
                order: rowData.length,
                value: server.label,
                url: URL.generate(HWTYPE, `backupserver-health`, server.item_id)
              });
            }

            const statusValue = this.statusHelper.getStatus(data.status);
            rowData.push(
              { order: rowData.length, value: statusValue, bgStatus: statusValue },
              { order: rowData.length, value: data.lastUpdate ? new Date(data.lastUpdate).getTime() / 1000 : null },
              // If is status ok - dont show status reason
              { order: rowData.length, value: statusValue === 'ok' ? '' : data.data }
            );

            table.addRow(rowData);
          }
        }

        if (!hasData) {
          table.addRow([{ order: 0, value: 'No data' }]);
        }

        return table.generateBox();
      }
    });

    // Backup Server section
    this.sections.push({
      id: 'backupServer',
      title: 'Backup Server',
      healthView: false,
      configView: true,
      priority: 20,
      renderFn: async (context) => {
        if (context.isHealthView) {
          return null;
        }

        const table = new Table();

        if (context.includeDevice) {
          table.addHeader({ value: 'Device', property: 'device' });
        }

        if (context.includeServer) {
          table.addHeader({ value: 'Server', property: 'server' });
        }

        if (context.isHealthView) {
          table
            .addHeader({ value: 'Status', property: 'status', styleClass: TABLE_STYLE_CLASS.healthStatus })
            .addHeader({ value: 'Last Update', property: 'lastUpdate', number: true, unit: UNIT.timestamp })
          //.addHeader({ value: 'State', property: 'state' });
        } else {
          table
            .addHeader({ value: 'Name', property: 'name' })
            .addHeader({ value: 'Version', property: 'version' })
            .addHeader({ value: 'Cloud Connect', property: 'isCloudConnect' })
            .addHeader({ value: 'Diagnostics Enabled', property: 'intelligentDiagnosticsEnabled' })
            .addHeader({ value: 'Remediation Actions', property: 'remediationActionsEnabled' });
        }

        for (const server of context.servers) {
          const data = await this.protectedDataRepository.getDataFromRepository<BackupServerData>(DataType.BackupServer, server.item_id);
          if (data) {
            const rowData = [];
            if (context.includeDevice) {
              rowData.push({
                order: rowData.length,
                value: this.isServerWithDevice(server) ? server.device : 'N/A',
                // url: this.isServerWithDevice(server) ?
                //   URL.generate(HWTYPE, `device-healthstatutes`, server.device_item_id) : undefined
              });
            }

            if (context.includeServer) {
              rowData.push({
                order: rowData.length,
                value: server.label,
                url: URL.generate(HWTYPE, `backupserver-${context.isHealthView ? 'health' : 'config'}`, server.item_id)
              });
            }

            if (context.isHealthView) {
              const statusValue = this.statusHelper.getStatus(data.status);
              rowData.push(
                { order: rowData.length, value: statusValue, bgStatus: statusValue },
                { order: rowData.length, value: data.lastUpdate ? new Date(data.lastUpdate).getTime() / 1000 : null },
                //{ order: rowData.length, value: data.state }
              );
            } else {
              rowData.push(
                { order: rowData.length, value: data.name ?? 'N/A' },
                { order: rowData.length, value: data.version ?? 'N/A' },
                { order: rowData.length, value: data.isCloudConnect !== undefined ? (data.isCloudConnect ? 'Yes' : 'No') : 'N/A' },
                {
                  order: rowData.length, value: data.intelligentDiagnosticsEnabled !== undefined ?
                    (data.intelligentDiagnosticsEnabled ? 'Yes' : 'No') : 'N/A'
                },
                {
                  order: rowData.length, value: data.remediationActionsEnabled !== undefined ?
                    (data.remediationActionsEnabled ? 'Yes' : 'No') : 'N/A'
                }
              );
            }

            table.addRow(rowData);
          }
        }

        return table.generateBox();
      }
    });

    // Backup Proxies section
    this.sections.push({
      id: 'proxies',
      title: 'Backup Proxies',
      healthView: true,
      configView: true,
      priority: 30,
      renderFn: async (context) => {
        const table = new Table();

        if (context.includeDevice) {
          table.addHeader({ value: 'Device', property: 'device' });
        }

        if (context.includeServer) {
          table.addHeader({ value: 'Server', property: 'server' });
        }

        if (context.isHealthView) {
          table
            .addHeader({ value: 'Name', property: 'name' })
            .addHeader({ value: 'State', property: 'state', styleClass: TABLE_STYLE_CLASS.healthStatus });
        } else {
          table
            .addHeader({ value: 'Name', property: 'name' })
            .addHeader({ value: 'Version', property: 'version' })
            .addHeader({ value: 'Upgrade Required', property: 'upgradeRequired' })
            .addHeader({ value: 'Type', property: 'type' })
            //.addHeader({ value: 'Running Tasks', property: 'runningTasks' })
            .addHeader({ value: 'Max Tasks', property: 'maxConcurrentTasks' })
            .addHeader({ value: 'Transport Mode', property: 'transportMode' });
        }

        for (const server of context.servers) {
          const data = await this.protectedDataRepository.getDataFromRepository<VeeamDataResponse<ProxyData>>(DataType.Proxies, server.item_id);
          if (!data?.items || data.items.length === 0) {
            table.addRow([{ order: 0, value: 'No data' }]);
          } else {
            data.items.forEach(proxy => {
              const rowData = [];
              if (context.includeDevice) {
                rowData.push({
                  order: rowData.length,
                  value: this.isServerWithDevice(server) ? server.device : 'N/A',
                  // url: this.isServerWithDevice(server) ?
                  //   URL.generate(HWTYPE, `device-${context.isHealthView ? 'healthstatutes' : 'configuration'}`,
                  //     server.device_item_id) : undefined
                });
              }

              if (context.includeServer) {
                rowData.push({
                  order: rowData.length,
                  value: server.label,
                  url: URL.generate(HWTYPE, `backupserver-${context.isHealthView ? 'health' : 'config'}`, server.item_id)
                });
              }

              if (context.isHealthView) {
                const statusValue = this.statusHelper.getStatus(proxy.state);
                rowData.push(
                  { order: rowData.length, value: proxy.name ?? 'N/A' },
                  { order: rowData.length, value: statusValue, bgStatus: statusValue }
                );
              } else {
                rowData.push(
                  { order: rowData.length, value: proxy.name ?? 'N/A' },
                  { order: rowData.length, value: proxy.version ?? 'N/A' },
                  { order: rowData.length, value: proxy.upgradeRequired !== undefined ? (proxy.upgradeRequired ? 'Yes' : 'No') : 'N/A' },
                  { order: rowData.length, value: proxy.type ?? 'N/A' },
                  //{ order: rowData.length, value: proxy.runningTasks ?? 'N/A' },
                  { order: rowData.length, value: proxy.maxConcurrentTasks ?? 'N/A' },
                  { order: rowData.length, value: proxy.transportMode ?? 'N/A' }
                );
              }

              table.addRow(rowData);
            });
          }
        }

        return table.generateBox();
      }
    });

    // Backup Jobs section
    // this.sections.push({
    //   id: 'jobs',
    //   title: 'Backup Jobs',
    //   healthView: true,
    //   configView: true,
    //   priority: 40,
    //   renderFn: async (context) => {
    //     const table = new Table();

    //     if (context.includeDevice) {
    //       table.addHeader({ value: 'Device', property: 'device' });
    //     }

    //     if (context.includeServer) {
    //       table.addHeader({ value: 'Server', property: 'server' });
    //     }

    //     if (context.isHealthView) {
    //       table
    //         .addHeader({ value: 'Name', property: 'name' })
    //         .addHeader({ value: 'Status', property: 'status' })
    //         .addHeader({ value: 'Last Run', property: 'lastRun', number: true, unit: UNIT.timestamp });
    //     } else {
    //       table
    //         .addHeader({ value: 'Name', property: 'name' })
    //         .addHeader({ value: 'Description', property: 'description' })
    //         .addHeader({ value: 'Platform', property: 'platform' });
    //     }

    //     for (const server of context.servers) {
    //       const data = await this.protectedDataRepository.getDataFromRepository<VeeamDataResponse<JobData>>(DataType.Jobs, server.item_id);
    //       if (!data?.items || data.items.length === 0) {
    //         table.addRow([{ order: 0, value: 'No data' }]);
    //       } else {
    //         data.items.forEach(job => {
    //           const rowData = [];
    //           if (context.includeDevice) {
    //             rowData.push({
    //               order: rowData.length,
    //               value: this.isServerWithDevice(server) ? server.device : 'N/A',
    //               url: this.isServerWithDevice(server) ?
    //                 URL.generate(HWTYPE, `device-healthstatutes`, server.device_item_id) : undefined
    //             });
    //           }

    //           if (context.includeServer) {
    //             rowData.push({
    //               order: rowData.length,
    //               value: server.label,
    //               url: URL.generate(HWTYPE, `backupserver-${context.isHealthView ? 'health' : 'config'}`, server.item_id)
    //             });
    //           }

    //           if (context.isHealthView) {
    //             rowData.push(
    //               {
    //                 order: rowData.length,
    //                 value: job.name ?? job.label,
    //                 url: job.name ? URL.generate(HWTYPE, job.subsystem.toLowerCase(), job.item_id) : undefined
    //               },
    //               { order: rowData.length, value: job.status },
    //               { order: rowData.length, value: job.lastRun ? new Date(job.lastRun).getTime() / 1000 : null }
    //             );
    //           } else {
    //             rowData.push(
    //               {
    //                 order: rowData.length,
    //                 value: job.name ?? job.label,
    //                 url: job.name ? URL.generate(HWTYPE, job.subsystem.toLowerCase(), job.item_id) : undefined
    //               },
    //               { order: rowData.length, value: job.description ?? 'N/A' },
    //               { order: rowData.length, value: job.platform ?? 'N/A' }
    //             );
    //           }

    //           table.addRow(rowData);
    //         });
    //       }
    //     }

    //     return table.generateBox();
    //   }
    // });

    // Repositories section
    this.sections.push({
      id: 'repositories',
      title: 'Repositories',
      healthView: true,
      configView: true,
      priority: 50,
      renderFn: async (context) => {
        const table = new Table();

        if (context.includeDevice) {
          table.addHeader({ value: 'Device', property: 'device' });
        }

        if (context.includeServer) {
          table.addHeader({ value: 'Server', property: 'server' });
        }

        if (context.isHealthView) {
          table
            .addHeader({ value: 'Repository Name', property: 'name' })
            .addHeader({ value: 'Status', property: 'state', styleClass: TABLE_STYLE_CLASS.healthStatus });
        } else {
          table
            .addHeader({ value: 'Name', property: 'name' })
            .addHeader({ value: 'Type', property: 'type' })
            //.addHeader({ value: 'Running Tasks', property: 'runningTasks' })
            .addHeader({ value: 'Max Tasks', property: 'maxConcurrentTasks' })
            .addHeader({ value: 'Upgrade Required', property: 'upgradeRequired' })
            .addHeader({ value: 'Out of Space in Days', property: 'outOfSpaceInDays' })
            .addHeader({ value: 'Path', property: 'path' });
        }

        for (const server of context.servers) {
          const data = await this.protectedDataRepository.getDataFromRepository<VeeamDataResponse<RepositoryData>>(DataType.Repositories, server.item_id);
          if (!data?.items || data.items.length === 0) {
            table.addRow([{ order: 0, value: 'No data' }]);
          } else {
            data.items.forEach(repo => {
              const rowData = [];
              if (context.includeDevice) {
                rowData.push({
                  order: rowData.length,
                  value: this.isServerWithDevice(server) ? server.device : 'N/A',
                  // url: this.isServerWithDevice(server) ?
                  //   URL.generate(HWTYPE, `device-${context.isHealthView ? 'healthstatutes' : 'configuration'}`,
                  //     server.device_item_id) : undefined
                });
              }

              if (context.includeServer) {
                rowData.push({
                  order: rowData.length,
                  value: server.label,
                  url: URL.generate(HWTYPE, `backupserver-${context.isHealthView ? 'health' : 'config'}`, server.item_id)
                });
              }

              if (context.isHealthView) {
                const statusValue = this.statusHelper.getStatus(repo.state);

                rowData.push(
                  {
                    order: rowData.length,
                    value: repo.name ?? 'N/A',
                    url: repo.name ? URL.generate(HWTYPE, repo.subsystem.toLowerCase(), repo.item_id) : undefined
                  },
                  { order: rowData.length, value: statusValue, bgStatus: statusValue },
                );
              } else {
                rowData.push(
                  {
                    order: rowData.length,
                    value: repo.name ?? 'N/A',
                    url: repo.name ? URL.generate(HWTYPE, repo.subsystem.toLowerCase(), repo.item_id) : undefined
                  },
                  { order: rowData.length, value: repo.type ?? 'N/A' },
                  //{ order: rowData.length, value: repo.runningTasks ?? 'N/A' },
                  { order: rowData.length, value: repo.maxConcurrentTasks ?? 'N/A' },
                  { order: rowData.length, value: repo.upgradeRequired !== undefined ? (repo.upgradeRequired ? 'Yes' : 'No') : 'N/A' },
                  { order: rowData.length, value: repo.outOfSpaceInDays ?? 'N/A' },
                  { order: rowData.length, value: repo.path ?? 'N/A' }
                );
              }

              table.addRow(rowData);
            });
          }
        }

        return table.generateBox();
      }
    });

    // Alarms section
    this.sections.push({
      id: 'alarms',
      title: 'Alarms',
      healthView: true,
      priority: 60,
      renderFn: async (context) => {
        const table = new Table();

        if (context.includeDevice) {
          table.addHeader({ value: 'Device', property: 'device' });
        }

        if (context.includeServer) {
          table.addHeader({ value: 'Server', property: 'server' });
        }

        table
          .addHeader({ value: 'Alarm Name', property: 'name' })
          .addHeader({ value: 'Status', property: 'status' })
          .addHeader({ value: 'Triggered Time', property: 'triggeredTime', number: true, unit: UNIT.timestamp })
          .addHeader({ value: 'Object', property: 'objectName' })
          .addHeader({ value: 'Description', property: 'description' });

        for (const server of context.servers) {
          const data = await this.protectedDataRepository.getDataFromRepository<VeeamDataResponse<AlarmData>>(DataType.Alarms, server.item_id);
          if (!data?.items || data.items.length === 0) {
            table.addRow([{ order: 0, value: 'No data' }]);
          } else {
            data.items.forEach(alarm => {
              const rowData = [];
              if (context.includeDevice) {
                rowData.push({
                  order: rowData.length,
                  value: this.isServerWithDevice(server) ? server.device : 'N/A',
                  // url: this.isServerWithDevice(server) ?
                  //   URL.generate(HWTYPE, 'device-healthstatutes',
                  //     server.device_item_id) : undefined
                });
              }

              if (context.includeServer) {
                rowData.push({
                  order: rowData.length,
                  value: server.label,
                  url: URL.generate(HWTYPE, 'backupserver-health', server.item_id)
                });
              }

              rowData.push(
                { order: rowData.length, value: alarm.name ?? 'N/A' },
                { order: rowData.length, value: alarm.status },
                { order: rowData.length, value: alarm.triggeredTime ? new Date(alarm.triggeredTime).getTime() / 1000 : null },
                { order: rowData.length, value: alarm.objectName ?? 'N/A' },
                { order: rowData.length, value: alarm.description ?? 'N/A' }
              );

              table.addRow(rowData);
            });
          }
        }

        return table.generateBox();
      }
    });

    // Tape Servers section
    this.sections.push({
      id: 'tapeServers',
      title: 'Tape Servers',
      configView: true,
      priority: 70,
      renderFn: async (context) => {
        const table = new Table();

        if (context.includeDevice) {
          table.addHeader({ value: 'Device', property: 'device' });
        }

        if (context.includeServer) {
          table.addHeader({ value: 'Server', property: 'server' });
        }

        table
          .addHeader({ value: 'Name', property: 'name' })
          .addHeader({ value: 'Version', property: 'version' })
          .addHeader({ value: 'Upgrade required', property: 'upgradeRequired' });

        for (const server of context.servers) {
          const data = await this.protectedDataRepository.getDataFromRepository<VeeamDataResponse<TapeServerData>>(DataType.TapeServers, server.item_id);
          if (!data?.items || data.items.length === 0) {
            table.addRow([{ order: 0, value: 'No data' }]);
          } else {
            data.items.forEach(tapeServer => {
              const rowData = [];
              if (context.includeDevice) {
                rowData.push({
                  order: rowData.length,
                  value: this.isServerWithDevice(server) ? server.device : 'N/A',
                  // url: this.isServerWithDevice(server) ?
                  //   URL.generate(HWTYPE, 'device-configuration',
                  //     server.device_item_id) : undefined
                });
              }

              if (context.includeServer) {
                rowData.push({
                  order: rowData.length,
                  value: server.label,
                  url: URL.generate(HWTYPE, 'backupserver-config', server.item_id)
                });
              }

              rowData.push(
                { order: rowData.length, value: tapeServer.name ?? tapeServer.label },
                { order: rowData.length, value: tapeServer.version ?? 'N/A' },
                { order: rowData.length, value: tapeServer.upgradeRequired !== undefined ? (tapeServer.upgradeRequired ? 'Yes' : 'No') : 'N/A' }
              );

              table.addRow(rowData);
            });
          }
        }

        return table.generateBox();
      }
    });
  }

  /**
   * Creates page content based on defined sections
   * @param servers List of servers to render
   * @param includeDevice Show Device column
   * @param includeServer Show Server column
   * @returns List of boxes to render on the page
   */
  protected async renderPageContent(
    servers: (ObjectItem | ServerWithDevice)[],
    includeDevice: boolean,
    includeServer: boolean
  ): Promise<Box[]> {
    const context: RenderContext = {
      servers,
      includeDevice,
      includeServer,
      isHealthView: this.isHealthView
    };

    // Sort sections by priority
    const sortedSections = [...this.sections].sort((a, b) =>
      (a.priority || 100) - (b.priority || 100)
    );

    // Render each section
    const allBoxes: Box[] = [];

    for (const section of sortedSections) {
      // Skip sections that are not intended for the current view type
      if ((this.isHealthView && section.configView === true && section.healthView !== true) ||
        (!this.isHealthView && section.healthView === true && section.configView !== true)) {
        continue;
      }

      // Get section content
      const contentBox = await section.renderFn(context);

      // Skip empty tables
      if (context && this.hasTableData(contentBox)) {
        // Add section title
        const titleBox: TextBox = {
          type: BOX_TYPE.TextBox,
          text: section.title,
          styleClass: TEXT_STYLE_CLASS.h3
        };

        allBoxes.push(titleBox);
        allBoxes.push(contentBox);
      }
    }

    return allBoxes;
  }

  /**
   * Checks if a table box has data
   */
  private hasTableData(box: Box): boolean {
    // If it's not a table, no need to continue
    if (box.type !== BOX_TYPE.TableBox) {
      return true; // If it's not a table, we assume it has data
    }

    // For TableBox we need to check if it contains rows with data
    const tableBox = box as TableBox;

    // Check if the table has at least one row of data
    if (!tableBox.rows || tableBox.rows.length === 0) {
      return false;
    }

    // Check if the table is empty (containing only "No data")
    if (tableBox.rows.length === 1) {
      const row = tableBox.rows[0];

      // Check if the row is an array and has only one column
      if (Array.isArray(row) && row.length === 1) {
        const cell = row[0];

        // Check if it contains the value "No data"
        if (cell && typeof cell === 'object' && 'value' in cell &&
          typeof cell.value === 'string' && cell.value === 'No data') {
          return false;
        }
      }
    }

    return true;
  }
}