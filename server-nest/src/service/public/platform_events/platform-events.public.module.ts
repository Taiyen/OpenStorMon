import { Module } from '@nestjs/common';
import { PublicItemResolver } from '../common/public-item.resolver';
import { PlatformEventsPublicController } from './platform-events.public.controller';
import { PlatformEventsPublicService } from './platform-events.public.service';

@Module({
  controllers: [PlatformEventsPublicController],
  providers: [PlatformEventsPublicService, PublicItemResolver],
})
export class PlatformEventsPublicModule {}
