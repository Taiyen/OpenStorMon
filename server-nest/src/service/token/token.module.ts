import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ACL } from '@entity/acl.entity';
import { AdminGroup } from '@entity/adminGroup.entity';
import { Class } from '@entity/class.entity';
import { Group } from '@entity/group.entity';
import { ObjectItem } from '@entity/objectItem.entity';
import { User } from '@entity/user.entity';
import { UserApiKey } from '@entity/userApiKey.entity';
import { UserLdapGroup } from '@entity/userLdapGroup.entity';
import { ACLService } from '@xormon/service/acl/acl.service';
import { UsersService } from '@xormon/service/users/users.service';
import { LdapModule } from '../ldap/ldap.module';
import { MenuModule } from '../menu/menu.module';
import { TokenController } from './token.controller';

@Module({
  imports: [
    ConfigModule,
    TypeOrmModule.forFeature([User, Group, AdminGroup, ACL, ObjectItem, Class, UserApiKey, UserLdapGroup]),
    LdapModule,
    MenuModule
  ],
  controllers: [TokenController],
  providers: [UsersService, ACLService],
})
export class TokenModule {}
