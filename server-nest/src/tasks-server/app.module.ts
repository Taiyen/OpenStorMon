import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Class, Subsystem } from '@xormon/common/architecture.dto';
import bucketConfiguration from '@xormon/config/bucket.config';
import dbConfiguration from '@xormon/config/db.config';
import { Alerting } from '@xormon/entity/alerting.entity';
import { AlertingGroup } from '@xormon/entity/alertingGroup.entity';
import { AlertingHwEmail } from '@xormon/entity/alertingHwEmail.entity';
import { AlertingLaunch } from '@xormon/entity/alertingLaunch.entity';
import { Backend } from '@xormon/entity/backend.entity';
import { CustomGroup } from '@xormon/entity/customGroup.entity';
import { CustomGroupFolder } from '@xormon/entity/customGroupFolder.entity';
import { HealthStatus } from '@xormon/entity/healthStatus.entity';
import { PingStatus } from '@xormon/entity/pingStatus.entity';
import { HealthStatusHistory } from '@xormon/entity/healthStatusHistory.entity';
import { HealthStatusMirror } from '@xormon/entity/healthStatusMirror.entity';
import { Heatmap } from '@xormon/entity/heatmap.entity';
import { HeatmapTier } from '@xormon/entity/heatmapTier.entity';
import { HeatmapTierItem } from '@xormon/entity/heatmapTierItem.entity';
import { HostCfg } from '@xormon/entity/hostcfg.entity';
import { HwType } from '@xormon/entity/hwType.entity';
import { ItemProperty } from '@xormon/entity/itemProperty.entity';
import { ItemRelation } from '@xormon/entity/itemRelation.entity';
import { Microservice } from '@xormon/entity/microservice.entity';
import { MicroserviceJob } from '@xormon/entity/microserviceJobs.entity';
import { MicroserviceJobStatus } from '@xormon/entity/microserviceJobsStatus.entity';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { Report } from '@xormon/entity/report.entity';
import { ReportFile } from '@xormon/entity/reportFile.entity';
import { TargetDestination } from '@xormon/entity/targetDestination.entity';
import { TargetDestinationHostcfg } from '@xormon/entity/targetDestinationHostcfg.entity';
import { Top } from '@xormon/entity/top.entity';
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
import { Aggregation } from '@xormon/entity/aggregation.entity';
import { StorageMapping } from '@xormon/entity/storageMapping.entity';
import { OSAgentTask } from './os-agent.task';
import { Export } from '@xormon/entity/export.entity';
import { HostcfgStatus } from '@xormon/entity/hostcfgStatus.entity';
import { StuckJobTask } from './stuckJob.task';
import { MailGroup } from '@xormon/entity/mailGroup.entity';
import { TaskQueue } from '@xormon/entity/taskQueue.entity';
import { TaskQueueService } from './taskQueue.service';
import { HealthStatusTask } from './healthStatus.task';
import { MailService } from '@xormon/mail/mail.service';
import { HealthStatusMirrorRel } from '@xormon/entity/healthStatusMirrorRel.entity';
import { AlertingHistory } from '@xormon/entity/alertingHistory.entity';
import { AlertingHistoryItem } from '@xormon/entity/alertingHistoryItem.entity';
import { HwEventDeviceGroup } from '@xormon/entity/deviceGroupHwAlerting.entity';
import { CustomIntegrationsHandler } from '../service/alerting/customIntegrations.handler';
import { ItemPropertyChange } from '@xormon/entity/itemPropertyChange.entity';
import { CustomTable } from '@xormon/entity/customTable.entity';
import { ProxySync } from '@xormon/entity/proxySync.entity';
import { DeleteLater } from '@xormon/entity/deleteLater.entity';
import { InternalMonitoringTask } from './internalMonitoring.task';
import { LogAix } from '@xormon/entity/logAix.entity';
import { AlertHandler } from '@xormon/service/alerting/alert.handler';
import { ZabbixHandler } from '@xormon/service/alerting/zabbix.handler';
import { ZabbixIntegration } from '@xormon/entity/zabbixIntegration.entity';
import { SqlCommandsTask } from './sqlCommand.task';
import { HostcfgRelation } from "../entity/hostcfgRelation.entity";
import { PingService } from '../service/alerting/ping.service';
import { ItemIp } from "../entity/itemIp.entity";
import { ItemInterface } from "../entity/itemInterface.entity";
import { SnapshotEntity } from "../entity/snapshot.entity";

let providers: any[] = [HeatmapTask, CleanupTask, AlertTask, ExporterTask, TopTask, ReporterTask, MonitoringTask, AggregationTask, LogTask, CustomTask, PredictionTask, OSAgentTask, StuckJobTask, TaskQueueService, HealthStatusTask, MailService, AlertHandler, PingService, SnmpHandler, ServiceNowHandler, CustomIntegrationsHandler, ZabbixHandler, RemapChangedStandalonePowerAgentTask, InternalMonitoringTask, SqlCommandsTask];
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
      CleanupTask,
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
      SnapshotEntity
    ]),
    MailModule,
    ArchitectureModule,
    CustomGroupModule,
  ],
  providers: providers

})
export class TaskServerModule { }
