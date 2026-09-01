import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Heatmap } from '@xormon/entity/heatmap.entity';
import { HeatmapTier } from '@xormon/entity/heatmapTier.entity';
import { HeatmapTierItem } from '@xormon/entity/heatmapTierItem.entity';
import { ItemRelation } from '@xormon/entity/itemRelation.entity';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { User } from '@xormon/entity/user.entity';
import { HeatmapController } from './heatmap.controller';
import { HeatmapService } from './heatmap.service';

@Module({
  imports: [TypeOrmModule.forFeature([Heatmap, HeatmapTier, HeatmapTierItem, ObjectItem, ItemRelation, User])],
  controllers: [HeatmapController],
  providers: [HeatmapService],
  exports: [],
})
export class HeatmapModule {}
