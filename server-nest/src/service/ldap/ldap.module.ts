import { forwardRef, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from '@entity/user.entity';
import { GroupLdapGroup } from '@entity/groupLdapGroup.entity';
import { Ldap } from '@entity/ldap.entity';
import { LdapGroup } from '@entity/ldapGroup.entity';
import { LdapController } from './ldap.controller';
import { LdapService } from './ldap.service';
import { LdapCertificate } from '@entity/ldapCertificate.entity';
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