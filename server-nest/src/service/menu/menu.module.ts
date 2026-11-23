import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { HostCfg } from '@entity/hostcfg.entity';
import { HwType } from '@entity/hwType.entity';
import { ItemProperty } from '@entity/itemProperty.entity';
import { ItemRelation } from '@entity/itemRelation.entity';
import { ObjectItem } from '@entity/objectItem.entity';
import { AgentMapping } from '@entity/agentMapping.entity';
import { StorageGroup } from '@entity/storageGroup.entity';
import { StorageGroupDevice } from '@entity/storageGroupDevice.entity';
import { StorageGroupRegex } from '@entity/storageGroupRegex.entity';
import { Subsystem } from '@entity/subsystem.entity';
import { User } from '@entity/user.entity';
import { StorageGroupModule } from '../storage_group/storage_group.module';
import { MenuController } from './menu.controller';
import { MenuService } from './menu.service';
import { ServerGroup } from '@entity/serverGroup.entity';
import { ServerGroupItems } from '@entity/serverGroupItems.entity';
import { ServerGroupService } from '../server_group/serverGroup.service';
import { ACLService } from '../acl/acl.service';
import { ACL } from '@entity/acl.entity';
import { Class } from '@entity/class.entity';
import { HealthStatusMirror } from '@entity/healthStatusMirror.entity';
import { HealthStatusMirrorRel } from '@entity/healthStatusMirrorRel.entity';
import { GroupFolder } from '@entity/groupFolder.entity';
import { MenuFavorites } from '@entity/menuFavorites.entity';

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
