import { Module } from '@nestjs/common';
import { GlobalStatusPublicController } from './global-status.public.controller';

@Module({
  controllers: [GlobalStatusPublicController],
})
export class GlobalStatusPublicModule {}
