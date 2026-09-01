import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { REPORT_ITEM_FORMAT, REPORT_ITEM_TYPE } from "@xormon/common/constants/reportItem.constants";
import { LiveReport, NewReport, UpdateReport } from "@xormon/common/report.dto";
import { NewReportItem, PlainReportItem, SavePlainReportItem, FullReportItem, UpdateReportItem } from "@xormon/common/reportItem.dto";
import { MailGroup } from "@xormon/entity/mailGroup.entity";
import { Report } from "@xormon/entity/report.entity";
import { ReportFile } from "@xormon/entity/reportFile.entity";
import { ReportItem } from "@xormon/entity/reportItem.entity";
import { rm as deleteFile } from "fs/promises";
import { In, IsNull, Repository } from "typeorm";
import { Reporter } from "./Reporter";
import { ItemGroup } from "@xormon/entity/itemGroup.entity";
import { ItemGroupWrapper } from "../custom_group/ItemGroupWrapper";
import { User } from "../users/User";
import { User as UserEntity } from "@xormon/entity/user.entity";
import { ItemGroupWithLabels } from "@xormon/common/customGroup.dto";
import { GraphBaseTimeRange, MultiGraphBox, Page, PageResponseDTO, SingleTimeRangeGraphBox, SyncGraphBox, Tab } from "@xormon/common/pageResponse.dto";
import { Item } from "../configuration/Item";
import { IMetric } from "@xormon/common/architecture.dto";
import { UNIT } from "@xormon/common/constants/subsystemMetricsResponse.constants";
import { MetricTypeKey } from "../metrics/Definitions";
import { BOX_TYPE, CHART_TYPE } from "@xormon/common/constants/pageResponse.constants";
import { getDataSource } from "@xormon/config/dataSource";
import { ObjectItem } from "@xormon/entity/objectItem.entity";
import { XormonException } from "@xormon/exception/xormon.exception";
import { Subsystem } from "@xormon/entity/subsystem.entity";
import { Color } from "@const/color.constants";
import { Overview } from "../menu/menu/Overview";
import { MetricsWrapper } from "../metrics/MetricsWrapper";


@Injectable()
export class ReporterService {
  constructor(
    @InjectRepository(Report) private reportRepository: Repository<Report>,
    @InjectRepository(ReportFile) private reportFileRepository: Repository<ReportFile>,
    @InjectRepository(ReportItem) private reportItemRepository: Repository<ReportItem>,
    @InjectRepository(MailGroup) private mailGroupRepository: Repository<MailGroup>,
    @InjectRepository(ItemGroup) private itemGroupRepository: Repository<ItemGroup>,
    @InjectRepository(UserEntity) private userRepository: Repository<UserEntity>
  ) { }

  private removeUserId(report: Report) {
    delete report.user_id;

    return report;
  }

  private transformMailGroups(report: Report, users: UserEntity[], userId: number): Report {
    report.mail_groups = report.mail_groups.map(mailGroup => {
      if (mailGroup.user_id !== userId) {
        const user = users.find(u => u.user_id === mailGroup.user_id);
        mailGroup.label = `${mailGroup.label} (${user.username})`;
      }
      return mailGroup;
    });

    report['mail_group_ids'] = report.mail_groups.map(mailGroup => mailGroup.mail_group_id);

    return report;
  }


  async getReportsWithRelations(user_id: number, groupIds: number[]) {
    const users = await this.userRepository.find({
      where: {
        user_id: In(groupIds)
      }
    });
    let reports = await this.reportRepository.find({
      where: [{
        user_id: user_id,
        group_id: IsNull()
      }, {
        group_id: In(groupIds)
      }],
      relations: {
        _group: true,
        mail_groups: true,
        report_items: {
          _item_group: {
            items: {
              _item: true
            },
            tags: {
              _tag: true
            },
            parents: {
              _item: true
            },
            regex_parents: true,
            parent_tags: {
              _tag: true
            }
          }
        },
        report_files: true
      },
      order: {
        report_items: {
          item_index: "ASC"
        },
        report_files: {
          created_at: "DESC"
        }
      },
    });
    reports = reports
      .map(report => this.transformMailGroups(report, users, user_id))
      .map(report => this.removeUserId(report));

    return reports;
  }

