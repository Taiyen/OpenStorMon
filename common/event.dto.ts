import { BasicResponseDTO } from "./basicResponse.dto";

export class SaveEvent {
  item_id: string;
  type: string;
  time: string; // ISO string
  data: string[];
}

export class EventRow {
  event_id: number;
  time: string; // ISO string
  data: string[];
  label: string;
  url?: string;
}

export class EventsRequest {
  item_ids?: string[];
  event_type: string;
  start: number; // in secs
  end: number; // in secs
}

export class EventRowsResponseDTO extends BasicResponseDTO {
  data: EventRow[];
}
