import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ACL } from '@entity/acl.entity';
import { HostCfg } from '@entity/hostcfg.entity';
import { Class } from '@entity/class.entity';
import { HwType } from '@entity/hwType.entity';
import { Subsystem } from '@entity/subsystem.entity';
import { ItemProperty } from '@entity/itemProperty.entity';
import { ItemRelation } from '@entity/itemRelation.entity';
import { ObjectItem } from '@entity/objectItem.entity';
import { ACLController } from './acl.controller';
import { ACLService } from './acl.service';
import { StorageGroup } from '@entity/storageGroup.entity';
import { StorageGroupDevice } from '@entity/storageGroupDevice.entity';
import { StorageGroupRegex } from '@entity/storageGroupRegex.entity';
import { MenuModule } from '../menu/menu.module';
import { MenuFavorites } from '@entity/menuFavorites.entity';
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
