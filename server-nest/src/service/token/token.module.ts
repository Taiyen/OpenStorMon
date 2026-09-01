import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ACL } from '@xormon/entity/acl.entity';
import { AdminGroup } from '@xormon/entity/adminGroup.entity';
import { Class } from '@xormon/entity/class.entity';
import { Group } from '@xormon/entity/group.entity';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { User } from '@xormon/entity/user.entity';
import { UserApiKey } from '@xormon/entity/userApiKey.entity';
import { ACLService } from '@xormon/service/acl/acl.service';
import { UsersService } from '@xormon/service/users/users.service';
import { LdapModule } from '../ldap/ldap.module';
import { MenuModule } from '../menu/menu.module';
import { TokenController } from './token.controller';

@Module({
  imports: [
    ConfigModule, 
    TypeOrmModule.forFeature([User, Group, AdminGroup, ACL, ObjectItem, Class, UserApiKey]),
    LdapModule,
    MenuModule
  ],
  controllers: [TokenController],
  providers: [UsersService, ACLService],
})
export class TokenModule {}
