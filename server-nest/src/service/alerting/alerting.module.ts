import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Alerting } from '@xormon/entity/alerting.entity';
import { AlertingGroup } from '@xormon/entity/alertingGroup.entity';
import { AlertingHwEmail } from '@xormon/entity/alertingHwEmail.entity';
import { Class } from '@xormon/entity/class.entity';
import { CustomGroup } from '@xormon/entity/customGroup.entity';
import { CustomGroupFolder } from '@xormon/entity/customGroupFolder.entity';
import { HwType } from '@xormon/entity/hwType.entity';
import { MailGroup } from '@xormon/entity/mailGroup.entity';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { MailModule } from '@xormon/mail/mail.module';
import { ArchitectureModule } from '@xormon/service/architecture/architecture.module';
import { CustomGroupModule } from '../custom_group/custom_group.module';
import { AlertingController } from './alerting.controller';
import { AlertingService } from './alerting.service';
import { HwEventDeviceGroup } from '@xormon/entity/deviceGroupHwAlerting.entity';
import { ItemGroup } from '@xormon/entity/itemGroup.entity';
import { AlertingHistory } from '@xormon/entity/alertingHistory.entity';
import { AlertingIntegration } from '@xormon/entity/alertingIntegrations.entity';
import { ZabbixIntegration } from '@xormon/entity/zabbixIntegration.entity';
import { User } from '@xormon/entity/user.entity';
import { HealthStatusHistory } from '@xormon/entity/healthStatusHistory.entity';
import { AlertHandler } from './alert.handler';
import { SnmpHandler } from './snmp.handler';
import { ServiceNowHandler } from './serviceNow.handler';
import { CustomIntegrationsHandler } from './customIntegrations.handler';
import { PingService } from './ping.service';
import { AlertingLaunch } from '@xormon/entity/alertingLaunch.entity';
import { AlertingHistoryItem } from '@xormon/entity/alertingHistoryItem.entity';
import { HealthStatus } from '@xormon/entity/healthStatus.entity';
import { ItemProperty } from '@xormon/entity/itemProperty.entity';
import { PingStatus } from '@xormon/entity/pingStatus.entity';
import { AgentMapping } from '@xormon/entity/agentMapping.entity';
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

