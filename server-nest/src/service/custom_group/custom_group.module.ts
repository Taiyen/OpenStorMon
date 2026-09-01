import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CustomGroup } from '@xormon/entity/customGroup.entity';
import { CustomGroupFolder } from '@xormon/entity/customGroupFolder.entity';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { ArchitectureModule } from '@xormon/service/architecture/architecture.module';
import { CustomGroupController } from './custom_group.controller';
import { CustomGroupService } from './custom_group.service';
import { CustomGroupFavorite } from '@xormon/entity/customGroupFavorite.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([CustomGroup, CustomGroupFolder, ObjectItem, CustomGroupFavorite]),
    ArchitectureModule
  ],
  controllers: [CustomGroupController],
  providers: [CustomGroupService],
  exports: [CustomGroupService],
})
export class CustomGroupModule { }
