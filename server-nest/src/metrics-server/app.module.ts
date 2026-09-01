import { MiddlewareConsumer, Module, NestModule, RequestMethod } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { ConfigurationController } from './configuration.controller';
import { ConfigurationService } from './configuration.service';
import dbConfiguration from './db.config';
import { TokenMiddleware } from '../middleware/token.middleware';
import { ItemProperty } from '@xormon/entity/itemProperty.entity';
import { ItemRelation } from '@xormon/entity/itemRelation.entity';
import { AgentMapping } from '@xormon/entity/agentMapping.entity';
import { StorageMapping } from '@xormon/entity/storageMapping.entity';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { HealthStatus } from '@xormon/entity/healthStatus.entity';
import { HostcfgRelation } from '@xormon/entity/hostcfgRelation.entity';
import { Heatmap } from '@xormon/entity/heatmap.entity';
import { HostCfg } from '@xormon/entity/hostcfg.entity';
import { MetricsTableService } from '@xormon/service/metrics/metricsTable.service';
import { HealthStatusService } from './healthStatus.service';
import { HealthStatusController } from './healthStatus.controller';
import { HealthStatusMirror } from '@xormon/entity/healthStatusMirror.entity';
import { ConsistencyGroup } from '@xormon/entity/consistencyGroup.entity';
import { HealthStatusMirrorService } from './healtStatusMirror.service';
import { HealthStatusMirrorController } from './healthStatusMirror.controller';
import { HostcfgStatus } from '@xormon/entity/hostcfgStatus.entity';
import { MailModule } from '@xormon/mail/mail.module';
import { Setting } from '@xormon/entity/setting.entity';
import { AlertingHwEmail } from '@xormon/entity/alertingHwEmail.entity';
import { HealthStatusHistory } from '@xormon/entity/healthStatusHistory.entity';
import { MailGroup } from '@xormon/entity/mailGroup.entity';
import { Crypto } from '@xormon/service/configuration/Crypto';
import { Top } from '@xormon/entity/top.entity';
import { ProxyController } from './proxy.controller';
import { MappingService } from './mapping.service';
import { MappingController } from './mapping.controller';
import { HealthStatusMirrorRel } from '@xormon/entity/healthStatusMirrorRel.entity';
import { ConfigurationDetectionService } from './configurationDetection.service';
import { ItemPropertyChange } from '@xormon/entity/itemPropertyChange.entity';
import { HealthStatusMirrorRelSubscriber } from '@xormon/subscriber/hsMirror.subscriber';
import { ProxySync } from '@xormon/entity/proxySync.entity';
import { CustomTable } from '@xormon/entity/customTable.entity';
import { LogController } from './log.controller';
import { LogService } from './log.service';
import { LogAix } from '@xormon/entity/logAix.entity';
import { Log } from '@xormon/entity/log.entity';
import { ScheduleModule } from '@nestjs/schedule/dist/schedule.module';
import { SnapshotEntity } from '@xormon/entity/snapshot.entity';
import { ItemInterface } from '@xormon/entity/itemInterface.entity';
import { ItemIp } from '@xormon/entity/itemIp.entity';
import { EventController } from './event.controller';
import { EventService } from "./event.service";
import { Event } from "../entity/event.entity";
import { TaskQueueController } from '@xormon/service/configuration/taskQueue.controller';
import { TaskQueue } from '@xormon/entity/taskQueue.entity';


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
    TaskQueue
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
