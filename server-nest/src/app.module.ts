import { ClassSerializerInterceptor, MiddlewareConsumer, Module, NestModule, RequestMethod } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD, APP_INTERCEPTOR, Reflector } from '@nestjs/core';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { ScheduleModule } from '@nestjs/schedule';
import { ServeStaticModule } from '@nestjs/serve-static';
import { TypeOrmModule } from '@nestjs/typeorm';
import { join } from 'path';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import bucketConfiguration from './config/bucket.config';
import dbConfiguration from './config/db.config';
import { Backend } from './entity/backend.entity';
import { ObjectItem } from './entity/objectItem.entity';
import { RolesGuard } from './guard/roles.guard';
import { DemoMiddleware } from './middleware/demo.middleware';
import { RegenerateCookieMiddleware } from './middleware/regenerateCookie.middleware';
import { TokenMiddleware } from './middleware/token.middleware';
import { ACLModule } from './service/acl/acl.module';
import { ApisModule } from './service/apis/apis.module';
import { ArchitectureModule } from './service/architecture/architecture.module';
import { AuditModule } from './service/audit/audit.module';
import { ConfigurationModule } from './service/configuration/configuration.module';
import { CustomGroupModule } from './service/custom_group/custom_group.module';
import { OtelModule } from './service/otel/otel.module';
import { DashboardModule } from './service/dashboard/dashboard.module';
import { ExporterModule } from './service/exporter/exporter.module';
import { HealthStatusModule } from './service/health_status/healthStatus.module';
import { HeatmapModule } from './service/heatmap/heatmap.module';
import { LdapModule } from './service/ldap/ldap.module';
import { LogModule } from './service/log/log.module';
import { MappingModule } from './service/mapping/mapping.module';
import { MenuModule } from './service/menu/menu.module';
import { MessagesModule } from './service/messages/messages.module';
import { MetricsModule } from './service/metrics/metrics.module';
import { MicroservicesModule } from './service/microservices/microservices.module';
import { ReporterModule } from './service/reporter/reporter.module';
import { SearchModule } from './service/search/search.module';
import { StorageGroupModule } from './service/storage_group/storage_group.module';
import { TokenModule } from './service/token/token.module';
import { UsersModule } from './service/users/users.module';
import { TasksModule } from './tasks/tasks.module';
import { TagModule } from './service/tag/tag.module';
import { PublicModule } from './service/public/public.module';
import { PublicApiMiddleware } from './middleware/publicApi.middleware';
import { FreeVersionMiddleware } from './middleware/freeVersion.middleware';
import { LockedUserMiddleware } from './middleware/locked.middleware';
import { SessionMiddleware } from './middleware/session.middleware';
import { OriginMiddleware } from './middleware/origin.middleware';
import { SessionModule } from './service/session/session.module';
import { PM } from './service/configuration/PM';
import { AlertingModule } from './service/alerting/alerting.module';
import { CustomTaskModule } from './service/custom_task/custom_task.module';
import { ImportModule } from './service/import/import.module';
import { App } from './service/configuration/App';
import { DebugModule } from './service/debug/debug.module';
import { ServerGroupModule } from './service/server_group/serverGroup.module';
import { ConfPorterModule } from './service/confporter/confporter.module';
import { createDataSourceNoInit } from './config/dataSource';
import { MicroserviceVariables } from './entity/microserviceVariables.entity';
import { HealthModule } from './health/health.module';
import { LLMModule } from './service/llm/llm.module';
import { PyxbotAgentBridgeModule } from './service/pyxbotagent-bridge/pyxbotagent-bridge.module';
import { EventModule } from './service/event/event.module';
import { FolderGroupModule } from "./service/folder_group/folder_group.module";
import { VendorModule } from './service/vendor/vendor.module';
import { SelftestModule } from './service/selftest/selftest.module';

