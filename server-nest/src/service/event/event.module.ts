import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { EventController } from "./event.controller";
import { EventService } from "./event.service";
import { Event } from '@xormon/entity/event.entity';
import { ObjectItem } from "@xormon/entity/objectItem.entity";

@Module({
  imports: [TypeOrmModule.forFeature([Event, ObjectItem])],
  controllers: [EventController],
  providers: [EventService],
  exports: [],
})
export class EventModule { }
