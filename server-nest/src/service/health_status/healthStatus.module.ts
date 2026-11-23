import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConsistencyGroup } from '@entity/consistencyGroup.entity';
import { HealthStatus } from '@entity/healthStatus.entity';
import { HealthStatusMirror } from '@entity/healthStatusMirror.entity';
import { HostCfg } from '@entity/hostcfg.entity';
import { HostcfgRelation } from '@entity/hostcfgRelation.entity';
import { HwType } from '@entity/hwType.entity';
import { ItemRelation } from '@entity/itemRelation.entity';
import { ObjectItem } from '@entity/objectItem.entity';
import { User } from '@entity/user.entity';
import { HealthStatusController } from './globalStatus.controller';
import { HealthStatusService } from './healthStatus.service';
import { HealthStatusMirrorController } from './healthStatusMirror.controller';
import { HealthStatusMirrorService } from './healtStatusMirror.service';
import { HealthStatusMirrorRel } from '@entity/healthStatusMirrorRel.entity';
import { ItemProperty } from '@entity/itemProperty.entity';
import { SnapshotEntity } from '@entity/snapshot.entity';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forFeature([ObjectItem, ItemRelation, HostCfg, HwType, HostcfgRelation, HealthStatus, User, HealthStatusMirror, ConsistencyGroup, HealthStatusMirrorRel, ItemProperty, SnapshotEntity]),
  ],
  controllers: [HealthStatusController, HealthStatusMirrorController],
  providers: [HealthStatusService, HealthStatusMirrorService],
  exports: [TypeOrmModule, HealthStatusService],
})
export class HealthStatusModule { }
