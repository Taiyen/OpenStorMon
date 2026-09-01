import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { HostCfg } from '@xormon/entity/hostcfg.entity';
import { User } from '@xormon/entity/user.entity';
import { ImportController } from './import.controller';
import { MetricsModule } from "../metrics/metrics.module";


@Module({
  imports: [
    TypeOrmModule.forFeature([HostCfg, User]),
    MetricsModule
  ],
  controllers: [ImportController],
  providers: [],
  exports: [],
})

export class ImportModule { }
