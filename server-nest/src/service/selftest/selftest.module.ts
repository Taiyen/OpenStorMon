import { Module } from '@nestjs/common';
import { SelftestController } from './selftest.controller';

@Module({
  controllers: [SelftestController],
})
export class SelftestModule {}
