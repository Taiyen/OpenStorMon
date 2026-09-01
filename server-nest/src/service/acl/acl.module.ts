import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ACL } from '@xormon/entity/acl.entity';
import { HostCfg } from '@xormon/entity/hostcfg.entity';
import { Class } from '@xormon/entity/class.entity';
import { HwType } from '@xormon/entity/hwType.entity';
import { Subsystem } from '@xormon/entity/subsystem.entity';
import { ItemProperty } from '@xormon/entity/itemProperty.entity';
import { ItemRelation } from '@xormon/entity/itemRelation.entity';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { ACLController } from './acl.controller';
import { ACLService } from './acl.service';
import { StorageGroup } from '@xormon/entity/storageGroup.entity';
import { StorageGroupDevice } from '@xormon/entity/storageGroupDevice.entity';
import { StorageGroupRegex } from '@xormon/entity/storageGroupRegex.entity';
import { MenuModule } from '../menu/menu.module';
import { MenuFavorites } from '@xormon/entity/menuFavorites.entity';
import { UsersModule } from '@xormon/service/users/users.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forFeature([
      ACL,
      ObjectItem,
      ItemProperty,
      ItemRelation,
      Class,
      HwType,
      HostCfg,
      Subsystem,
      StorageGroup,
      StorageGroupDevice,
      StorageGroupRegex,
      MenuFavorites
    ]),
    UsersModule,
    MenuModule,
  ],
  controllers: [ACLController],
  providers: [ACLService],
  exports: [TypeOrmModule],
})
export class ACLModule { }
