import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Alerting } from '@entity/alerting.entity';
import { AlertingGroup } from '@entity/alertingGroup.entity';
import { AlertingHwEmail } from '@entity/alertingHwEmail.entity';
import { Class } from '@entity/class.entity';
import { CustomGroup } from '@entity/customGroup.entity';
import { CustomGroupFolder } from '@entity/customGroupFolder.entity';
import { HwType } from '@entity/hwType.entity';
import { MailGroup } from '@entity/mailGroup.entity';
import { ObjectItem } from '@entity/objectItem.entity';
import { MailModule } from '@xormon/mail/mail.module';
import { ArchitectureModule } from '@xormon/service/architecture/architecture.module';
import { CustomGroupModule } from '../custom_group/custom_group.module';
import { AlertingController } from './alerting.controller';
import { AlertingService } from './alerting.service';
import { HwEventDeviceGroup } from '@entity/deviceGroupHwAlerting.entity';
import { ItemGroup } from '@entity/itemGroup.entity';
import { AlertingHistory } from '@entity/alertingHistory.entity';
import { AlertingIntegration } from '@entity/alertingIntegrations.entity';
import { ZabbixIntegration } from '@entity/zabbixIntegration.entity';
import { User } from '@entity/user.entity';
import { HealthStatusHistory } from '@entity/healthStatusHistory.entity';
import { AlertHandler } from './alert.handler';
import { SnmpHandler } from './snmp.handler';
import { ServiceNowHandler } from './serviceNow.handler';
import { CustomIntegrationsHandler } from './customIntegrations.handler';
import { PingService } from './ping.service';
import { AlertingLaunch } from '@entity/alertingLaunch.entity';
import { AlertingHistoryItem } from '@entity/alertingHistoryItem.entity';
import { HealthStatus } from '@entity/healthStatus.entity';
import { ItemProperty } from '@entity/itemProperty.entity';
import { PingStatus } from '@entity/pingStatus.entity';
import { AgentMapping } from '@entity/agentMapping.entity';
import { ZabbixHandler } from './zabbix.handler';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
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
      AgentMapping
    ]),
    MailModule,
    ArchitectureModule,
    CustomGroupModule
  ],
  controllers: [AlertingController],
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
export class AlertingModule { }

