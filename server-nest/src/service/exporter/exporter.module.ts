import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CustomGroup } from '@xormon/entity/customGroup.entity';
import { CustomGroupFolder } from '@xormon/entity/customGroupFolder.entity';
import { Export } from '@xormon/entity/export.entity';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { Top } from '@xormon/entity/top.entity';
import { User } from '@xormon/entity/user.entity';
import { CustomGroupModule } from '../custom_group/custom_group.module';
import { ExporterController } from './exporter.controller';
import { ExporterService } from './exporter.service';
import { ItemGroup } from '@xormon/entity/itemGroup.entity';
import { HostCfg } from '@xormon/entity/hostcfg.entity';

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