  async getReportWithRelations(report_id: string, user_id: number, includeFiles: boolean = true) {
    const users = await this.userRepository.find({});
    try {
      const report = await this.reportRepository.findOne({
        where: {
          report_id: report_id
        },
        relations: {
          _group: true,
          mail_groups: true,
          report_items: {
            _item_group: {
              items: {
                _item: true
              },
              tags: {
                _tag: true
              },
              parents: {
                _item: true
              },
              regex_parents: true,
              parent_tags: {
                _tag: true
              }
            }
          },
          report_files: includeFiles ? includeFiles : undefined
        },
        order: {
          report_items: {
            item_index: "ASC"
          },
          report_files: {
            created_at: includeFiles ? "DESC" : undefined
          }
        },
      });
      if (!report) {

        return null;
      }
      return this.transformMailGroups(report, users, user_id);
    } catch (e) {
      /** @todo Maybe log differently / elsewhere */
      Reporter.winstonLogger.warn(e);

      return null;
    }
  }

  async getReportWithItems(report_id: string) {
    try {
      return await this.reportRepository.findOne({
        where: {
          report_id: report_id
        },
        relations: {
          report_items: true
        },
        order: {
          report_items: {
            item_index: "ASC"
          }
        },
      });
    } catch (e) {
      /** @todo Maybe log differently / elsewhere */
      Reporter.winstonLogger.warn(e);

      return null;
    }
  }

  async getReportWithFiles(report_id: string) {
    try {
      return await this.reportRepository.findOne({
        where: {
          report_id: report_id
        },
        relations: {
          report_files: true
        },
        order: {
          report_files: {
            created_at: "DESC"
          }
        },
      });
    } catch (e) {
      /** @todo Maybe log differently / elsewhere */
      Reporter.winstonLogger.warn(e);

      return null;
    }
  }

  async getReportOnly(report_id: string) {
    try {
      return await this.reportRepository.findOne({
        where: {
          report_id: report_id
        },
      });
    } catch (e) {
      /** @todo Maybe log differently / elsewhere */
      Reporter.winstonLogger.warn(e);

      return null;
    }
  }

  async getReportsOnly(user_id: number, groupIds: number[]) {
    try {
      return await this.reportRepository.find({
        where: [{
          user_id: user_id,
          group_id: IsNull()
        }, {
          group_id: In(groupIds)
        }],
        relations: {
          _group: true,
        }
      });
    } catch (e) {
      /** @todo Maybe log differently / elsewhere */
      Reporter.winstonLogger.warn(e);

      return null;
    }
  }


  private processReportItem(reportItem: (UpdateReportItem | PlainReportItem), report_id: string): (UpdateReportItem | NewReportItem) {
    const processed = reportItem;
    (processed as (UpdateReportItem | NewReportItem)).report_id = report_id;
    if (processed.format === REPORT_ITEM_FORMAT.text) {
      processed.type = REPORT_ITEM_TYPE.text;
    }
    return processed;
  }

  /**
   * @see https://stackoverflow.com/questions/53426715/typeorm-saving-an-entity-with-many-to-many-relationship-ids
   */
  private handleMailGroups(report: NewReport | UpdateReport) {
    const mailGroupIds = report.mail_group_ids;
    delete report.mail_group_ids;
    if (!Array.isArray(mailGroupIds)) {
      return report;
    }
    const mailGroups = mailGroupIds.map(id => ({ mail_group_id: id }));
    report['mail_groups'] = mailGroups;

    return report;
  }


  private processReportItems(reportItems: (UpdateReportItem | PlainReportItem | FullReportItem)[], report_id: string) {
    return reportItems.map(i => {
      if ('parents' in i && i.parents && 'items' in i.parents && i.parents['items'] && !('item_ids' in i.parents)) {
        i.parents.item_ids = i.parents.items.map(item => item.item_id);
      }
      return this.processReportItem(i, report_id);
    });
  }

  private async deleteRemovedReportItems(updateReportItems: UpdateReportItem[], oldReportItems: ReportItem[]) {
    if (!Array.isArray(oldReportItems) || (oldReportItems.length === 0)) {
      return;
    }
    const existingReportItemIds = updateReportItems.map(i => i.report_item_id).filter(i => i);
    const itemsToDelete = oldReportItems.filter(i => !existingReportItemIds.includes(i.report_item_id));
    const deletePromises = itemsToDelete.map(i => this.reportItemRepository.remove(i));

    return Promise.all(deletePromises);
  }

