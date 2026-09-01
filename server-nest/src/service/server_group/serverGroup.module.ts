import { Module } from "@nestjs/common";
import { ServerGroupService } from "./serverGroup.service";
import { TypeOrmModule } from "@nestjs/typeorm";
import { ObjectItem } from "@xormon/entity/objectItem.entity";
import { User } from '@xormon/entity/user.entity';
import { ServerGroupController } from "./serverGroup.controller";
import { ServerGroup } from "@xormon/entity/serverGroup.entity";
import { ServerGroupItems } from "@xormon/entity/serverGroupItems.entity";
import { GroupFolder } from "@xormon/entity/groupFolder.entity";

@Module({
  imports: [TypeOrmModule.forFeature([ObjectItem, ServerGroup, ServerGroupItems, User, GroupFolder])],
    controllers: [ServerGroupController],
    providers: [ServerGroupService],
    exports: [TypeOrmModule]
  })
  export class ServerGroupModule{};