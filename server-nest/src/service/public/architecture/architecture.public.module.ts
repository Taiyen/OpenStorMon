import { Module } from '@nestjs/common';
import { ArchitectureModule } from '@xormon/service/architecture/architecture.module';
import { ArchitectureService } from '@xormon/service/architecture/architecture.service';
import { PropertyConditionFilter } from '../common/property-filter';
import { PublicItemResolver } from '../common/public-item.resolver';
import { ArchitecturePublicController } from './architecture.public.controller';
import { ItemsPublicService } from './items.public.service';
import { RelationsPublicService } from './relations.public.service';

@Module({
  imports: [
    ArchitectureModule
  ],
  controllers: [
    ArchitecturePublicController
  ],
  providers: [
    ArchitectureService,
    ItemsPublicService,
    RelationsPublicService,
    PublicItemResolver,
    PropertyConditionFilter,
  ],
  exports: [],
})
export class ArchitecturePublicModule {}
