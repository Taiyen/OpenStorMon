import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CustomGroup } from '@entity/customGroup.entity';
import { CustomGroupFolder } from '@entity/customGroupFolder.entity';
import { Export } from '@entity/export.entity';
import { ObjectItem } from '@entity/objectItem.entity';
import { Top } from '@entity/top.entity';
import { User } from '@entity/user.entity';
import { CustomGroupModule } from '../custom_group/custom_group.module';
import { ExporterController } from './exporter.controller';
import { ExporterService } from './exporter.service';
import { ItemGroup } from '@entity/itemGroup.entity';
import { HostCfg } from '@entity/hostcfg.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([CustomGroup, CustomGroupFolder, ObjectItem, Top, Export, ItemGroup, User, HostCfg]),
    CustomGroupModule
  ],
  controllers: [ExporterController],
  providers: [ExporterService],
  exports: [TypeOrmModule],
})
export class ExporterModule { }
