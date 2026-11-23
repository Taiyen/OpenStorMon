export const PLATFORM_EVENT_ORDERS = ['newest_first', 'oldest_first'] as const;
export type PlatformEventOrder = typeof PLATFORM_EVENT_ORDERS[number];

export const MAX_ASKED_ITEMS = 50;
export const MAX_PAGE_LIMIT = 500;
export const DEFAULT_PAGE_LIMIT = 100;
export const MAX_MATCH_VALUES = 20;
export const MAX_SOURCE_ITEMS = 50;

export type PlatformEventsRequest = {
  item_ids?: string[];
  subject?: { class?: string; hw_type?: string; subsystem?: string };
  type?: string;
  from?: number;
  to?: number;
  match?: { column: string; values: string[] }[];
  text?: string;
  order?: PlatformEventOrder;
  facets?: boolean;
  count?: boolean;
  page?: number;
  limit?: number;
};

export type PlatformEventObject = {
  item_id: string;
  label: string;
  class: string | null;
  hw_type: string;
  subsystem: string;
  ui_path?: string | null;
};

export type PlatformEventFacet = {
  column: string;
  values: { value: string | null; count: number }[];
  // false when the column holds more distinct values than were listed
  complete: boolean;
};

export type PlatformEventSource = {
  type: string;
  label: string;
  columns: string[];
  kinds: { class: string | null; hw_type: string; subsystem: string }[];
  items: PlatformEventObject[];
  items_total: number;
  kept: { count: number; first: string | null; last: string | null };
  matched: number;
  // false when a match was asked and this table declares none of its columns
  match_applies: boolean;
  last_before: string | null;
  facets?: PlatformEventFacet[];
};

export type PlatformEventRow = {
  event_id: number;
  type: string;
  item_id: string;
  label: string;
  hw_type: string;
  subsystem: string;
  time: string;
  data: string[];
  fields: { column: string; value: string | null }[];
};

export type PlatformEventsData = {
  from: string | null;
  to: string | null;
  order: PlatformEventOrder;
  count: number;
  page: number;
  limit: number;
  sources: PlatformEventSource[];
  events?: PlatformEventRow[];
  without_table: { item_id: string; label: string; class: string | null; hw_type: string; subsystem: string }[];
};