const imports = [
  TypeOrmModule.forRootAsync({
    inject: [ConfigService],
    useFactory: async (configService: ConfigService) => ({ ...configService.get('database') }),
    dataSourceFactory: createDataSourceNoInit // required for @Transactional
  }),
  ConfigModule.forRoot({ isGlobal: true, load: [dbConfiguration, bucketConfiguration] }),
  ScheduleModule.forRoot(),
  ArchitectureModule,
  SessionModule,
  TokenModule,
  LogModule,
  SelftestModule,
  MetricsModule,
  ConfigurationModule,
  HealthStatusModule,
  MicroservicesModule,
  ApisModule,
  MenuModule,
  UsersModule,
  ACLModule,
  EventEmitterModule.forRoot({
    maxListeners: 30
  }),
  MessagesModule,
  CustomGroupModule,
  OtelModule,
  DashboardModule,
  SearchModule,
  ExporterModule,
  MappingModule,
  AuditModule,
  StorageGroupModule,
  FolderGroupModule,
  HeatmapModule,
  ReporterModule,
  LdapModule,
  PublicModule,
  TagModule,
  AlertingModule,
  CustomTaskModule,
  ImportModule,
  ServerGroupModule,
  ConfPorterModule,
  LLMModule,
  PyxbotAgentBridgeModule,
  EventModule,
  VendorModule,
  TypeOrmModule.forFeature([Backend, ObjectItem, MicroserviceVariables]),
  HealthModule,
];

if (!PM.isRunning() || PM.isMasterBackend()) {
  imports.push(TasksModule);
}

if (!App.isProduction()) {
  imports.push(DebugModule);
}

/** `assets/<name>-<contenthash>.<ext>[.map]` as emitted by the UI build. */
const HASHED_ASSET = /[/\\]assets[/\\][^/\\]+-[A-Za-z0-9_-]{8,}\.[a-z0-9]+(\.map)?(\.br|\.gz)?$/;

// docasne, pak resit globalne
const fs = require('fs');
if (fs.existsSync('./client/')) {
  imports.push(
    ServeStaticModule.forRoot({
      rootPath: join(__dirname, '..', 'client'),
      exclude: ['/api/{*splat}'],
      serveStaticOptions: {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('index.html')) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          } else if (HASHED_ASSET.test(filePath)) {
            // year cache
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      },
    })
  );
}

@Module({
  imports: imports,
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
    {
      provide: APP_INTERCEPTOR,
      useFactory: (reflector: Reflector) => new ClassSerializerInterceptor(reflector, { excludePrefixes: ['_'] }),
      inject: [Reflector]
    }
  ],
  exports: [
    AppService
  ]
})

