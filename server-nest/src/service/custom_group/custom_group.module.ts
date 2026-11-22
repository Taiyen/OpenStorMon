import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CustomGroup } from '@entity/customGroup.entity';
import { CustomGroupFolder } from '@entity/customGroupFolder.entity';
import { ObjectItem } from '@entity/objectItem.entity';
import { ArchitectureModule } from '@xormon/service/architecture/architecture.module';
import { CustomGroupController } from './custom_group.controller';
import { CustomGroupService } from './custom_group.service';
import { CustomGroupFavorite } from '@entity/customGroupFavorite.entity';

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
