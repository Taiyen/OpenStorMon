import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Heatmap } from '@entity/heatmap.entity';
import { HeatmapTier } from '@entity/heatmapTier.entity';
import { HeatmapTierItem } from '@entity/heatmapTierItem.entity';
import { ItemRelation } from '@entity/itemRelation.entity';
import { ObjectItem } from '@entity/objectItem.entity';
import { User } from '@entity/user.entity';
import { HeatmapController } from './heatmap.controller';
import { HeatmapService } from './heatmap.service';

@Module({
  imports: [TypeOrmModule.forFeature([Heatmap, HeatmapTier, HeatmapTierItem, ObjectItem, ItemRelation, User])],
  controllers: [HeatmapController],
  providers: [HeatmapService],
  exports: [],
})
export class HeatmapModule {}
