import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { User } from '@xormon/entity/user.entity';
import { AgentMapping } from "@xormon/entity/agentMapping.entity";
import { StorageGroup } from '@xormon/entity/storageGroup.entity';
import { StorageGroupDevice } from '@xormon/entity/storageGroupDevice.entity';
import { StorageGroupRegex } from '@xormon/entity/storageGroupRegex.entity';
import { StorageGroupController } from './storage_group.controller';
import { StorageGroupService } from './storage_group.service';
import { GroupFolder } from '@xormon/entity/groupFolder.entity';

@Module({
  imports: [TypeOrmModule.forFeature([AgentMapping, StorageGroup, ObjectItem, StorageGroupDevice, StorageGroupRegex, GroupFolder, User])],
  controllers: [StorageGroupController],
  providers: [StorageGroupService],
  exports: [TypeOrmModule, StorageGroupService],
})
export class StorageGroupModule { }
