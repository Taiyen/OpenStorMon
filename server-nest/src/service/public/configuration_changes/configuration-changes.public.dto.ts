import { BasicResponseDTO } from '@dto/basicResponse.dto';

export const CHANGE_EVENT_KINDS = ['property_changed', 'item_created', 'item_deleted'] as const;
export type ChangeEventKind = (typeof CHANGE_EVENT_KINDS)[number];

export const CHANGE_VIEWS = ['objects', 'events'] as const;
export type ChangeView = (typeof CHANGE_VIEWS)[number];

// The detection code stores object creation and deletion as rows under these property names.
export { ITEM_CREATED, ITEM_DELETED } from '@dto/configurationChanges.dto';

export const CHANGES_DEFAULT_LIMIT = 100;
export const CHANGES_MAX_LIMIT = 1000;

export type PublicConfigurationChangesRequest = {
  item_ids?: string[];
  subject?: { class?: string; hw_type?: string; subsystem?: string };
  all?: boolean;
  /** Epoch milliseconds, inclusive. */
  start: number;
  /** Epoch milliseconds, exclusive. */
  end: number;
  properties?: string[];
  event_kinds?: ChangeEventKind[];
  view?: ChangeView;
  limit?: number;
  cursor?: string;
};

export type PublicChangeObjectFields = {
  item_id: string;
  label: string | null;
  root_parent: string | null;
  class: string | null;
  hw_type: string | null;
  subsystem: string | null;
  class_label: string | null;
  hw_type_label: string | null;
  subsystem_label: string | null;
  /** Null for a deleted object: its page is gone. */
  ui_path: string | null;
  deleted: boolean;
};

export type PublicConfigurationChangeEvent = PublicChangeObjectFields & {
  event_id: string;
  event_kind: ChangeEventKind;
  property: string | null;
  property_label: string | null;
  unit: string | null;
  old_value: string | null;
  new_value: string | null;
  old_display: string | null;
  new_display: string | null;
  /** When NG recorded the change, not when it happened on the monitored system; ISO UTC in microseconds. */
  detected_at: string;
  /** Recorded under the OS agent mapped to this object. */
  via_os_agent: boolean;
};

export type PublicChangedProperty = {
  property: string;
  property_label: string;
  changes: number;
};

export type PublicConfigurationChangeObject = PublicChangeObjectFields & {
  events: number;
  property_changes: number;
  created_events: number;
  deleted_events: number;
  properties: PublicChangedProperty[];
  first_detected_at: string;
  last_detected_at: string;
};

export type PublicTrackedKind = {
  hw_type: string;
  subsystem: string;
  properties: { property: string; property_label: string }[];
};

export type PublicConfigurationChangesHistory = {
  /** Days NG is set to keep change records; null when it is set to keep them all. */
  retention_days: number | null;
  kept_from: string | null;
  /** The oldest change record NG still holds at all. */
  records_begin_at: string | null;
  /** Never "full": NG cannot prove every change of the window was recorded. */
  coverage: 'partial' | 'unknown';
  gaps: ('before_records_begin' | 'past_retention')[];
  /** NG rates access on live objects, so deleted ones are shown only to callers who see everything. */
  deleted_objects: 'included' | 'not_rated';
  tracked: PublicTrackedKind[];
  untracked: { hw_type: string; subsystem: string }[];
  properties_not_tracked: string[];
};

export type PublicConfigurationChangesData = {
  view: ChangeView;
  window: { start: string; end: string; start_ms: number; end_ms: number; bounds: '[start, end)' };
  /** The read is pinned at this instant; later pages keep it, so they neither repeat nor miss a row. */
  as_of: string;
  items: PublicConfigurationChangeEvent[] | PublicConfigurationChangeObject[];
  /** Objects the caller named that NG holds and lets the caller see, deleted ones included; changed or not. */
  scope_objects: number;
  totals: { events: number; objects: number };
  has_more: boolean;
  next_cursor: string | null;
  history: PublicConfigurationChangesHistory;
};

export class PublicConfigurationChangesDTO extends BasicResponseDTO {
  data: PublicConfigurationChangesData;
}
