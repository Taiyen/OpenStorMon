import { forwardRef, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from '@xormon/entity/user.entity';
import { GroupLdapGroup } from '@xormon/entity/groupLdapGroup.entity';
import { Ldap } from '@xormon/entity/ldap.entity';
import { LdapGroup } from '@xormon/entity/ldapGroup.entity';
import { LdapController } from './ldap.controller';
import { LdapService } from './ldap.service';
import { LdapCertificate } from '@xormon/entity/ldapCertificate.entity';
import { LdapCertService } from './ldap.cert.service';
import { UsersModule } from '@xormon/service/users/users.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Ldap, LdapGroup, GroupLdapGroup, LdapCertificate, User]),
    forwardRef(() => UsersModule),
  ],
  controllers: [LdapController],
  providers: [LdapService, LdapCertService],
  exports: [LdapService], 
})
export class LdapModule {}