  /**
   * Used for saving new or updated report
   * When oldReport is provided, update of existing report is expected
   * When oldReport is not provided, creating of new report is expected
   */
  async saveReport(report: UpdateReport | NewReport, oldReport: Report = undefined) {
    if (oldReport) {
      (report as UpdateReport).report_id = oldReport.report_id;
      report.user_id = report.user_id ?? oldReport.user_id;
    } else {
      if ('report_id' in report) {
        throw new Error('ReporterService.saveReport: report with report_id but no oldReport provided.');
      }
    }
    this.handleMailGroups(report);
    const reportItemsFromInput = report.report_items;
    delete report.report_items;
    delete report['report_files'];
    delete report['created_at'];
    delete report['updated_at'];
    delete report['report_files'];
    delete report['created_by'];

    const savedReport = await this.reportRepository.save(report);

    if (Array.isArray(reportItemsFromInput)) {
      if (oldReport) {
        // delete old report
        await this.deleteRemovedReportItems(reportItemsFromInput, oldReport.report_items);

        // delete old item groups
        const oldItemGroupIds = oldReport.report_items.map(reportItem => reportItem.item_group_id);
        await this.itemGroupRepository.delete({ item_group_id: In(oldItemGroupIds) });
      }
      const reportItemsSanitized = this.processReportItems(reportItemsFromInput, savedReport.report_id);
      // save item group
      for (let reportItemSanitized of reportItemsSanitized) {
        if (reportItemSanitized.exclude) {
          reportItemSanitized.exclude as unknown as ItemGroupWithLabels; //somehow BE recieves wrong type
          if (reportItemSanitized?.exclude?.tags) {
            reportItemSanitized.exclude.tags = reportItemSanitized.exclude.tags[0] && typeof reportItemSanitized.exclude.tags[0] === "string"
              ? [...reportItemSanitized.exclude.tags]
              : reportItemSanitized.exclude.tags.map(tag => tag['tag_id']);
          } else if (reportItemSanitized.exclude['items']) {
            reportItemSanitized.exclude.item_ids = reportItemSanitized.exclude['items'].map(item => item['item_id']);
          }
        }
        const itemGroupId = !reportItemSanitized.custom_group_id ? await ItemGroupWrapper.saveItemGroup(reportItemSanitized as NewReportItem, undefined) : null;
        reportItemSanitized['item_group_id'] = itemGroupId;
        delete reportItemSanitized['_item_group'];
      }

      const reportItemsSavePromises = reportItemsSanitized.map(i => this.reportItemRepository.save(i));
      const savedReportItems = await Promise.all(reportItemsSavePromises);

      // transform report item to item group with labels
      const transformed = this.transformReportItem(savedReportItems);
      savedReport.report_items = transformed;
    }
    return savedReport;
  }

  /**
   * Transform ReportItem (db entity) to FullReportItem (item group with labels)
   */
  transformReportItem(reportItems: ReportItem[]): (PlainReportItem & ReportItem)[] {
    return reportItems.map(reportItem => {
      return {
        ...reportItem,
        ...ItemGroupWrapper.formatItemGroup<ItemGroupWithLabels>(reportItem._item_group)
      };
    });
  }

  /**
   * @see https://stackoverflow.com/questions/63007454/typeorm-when-updating-a-specific-column-save-without-affecting-updatedatecolumn
   */
  async updateReportLastRunAt(report: Report, lastRunAt: Date) {
    return this.reportRepository.update(report.report_id, {
      last_run_at: lastRunAt,
      updated_at: () => '"updated_at"',
    });
  }

  async removeReport(report: Report) {
    await this.removeFilesFromReport(report);
    if (Array.isArray(report.report_items)) {
      const deletePromises = report.report_items.map(i => this.reportItemRepository.remove(i));
      await Promise.all(deletePromises);

      // delete item groups
      const itemGroupIds = report.report_items.map(reportItem => reportItem.item_group_id);
      await this.itemGroupRepository.delete({ item_group_id: In(itemGroupIds) });
    }
    return this.reportRepository.remove(report);
  }

  async getReportFile(report_file_id: string) {
    try {
      return await this.reportFileRepository.findOne({
        where: { report_file_id: report_file_id },
        relations: { report: true }
      });
    } catch (e) {
      /** @todo Maybe log differently / elsewhere */
      Reporter.winstonLogger.warn(e);

      return null;
    }
  }

