import { Module } from '@nestjs/common';
import { LogController } from './log.controller';
import { LogService } from './log.service';
import { Microservice } from '@entity/microservice.entity';
import { User } from '@entity/user.entity';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ObjectItem } from '@entity/objectItem.entity';
import { Log } from '@entity/log.entity';
import { LogAix } from '@entity/logAix.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Microservice, User, ObjectItem, Log, LogAix])],
  controllers: [LogController],
  providers: [LogService],
  exports: [LogService],
})
export class LogModule {}
