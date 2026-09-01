import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ACL } from '@xormon/entity/acl.entity';
import { AdminGroup } from '@xormon/entity/adminGroup.entity';
import { Group } from '@xormon/entity/group.entity';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { User } from '@xormon/entity/user.entity';
import { LdapModule } from '../ldap/ldap.module';
import { UsersModule } from '../users/users.module';
import { SessionController } from './session.controller';
import { OidcModule } from '../oidc/oidc.module';

@Module({
  imports: [
    ConfigModule,
    TypeOrmModule.forFeature([User, Group, AdminGroup, ACL, ObjectItem]),
    LdapModule,
    OidcModule,
    UsersModule
  ],
  controllers: [SessionController],
  providers: [],
})
export class SessionModule {}
