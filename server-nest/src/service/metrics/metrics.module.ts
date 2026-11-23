import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { HostCfg } from '@entity/hostcfg.entity';
import { ItemProperty } from '@entity/itemProperty.entity';
import { ObjectItem } from '@entity/objectItem.entity';
import { User } from '@entity/user.entity';
import { MetricsController } from './metrics.controller';
import { MetricsService } from './metrics.service';
import { MetricsTableService } from './metricsTable.service';
import { Aggregation } from '@entity/aggregation.entity';

@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true }), TypeOrmModule.forFeature([ItemProperty, ObjectItem, HostCfg, User, Aggregation])],
  controllers: [MetricsController],
  providers: [MetricsService, MetricsTableService],
  exports: [MetricsTableService],
})
export class MetricsModule {}
