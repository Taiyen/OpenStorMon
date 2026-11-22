import { Module } from "@nestjs/common";
import { ServerGroupService } from "./serverGroup.service";
import { TypeOrmModule } from "@nestjs/typeorm";
import { ObjectItem } from "@entity/objectItem.entity";
import { User } from '@entity/user.entity';
import { ServerGroupController } from "./serverGroup.controller";
import { ServerGroup } from "@entity/serverGroup.entity";
import { ServerGroupItems } from "@entity/serverGroupItems.entity";
import { GroupFolder } from "@entity/groupFolder.entity";

@Module({
  imports: [TypeOrmModule.forFeature([ObjectItem, ServerGroup, ServerGroupItems, User, GroupFolder])],
    controllers: [ServerGroupController],
    providers: [ServerGroupService],
    exports: [TypeOrmModule]
  })
  export class ServerGroupModule{};