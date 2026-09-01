import { Module } from '@nestjs/common';
import { ArchitecturePublicModule } from './architecture/architecture.public.module';
import { ExporterPublicModule } from './exporter/exporter.public.module';
import { HealthStatusPublicModule } from './health_status/healthStatus.public.module';
import { PublicController } from './public.controller';
import { ReporterPublicModule } from './reporter/reporter.public.module';
import { HostcfgPublicModule } from './hostcfg/hostcfg.public.module';
import { TagPublicModule } from './tags/tag.public.module';
import { AclPublicModule } from './acl/acl.public.module';
import { AliasPublicModule } from './aliases/alias.public.module';
import { CertificatePublicModule } from './certificate/certificate.public.module';
import { AlertingPublicModule } from './alerting/alerting.public.module';
import { LLMPublicModule } from "./llm/llm.public.module";
import { AuditPublicModule } from './audit/audit.public.module';
import { CmdbPublicModule } from "./cmdb/cmdb.public.module";
import { CustomTablePublicModule } from "./custom_table/custom_table.public.module";

@Module({
  imports: [
    ArchitecturePublicModule,
    ExporterPublicModule,
    ReporterPublicModule,
    HealthStatusPublicModule,
    HostcfgPublicModule,
    TagPublicModule,
    AclPublicModule,
    AliasPublicModule,
    CertificatePublicModule,
    AlertingPublicModule,
    LLMPublicModule,
    AuditPublicModule,
    CmdbPublicModule,
    CustomTablePublicModule
  ],
  controllers: [
    PublicController
  ],
  providers: [],
  exports: [],
})
export class PublicModule { }
