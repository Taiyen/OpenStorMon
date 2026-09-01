import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Event } from '@xormon/entity/event.entity';
import { Repository } from 'typeorm';

@Injectable()
export class EventService {

  constructor(
    @InjectRepository(Event) private eventRepository: Repository<Event>,
  ) { }

  async saveEvents(events: Partial<Event>[]): Promise<void> {
    await this.eventRepository
      .createQueryBuilder()
      .insert()
      .values(events)
      .orIgnore() // skip duplicates
      .execute();
  }
}
