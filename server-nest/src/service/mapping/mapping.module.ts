import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ItemProperty } from '@xormon/entity/itemProperty.entity';
import { ItemRelation } from '@xormon/entity/itemRelation.entity';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { MappingController } from './mapping.controller';
import { MappingService } from './mapping.service';

@Module({
  imports: [TypeOrmModule.forFeature([ObjectItem, ItemProperty, ItemRelation])],
  controllers: [MappingController],
  providers: [MappingService],
  exports: [],
})
export class MappingModule {}
