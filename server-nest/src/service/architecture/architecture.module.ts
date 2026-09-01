import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Class } from '@xormon/entity/class.entity';
import { HostCfg } from '@xormon/entity/hostcfg.entity';
import { HwType } from '@xormon/entity/hwType.entity';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { Subsystem } from '@xormon/entity/subsystem.entity';
import { User } from '@xormon/entity/user.entity';
import { ArchitectureController } from './architecture.controller';
import { ArchitectureService } from './architecture.service';
import { AliasService } from './alias.service';
import { AgentMapping } from '@xormon/entity/agentMapping.entity';

@Module({
  imports: [TypeOrmModule.forFeature([ObjectItem, HostCfg, Class, HwType, Subsystem, User, AgentMapping])],
  controllers: [ArchitectureController],
  providers: [ArchitectureService, AliasService],
  exports: [TypeOrmModule, ArchitectureService, AliasService]
})
export class ArchitectureModule { }