  async saveReportFile(reportFile: ReportFile) {
    return this.reportFileRepository.save(reportFile);
  }

  async removeReportFile(reportFile: ReportFile) {
    try {
      const path = Reporter.getReportFilePath(reportFile);
      await deleteFile(path);
    } catch (e) {
      Reporter.winstonLogger.warn(e);
    }
    return this.reportFileRepository.remove(reportFile);
  }

  async removeFilesFromReport(report: Report) {
    if (!Array.isArray(report.report_files)) {
      return;
    }
    const removePromises = report.report_files.map(rf => this.removeReportFile(rf));

    return Promise.all(removePromises);
  }

  /** @todo Delete if not needed */
  async getMailGroups(): Promise<MailGroup[]> {
    return this.mailGroupRepository.find({ order: { label: 'ASC' } });
  }

  async getUserId(request) {
    let userId = 'session' in request && 'userId' in request.session ? request.session['userId'] : undefined;
    if (!userId) {
      const user = await User.getUserByRequest(request);
      userId = user.user_id;
    }
    return userId;
  }

  async getUser(request): Promise<UserEntity> {
    return await User.getUserByRequest(request, true);
  }

  async generateLiveReportPage(data: LiveReport): Promise<Page> {
    let tabs: Tab[] = [];
    if (data.parent_id) {
      const parent = await getDataSource().getRepository(ObjectItem).findOneBy({
        item_id: data.parent_id
      });

      if (!parent) {
        throw new XormonException("Source not found", 404);
      }

      data.hw_type = parent.hw_type;
    }

    const subsystemDefinitions = await getDataSource().getRepository(Subsystem).findBy({
      hw_type: data.hw_type,
    });

    for (const subsystem of data.subsystems) {

      const multiGraphBox: MultiGraphBox<GraphBaseTimeRange> = {
        type: BOX_TYPE.MultiGraphBox,
        graphs: [],
        noFlex: true,
        start: data.start,
        end: data.end,
      };

      const subsystemDefinition = subsystemDefinitions.find(s => s.subsystem === subsystem.subsystem);
      const items = await ItemGroupWrapper.getItemsByData(subsystem.items, subsystem.subsystem, data.hw_type, data.class);
      const metricsDefinitions = await Item.getMetrics(items.map(i => i.item_id));

      for (const metric of subsystem.metrics) {
        const metricDefinition = metricsDefinitions.find(m => m.metric === metric);
        if (!metricDefinition) {
          continue;
        }

        const stacked = MetricsWrapper.isStacked(metricDefinition);
        if (data.aggregated) {
          const graph: GraphBaseTimeRange = {
            start: data.start,
            end: data.end,
            aggregated: true,
            graphLabel: metricDefinition.longLabel ?? metricDefinition.label,
            metrics: [{
              ...metricDefinition,
              type: stacked ? CHART_TYPE.area : CHART_TYPE.line,
              stacked: stacked,
              order: 0,
            }],
            uuids: items.map(i => i.item_id),
          };
          multiGraphBox.graphs.push(graph);
        } else {
          for (const item of items) {
            const graph: GraphBaseTimeRange = {
              start: data.start,
              end: data.end,
              aggregated: false,
              graphLabel: data.aggregated
                ? metricDefinition.longLabel ?? metricDefinition.label
                : `${item.label} - ${metricDefinition.longLabel ?? metricDefinition.label}`,
              metrics: [{
                ...metricDefinition,
                //type: stacked ? CHART_TYPE.area : CHART_TYPE.line,
                type: CHART_TYPE.line,
                stacked: false,
                order: 0,
                color: Color.metric.primary
              }],
              uuids: [item.item_id],
            };
            multiGraphBox.graphs.push(graph);
          }
        }
      }
      let graphTab: Tab = {
        title: subsystemDefinition ? subsystemDefinition.label : subsystem.subsystem,
        content: [multiGraphBox],
      };
      graphTab.export = await Overview.createPdfExport("overview", graphTab, undefined, `historical-report-${graphTab.title.toLowerCase().replace(/ /g, '-')}`);
        tabs.push(graphTab);
    }

    return {
      title: "Historical Report",
      tabs: tabs
    };
  }
}