import { Module } from "@nestjs/common";
import { AlertingPublicController } from "./alerting.public.controller";
import { AlertingService } from "../../alerting/alerting.service";
import { TypeOrmModule } from "@nestjs/typeorm";
import { AlertingIntegration } from "@xormon/common/alerting.dto";
import { ZabbixIntegration } from "@xormon/entity/zabbixIntegration.entity";
import { Class } from "@xormon/common/architecture.dto";
import { ItemGroup, CustomGroup, CustomGroupFolder } from "@xormon/common/customGroup.dto";
import { MailGroup } from "@xormon/common/mailGroup.dto";
import { AgentMapping } from "@xormon/entity/agentMapping.entity";
import { Alerting } from "@xormon/entity/alerting.entity";
import { AlertingGroup } from "@xormon/entity/alertingGroup.entity";
import { AlertingHistory } from "@xormon/entity/alertingHistory.entity";
import { AlertingHistoryItem } from "@xormon/entity/alertingHistoryItem.entity";
import { AlertingHwEmail } from "@xormon/entity/alertingHwEmail.entity";
import { AlertingLaunch } from "@xormon/entity/alertingLaunch.entity";
import { HwEventDeviceGroup } from "@xormon/entity/deviceGroupHwAlerting.entity";
import { HealthStatus } from "@xormon/entity/healthStatus.entity";
import { HealthStatusHistory } from "@xormon/entity/healthStatusHistory.entity";
import { HwType } from "@xormon/entity/hwType.entity";
import { ItemProperty } from "@xormon/entity/itemProperty.entity";
import { ObjectItem } from "@xormon/entity/objectItem.entity";
import { PingStatus } from "@xormon/entity/pingStatus.entity";
import { User } from "@xormon/entity/user.entity";
import { HostCfg } from "@xormon/entity/hostcfg.entity";
import { AlertHandler } from "@xormon/service/alerting/alert.handler";
import { CustomIntegrationsHandler } from "@xormon/service/alerting/customIntegrations.handler";
import { ServiceNowHandler } from "@xormon/service/alerting/serviceNow.handler";
import { PingService } from "@xormon/service/alerting/ping.service";
import { SnmpHandler } from "@xormon/service/alerting/snmp.handler";
import { ZabbixHandler } from "@xormon/service/alerting/zabbix.handler";
import { MailModule } from "@xormon/mail/mail.module";
import { ArchitectureModule } from "@xormon/service/architecture/architecture.module";
import { CustomGroupModule } from "@xormon/service/custom_group/custom_group.module";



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
    ZabbixHandler
  ],
})
export class AlertingPublicModule { }