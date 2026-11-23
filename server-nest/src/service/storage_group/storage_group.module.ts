import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ObjectItem } from '@entity/objectItem.entity';
import { User } from '@entity/user.entity';
import { AgentMapping } from "@entity/agentMapping.entity";
import { StorageGroup } from '@entity/storageGroup.entity';
import { StorageGroupDevice } from '@entity/storageGroupDevice.entity';
import { StorageGroupRegex } from '@entity/storageGroupRegex.entity';
import { StorageGroupController } from './storage_group.controller';
import { StorageGroupService } from './storage_group.service';
import { GroupFolder } from '@entity/groupFolder.entity';

@Module({
  imports: [TypeOrmModule.forFeature([AgentMapping, StorageGroup, ObjectItem, StorageGroupDevice, StorageGroupRegex, GroupFolder, User])],
  controllers: [StorageGroupController],
  providers: [StorageGroupService],
  exports: [TypeOrmModule, StorageGroupService],
})
export class StorageGroupModule { }
