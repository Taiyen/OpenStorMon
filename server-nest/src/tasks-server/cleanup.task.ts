import { Injectable, OnApplicationShutdown } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { isNewerVersion } from '@common/publicUrl';
import { SettingsItem } from '@dto/settings.dto';
import { getDataSource } from '@xormon/config/dataSource';
import { AlertingHistory } from '@entity/alertingHistory.entity';
import { HealthStatus } from '@entity/healthStatus.entity';
import { HealthStatusMirrorRel } from '@entity/healthStatusMirrorRel.entity';
import { Heatmap } from '@entity/heatmap.entity';
import { ItemProperty } from '@entity/itemProperty.entity';
import { ItemPropertyChange } from '@entity/itemPropertyChange.entity';
import { ItemRelation } from '@entity/itemRelation.entity';
import { MicroserviceJobStatus } from '@entity/microserviceJobsStatus.entity';
import { ObjectItem } from '@entity/objectItem.entity';
import { ReportFile } from '@entity/reportFile.entity';
import { StorageMapping } from '@entity/storageMapping.entity';
import { TaskQueue } from '@entity/taskQueue.entity';
import { App } from '@xormon/service/configuration/App';
import { Settings } from '@xormon/service/configuration/Settings';
import { LoggerFactory } from '@xormon/service/log/WinstonLogger';
import { ReportFileTools } from '@xormon/service/reporter/ReportFileTools';
import { Reporter } from '@xormon/service/reporter/Reporter';
import { readdir, rm, stat } from 'fs/promises';
import { join, resolve } from 'path';
import { In, LessThanOrEqual, MoreThanOrEqual, Not, Repository, IsNull } from 'typeorm';
import * as winston from 'winston';
import { getCurrentProcessId, getMasterProcessId } from './task-queue/masterProcess';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Top } from '@xormon/entity/top.entity';
import { LogAix } from '@xormon/entity/logAix.entity';
import { PingStatus } from '@xormon/entity/pingStatus.entity';
import { DeleteLater } from '@entity/deleteLater.entity';
import { StorageGroupDevice } from '@entity/storageGroupDevice.entity';
import { getCustomCleanupByInterval } from "../service/metrics/Definitions";
import { ItemInterface } from "../entity/itemInterface.entity";
import { ItemIp } from "../entity/itemIp.entity";
import { SnapshotEntity } from "../entity/snapshot.entity";
import { AgentMapping } from "../entity/agentMapping.entity";

const HOUR = 1;
const DAY = 24;
const DAYANDAHALF = 36;
const TWODAYS = 2 * 24;
const WEEK = 7 * 24;
const MONTH = 30 * 24;
const MONTHANDAHALF = 45 * 24;
const HALFADAY = 12;
const YEAR = MONTH * 12;

const excludeList = {
  subsystems: ['fabric', 'menugroup', 'submenugroup', 'group', 'esxi_vm', 'node_vm', 'host_vm', 'server_vm', 'job'],
  hw_types: [''],
};
//MAX_PERFDATA_RETENTION=30
@Injectable()
export class CleanupTask implements OnApplicationShutdown {
  private settings: SettingsItem;

  private winstonLogger: winston.Logger;
  private isMaster: boolean = null;

  constructor(
    @InjectRepository(ObjectItem) private objectItemsRepository: Repository<ObjectItem>,
    @InjectRepository(ItemRelation) private ItemRelationsRepository: Repository<ItemRelation>,
    @InjectRepository(ItemProperty) private ItemPropertiesRepository: Repository<ItemProperty>,
    @InjectRepository(MicroserviceJobStatus) private MicroservicesJobsStatus: Repository<MicroserviceJobStatus>,
    @InjectRepository(ReportFile) private ReportFileRepository: Repository<ReportFile>,
    @InjectRepository(HealthStatus) private HealthStatus: Repository<HealthStatus>,
    @InjectRepository(Heatmap) private heatmapRepository: Repository<Heatmap>,
    @InjectRepository(StorageMapping) private storageMappingRepository: Repository<StorageMapping>,
    @InjectRepository(AlertingHistory) private alertingHistoryRepository: Repository<AlertingHistory>,
    @InjectRepository(HealthStatusMirrorRel) private healthStatusMirrorRelRepository: Repository<HealthStatusMirrorRel>,
    @InjectRepository(ItemPropertyChange) private itemPropertyChangeRepository: Repository<ItemPropertyChange>,
    @InjectRepository(TaskQueue) private taskQueueRepository: Repository<TaskQueue>,
    @InjectRepository(DeleteLater) private deleteLaterRepository: Repository<DeleteLater>,
    @InjectRepository(LogAix) private logAixRepository: Repository<LogAix>,
    @InjectRepository(PingStatus) private pingStatusRepository: Repository<PingStatus>,
    @InjectRepository(ItemIp) private itemIpRepository: Repository<ItemIp>,
    @InjectRepository(ItemInterface) private itemInterfaceRepository: Repository<ItemInterface>,
    @InjectRepository(SnapshotEntity) private healthStatusSnapshotRepository: Repository<SnapshotEntity>,
    @InjectRepository(AgentMapping) private agentMappingRepository: Repository<AgentMapping>,
    //    @InjectRepository(HostCfg) private hostcfgRepository: Repository<HostCfg>,
    //    @InjectRepository(Top) private topRepository: Reposreitory<Top>,
  ) {
    this.winstonLogger = LoggerFactory('cleanup');
  }

  onApplicationShutdown(signal?: string) {
    this.winstonLogger.close();
  }

  setIsMaster(isMaster: boolean) {
    this.isMaster = isMaster;
  }

  //job massacre once an hour
  //delete when connection takes too long

  //“At 05:22 on Monday.”
  //@Cron('22 5 * * 1')
  async handleFullVacuum() {
    const entityManager = getDataSource();
    let myQuery = "SELECT materialization_hypertable_name, view_name  FROM timescaledb_information.continuous_aggregates ca WHERE view_name like 'metrics_%_5m'";
    const tables = await entityManager.query(myQuery);

    for (const table of tables) {
      try {
        const size = await entityManager.query(`SELECT total_bytes, table_bytes FROM hypertable_detailed_size('_timescaledb_internal.${table['materialization_hypertable_name']}')`);
        const acceptableSizeRatio = 4;
        if (size[0] && ((size[0]['total_bytes'] - size[0]['table_bytes']) / size[0]['table_bytes'] < acceptableSizeRatio)) {
          await entityManager.query(`VACUUM FULL  _timescaledb_internal.${table['materialization_hypertable_name']}`);
        }
      } catch (e) {
        this.winstonLogger.log('error', `Cleanup VACUUM error for table ${table['view_name']}: ${e} `);
      }
    }
  }

