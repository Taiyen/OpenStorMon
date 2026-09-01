import { forwardRef, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Alerting } from '@xormon/entity/alerting.entity';
import { AlertingGroup } from '@xormon/entity/alertingGroup.entity';
import { AlertingHwEmail } from '@xormon/entity/alertingHwEmail.entity';
import { AlertingLaunch } from '@xormon/entity/alertingLaunch.entity';
import { Backend } from '@xormon/entity/backend.entity';
import { Class } from '@xormon/entity/class.entity';
import { CustomGroup } from '@xormon/entity/customGroup.entity';
import { CustomGroupFolder } from '@xormon/entity/customGroupFolder.entity';
import { Export } from '@xormon/entity/export.entity';
import { HealthStatus } from '@xormon/entity/healthStatus.entity';
import { HealthStatusHistory } from '@xormon/entity/healthStatusHistory.entity';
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
import { Subsystem } from '@xormon/entity/subsystem.entity';
import { TargetDestination } from '@xormon/entity/targetDestination.entity';
import { TargetDestinationHostcfg } from '@xormon/entity/targetDestinationHostcfg.entity';
import { Top } from '@xormon/entity/top.entity';
import { MailModule } from '@xormon/mail/mail.module';
import { ArchitectureModule } from '@xormon/service/architecture/architecture.module';
import { CustomGroupModule } from '@xormon/service/custom_group/custom_group.module';
import { BackendTask } from './backend.service';
import { MicroservicesTask } from './microservices.service';
import { MicroserviceVariables } from '@xormon/entity/microserviceVariables.entity';
import { PM2 } from '@xormon/service/configuration/PM2';
import { HwEventDeviceGroup } from '@xormon/entity/deviceGroupHwAlerting.entity';
import { HealthStatusMirrorRel } from '@xormon/entity/healthStatusMirrorRel.entity';
import { LimitTask } from './limit.service';
import { AppModule } from '@xormon/app.module';

let providers:any[] = PM2.isRunning() && PM2.isMasterBackend ? [MicroservicesTask, BackendTask, LimitTask] : [];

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
export class TasksModule {}
