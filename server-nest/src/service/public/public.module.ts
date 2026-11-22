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
// Replaces the old LLMPublicModule: both would otherwise serve the same MCP route.
import { PyxbotMcpPublicModule } from '../pyxbotagent-bridge/mcp/pyxbot-mcp.public.module';
import { AuditPublicModule } from './audit/audit.public.module';
import { CmdbPublicModule } from "./cmdb/cmdb.public.module";
import { CustomTablePublicModule } from "./custom_table/custom_table.public.module";
import { CustomGroupPublicModule } from './custom_group/custom_group.public.module';
import { AdvisorPublicModule } from './advisor/advisor.public.module';
import { LogPublicModule } from './log/log.public.module';
import { OsAgentsPublicModule } from './os_agents/os-agents.public.module';
import { ConfigurationChangesPublicModule } from './configuration_changes/configuration-changes.public.module';
import { PlatformEventsPublicModule } from './platform_events/platform-events.public.module';
import { HealthHistoryPublicModule } from './health_history/health-history.public.module';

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
    PyxbotMcpPublicModule,
    AuditPublicModule,
    CmdbPublicModule,
    CustomTablePublicModule,
    CustomGroupPublicModule,
    AdvisorPublicModule,
    LogPublicModule,
    OsAgentsPublicModule,
    ConfigurationChangesPublicModule,
    PlatformEventsPublicModule,
    HealthHistoryPublicModule,
  ],
  controllers: [
    PublicController
  ],
  providers: [],
  exports: [],
})
export class PublicModule { }