  //@Cron(CronExpression.EVERY_DAY_AT_10PM)
  async handleLessFrequentInterval() {
    if (!App.isProduction() && !(await App.isMaster())) {
      return;
    }
    if (!process.env['APP_DEMO']) {
      await this.setSettings();

      this.alertingHistory();
    } else {
      return;
    }
  }

  //@Cron(CronExpression.EVERY_MINUTE)
  //@Cron(CronExpression.EVERY_HOUR)
  async handleInterval() {
    if (!App.isProduction() && !(await App.isMaster())) {
      return;
    }

    if (!process.env['APP_DEMO']) {
      await this.setSettings();

      try {
        await this.cleanJobs();
      } catch (e) {
        this.winstonLogger.error("[Cleanup] Failed jobs cleanup" + e);
        console.error("[Cleanup] Failed jobs cleanup" + e);
      }

      this.cleanHealthStatus(this.calcTime(MONTH)).catch();
      this.cleanHealthStatusMirrorRel(this.calcTime(HALFADAY)).catch();
      this.cleanHealthStatusSnapshot(this.calcTime(HALFADAY)).catch();
      //Object items and closely related stuff that makes sense to execute on the same ids as heatmap, item properties etc.
      //this.cleanUpInactiveObjectItems(this.calcTime(YEAR), excludeList);
      this.cleanUpHeatmap(this.calcTime(WEEK)).catch();
      //this.cleanUpItemsRelations(this.calcTime(DAYANDAHALF));
      this.cleanMicroserviceJobsStatus(this.calcTime(WEEK)).catch();
      this.cleanUpStorageMapping(this.calcTime(HALFADAY)).catch();
      this.cleanConfingTracker().catch();
      this.cleanAixLog(this.calcTime(MONTH)).catch();
      this.cleanReports(this.calcTime(MONTHANDAHALF)).catch();
      this.cleanAlertAttachements(this.calcTime(TWODAYS)).catch();
      this.cleanTmpReports(this.calcTime(DAYANDAHALF)).catch();
    } else {
      return;
    }
  }

  //@Cron(CronExpression.EVERY_DAY_AT_10PM)
  async handleInactiveObjectItems() {
    if (!App.isProduction() && !(await App.isMaster())) {
      return;
    }
    if (!process.env['APP_DEMO']) {
      await this.setSettings();
      await this.cleanUpInactiveObjectItems(this.calcTime(YEAR), excludeList);

    } else {
      return;
    }
  }

  async handleCleanHealthStatus() {
    if (!App.isProduction() && !(await App.isMaster())) {
      return;
    }
    if (!process.env['APP_DEMO']) {
      this.cleanHealthStatus(this.calcTime(MONTH));
    } else {
      return;
    }
  }

  async handleCleanHealthStatusMirrorRel() {
    if (!App.isProduction() && !(await App.isMaster())) {
      return;
    }
    if (!process.env['APP_DEMO']) {
      this.cleanHealthStatusMirrorRel(this.calcTime(HALFADAY));
    } else {
      return;
    }
  }

  async handleCleanUpHeatmap() {
    if (!App.isProduction() && !(await App.isMaster())) {
      return;
    }
    if (!process.env['APP_DEMO']) {
      this.cleanUpHeatmap(this.calcTime(WEEK));
    } else {
      return;
    }
  }

  async handleCleanMicroserviceJobsStatus() {
    if (!App.isProduction() && !(await App.isMaster())) {
      return;
    }
    if (!process.env['APP_DEMO']) {
      this.cleanMicroserviceJobsStatus(this.calcTime(WEEK));
    } else {
      return;
    }
  }

  async handleCleanUpStorageMapping() {
    if (!App.isProduction() && !(await App.isMaster())) {
      return;
    }
    if (!process.env['APP_DEMO']) {
      this.cleanUpStorageMapping(this.calcTime(HALFADAY));
    } else {
      return;
    }
  }

  async handleCleanConfingTracker() {
    if (!App.isProduction() && !(await App.isMaster())) {
      return;
    }
    if (!process.env['APP_DEMO']) {
      this.cleanConfingTracker();
    } else {
      return;
    }
  }

  async handleCleanAixLog() {
    if (!App.isProduction() && !(await App.isMaster())) {
      return;
    }
    if (!process.env['APP_DEMO']) {
      this.cleanAixLog(this.calcTime(MONTH));
    } else {
      return;
    }
  }

  async handleCleanPingStatus() {
    if (!App.isProduction() && !(await App.isMaster())) {
      return;
    }
    if (!process.env['APP_DEMO']) {
      this.cleanPingStatus(this.calcTime(DAY));
    } else {
      return;
    }
  }

  async handleDeleteLater() {
    if (!App.isProduction() && !(await App.isMaster())) {
      return;
    }

    if (!process.env['APP_DEMO']) {
      await this.setSettings();
      await this.cleanupDeleteLater();

    } else {
      return;
    }
  }

  async handleFrequentItems() {
    if (!App.isProduction() && !(await App.isMaster())) {
      return;
    }

    if (!process.env['APP_DEMO']) {
      await this.setSettings();
      await this.cleanUpMoreFrequentItems();

    } else {
      return;
    }
  }


