import { forwardRef, Module } from '@nestjs/common';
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
import { LdapModule } from '../ldap/ldap.module';
import { MenuModule } from '../menu/menu.module';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';
import { AlertingGroup } from '@entity/alertingGroup.entity';
import { DashboardFolder } from '@entity/dashboardFolder.entity';
import { Report } from '@entity/report.entity';
import { StorageGroup } from '@entity/storageGroup.entity';
import { CustomGroup } from '@entity/customGroup.entity';
import { CustomGroupFolder } from '@entity/customGroupFolder.entity';
import { Dashboard } from '@entity/dashboard.entity';

@Module({
  imports: [
    ConfigModule,
    forwardRef(() => LdapModule),
    TypeOrmModule.forFeature([User, Group, AdminGroup, ACL, ObjectItem, Class, UserApiKey, UserLdapGroup, DashboardFolder, Dashboard, AlertingGroup, Report, StorageGroup, CustomGroup, CustomGroupFolder]),
    MenuModule,
  ],
  controllers: [UsersController],
  providers: [UsersService, ACLService],
  exports: [UsersService],
})
export class UsersModule {}
