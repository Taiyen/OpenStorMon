import { BasicResponseDTO } from "@dto/basicResponse.dto";
import { Body, Controller, HttpStatus, Post } from "@nestjs/common";
import { SaveEvent } from '@xormon/common/event.dto';
import { EventService } from "./event.service";
import { XormonException } from "@xormon/exception/xormon.exception";

@Controller('api/event')
export class EventController {
  constructor(
    private readonly eventService: EventService
  ) { }

  @Post('/')
  async saveEvents(@Body() events: SaveEvent[]): Promise<BasicResponseDTO> {
    try {
      await this.eventService.saveEvents(
        events.map(event => ({
          item_id: event.item_id,
          type: event.type,
          time: new Date(event.time),
          data: event.data,
        }))
      );
    } catch (e) {
      console.error("[Event] Error: " + e);
      throw new XormonException("Failed to save events", HttpStatus.INTERNAL_SERVER_ERROR);
    }

    return {
      statusCode: HttpStatus.CREATED,
      message: "Events saved successfully"
    };
  }
}


