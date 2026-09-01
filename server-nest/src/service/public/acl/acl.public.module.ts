import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AclPublicController } from './acl.public.controller';
import { AclPublicService } from './acl.public.service';
import { ACLModule } from '@xormon/service/acl/acl.module';
import { ACLService } from '@xormon/service/acl/acl.service';
import { MenuService } from '@xormon/service/menu/menu.service';
import { Group } from '@xormon/entity/group.entity';
import { User } from '@xormon/entity/user.entity';

@Module({
  controllers: [
    AclPublicController,
  ],
  providers: [
    ACLService,
    AclPublicService,
    MenuService,
  ],
  imports: [
    ACLModule,
    TypeOrmModule.forFeature([
      Group,
      User,
    ]),
  ],
})
export class AclPublicModule {}
