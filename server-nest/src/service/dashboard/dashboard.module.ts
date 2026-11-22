import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CustomGroup } from '@entity/customGroup.entity';
import { CustomGroupFolder } from '@entity/customGroupFolder.entity';
import { Dashboard } from '@entity/dashboard.entity';
import { DashboardFolder } from '@entity/dashboardFolder.entity';
import { DashboardItem } from '@entity/dashboardItem.entity';
import { DashboardGroup } from '@entity/dashboardGroup.entity';
import { User } from '@entity/user.entity';
import { HostCfg } from '@entity/hostcfg.entity';
import { HwType } from '@entity/hwType.entity';
import { ObjectItem } from '@entity/objectItem.entity';
import { StorageGroup } from '@entity/storageGroup.entity';
import { Subsystem } from '@entity/subsystem.entity';
import { ArchitectureModule } from '@xormon/service/architecture/architecture.module';
import { CustomGroupModule } from '../custom_group/custom_group.module';
import { MenuModule } from '../menu/menu.module';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';
import { DashboardCustomGraph } from "../../entity/dashboardCustomGraph.entity";
import { DashboardCustomGraphMetric } from "../../entity/dashboardCustomGraphMetrics.entity";
import { DashboardAlert } from "../../entity/dashboardAlert.entity";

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
      DashboardCustomGraphMetric,
      DashboardAlert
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
