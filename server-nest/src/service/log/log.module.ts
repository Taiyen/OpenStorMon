import { Module } from '@nestjs/common';
import { LogController } from './log.controller';
import { LogService } from './log.service';
import { Microservice } from '@xormon/entity/microservice.entity';
import { User } from '@xormon/entity/user.entity';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { Log } from '@xormon/entity/log.entity';
import { LogAix } from '@xormon/entity/logAix.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Microservice, User, ObjectItem, Log, LogAix])],
  controllers: [LogController],
  providers: [LogService],
  exports: [],
})
export class LogModule {}
