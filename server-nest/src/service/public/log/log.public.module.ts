import { Module } from '@nestjs/common';
import { LogModule } from '../../log/log.module';
import { PublicItemResolver } from '../common/public-item.resolver';
import { LogPublicController } from './log.public.controller';
import { LogPublicService } from './log.public.service';

@Module({
  imports: [LogModule],
  controllers: [LogPublicController],
  providers: [LogPublicService, PublicItemResolver],
})
export class LogPublicModule {}
