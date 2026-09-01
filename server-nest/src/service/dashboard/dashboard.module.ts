import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CustomGroup } from '@xormon/entity/customGroup.entity';
import { CustomGroupFolder } from '@xormon/entity/customGroupFolder.entity';
import { Dashboard } from '@xormon/entity/dashboard.entity';
import { DashboardFolder } from '@xormon/entity/dashboardFolder.entity';
import { DashboardItem } from '@xormon/entity/dashboardItem.entity';
import { DashboardGroup } from '@xormon/entity/dashboardGroup.entity';
import { User } from '@xormon/entity/user.entity';
import { HostCfg } from '@xormon/entity/hostcfg.entity';
import { HwType } from '@xormon/entity/hwType.entity';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { StorageGroup } from '@xormon/entity/storageGroup.entity';
import { Subsystem } from '@xormon/entity/subsystem.entity';
import { ArchitectureModule } from '@xormon/service/architecture/architecture.module';
import { CustomGroupModule } from '../custom_group/custom_group.module';
import { MenuModule } from '../menu/menu.module';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';
import { DashboardCustomGraph } from "../../entity/dashboardCustomGraph.entity";
import { DashboardCustomGraphMetric } from "../../entity/dashboardCustomGraphMetrics.entity";

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Dashboard,
      DashboardFolder,
      DashboardGroup,
      DashboardItem,
      ObjectItem,
      HwType,
      HostCfg,
      Subsystem,
      CustomGroup,
      CustomGroupFolder,
      StorageGroup,
      User,
      DashboardCustomGraph,
      DashboardCustomGraphMetric
    ]),
    ArchitectureModule,
    CustomGroupModule,
    MenuModule,
    CustomGroupModule
  ],
  controllers: [DashboardController],
  providers: [DashboardService],
  exports: [DashboardService],
})
export class DashboardModule { }
