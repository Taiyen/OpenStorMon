import { Module } from '@nestjs/common';
import { HostcfgPublicController } from './hostcfg.public.controller';
import { ConfigurationModule } from '@xormon/service/configuration/configuration.module';
import { HostCfgService } from '@xormon/service/configuration/hostCfg.service';
import { ConfigurationService } from '@xormon/service/configuration/configuration.service';
import { MenuGroupService } from '@xormon/service/configuration/menuGroup.service';
import { FabricService } from '@xormon/service/configuration/fabric.service';
import { MetricsModule } from '@xormon/service/metrics/metrics.module';
import { VendorModule } from '@xormon/service/vendor/vendor.module';

@Module({
  imports: [
    ConfigurationModule,
    MetricsModule,
    VendorModule
  ],
  controllers: [
    HostcfgPublicController
  ],
  providers: [
    MenuGroupService,
    FabricService,
  ],
  exports: [],
})
export class HostcfgPublicModule { }
