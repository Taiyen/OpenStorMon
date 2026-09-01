import { HealthController } from './health.controller';
import { MailGroupsController } from './mailgroups.controller';
import { HttpModule } from '@nestjs/axios';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TerminusModule } from '@nestjs/terminus';
import https from 'https';
import { HealthMonitorEmail } from '../entity/healthMonitorEmail.entity';
import { User } from '@xormon/entity/user.entity';

@Module({
  imports: [
    // HttpModule,
    HttpModule.register({
      proxy: false,
      httpsAgent: new https.Agent({
        rejectUnauthorized: false,
      }),
    }),
    TerminusModule,
    TypeOrmModule.forFeature([
      HealthMonitorEmail,
      User,
    ]),
  ],
  controllers: [
    HealthController,
    MailGroupsController,
  ],
})
export class HealthModule { }