  async handleDiskDeletions() {
    if (!App.isProduction() && !(await App.isMaster())) {
      return;
    }

    if (!process.env['APP_DEMO']) {
      try {
        await this.cleanReports(this.calcTime(MONTHANDAHALF));
      } catch (e) {
        this.winstonLogger.error("[Cleanup] Failed reports cleanup" + e);
      }
      try {
        await this.cleanExportFilesDisk(this.calcTime(MONTHANDAHALF));
      } catch (e) {
        this.winstonLogger.error("[Cleanup] Failed cleanExportFilesDisk cleanup" + e);
      }
      try {
        await this.cleanAlertAttachements(this.calcTime(TWODAYS));
      } catch (e) {
        this.winstonLogger.error("[Cleanup] Failed cleanAlertAttachements cleanup" + e);
      }
      try {
        await this.cleanTmpReports(this.calcTime(DAYANDAHALF));
      } catch (e) {
        this.winstonLogger.error("[Cleanup] Failed tmp reports cleanup" + e);
      }

    } else {
      return;
    }

  }

  async setSettings(override: boolean = false) {
    if (!this.settings || override) {
      const settings = await Settings.get({
        keys: [
          'GLOB_DATA_RETENTION',
          'GLOB_REMOVE_FROM_MENU',
          'GLOB_CONF_CHANGES_RETENTION',
          'ALERTING_HISTORY_RETENTION',
        ]
      });
      this.settings = settings;
    }

    return this;
  }

  async tryWrapper(fnct, val) {
    try {
      fnct(val);
    } catch (error) {
      this.winstonLogger.log('error', `Failed with error: ${error}`);
    }
  }

  getIdsPersubsys(response) {
    let dict = {};
    for (const elmnt of response) {
      if (elmnt !== undefined) {
        let hwt = elmnt['hw_type'] !== undefined ? elmnt['hw_type'] : undefined;
        let subs = elmnt['subsystem'] !== undefined ? elmnt['subsystem'] : undefined;
        let id = elmnt['item_id'];

        if (id !== undefined && hwt && subs) {
          let tableName = "metrics_" + hwt + "_" + subs;
          if (!dict[tableName]) {
            dict[tableName] = "\'" + id + "\'";
          } else if (dict[tableName]) {
            dict[tableName] = dict[tableName] + ",\'" + id + "\'";
          }
        }
      }
    }

    return dict;
  }


  calcTime(hours: number, seconds: number = 0) {
    let offset = hours ? hours * 60 * 60 * 1000 : seconds * 1000;
    let epoch = new Date().valueOf();
    let checkTime = epoch - offset;
    let date = new Date(checkTime).toISOString();
    //console.log("EPOCH:"+epoch+"   Calculated  epoch:"+ checkTime +"   date:"+date);\

    return date;
  }

  async cleanTmpReports(date: string) {
    return ReportFileTools.clearTmpDir(new Date(date));
  }

  async cleanIpsAndInterfaces() {
    if (process.env['APP_DEMO'] || (!App.isProduction() && !(await App.isMaster()))) {
      return;
    }
    const paramSize = 5000;

    const ifaceStart = Date.now();
    try {
      while (true) {
        const result = await this.itemInterfaceRepository
          .createQueryBuilder()
          .delete()
          .from(ItemInterface)
          .where(`(item_id, mac) IN (
            SELECT ii.item_id, ii.mac
            FROM item_interfaces ii
            INNER JOIN object_items oi ON ii.item_id = oi.item_id
            WHERE ii.updated_at < oi.updated_at - interval '1 hour'
            LIMIT :paramSize
          )`, { paramSize })
          .execute();
        //this.winstonLogger.log('info', `[CleanupTask] Deleting interfaces count: ${result.affected} (${Date.now() - ifaceStart}ms)`);
        if (!result.affected) break;
      }
    } catch (error) {
      this.winstonLogger.error('error', `[CleanupTask] cleanIpsAndInterfaces interfaces failed after ${Date.now() - ifaceStart}ms: ${error}`);
    }

    const ipStart = Date.now();
    try {
      while (true) {
        const result = await this.itemIpRepository
          .createQueryBuilder()
          .delete()
          .from(ItemIp)
          .where(`(item_id, ip) IN (
            SELECT iip.item_id, iip.ip
            FROM item_ips iip
            INNER JOIN object_items oi ON iip.item_id = oi.item_id
            WHERE iip.updated_at < oi.updated_at - interval '1 hour'
            LIMIT :paramSize
          )`, { paramSize })
          .execute();
        //this.winstonLogger.log('info', `[CleanupTask] Deleting IPs count: ${result.affected} (${Date.now() - ipStart}ms)`);
        if (!result.affected) break;
      }
    } catch (error) {
      this.winstonLogger.error('error', `[CleanupTask] cleanIpsAndInterfaces IPs failed after ${Date.now() - ipStart}ms: ${error}`);
    }
  }

  async cleanReports(date: string) {
    const olderThan = new Date(date);

    await this.cleanExpiredReportFiles(olderThan);
    await this.cleanReportFilesDisk(olderThan);
  }

  private async cleanExpiredReportFiles(olderThan: Date) {
    const reportFiles = await this.ReportFileRepository.find({
      select: ["report_file_id", 'relative_path'],
      where: { created_at: LessThanOrEqual(olderThan) }
    });

    if (reportFiles.length === 0) {
      return;
    }

    const failedIds = new Set<string>();
    let removed = 0;

    for (const reportFile of reportFiles) {
      if (!reportFile.relative_path) {
        continue;
      }
      try {
        await rm(Reporter.getReportFilePath(reportFile), { force: true });
        removed++;
      } catch (error) {
        failedIds.add(reportFile.report_file_id);
        this.winstonLogger.log('error', `[CleanupTask] Reporter file deletion failed for ${reportFile.relative_path}: ${error}`);
      }
    }

    const idsToDelete = reportFiles
      .map(reportFile => reportFile.report_file_id)
      .filter(id => !failedIds.has(id));
    let deletedRows = 0;

    for (const bundle of await this.getAllBundles(idsToDelete, 10000)) {
      if (bundle.length === 0) {
        continue;
      }
      const result = await this.ReportFileRepository.delete({ report_file_id: In(bundle) });
      deletedRows += result.affected ?? 0;
    }

    this.winstonLogger.log('info', `[CleanupTask] Reports older than ${olderThan.toISOString()}: ${removed} files removed, ${deletedRows} rows deleted, ${failedIds.size} failures.`);
  }

