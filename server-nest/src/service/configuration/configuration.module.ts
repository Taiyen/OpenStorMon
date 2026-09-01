import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { HostCfg } from '@xormon/entity/hostcfg.entity';
import { HostcfgRelation } from '@xormon/entity/hostcfgRelation.entity';
import { ItemProperty } from '@xormon/entity/itemProperty.entity';
import { ItemRelation } from '@xormon/entity/itemRelation.entity';
import { MailGroup } from '@xormon/entity/mailGroup.entity';
import { MicroserviceJob } from '@xormon/entity/microserviceJobs.entity';
import { MicroserviceJobStatus } from '@xormon/entity/microserviceJobsStatus.entity';
import { MicroserviceVariables } from '@xormon/entity/microserviceVariables.entity';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { AgentMapping } from '@xormon/entity/agentMapping.entity';
import { StorageMapping } from '@xormon/entity/storageMapping.entity';
import { TargetDestination } from '@xormon/entity/targetDestination.entity';
import { TargetDestinationHostcfg } from '@xormon/entity/targetDestinationHostcfg.entity';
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
import { StorageGroupDevice } from '@xormon/entity/storageGroupDevice.entity';
import { Top } from '@xormon/entity/top.entity';
import { Heatmap } from '@xormon/entity/heatmap.entity';
import { Microservice } from '@xormon/entity/microservice.entity';
import { MenuGroupService } from './menuGroup.service';
import { ItemPropertyChange } from '@xormon/entity/itemPropertyChange.entity';
import { ConfigurationChangesService } from './configurationChanges.service';
import { TaskQueue } from '@xormon/entity/taskQueue.entity';
import { User } from '@xormon/entity/user.entity';
import { ProxySync } from '@xormon/entity/proxySync.entity';
import { ItemPropertyChangeFilter } from '@xormon/entity/itemPropertyChangeFilter.entity';
import { ItemPropertyChangeFilterRule } from '@xormon/entity/itemPropertyChangeFilterRule.entity';
import { LLMModule } from '../llm/llm.module';
import { MicroservicesModule } from "../microservices/microservices.module";
import { ArchitectureModule } from '../architecture/architecture.module';
import { CustomLink } from '@xormon/entity/customLink.entity';
import { Colors } from '@xormon/entity/colors.entity';
import { AdminModifyGuard } from '@xormon/guard/adminModify.guard';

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
      Colors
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
