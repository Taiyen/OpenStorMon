import { Module } from '@nestjs/common';
import { PublicItemResolver } from '../common/public-item.resolver';
import { HealthHistoryPublicController } from './health-history.public.controller';
import { HealthHistoryPublicService } from './health-history.public.service';

@Module({
  controllers: [HealthHistoryPublicController],
  providers: [HealthHistoryPublicService, PublicItemResolver],
})
export class HealthHistoryPublicModule {}
