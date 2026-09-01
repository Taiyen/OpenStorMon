

import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { GroupFolder } from '@xormon/entity/groupFolder.entity';
import { User } from '@xormon/entity/user.entity';

import { FolderGroupController } from "./folder_group.controller";
import { FolderGroupService } from "./folder_group.service";

@Module({
  imports: [TypeOrmModule.forFeature([GroupFolder, User])],
  controllers: [FolderGroupController],
  providers: [FolderGroupService],
  exports: [TypeOrmModule]
})
export class FolderGroupModule { };