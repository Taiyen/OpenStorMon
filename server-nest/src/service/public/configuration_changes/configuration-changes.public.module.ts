import { Module } from '@nestjs/common';
import { PublicItemResolver } from '../common/public-item.resolver';
import { ConfigurationChangesPublicController } from './configuration-changes.public.controller';
import { ConfigurationChangesPublicService } from './configuration-changes.public.service';

@Module({
  controllers: [ConfigurationChangesPublicController],
  providers: [ConfigurationChangesPublicService, PublicItemResolver],
})
export class ConfigurationChangesPublicModule {}
