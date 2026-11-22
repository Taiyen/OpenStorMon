import { Module } from '@nestjs/common';
import { PublicItemResolver } from '../common/public-item.resolver';
import { AdvisorPublicController } from './advisor.public.controller';
import { AdvisorPublicService } from './advisor.public.service';

@Module({
  controllers: [AdvisorPublicController],
  providers: [AdvisorPublicService, PublicItemResolver],
})
export class AdvisorPublicModule {}
