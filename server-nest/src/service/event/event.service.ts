import { Injectable } from '@nestjs/common';
import { Any, Between, In, Repository } from 'typeorm';
import { InjectRepository } from '@nestjs/typeorm';
import { Event } from "@xormon/entity/event.entity";
import { EventRow, EventsRequest } from "@xormon/common/event.dto";
import { ObjectItem } from "@xormon/entity/objectItem.entity";
import { URL } from '@xormon/service/menu/menu/URL';

@Injectable()
export class EventService {

  constructor(
    @InjectRepository(Event) private eventsRepository: Repository<Event>,
    @InjectRepository(ObjectItem) private objectItemsRepository: Repository<ObjectItem>,
  ) { }

  async getEvents(eventRequest: EventsRequest): Promise<EventRow[]> {
    const events = await this.eventsRepository.find({
      where: {
        item_id: eventRequest.item_ids ? Any(eventRequest.item_ids) : undefined,
        time: eventRequest.start && eventRequest.end
          ? Between(new Date(eventRequest.start * 1000), new Date(eventRequest.end * 1000))
          : undefined,
        type: eventRequest.event_type,
      }
    });

    const itemIds = eventRequest.item_ids || Array.from(new Set<string>(events.map(e => e.item_id)));

    const items = await this.objectItemsRepository.findBy({
      item_id: Any(itemIds),
    });

    let eventRows: EventRow[] = events.map(event => {
      const item = items.find(i => i.item_id === event.item_id);
      return {
        event_id: event.event_id,
        time: event.time.toISOString(),
        data: event.data,
        label: item ? item.label : '',
        url: item ? URL.generate(item.hw_type, item.subsystem, item.item_id) : undefined,
      };
    });

    return eventRows;
  }
}