export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply(OriginMiddleware)
      .exclude({ path: 'api/public/{*splat}', method: RequestMethod.ALL })
      .forRoutes({ path: 'api/{*splat}', method: RequestMethod.ALL });

    consumer
      .apply(SessionMiddleware)
      .exclude(
        { path: 'api/session/{*splat}', method: RequestMethod.ALL },
        { path: 'api/oidc/{*splat}', method: RequestMethod.ALL },
        { path: 'api/token/{*splat}', method: RequestMethod.ALL },
        { path: 'api/info', method: RequestMethod.ALL },
        { path: 'api/public/{*splat}', method: RequestMethod.ALL },
        { path: 'api/debug/{*splat}', method: RequestMethod.ALL },
        { path: '/api/configuration/v1/microservices/variables', method: RequestMethod.GET },
        { path: 'api/welcome', method: RequestMethod.GET },
        { path: 'api/users/v1/change-password', method: RequestMethod.PUT },
        { path: 'api/password-policy', method: RequestMethod.GET },
      )
      .forRoutes({ path: 'api/{*splat}', method: RequestMethod.ALL });

    consumer
      .apply(TokenMiddleware)
      .exclude(
        { path: 'api/session/{*splat}', method: RequestMethod.ALL },
        { path: 'api/oidc/{*splat}', method: RequestMethod.ALL },
        { path: 'api/token/{*splat}', method: RequestMethod.ALL },
        { path: 'api/info', method: RequestMethod.ALL },
        { path: 'api/public/{*splat}', method: RequestMethod.ALL },
        { path: 'api/debug/{*splat}', method: RequestMethod.ALL },
        { path: '/api/configuration/v1/microservices/variables', method: RequestMethod.GET },
        { path: 'api/welcome', method: RequestMethod.GET },
        { path: 'api/password-policy', method: RequestMethod.GET },
        { path: 'api/users/v1/change-password', method: RequestMethod.PUT },
      )
      .forRoutes({ path: 'api/{*splat}', method: RequestMethod.ALL });

    consumer
      .apply(RegenerateCookieMiddleware)
      .exclude(
        { path: 'api/session/{*splat}', method: RequestMethod.ALL },
        { path: 'api/oidc/{*splat}', method: RequestMethod.ALL },
        { path: 'api/token/{*splat}', method: RequestMethod.ALL },
        { path: 'api/info', method: RequestMethod.ALL },
        { path: 'api/public/{*splat}', method: RequestMethod.ALL },
        { path: 'api/debug/{*splat}', method: RequestMethod.ALL },
        { path: 'api/metrics/v{*version}/data/timeseries', method: RequestMethod.ALL }
      )
      .forRoutes({ path: 'api/{*splat}', method: RequestMethod.ALL });

    consumer
      .apply(PublicApiMiddleware)
      .exclude(
        { path: 'api/public/v1/auth', method: RequestMethod.ALL }
      )
      .forRoutes({ path: 'api/public/{*splat}', method: RequestMethod.ALL });

    consumer
      .apply(FreeVersionMiddleware)
      .forRoutes({ path: 'api/public/{*splat}', method: RequestMethod.ALL });

    if (process.env['APP_DEMO']) {
      consumer
        .apply(DemoMiddleware)
        .exclude(
          { path: 'api/session/{*splat}', method: RequestMethod.ALL },
          { path: 'api/token/v1/generate', method: RequestMethod.ALL },
          { path: 'api/token/v1/refresh', method: RequestMethod.ALL },
          { path: 'api/token/v1/remove', method: RequestMethod.ALL },
          { path: 'api/reporter/v1/reports/:report_id/generate', method: RequestMethod.POST },
          { path: 'api/metrics/v{*version}/data/timeseries', method: RequestMethod.ALL },
          { path: 'api/architecture/v1/labels', method: RequestMethod.ALL },
          { path: 'api/dashboard/v1/graph/find', method: RequestMethod.ALL },
          { path: 'api/menu/v1/top', method: RequestMethod.ALL },
          { path: 'api/menu/v1/overview', method: RequestMethod.ALL },
          { path: 'api/menu/v1/topology', method: RequestMethod.ALL },
          { path: 'api/metrics/v1/data/prediction', method: RequestMethod.ALL },
          { path: 'api/menu/v1/table', method: RequestMethod.POST },
          { path: 'api/search/v1/recently_searched/add', method: RequestMethod.POST },
          { path: 'api/search/v1/recently_searched/delete', method: RequestMethod.POST },
          { path: 'api/dashboard/v1/item/find', method: RequestMethod.POST },
        )
        .forRoutes(
          { path: 'api/{*splat}', method: RequestMethod.POST },
          { path: 'api/{*splat}', method: RequestMethod.PUT },
          { path: 'api/{*splat}', method: RequestMethod.DELETE }
        );
    }

    if (!process.env['APP_DEMO']) {
      consumer
        .apply(LockedUserMiddleware)
        .forRoutes(
          { path: 'api/session/v1/login', method: RequestMethod.POST },
          { path: 'api/public/v1/auth', method: RequestMethod.POST },
          { path: 'api/token/v1/generate', method: RequestMethod.POST },
        );
    }
  }
}
