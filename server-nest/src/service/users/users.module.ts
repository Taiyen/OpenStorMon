import { forwardRef, Module } from '@nestjs/common';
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
import { LdapModule } from '../ldap/ldap.module';
import { MenuModule } from '../menu/menu.module';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';
import { AlertingGroup } from '@xormon/entity/alertingGroup.entity';
import { DashboardFolder } from '@xormon/entity/dashboardFolder.entity';
import { Report } from '@xormon/entity/report.entity';
import { StorageGroup } from '@xormon/entity/storageGroup.entity';
import { CustomGroup } from '@xormon/entity/customGroup.entity';
import { CustomGroupFolder } from '@xormon/entity/customGroupFolder.entity';
import { Dashboard } from '@xormon/entity/dashboard.entity';

@Module({
  imports: [
    ConfigModule,
    forwardRef(() => LdapModule), 
    TypeOrmModule.forFeature([User, Group, AdminGroup, ACL, ObjectItem, Class, UserApiKey, DashboardFolder, Dashboard, AlertingGroup, Report, StorageGroup, CustomGroup, CustomGroupFolder]),
    MenuModule,
  ],
  controllers: [UsersController],
  providers: [UsersService, ACLService],
  exports: [UsersService],
})
export class UsersModule {}