  private async cleanReportFilesDisk(olderThan: Date) {
    try {
      const removed = await ReportFileTools.clearExportDir(olderThan);

      if (removed > 0) {
        this.winstonLogger.log('info', `[CleanupTask] ${removed} orphaned Reporter files older than ${olderThan.toISOString()} were removed from the export directory.`);
      }
    } catch (error) {
      if (error.code === 'ENOENT') {
        return;
      }
      this.winstonLogger.log('error', `[CleanupTask] Orphaned Reporter file cleanup failed: ${error}`);
    }
  }

  async cleanExportFilesDisk(date: string) {
    const olderThan = new Date(date);
    const exporterFilesDir = resolve('./files/exporter');
    let removed = 0;

    try {
      const directoryContent = await readdir(exporterFilesDir, { withFileTypes: true });

      for (const dirent of directoryContent) {
        if (!dirent.isFile()) {
          continue;
        }
        const filePath = join(exporterFilesDir, dirent.name);
        try {
          const fileStat = await stat(filePath);
          if (fileStat.ctime >= olderThan) {
            continue;
          }
          await rm(filePath, { force: true });
          removed++;
        } catch (error) {
          this.winstonLogger.log('error', `[CleanupTask] Exporter file deletion failed for ${dirent.name}: ${error}`);
        }
      }

      if (removed > 0) {
        this.winstonLogger.log('info', `[CleanupTask] ${removed} Exporter files older than ${olderThan.toISOString()} were removed from the export directory.`);
      }
    } catch (error) {
      if (error.code === 'ENOENT') {
        return;
      }
      this.winstonLogger.log('error', `[CleanupTask] Exporter file cleanup failed: ${error}`);
    }
  }

  async cleanAlertAttachements(date: string) {
    const fs = require('fs');
    const attachmentsDir = resolve('./files/alerting/tmp');
    const olderThan = new Date(date);
    let deletedCount = 0;

    try {
      const fileNames = await fs.promises.readdir(attachmentsDir);

      for (const fileName of fileNames) {
        const filePath = `${attachmentsDir}/${fileName}`;
        try {
          const fileStat = await fs.promises.stat(filePath);
          if (!fileStat.isFile() || fileStat.mtime >= olderThan) {
            continue;
          }
          await fs.promises.rm(filePath, { force: true });
          deletedCount++;
        } catch (error) {
          this.winstonLogger.log('error', `[CleanupTask] Alerting attachment deletion failed for ${fileName}: ${error}`);
        }
      }

      if (deletedCount) {
        this.winstonLogger.log('info', `[CleanupTask] Alerting attachments deleted: ${deletedCount} (older than ${olderThan.toISOString()})`);
      }
    } catch (error) {
      if (error.code === 'ENOENT') {
        return;
      }
      this.winstonLogger.log('error', `[CleanupTask] Alerting attachments cleanup failed with error: ${error}`);
    }
  }

  async cleanHealthStatus(date: string) {
    await this.deleteOlderThan(this.HealthStatus, 'updated_at', new Date(date), 'health status');
  }

  async cleanAixLog(date: string) {
    await this.deleteOlderThan(this.logAixRepository, 'time', new Date(date), 'Aix Logs');
  }

  async cleanHealthStatusSnapshot(date: string) {
    try {
      let hsItems = await this.healthStatusSnapshotRepository.delete({ updated_at: LessThanOrEqual(new Date(date)) });
      this.winstonLogger.log('info', '[CleanupTask] Health status snapshot deleted info ' + JSON.stringify(hsItems));
    } catch (error) {
      this.winstonLogger.log('error', `[CleanupTask] Failed with error: ${error}`);
    }
  }

  async cleanHealthStatusMirrorRel(date: string) {
    await this.deleteOlderThan(this.healthStatusMirrorRelRepository, 'updated_at', new Date(date), 'health status mirror');
  }

  async cleanPingStatus(date: string) {
    await this.deleteOlderThan(this.pingStatusRepository, 'updated_at', new Date(date), 'ping status');
  }
  async cleanJobs() {
    const paramSize = 5000;

    try {
      const count = await this.objectItemsRepository.count({
        where: { updatedAt: LessThanOrEqual(new Date(this.calcTime(MONTH))), subsystem: In(['job', 'sqlstat']) }, withDeleted: true
      });

      for (let skip = 0; skip <= count; skip += paramSize) {

        const frequentItems = await this.objectItemsRepository.find({
          select: ["item_id"],
          where: { updatedAt: LessThanOrEqual(new Date(this.calcTime(MONTH))), subsystem: In(['job', 'sqlstat']) },
          take: paramSize,
          skip: skip,
          withDeleted: true,
          order: { item_id: "ASC" },
        }
        );
        try {
          //this.winstonLogger.log('info', `[CleanupTask] Deleting jobs count: ${frequentItems.length} `);
          await this.objectItemsRepository.delete(frequentItems.map(item => item.item_id));
        } catch (e) {
          let err = e.toString().split('\n');
          this.winstonLogger.error('error', `[CleanupTask] Deleting jobs failed with error: ${err[0]}`);
        }
      }

    } catch (error) {
      this.winstonLogger.error('error', `[CleanupTask] Failed with error: ${error}`);
    }
  }


  async cleanCustomJobs() {

    if (!App.isProduction() && !(await App.isMaster())) {
      return;
    }

    if (process.env['APP_DEMO']) {
      return;
    }

    const maxRows = 100000;
    let total = 0;

    const customCleanup = getCustomCleanupByInterval();
    for (const interval in customCleanup) {
      if (total >= maxRows) {
        break;
      }
      if (!interval || +interval < 1) {
        continue;
      }
      const paramSize = 10000;
      const where = { updatedAt: LessThanOrEqual(new Date(this.calcTime(undefined, +interval))), hw_type: In(customCleanup[interval].hwtypes), subsystem: In(customCleanup[interval].subsystems) };

      try {
        while (total < maxRows) {
          const frequentItems = await this.objectItemsRepository.find({
            select: ["item_id"],
            where,
            take: Math.min(paramSize, maxRows - total),
            order: { item_id: "ASC" },
            withDeleted: true
          });
          if (!frequentItems.length) {
            break;
          }
          try {
            //this.winstonLogger.log('info', `[CleanupTask] Deleting custom jobs count: ${frequentItems.length} `);
            await this.objectItemsRepository.delete(frequentItems.map(item => item.item_id));
          } catch (e) {
            this.winstonLogger.error('info', `[CleanupTask] Deleting custom jobs failed with error: ${e}`);
            break;
          }
          total += frequentItems.length;
        }

      } catch (error) {
        this.winstonLogger.error('error', `[CleanupTask] Deleting custom jobs failed with error: ${error}`);
      }
    }
  }

