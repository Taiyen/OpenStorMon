import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from '@entity/user.entity';
import { Backend } from '@entity/backend.entity';
import { HostCfg } from '@entity/hostcfg.entity';
import { Microservice } from '@entity/microservice.entity';
import { MicroserviceJob } from '@entity/microserviceJobs.entity';
import { MicroserviceJobStatus } from '@entity/microserviceJobsStatus.entity';
import { MicroservicesGateway } from './microservice.gateway';
import { MicroserviceJobIntervalService } from './microserviceJobInterval.service';
import { MicroservicesController } from './microservices.controller';
import { MicroservicesService } from './microservices.service';
import { MicroserviceDataService } from './microserviceData.service';
import { MicroserviceData } from '@entity/microserviceData.entity';
import { MicroserviceVariables } from '@entity/microserviceVariables.entity';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forFeature([Microservice, HostCfg, Backend, MicroserviceJobStatus, MicroserviceJob, MicroserviceData, MicroserviceVariables, User]),
  ],
  controllers: [MicroservicesController],
  providers: [
    MicroservicesService,
    MicroservicesGateway,
    MicroserviceJobIntervalService,
    MicroserviceDataService
  ],
  exports: [TypeOrmModule, MicroservicesService],
})
export class MicroservicesModule {}
