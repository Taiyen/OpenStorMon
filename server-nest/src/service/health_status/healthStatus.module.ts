import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConsistencyGroup } from '@xormon/entity/consistencyGroup.entity';
import { HealthStatus } from '@xormon/entity/healthStatus.entity';
import { HealthStatusMirror } from '@xormon/entity/healthStatusMirror.entity';
import { HostCfg } from '@xormon/entity/hostcfg.entity';
import { HostcfgRelation } from '@xormon/entity/hostcfgRelation.entity';
import { HwType } from '@xormon/entity/hwType.entity';
import { ItemRelation } from '@xormon/entity/itemRelation.entity';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { User } from '@xormon/entity/user.entity';
import { HealthStatusController } from './globalStatus.controller';
import { HealthStatusService } from './healthStatus.service';
import { HealthStatusMirrorController } from './healthStatusMirror.controller';
import { HealthStatusMirrorService } from './healtStatusMirror.service';
import { HealthStatusMirrorRel } from '@xormon/entity/healthStatusMirrorRel.entity';
import { ItemProperty } from '@xormon/entity/itemProperty.entity';
import { SnapshotEntity } from '@xormon/entity/snapshot.entity';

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
