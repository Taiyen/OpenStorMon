import { MiddlewareConsumer, Module, NestModule, RequestMethod } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { ConfigurationController } from './configuration.controller';
import { ConfigurationService } from './configuration.service';
import dbConfiguration from './db.config';
import { TokenMiddleware } from '../middleware/token.middleware';
import { ItemProperty } from '@entity/itemProperty.entity';
import { ItemRelation } from '@entity/itemRelation.entity';
import { AgentMapping } from '@entity/agentMapping.entity';
import { StorageMapping } from '@entity/storageMapping.entity';
import { ObjectItem } from '@entity/objectItem.entity';
import { HealthStatus } from '@entity/healthStatus.entity';
import { HostcfgRelation } from '@entity/hostcfgRelation.entity';
import { Heatmap } from '@entity/heatmap.entity';
import { HostCfg } from '@entity/hostcfg.entity';
import { MetricsTableService } from '@xormon/service/metrics/metricsTable.service';
import { HealthStatusService } from './healthStatus.service';
import { HealthStatusController } from './healthStatus.controller';
import { HealthStatusMirror } from '@entity/healthStatusMirror.entity';
import { ConsistencyGroup } from '@entity/consistencyGroup.entity';
import { HealthStatusMirrorService } from './healtStatusMirror.service';
import { HealthStatusMirrorController } from './healthStatusMirror.controller';
import { HostcfgStatus } from '@entity/hostcfgStatus.entity';
import { MailModule } from '@xormon/mail/mail.module';
import { Setting } from '@entity/setting.entity';
import { AlertingHwEmail } from '@entity/alertingHwEmail.entity';
import { HealthStatusHistory } from '@entity/healthStatusHistory.entity';
import { MailGroup } from '@entity/mailGroup.entity';
import { Crypto } from '@xormon/service/configuration/Crypto';
import { Top } from '@entity/top.entity';
import { ProxyController } from './proxy.controller';
import { MappingService } from './mapping.service';
import { MappingController } from './mapping.controller';
import { HealthStatusMirrorRel } from '@entity/healthStatusMirrorRel.entity';
import { ConfigurationDetectionService } from './configurationDetection.service';
import { ItemPropertyChange } from '@entity/itemPropertyChange.entity';
import { HealthStatusMirrorRelSubscriber } from '@xormon/subscriber/hsMirror.subscriber';
import { ProxySync } from '@entity/proxySync.entity';
import { CustomTable } from '@entity/customTable.entity';
import { LogController } from './log.controller';
import { LogService } from './log.service';
import { LogAix } from '@entity/logAix.entity';
import { Log } from '@entity/log.entity';
import { ScheduleModule } from '@nestjs/schedule/dist/schedule.module';
import { SnapshotEntity } from '@entity/snapshot.entity';
import { ItemInterface } from '@entity/itemInterface.entity';
import { ItemIp } from '@entity/itemIp.entity';
import { EventController } from './event.controller';
import { EventService } from "./event.service";
import { Event } from "../entity/event.entity";
import { TaskQueueController } from '@xormon/service/configuration/taskQueue.controller';
import { AgentMappingCandidate } from '@entity/agentMappingCandidate.entity';
import { TaskQueue } from '@entity/taskQueue.entity';
import { CustomLink } from '@entity/customLink.entity';


const imports = [
  TypeOrmModule.forRootAsync({
    inject: [ConfigService],
    useFactory: async (configService: ConfigService) => ({ ...configService.get('database') }),
  }),
  TypeOrmModule.forFeature([
    ItemProperty,
    ItemPropertyChange,
    ItemRelation,
    ObjectItem,
    AgentMapping,
    StorageMapping,
    HostcfgRelation,
    HealthStatus,
    HealthStatusHistory,
    Heatmap,
    HostCfg,
    HealthStatusMirror,
    HealthStatusMirrorRel,
    ConsistencyGroup,
    HostcfgStatus,
    Setting,
    AlertingHwEmail,
    MailGroup,
    Crypto,
    Top,
    ProxySync,
    CustomTable,
    LogAix,
    Log,
    SnapshotEntity,
    ItemInterface,
    ItemIp,
    Event,
    TaskQueue,
    AgentMappingCandidate,
    CustomLink
  ]),
  MailModule,
  ConfigModule.forRoot({ isGlobal: true, load: [dbConfiguration] }),
  ScheduleModule.forRoot(),
];

@Module({
  imports: imports,
  controllers: [AppController, ConfigurationController, HealthStatusController, HealthStatusMirrorController, MappingController, ProxyController, LogController, EventController, TaskQueueController],
  providers: [AppService, ConfigurationService, ConfigurationDetectionService, MetricsTableService, HealthStatusService, HealthStatusMirrorService, MappingService, HealthStatusMirrorRelSubscriber, LogService, EventService],
})

export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply(TokenMiddleware)
      .forRoutes({ path: '*', method: RequestMethod.ALL });
  }
}