  async cleanupDeleteLater() {
    const paramSize = 5000;
    const count = await this.deleteLaterRepository.count();

    if (count) {
      for (let skip = 0; skip <= count; skip += paramSize) {

        const frequentItems = await this.deleteLaterRepository.find({
          select: ["item_id"],
          take: paramSize,
          skip: skip,
          order: { item_id: "ASC" },
        });
        const frequentItemIds = frequentItems.map(item => item.item_id);
        try {
          await getDataSource().getRepository(ObjectItem).delete({ item_id: In(frequentItemIds) });
          getDataSource().getRepository(StorageGroupDevice).delete({ item_id: In(frequentItemIds) });
          getDataSource().getRepository(Top).delete({ item_id: In(frequentItemIds) });
          getDataSource().getRepository(Heatmap).delete({ item_id: In(frequentItemIds) });
          getDataSource().getRepository(HealthStatus).delete({ item_id: In(frequentItemIds) });
          await this.deleteLaterRepository.delete({ item_id: In(frequentItemIds) });
          this.winstonLogger.log('info', `[CleanupTask] Deleting device info that was set to be deleted`);
        } catch (e) {
          this.winstonLogger.log('info', `[CleanupTask] Deleting device info that was set to be deleted failed`);
        }
      }
    }
  }

  async cleanUpInactiveObjectItems(date: string, excludeList: { subsystems: string[], hw_types: string[]; }) {
    const paramSize = 10000;

    if (!+this.settings.GLOB_DATA_RETENTION || +this.settings.GLOB_DATA_RETENTION < 1) {
      return;
    }
    const checkTime = new Date(this.calcTime(+this.settings.GLOB_DATA_RETENTION * 24));
    if (!checkTime) return;

    try {

      const query = `
      WITH batch AS (
        SELECT item_id
        FROM object_items
        WHERE updated_at <= $1
          AND subsystem = ANY($2)
        LIMIT ${paramSize}
      )
      DELETE FROM object_items
      WHERE item_id IN (SELECT item_id FROM batch);
      `;

      while (true) {
        const res = await this.objectItemsRepository.query(query, [
          checkTime,
          ['container', 'pod'],
        ]);
        if (!res || res.length !== 2 || res[0].length === 0) {
          break;
        }

        //this.winstonLogger.log( 'info', `[CleanupTask] Deleted ${res.rowCount} rows`);
      }
    } catch (error) {
      this.winstonLogger.log('error', `[CleanupTask] Failed with error: ${error}`);
    }

    try {
      const query = `
      WITH batch AS (
        SELECT item_id
        FROM object_items
        WHERE updated_at <= $1
          AND subsystem != ALL($2)
          AND hw_type != ALL($3)
          AND deleted_at IS NOT NULL
        LIMIT 10000
        FOR UPDATE SKIP LOCKED
      )
      DELETE FROM object_items
      WHERE item_id IN (SELECT item_id FROM batch);
      `;

      while (true) {
        const res = await this.objectItemsRepository.query(query, [
          checkTime,
          excludeList.subsystems,
          excludeList.hw_types,
        ]);
        console.log(res);
        if (!res || res.length !== 2 || res[0].length === 0) {
          break;
        }

        //this.winstonLogger.log(
        //  'info',
        //  `[CleanupTask] Deleted ${res.rowCount} rows`
        //);
      }
    } catch (error) {
      this.winstonLogger.log('error', `[CleanupTask] Failed with error: ${error}`);
    }
  }

  async cleanUpMoreFrequentItems() {
    const paramSize = 10000;
    await this.setSettings(true);
    if (!+this.settings.GLOB_REMOVE_FROM_MENU && +this.settings.GLOB_REMOVE_FROM_MENU < 1) {
      return;
    }

    const checkTime = new Date(this.calcTime(+this.settings.GLOB_REMOVE_FROM_MENU * 24));
    if (!checkTime) return;

    let dupesOut: string[] = [];
    try {
      //includes deleting items that do not have a hostcfg relations
      //didnt find a way to do this in a single select

      const count = await this.objectItemsRepository.count({
        where: {
          updatedAt: LessThanOrEqual(checkTime),
          subsystem: Not(In(excludeList.subsystems)),
        }
      });
      for (let skip = 0; skip <= count; skip += paramSize) {
        let idsToDelete: string[] = [];

        let itemsToDelete = await this.objectItemsRepository.find({
          select: ["item_id", 'hw_type', 'subsystem'],
          where: {
            updatedAt: LessThanOrEqual(checkTime),
            subsystem: Not(In(excludeList.subsystems)),
          },
          order: { item_id: "ASC" },
          take: paramSize,
          skip: skip
        });
        idsToDelete = itemsToDelete.map(item => item.item_id);

        let tableRes = [];
        tableRes = await this.objectItemsRepository.find({
          select: ["item_id", 'hw_type', 'subsystem'],
          where: {
            item_id: In(idsToDelete),
            updatedAt: LessThanOrEqual(checkTime),
            subsystem: Not(In(excludeList.subsystems)),
            hostcfg_relations: {
              _hostcfg: {
                disabled: true
              }
            }
          },
          relations: {
            hostcfg_relations: {
              _hostcfg: true,
            }
          }
        });

        const disabledIds = tableRes.map(item => item.item_id);
        dupesOut.push(...idsToDelete.filter(item => disabledIds.indexOf(item) == -1));
      }
    } catch (error) {
      this.winstonLogger.log('error', `[CleanupTask] Failed with error: ${error}`);

      return [];
    }

    try {
      let bundles = await this.getAllBundles(dupesOut, 10000);
      for (const bundle of bundles) {
        let setToDeleted = await this.objectItemsRepository.softDelete({ item_id: In(bundle) });
        this.winstonLogger.log('info', `[CleanupTask] Object Items set to deleted for time [${checkTime}] ` + JSON.stringify(setToDeleted) + '\nList of affected IDs:\n' + dupesOut);
      }
    } catch (error) {
      this.winstonLogger.log('error', `[CleanupTask] Setting items to deleted failed with an error: ${error}`);
    }
  }

