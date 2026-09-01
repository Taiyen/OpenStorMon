import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from '@xormon/entity/user.entity';
import { Backend } from '@xormon/entity/backend.entity';
import { HostCfg } from '@xormon/entity/hostcfg.entity';
import { Microservice } from '@xormon/entity/microservice.entity';
import { MicroserviceJob } from '@xormon/entity/microserviceJobs.entity';
import { MicroserviceJobStatus } from '@xormon/entity/microserviceJobsStatus.entity';
import { MicroservicesGateway } from './microservice.gateway';
import { MicroserviceJobIntervalService } from './microserviceJobInterval.service';
import { MicroservicesController } from './microservices.controller';
import { MicroservicesService } from './microservices.service';
import { MicroserviceDataService } from './microserviceData.service';
import { MicroserviceData } from '@xormon/entity/microserviceData.entity';
import { MicroserviceVariables } from '@xormon/entity/microserviceVariables.entity';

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
