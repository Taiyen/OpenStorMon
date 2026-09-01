import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { HostCfg } from '@xormon/entity/hostcfg.entity';
import { HwType } from '@xormon/entity/hwType.entity';
import { ItemProperty } from '@xormon/entity/itemProperty.entity';
import { ItemRelation } from '@xormon/entity/itemRelation.entity';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { AgentMapping } from '@xormon/entity/agentMapping.entity';
import { StorageGroup } from '@xormon/entity/storageGroup.entity';
import { StorageGroupDevice } from '@xormon/entity/storageGroupDevice.entity';
import { StorageGroupRegex } from '@xormon/entity/storageGroupRegex.entity';
import { Subsystem } from '@xormon/entity/subsystem.entity';
import { User } from '@xormon/entity/user.entity';
import { StorageGroupModule } from '../storage_group/storage_group.module';
import { MenuController } from './menu.controller';
import { MenuService } from './menu.service';
import { ServerGroup } from '@xormon/entity/serverGroup.entity';
import { ServerGroupItems } from '@xormon/entity/serverGroupItems.entity';
import { ServerGroupService } from '../server_group/serverGroup.service';
import { ACLService } from '../acl/acl.service';
import { ACL } from '@xormon/entity/acl.entity';
import { Class } from '@xormon/entity/class.entity';
import { HealthStatusMirror } from '@xormon/entity/healthStatusMirror.entity';
import { HealthStatusMirrorRel } from '@xormon/entity/healthStatusMirrorRel.entity';
import { GroupFolder } from '@xormon/entity/groupFolder.entity';
import { MenuFavorites } from '@xormon/entity/menuFavorites.entity';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forFeature([
      ACL,
      Class,
      ObjectItem,
      ItemProperty,
      ItemRelation,
      HwType,
      HostCfg,
      Subsystem,
      AgentMapping,
      ServerGroup,
      ServerGroupItems,
      StorageGroup,
      StorageGroupDevice,
      GroupFolder,
      StorageGroupRegex,
      User,
      HealthStatusMirror,
      HealthStatusMirrorRel,
      MenuFavorites
    ]),
    StorageGroupModule,
  ],
  controllers: [MenuController],
  providers: [ACLService, MenuService, ServerGroupService],
  exports: [TypeOrmModule, MenuService],
})
export class MenuModule { }