  async cleanUpStorageMapping(date: string) {
    let hours = new Date().getHours();
    if (hours !== 23 && hours !== 6) {
      return;
    }
    try {
      const manager = getDataSource();

      let info = await manager.query("select sm.item_id from storage_mappings sm join object_items oi on oi.item_id=sm.item_id where oi.subsystem ='volume' GROUP BY sm.item_id HAVING COUNT(sm.item_id) > 1;");
      let ids = info.map(item => item.item_id);
      if (ids) {
        let storMap = await this.storageMappingRepository.delete({ item_id: In(ids) });
        this.winstonLogger.log('info', '[CleanupTask] Storage mapping items deleted info ' + JSON.stringify(storMap) + '\nList of affected IDs:\n' + ids);
      }
    } catch (error) {
      this.winstonLogger.log('error', `[CleanupTask] Failed with error: ${error}`);
    }
  }

  async cleanUpStorageMappingByAge() {
    if (process.env['APP_DEMO'] || (!App.isProduction() && !(await App.isMaster()))) {
      return;
    }
    const paramSize = 5000;

    try {
      const checkTime = new Date(this.calcTime(HOUR));
      const count = await this.storageMappingRepository.count({
        where: { updatedAt: LessThanOrEqual(checkTime) }
      });

      for (let skip = 0; skip <= count; skip += paramSize) {

        const frequentItems = await this.storageMappingRepository.find({
          select: ["item_id", "wwn"],
          where: { updatedAt: LessThanOrEqual(checkTime) },
          take: paramSize,
          skip: skip,
          order: { item_id: "ASC" },
        });
        try {
          //this.winstonLogger.log('info', `[CleanupTask] Deleting storage mappings count: ${frequentItems.length} `);
          await this.storageMappingRepository.remove(frequentItems);
        } catch (e) {
          this.winstonLogger.log('info', `[CleanupTask] Deleting storage mappings failed`);
        }
      }

    } catch (error) {
      this.winstonLogger.error('error', `[CleanupTask] Storage mapping age cleanup failed with error: ${error}`);
    }
  }

  async cleanUpAgentMappingByAge() {
    if (process.env['APP_DEMO'] || (!App.isProduction() && !(await App.isMaster()))) {
      return;
    }
    const paramSize = 5000;

    try {
      const checkTime = new Date(this.calcTime(MONTH));
      const count = await this.agentMappingRepository.count({
        where: { updatedAt: LessThanOrEqual(checkTime) }
      });

      for (let skip = 0; skip <= count; skip += paramSize) {

        const frequentItems = await this.agentMappingRepository.find({
          select: ["item_id", "agent_id"],
          where: { updatedAt: LessThanOrEqual(checkTime) },
          take: paramSize,
          skip: skip,
          order: { item_id: "ASC" },
        });
        try {
          // this.winstonLogger.log('info', `[CleanupTask] Deleting agent mappings count: ${frequentItems.length} `);
          await this.agentMappingRepository.remove(frequentItems);
        } catch (e) {
          this.winstonLogger.log('info', `[CleanupTask] Deleting agent mappings failed`);
        }
      }

    } catch (error) {
      this.winstonLogger.error('error', `[CleanupTask] Agent mapping age cleanup failed with error: ${error}`);
    }
  }

  async alertingHistory() {
    if (!+this.settings.ALERTING_HISTORY_RETENTION || +this.settings.ALERTING_HISTORY_RETENTION < 1) {
      return;
    }

    const checkTime = new Date(this.calcTime(+this.settings.ALERTING_HISTORY_RETENTION * 24));
    if (!checkTime) return;

    try {
      const history = await this.alertingHistoryRepository.delete({ triggeredAt: LessThanOrEqual(checkTime) });
      this.winstonLogger.log('info', `[CleanupTask] Alerting history(check time ${checkTime}) ` + JSON.stringify(history));
    } catch (error) {
      this.winstonLogger.log('error', `[CleanupTask] Alerting history Failed with error: ${error}`);
    }
  }

  async cleanUpHeatmap(date: string) {
    const paramSize = 5000;
    const count = await this.heatmapRepository.count({
      where: { updatedAt: LessThanOrEqual(new Date(date)) }
    });
    for (let skip = 0; skip <= count; skip += paramSize) {

      const frequentItems = await this.heatmapRepository.find({
        where: { updatedAt: LessThanOrEqual(new Date(date)) },
        take: paramSize,
        skip: skip,
        order: { item_id: "ASC" },
      });
      try {
        let heatmap = await this.heatmapRepository.remove(frequentItems);
        //        this.winstonLogger.log('info', '[CleanupTask] Old Heatmap items deleted info ' + JSON.stringify(heatmap));

      } catch (error) {
        this.winstonLogger.log('error', `[CleanupTask] Failed with error: ${error}`);
      }
    }
  }

