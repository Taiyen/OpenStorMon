import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Class, Subsystem } from '@dto/architecture.dto';
import bucketConfiguration from '@xormon/config/bucket.config';
import dbConfiguration from '@xormon/config/db.config';
import { Alerting } from '@entity/alerting.entity';
import { AlertingGroup } from '@entity/alertingGroup.entity';
import { AlertingHwEmail } from '@entity/alertingHwEmail.entity';
import { AlertingLaunch } from '@entity/alertingLaunch.entity';
import { Backend } from '@entity/backend.entity';
import { CustomGroup } from '@entity/customGroup.entity';
import { CustomGroupFolder } from '@entity/customGroupFolder.entity';
import { HealthStatus } from '@entity/healthStatus.entity';
import { PingStatus } from '@entity/pingStatus.entity';
import { HealthStatusHistory } from '@entity/healthStatusHistory.entity';
import { HealthStatusMirror } from '@entity/healthStatusMirror.entity';
import { Heatmap } from '@entity/heatmap.entity';
import { HeatmapTier } from '@entity/heatmapTier.entity';
import { HeatmapTierItem } from '@entity/heatmapTierItem.entity';
import { HostCfg } from '@entity/hostcfg.entity';
import { HwType } from '@entity/hwType.entity';
import { ItemProperty } from '@entity/itemProperty.entity';
import { ItemRelation } from '@entity/itemRelation.entity';
import { Microservice } from '@entity/microservice.entity';
import { MicroserviceJob } from '@entity/microserviceJobs.entity';
import { MicroserviceJobStatus } from '@entity/microserviceJobsStatus.entity';
import { ObjectItem } from '@entity/objectItem.entity';
import { Report } from '@entity/report.entity';
import { ReportFile } from '@entity/reportFile.entity';
import { TargetDestination } from '@entity/targetDestination.entity';
import { TargetDestinationHostcfg } from '@entity/targetDestinationHostcfg.entity';
import { Top } from '@entity/top.entity';
import { MailModule } from '@xormon/mail/mail.module';
import { ArchitectureModule } from '@xormon/service/architecture/architecture.module';
import { CustomGroupModule } from '@xormon/service/custom_group/custom_group.module';
import { HeatmapModule } from '@xormon/service/heatmap/heatmap.module';
import { AlertTask } from '@xormon/tasks-server/alert.task';
import { CleanupTask } from '@xormon/tasks-server/cleanup.task';
import { ExporterTask } from '@xormon/tasks-server/exporter.task';
import { TopTask } from '@xormon/tasks-server/top.task';
import { AggregationTask } from './aggregation.task';
import { CustomTask } from './custom.task';
import { CustomLink } from '@entity/customLink.entity';
import { CustomLinkSyncTask } from './customLinkSync.task';
import { HeatmapTask } from './heatmap.task';
import { LogTask } from './log.task';
import { MonitoringTask } from './monitoring.task';
import { ReporterTask } from './reporter.task';
import { SnmpHandler } from '../service/alerting/snmp.handler';
import { ServiceNowHandler } from '../service/alerting/serviceNow.handler';
import { PredictionTask } from './prediction.task';
import { RemapChangedStandalonePowerAgentTask } from './remapChangedStandalonePowerAgent.task';
import { App } from '@xormon/service/configuration/App';
import { DemoTask } from './demo.task';
import { Aggregation } from '@entity/aggregation.entity';
import { StorageMapping } from '@entity/storageMapping.entity';
import { OSAgentTask } from './os-agent.task';
import { Export } from '@entity/export.entity';
import { HostcfgStatus } from '@entity/hostcfgStatus.entity';
import { StuckJobTask } from './stuckJob.task';
import { MailGroup } from '@entity/mailGroup.entity';
import { TaskQueue } from '@entity/taskQueue.entity';
import { TaskQueueService } from './taskQueue.service';
import { HealthStatusTask } from './healthStatus.task';
import { MailService } from '@xormon/mail/mail.service';
import { HealthStatusMirrorRel } from '@entity/healthStatusMirrorRel.entity';
import { AlertingHistory } from '@entity/alertingHistory.entity';
import { AlertingHistoryItem } from '@entity/alertingHistoryItem.entity';
import { HwEventDeviceGroup } from '@entity/deviceGroupHwAlerting.entity';
import { CustomIntegrationsHandler } from '../service/alerting/customIntegrations.handler';
import { ItemPropertyChange } from '@entity/itemPropertyChange.entity';
import { CustomTable } from '@entity/customTable.entity';
import { ProxySync } from '@entity/proxySync.entity';
import { DeleteLater } from '@entity/deleteLater.entity';
import { InternalMonitoringTask } from './internalMonitoring.task';
import { LogAix } from '@entity/logAix.entity';
import { AlertHandler } from '@xormon/service/alerting/alert.handler';
import { ZabbixHandler } from '@xormon/service/alerting/zabbix.handler';
import { ZabbixIntegration } from '@entity/zabbixIntegration.entity';
import { SqlCommandsTask } from './sqlCommand.task';
import { HostcfgRelation } from "../entity/hostcfgRelation.entity";
import { PingService } from '../service/alerting/ping.service';
import { ItemIp } from "../entity/itemIp.entity";
import { ItemInterface } from "../entity/itemInterface.entity";
import { SnapshotEntity } from "../entity/snapshot.entity";

let providers: any[] = [HeatmapTask, CleanupTask, AlertTask, ExporterTask, TopTask, ReporterTask, MonitoringTask, AggregationTask, LogTask, CustomTask, PredictionTask, OSAgentTask, StuckJobTask, TaskQueueService, HealthStatusTask, MailService, AlertHandler, PingService, SnmpHandler, ServiceNowHandler, CustomIntegrationsHandler, ZabbixHandler, RemapChangedStandalonePowerAgentTask, InternalMonitoringTask, SqlCommandsTask, CustomLinkSyncTask];
if (App.isDemo()) {
  providers.push(DemoTask);
}

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: async (configService: ConfigService) => ({ ...configService.get('database') }),
    }),
    ConfigModule.forRoot({ isGlobal: true, load: [dbConfiguration, bucketConfiguration] }),
    ScheduleModule.forRoot(),
    HeatmapModule,
    TypeOrmModule.forFeature([
      HostCfg,
      Class,
      Subsystem,
      HwType,
      Microservice,
      Backend,
      ObjectItem,
      ItemRelation,
      ItemProperty,
      MicroserviceJobStatus,
      MicroserviceJob,
      HealthStatus,
      PingStatus,
      Alerting,
      AlertingLaunch,
      AlertingGroup,
      AlertingHwEmail,
      AlertingHistoryItem,
      AlertingHistory,
      Heatmap,
      HeatmapTier,
      HeatmapTierItem,
      Top,
      Export,
      CustomGroup,
      CustomGroupFolder,
      ReportFile,
      HealthStatusHistory,
      TargetDestination,
      TargetDestinationHostcfg,
      Report,
      HealthStatusMirror,
      HealthStatusMirrorRel,
      Aggregation,
      StorageMapping,
      HostcfgStatus,
      MailGroup,
      TaskQueue,
      HealthStatus,
      HealthStatusHistory,
      HwEventDeviceGroup,
      ZabbixIntegration,
      ItemPropertyChange,
      CustomTable,
      ProxySync,
      DeleteLater,
      LogAix,
      HostcfgRelation,
      ItemIp,
      ItemInterface,
      SnapshotEntity,
      CustomLink
    ]),
    MailModule,
    ArchitectureModule,
    CustomGroupModule,
  ],
  providers: providers

})
export class TaskServerModule { }
