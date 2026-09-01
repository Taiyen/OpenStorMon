import { Body, Controller, HttpStatus, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { EventService } from './event.service';
import { Request } from 'express';
import { EventsRequest } from "@xormon/common/event.dto";
import { EventRowsResponseDTO } from "@xormon/common/event.dto";

@ApiTags('Event')
@ApiBearerAuth()
@Controller('api/event')
export class EventController {
  constructor(private readonly eventService: EventService) { }

  @Post('v1/data')
  async data(@Req() request: Request, @Body() eventsRequest: EventsRequest): Promise<EventRowsResponseDTO> {
    return {
      statusCode: HttpStatus.OK,
      data: await this.eventService.getEvents(eventsRequest),
    };
  }
}
