import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Class } from '@entity/class.entity';
import { HostCfg } from '@entity/hostcfg.entity';
import { HwType } from '@entity/hwType.entity';
import { ObjectItem } from '@entity/objectItem.entity';
import { Subsystem } from '@entity/subsystem.entity';
import { User } from '@entity/user.entity';
import { ArchitectureController } from './architecture.controller';
import { ArchitectureService } from './architecture.service';
import { AliasService } from './alias.service';
import { AgentMapping } from '@entity/agentMapping.entity';

@Module({
  imports: [TypeOrmModule.forFeature([ObjectItem, HostCfg, Class, HwType, Subsystem, User, AgentMapping])],
  controllers: [ArchitectureController],
  providers: [ArchitectureService, AliasService],
  exports: [TypeOrmModule, ArchitectureService, AliasService]
})
export class ArchitectureModule { }
