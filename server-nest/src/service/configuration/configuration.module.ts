import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { HostCfg } from '@entity/hostcfg.entity';
import { HostcfgRelation } from '@entity/hostcfgRelation.entity';
import { ItemProperty } from '@entity/itemProperty.entity';
import { ItemRelation } from '@entity/itemRelation.entity';
import { MailGroup } from '@entity/mailGroup.entity';
import { MicroserviceJob } from '@entity/microserviceJobs.entity';
import { MicroserviceJobStatus } from '@entity/microserviceJobsStatus.entity';
import { MicroserviceVariables } from '@entity/microserviceVariables.entity';
import { ObjectItem } from '@entity/objectItem.entity';
import { AgentMapping } from '@entity/agentMapping.entity';
import { StorageMapping } from '@entity/storageMapping.entity';
import { TargetDestination } from '@entity/targetDestination.entity';
import { TargetDestinationHostcfg } from '@entity/targetDestinationHostcfg.entity';
import { MailModule } from '@xormon/mail/mail.module';
import { MetricsModule } from '../metrics/metrics.module';
import { ConfigurationController } from './configuration.controller';
import { TaskQueueController } from './taskQueue.controller';
import { ConfigurationService } from './configuration.service';
import { FabricService } from './fabric.service';
import { HostCfgService } from './hostCfg.service';
import { MailGroupService } from './mailgroup.service';
import { MicroserviceVariablesService } from './microserviceVariable.service';
import { ReloadGateway } from './reload.gateway';
import { StorageGroupDevice } from '@entity/storageGroupDevice.entity';
import { Top } from '@entity/top.entity';
import { Heatmap } from '@entity/heatmap.entity';
import { Microservice } from '@entity/microservice.entity';
import { MenuGroupService } from './menuGroup.service';
import { ItemPropertyChange } from '@entity/itemPropertyChange.entity';
import { ConfigurationChangesService } from './configurationChanges.service';
import { TaskQueue } from '@entity/taskQueue.entity';
import { User } from '@entity/user.entity';
import { ProxySync } from '@entity/proxySync.entity';
import { ItemPropertyChangeFilter } from '@entity/itemPropertyChangeFilter.entity';
import { ItemPropertyChangeFilterRule } from '@entity/itemPropertyChangeFilterRule.entity';
import { LLMModule } from '../llm/llm.module';
import { MicroservicesModule } from "../microservices/microservices.module";
import { ArchitectureModule } from '../architecture/architecture.module';
import { CustomLink } from '@entity/customLink.entity';
import { Colors } from '@entity/colors.entity';
import { AdminModifyGuard } from '@xormon/guard/adminModify.guard';
import { Subsystem } from '@xormon/entity/subsystem.entity';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forFeature([
      ObjectItem,
      ItemProperty,
      ItemRelation,
      HostCfg,
      MicroserviceJob,
      MicroserviceJobStatus,
      HostcfgRelation,
      AgentMapping,
      StorageMapping,
      TargetDestination,
      TargetDestinationHostcfg,
      MailGroup,
      MicroserviceVariables,
      StorageGroupDevice,
      Top,
      Heatmap,
      ItemPropertyChange,
      ItemPropertyChangeFilter,
      ItemPropertyChangeFilterRule,
      TaskQueue,
      User,
      ProxySync,
      Microservice,
      CustomLink,
      Colors,
      Subsystem
    ]),
    MailModule,
    MetricsModule,
    MicroservicesModule,
    LLMModule,
    ArchitectureModule
  ],
  controllers: [ConfigurationController, TaskQueueController],
  providers: [
    ConfigurationService,
    ReloadGateway,
    MicroserviceVariablesService,
    HostCfgService,
    FabricService,
    MailGroupService,
    MenuGroupService,
    ConfigurationChangesService,
    AdminModifyGuard
  ],
  exports: [TypeOrmModule, ConfigurationService, HostCfgService],
})
export class ConfigurationModule { }
