import { Module } from '@nestjs/common';
import { PublicItemResolver } from '../common/public-item.resolver';
import { DataStatusPublicController } from './data-status.public.controller';
import { DataStatusPublicService } from './data-status.public.service';

@Module({
  controllers: [DataStatusPublicController],
  providers: [DataStatusPublicService, PublicItemResolver],
})
export class DataStatusPublicModule {}
