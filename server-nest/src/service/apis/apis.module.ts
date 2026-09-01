import { Module } from '@nestjs/common';
import { ApisController } from './apis.controller';

@Module({
  imports: [],
  controllers: [ApisController],
  providers: [],
  exports: [],
})
export class ApisModule {}
