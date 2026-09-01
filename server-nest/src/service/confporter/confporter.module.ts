import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { ConfPorterController } from "./confporter.controller";
import { ConfporterGateway } from "./confporter.gateway";
import { MetricsTableService } from "../metrics/metricsTable.service";
import { HostCfg } from "@xormon/entity/hostcfg.entity";
import { User } from "@xormon/entity/user.entity";
import { TypeOrmModule } from "@nestjs/typeorm";
import { MetricsModule } from "../metrics/metrics.module";


@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forFeature([HostCfg, User]),
    MetricsModule
  ],
  controllers: [ConfPorterController,],
  providers: [ConfporterGateway],
  exports: [/*TypeOrmModule,*/],
})
export class ConfPorterModule { }