  async cleanUpMetrics(tableRes) {
    try {
      const manager = getDataSource();

      let tables = this.getIdsPersubsys(tableRes);
      for (const key in tables) {
        //console.log("SELECT * FROM metrics."+key+" WHERE item_id in("+tables[key]+");");
        //console.log("SELECT * FROM metrics."+key+"_5m WHERE item_id in("+tables[key]+");");
        //console.log("SELECT * FROM metrics."+key+"_1h WHERE item_id in("+tables[key]+");");
        //console.log("SELECT * FROM metrics."+key+"_6h WHERE item_id in("+tables[ke;y]+");");
        //console.log("SELECT * FROM metrics."+key+"_1d WHERE item_id in("+tables[key]+");");

        let info1d = await manager.query("DELETE FROM metrics." + key + "_1d WHERE item_id in(" + tables[key] + ");");
        this.winstonLogger.log('info', '[CleanupTask] Metrics 1d deleted info ' + JSON.stringify(info1d) + '\nList of affected IDs:\n' + tables[key]);

        let info6h = await manager.query("DELETE FROM metrics." + key + "_6h WHERE item_id in(" + tables[key] + ");");
        this.winstonLogger.log('info', '[CleanupTask] Metrics 6h deleted info ' + JSON.stringify(info6h) + '\nList of affected IDs:\n' + tables[key]);

        let info1h = await manager.query("DELETE FROM metrics." + key + "_1h WHERE item_id in(" + tables[key] + ");");
        this.winstonLogger.log('info', '[CleanupTask] Metrics 1h deleted info ' + JSON.stringify(info1h) + '\nList of affected IDs:\n' + tables[key]);

        let info5m = await manager.query("DELETE FROM metrics." + key + "_5m WHERE item_id in(" + tables[key] + ");");
        this.winstonLogger.log('info', '[CleanupTask] Metrics 5m deleted info ' + JSON.stringify(info5m) + '\nList of affected IDs:\n' + tables[key]);

        //TODO: test if the whole thing doesnt collapse when 1m table is not present
        let info1m = await manager.query("DELETE FROM metrics." + key + "_1m WHERE item_id in(" + tables[key] + ");");
        this.winstonLogger.log('info', '[CleanupTask] Metrics 1m deleted info ' + JSON.stringify(info1m) + '\nList of affected IDs:\n' + tables[key]);

        let info = await manager.query("DELETE FROM metrics." + key + " WHERE item_id in(" + tables[key] + ");");
        this.winstonLogger.log('info', '[CleanupTask] Metrics deleted info ' + JSON.stringify(info) + '\nList of affected IDs:\n' + tables[key]);

      }
    } catch (error) {
      this.winstonLogger.log('error', `[CleanupTask] Failed with error: ${error}`);
    }
  }

  async getListOfTables() {
    const entityManager = getDataSource();

    const myQuery = "select table_name from information_schema.tables where table_schema = 'metrics' and table_type = 'BASE TABLE'";
    const tables = await entityManager.query(myQuery);

    let listOfTables = tables.map(table => table.table_name);

    return listOfTables;
  }

  async cleanUpItemsRelations(date: string) {

    if (process.env['APP_DEMO'] || (!App.isProduction() && !(await App.isMaster()))) {
      return;
    }

    const paramSize = 5000;
    const start = Date.now();

    try {
      while (true) {
        const parentRows = await this.ItemRelationsRepository.query(`
          WITH bundle AS
          (
            SELECT   ir.parent,
                     ir.child
            FROM     item_relations ir
            WHERE    ir.updated_at < Now() - interval '1 hour'
            AND      ir.origin = 'parent'
            AND      EXISTS
                     (
                        SELECT 1
                        FROM   object_items oi
                        WHERE  oi.item_id = ir.parent
                        AND    oi.deleted_at IS NULL
                        AND    oi.updated_at > ir.updated_at + interval '30 minutes' )
            AND      NOT EXISTS
                     (
                        SELECT 1
                        FROM   object_items oi
                        WHERE  oi.item_id = ir.child
                        AND    oi.deleted_at IS NOT NULL )
            ORDER BY ir.parent,
                     ir.child limit $1 FOR UPDATE skip LOCKED )
          DELETE
          FROM      item_relations
          USING     bundle
          WHERE     item_relations.parent = bundle.parent
          AND       item_relations.child = bundle.child
          returning 1
        `, [paramSize]);

        //this.winstonLogger.log('info', `[CleanupTask] Item relations parents deleted: ${parentRows.length} (${Date.now() - start}ms)`);
        if (!parentRows || parentRows.length < 3) break;
      }
    } catch (error) {
      this.winstonLogger.log('error', `[CleanupTask] cleanUpItemsRelations parents failed after ${Date.now() - start}ms: ${error}`);
    }

    try {
      while (true) {
        const childRows = await this.ItemRelationsRepository.query(`
          WITH bundle AS
          (
            SELECT   ir.parent,
                     ir.child
            FROM     item_relations ir
            WHERE    ir.updated_at < Now() - interval '1 hour'
            AND      ir.origin = 'child'
            AND      EXISTS
                     (
                        SELECT 1
                        FROM   object_items oi
                        WHERE  oi.item_id = ir.child
                        AND    oi.deleted_at IS NULL
                        AND    oi.updated_at > ir.updated_at + interval '30 minutes' )
            AND      NOT EXISTS
                     (
                        SELECT 1
                        FROM   object_items oi
                        WHERE  oi.item_id = ir.parent
                        AND    oi.deleted_at IS NOT NULL )
            ORDER BY ir.parent,
                     ir.child limit $1 FOR UPDATE skip LOCKED )
          DELETE
          FROM      item_relations
          USING     bundle
          WHERE     item_relations.parent = bundle.parent
          AND       item_relations.child = bundle.child
          returning 1
        `, [paramSize]);

        //this.winstonLogger.log('info', `[CleanupTask] Item relations children deleted: ${childRows.length} (${Date.now() - start}ms)`);
        if (!childRows || childRows.length < 3) break;
      }
    } catch (error) {
      this.winstonLogger.log('error', `[CleanupTask] cleanUpItemsRelations children failed after ${Date.now() - start}ms: ${error}`);
    }
  }


  // I like this one better, but am simply too scared of locking so gotta go with raw query with CTE :(
  // leaving here for reference
  /*
    const result = await this.ItemRelationsRepository
      .createQueryBuilder()
      .delete()
      .from(ItemRelation)
      .where(`(parent, child) IN (
        SELECT ir.parent, ir.child
        FROM item_relations ir
        WHERE ir.updated_at < NOW() - INTERVAL '1 hour'
          AND EXISTS (
            SELECT 1 FROM object_items oi
            WHERE oi.item_id IN (ir.parent, ir.child)
              AND oi.updated_at >= NOW() - INTERVAL '30 minutes'
          )
        LIMIT :paramSize
      )`, { paramSize })
      .execute();
*/

