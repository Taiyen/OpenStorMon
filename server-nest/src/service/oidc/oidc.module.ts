import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OidcService } from './oidc.service';
import { GroupSsoRole } from '@xormon/entity/groupSsoRole.entity';
import { OidcController } from './oidc.controller';
import { UsersModule } from '../users/users.module';

@Module({
  imports: [TypeOrmModule.forFeature([GroupSsoRole]), UsersModule],
  controllers: [OidcController],
  providers: [OidcService],
  exports: [OidcService],
})
export class OidcModule { }
