import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { HostCfg } from '@xormon/entity/hostcfg.entity';
import { ItemProperty } from '@xormon/entity/itemProperty.entity';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { User } from '@xormon/entity/user.entity';
import { MetricsController } from './metrics.controller';
import { MetricsService } from './metrics.service';
import { MetricsTableService } from './metricsTable.service';
import { Aggregation } from '@xormon/entity/aggregation.entity';

@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true }), TypeOrmModule.forFeature([ItemProperty, ObjectItem, HostCfg, User, Aggregation])],
  controllers: [MetricsController],
  providers: [MetricsService, MetricsTableService],
  exports: [MetricsTableService],
})
export class MetricsModule {}
