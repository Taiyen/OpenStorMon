import { Module } from "@nestjs/common";
import { AlertingPublicController } from "./alerting.public.controller";
import { AlertingService } from "../../alerting/alerting.service";
import { TypeOrmModule } from "@nestjs/typeorm";
import { AlertingIntegration } from "@dto/alerting.dto";
import { ZabbixIntegration } from "@entity/zabbixIntegration.entity";
import { Class } from "@dto/architecture.dto";
import { ItemGroup, CustomGroup, CustomGroupFolder } from "@dto/customGroup.dto";
import { MailGroup } from "@dto/mailGroup.dto";
import { AgentMapping } from "@entity/agentMapping.entity";
import { Alerting } from "@entity/alerting.entity";
import { AlertingGroup } from "@entity/alertingGroup.entity";
import { AlertingHistory } from "@entity/alertingHistory.entity";
import { AlertingHistoryItem } from "@entity/alertingHistoryItem.entity";
import { AlertingHwEmail } from "@entity/alertingHwEmail.entity";
import { AlertingLaunch } from "@entity/alertingLaunch.entity";
import { HwEventDeviceGroup } from "@entity/deviceGroupHwAlerting.entity";
import { HealthStatus } from "@entity/healthStatus.entity";
import { HealthStatusHistory } from "@entity/healthStatusHistory.entity";
import { HwType } from "@entity/hwType.entity";
import { ItemProperty } from "@entity/itemProperty.entity";
import { ObjectItem } from "@entity/objectItem.entity";
import { PingStatus } from "@entity/pingStatus.entity";
import { User } from "@entity/user.entity";
import { HostCfg } from "@entity/hostcfg.entity";
import { AlertHandler } from "@xormon/service/alerting/alert.handler";
import { CustomIntegrationsHandler } from "@xormon/service/alerting/customIntegrations.handler";
import { ServiceNowHandler } from "@xormon/service/alerting/serviceNow.handler";
import { PingService } from "@xormon/service/alerting/ping.service";
import { SnmpHandler } from "@xormon/service/alerting/snmp.handler";
import { ZabbixHandler } from "@xormon/service/alerting/zabbix.handler";
import { MailModule } from "@xormon/mail/mail.module";
import { ArchitectureModule } from "@xormon/service/architecture/architecture.module";
import { CustomGroupModule } from "@xormon/service/custom_group/custom_group.module";
import { PublicItemResolver } from "../common/public-item.resolver";
import { AlertEventsPublicService } from "./alert-events.public.service";



@Module({
  imports: [
    TypeOrmModule.forFeature([
      ItemGroup,
      HwType,
      ObjectItem,
      MailGroup,
      CustomGroup,
      CustomGroupFolder,
      Class,
      HwEventDeviceGroup,
      AlertingIntegration,
      ZabbixIntegration,
      User,
      Alerting,
      AlertingLaunch,
      AlertingGroup,
      AlertingHwEmail,
      AlertingHistory,
      AlertingHistoryItem,
      HealthStatusHistory,
      HealthStatus,
      PingStatus,
      ItemProperty,
      AgentMapping,
      HostCfg
    ]),
    MailModule,
    ArchitectureModule,
    CustomGroupModule
  ],
  controllers: [AlertingPublicController],
  providers: [
    AlertingService,
    AlertHandler,
    PingService,
    SnmpHandler,
    ServiceNowHandler,
    CustomIntegrationsHandler,
    ZabbixHandler,
    AlertEventsPublicService,
    PublicItemResolver,
  ],
})
export class AlertingPublicModule { }