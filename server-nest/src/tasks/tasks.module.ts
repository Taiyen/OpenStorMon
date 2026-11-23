import { forwardRef, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Alerting } from '@entity/alerting.entity';
import { AlertingGroup } from '@entity/alertingGroup.entity';
import { AlertingHwEmail } from '@entity/alertingHwEmail.entity';
import { AlertingLaunch } from '@entity/alertingLaunch.entity';
import { Backend } from '@entity/backend.entity';
import { Class } from '@entity/class.entity';
import { CustomGroup } from '@entity/customGroup.entity';
import { CustomGroupFolder } from '@entity/customGroupFolder.entity';
import { Export } from '@entity/export.entity';
import { HealthStatus } from '@entity/healthStatus.entity';
import { HealthStatusHistory } from '@entity/healthStatusHistory.entity';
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
import { Subsystem } from '@entity/subsystem.entity';
import { TargetDestination } from '@entity/targetDestination.entity';
import { TargetDestinationHostcfg } from '@entity/targetDestinationHostcfg.entity';
import { Top } from '@entity/top.entity';
import { MailModule } from '@xormon/mail/mail.module';
import { ArchitectureModule } from '@xormon/service/architecture/architecture.module';
import { CustomGroupModule } from '@xormon/service/custom_group/custom_group.module';
import { BackendTask } from './backend.service';
import { MicroservicesTask } from './microservices.service';
import { MicroserviceVariables } from '@entity/microserviceVariables.entity';
import { PM } from '@xormon/service/configuration/PM';
import { HwEventDeviceGroup } from '@entity/deviceGroupHwAlerting.entity';
import { HealthStatusMirrorRel } from '@entity/healthStatusMirrorRel.entity';
import { LimitTask } from './limit.service';
import { AppModule } from '@xormon/app.module';

let providers: any[] = PM.isRunning() && PM.isMasterBackend ? [MicroservicesTask, BackendTask, LimitTask] : [];

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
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
      Alerting,
      AlertingLaunch,
      AlertingGroup,
      Heatmap,
      HeatmapTier,
      HeatmapTierItem,
      Top,
      Export,
      Report,
      CustomGroup,
      CustomGroupFolder,
      ReportFile,
      HealthStatusHistory,
      AlertingHwEmail,
      TargetDestination,
      TargetDestinationHostcfg,
      MicroserviceVariables,
      HwEventDeviceGroup,
      HealthStatusMirrorRel
    ]),
    MailModule,
    ArchitectureModule,
    CustomGroupModule,
    forwardRef(() => AppModule)
  ],
  providers: providers,
})
export class TasksModule { }