  async cleanMicroserviceJobsStatus(date: string) {
    try {
      let unixTime = Math.floor(new Date(date).valueOf() / 1000);
      let tableRes = await this.MicroservicesJobsStatus.find({
        select: ["pid"],
        where: [{ start: LessThanOrEqual<number>(unixTime) }]
      });

      let ids = tableRes.map(item => item.pid);
      //let bundles = await this.getAllBundles(ids, 1000);
      //for (const bundle of bundles) {
      //  let rels_del = await this.MicroservicesJobsStatus.delete({ pid: In(bundle)});
      //  this.winstonLogger.log('info', '[CleanupTask] Microservice jobs deleted info ' + JSON.stringify(rels_del) + '\nList of affected IDs:\n' + ids);
      //}

      let repetitions = (ids.length / 5000);
      for (let index = 0; index <= repetitions; index++) {
        let bundle = this.getBundle(ids, index, 5000);
        let rels_del = await this.MicroservicesJobsStatus.delete({ pid: In(bundle) });
        this.winstonLogger.log('info', '[CleanupTask] Microservice jobs deleted info ' + JSON.stringify(rels_del) + '\nList of affected IDs:\n' + ids);
      }

    } catch (error) {
      this.winstonLogger.log('error', `[CleanupTask] Failed with error: ${error}`);
    }
  }

  async cleanPowerState() {
    if (!App.isProduction() && !(await App.isMaster()) && !process.env['APP_DEMO']) {
      return;
    }

    const paramSize = 10000;
    const start = Date.now();
    try {
      while (true) {
        const result = await this.ItemPropertiesRepository
          .createQueryBuilder()
          .delete()
          .from(ItemProperty)
          .where(`property_name = 'power_state'`)
          .andWhere(`item_id IN (
            SELECT ip.item_id
            FROM item_properties ip
            INNER JOIN object_items oi ON ip.item_id = oi.item_id
            WHERE oi.subsystem = 'vm'
              AND oi.updated_at < NOW() - interval '6 hours'
              AND ip.property_name = 'power_state'
            LIMIT :paramSize
          )`, { paramSize })
          .execute();
        //       this.winstonLogger.log('info', `[CleanupTask] Deleting power_state count: ${result.affected} (${Date.now() - start}ms)`);
        if (!result.affected) break;
      }
    } catch (error) {
      this.winstonLogger.error('error', `[CleanupTask] cleanPowerState failed after ${Date.now() - start}ms: ${error}`);
    }
  }

  async cleanConfingTracker() {
    if (!+this?.settings?.GLOB_CONF_CHANGES_RETENTION || +this.settings.GLOB_CONF_CHANGES_RETENTION < 1) {
      return;
    }

    const checkTime = new Date(this.calcTime(+this.settings.GLOB_CONF_CHANGES_RETENTION * 24));
    await this.deleteOlderThan(this.itemPropertyChangeRepository, 'timestamp', checkTime, 'item property changes');
  }

  private async deleteOlderThan(repository: Repository<any>, column: string, olderThan: Date, label: string, maxRows = 100000) {
    const batchSize = 5000;
    const table = repository.metadata.tablePath;
    const start = Date.now();
    let total = 0;
    try {
      while (total < maxRows) {
        const [, affected] = await repository.query(
          `DELETE FROM ${table} WHERE ctid IN (SELECT ctid FROM ${table} WHERE "${column}" <= $1 LIMIT $2)`,
          [olderThan, batchSize]
        );
        total += affected;
        if (affected < batchSize) break;
      }
      const capped = total >= maxRows ? `, hit the ${maxRows} cap` : ''; //failsafe for big envs
      //this.winstonLogger.log('info', `[CleanupTask] Deleted ${total} ${label} older than ${olderThan.toISOString()} (${Date.now() - start}ms${capped})`);
    } catch (error) {
      this.winstonLogger.log('error', `[CleanupTask] Deleting ${label} failed after ${total} rows (${Date.now() - start}ms): ${error}`);
    }
  }

  async getAllBundles(original, bundleSize) {
    let bundles = [];

    let repetitions = (original.length / bundleSize);
    for (let index = 0; index <= repetitions; index++) {
      bundles.push(await this.getBundle(original, index, bundleSize));
    }

    return bundles;
  }

  getBundle(items: any[], index: number, multiplier: number): any[] {
    let start = index * multiplier;
    let end = (index + 1) * multiplier;

    let bundle = items.slice(start, end < items.length ? end : items.length);

    return bundle;
  }

  async handleItemRelationsChildIndex() {
    if (this.isMaster === null) {
      this.setIsMaster(await getMasterProcessId() === getCurrentProcessId());
    }
    if (!this.isMaster) {
      return;
    }

    const indexName = 'idx_item_relations_child';
    const manager = getDataSource();

    try {
      const exists = await manager.query(
        `SELECT i.indisvalid FROM pg_class c JOIN pg_index i ON i.indexrelid = c.oid WHERE c.relname = $1`,
        [indexName],
      );

      if (exists.length && exists[0].indisvalid) {
        return;
      }

      if (exists.length && !exists[0].indisvalid) {
        this.winstonLogger.log('info', `[CleanupTask] Dropping invalid index ${indexName} before rebuild`);
        await manager.query(`DROP INDEX CONCURRENTLY IF EXISTS public.${indexName}`);
      }

      await manager.query(
        `CREATE INDEX CONCURRENTLY IF NOT EXISTS "${indexName}" ON public.item_relations USING btree(child)`,
      );
      this.winstonLogger.log('info', `[CleanupTask] Ensured index ${indexName} on item_relations(child)`);
    } catch (error) {
      this.winstonLogger.log('error', `[CleanupTask] Failed to ensure index ${indexName}: ${error}`);
    }
  }

  @Cron(CronExpression.EVERY_HOUR)
  async cleanOldTasksFromTaskQueue() {
    if (this.isMaster === null) {
      this.setIsMaster(await getMasterProcessId() === getCurrentProcessId());
    }
    if (!this.isMaster) {
      return;
    }
    try {
      await this.taskQueueRepository.manager.transaction(async (manager) => {
        await manager.query(`SET LOCAL statement_timeout = '15min'`);
        await manager.query(`
          DELETE FROM queue.task_queue
          WHERE id IN (
            SELECT id FROM queue.task_queue
            WHERE created_at <= $1 AND status <> 'running'
            FOR UPDATE SKIP LOCKED
          )`, [new Date(Date.now() - 1000 * 60 * 60)]);
      });
    } catch (error) {
      this.winstonLogger.log('error', `[CleanupTask] Failed to clean old tasks from task queue: ${error}`);
    }
  }
}