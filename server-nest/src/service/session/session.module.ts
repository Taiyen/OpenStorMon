import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ACL } from '@entity/acl.entity';
import { AdminGroup } from '@entity/adminGroup.entity';
import { Group } from '@entity/group.entity';
import { ObjectItem } from '@entity/objectItem.entity';
import { User } from '@entity/user.entity';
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
