import { Module } from '@nestjs/common';
import { ExporterModule } from '@xormon/service/exporter/exporter.module';
import { ExporterService } from '@xormon/service/exporter/exporter.service';
import { PropertyConditionFilter } from '../common/property-filter';
import { PublicItemResolver } from '../common/public-item.resolver';
import { AggregateScopePublicService } from './aggregate-scope.public.service';
import { ConfigurationPublicService } from './configuration.public.service';
import { ExporterPublicController } from './exporter.public.controller';

@Module({
  imports: [
    ExporterModule
  ],
  controllers: [
    ExporterPublicController
  ],
  providers: [
    ExporterService,
    AggregateScopePublicService,
    ConfigurationPublicService,
    PublicItemResolver,
    PropertyConditionFilter,
  ],
  exports: [],
})
export class ExporterPublicModule {}
