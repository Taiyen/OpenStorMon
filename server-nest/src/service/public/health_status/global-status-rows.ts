import { PublicHealthFilters, filterPublicHealthRows } from './health-rows';

type StatusTime = Date | string | number | null | undefined;

/** The fields of one row of NG's status page (HealthStatus.getGlobalStatus) this route hands over. */
export type GlobalStatusDevice = {
  id: string;
  name?: string;
  class?: string;
  hwType?: string;
  hwTypeLabel?: string;
  subsystem?: string;
  health?: string;
  connection?: string;
  data?: string;
  healthUpdatedAt?: StatusTime;
  connectionUpdatedAt?: StatusTime;
  dataUpdatedAt?: StatusTime;
  reason?: string;
  parent?: string;
  url?: unknown;
  ignored?: boolean;
  ignore_reason?: string;
};

/** One status item as NG's status page shows it, keyed by the status item's own id. */
export type GlobalStatusRow = {
  item_id: string;
  label: string | null;
  hw_type: string | null;
  hw_type_label: string | null;
  class: string | null;
  subsystem: string | null;
  /** null when NG keeps no row of that kind for the device */
  status: string | null;
  updatedAt: number | null;
  connection_status: string | null;
  data_status: string | null;
  connection_updated_at: number | null;
  data_updated_at: number | null;
  note: string | null;
  ignored: boolean;
  ignore_reason: string | null;
  parent: string | null;
  url: string | null;
};

// NG writes 'undefined' where it has no row of that kind.
function stateOf(value: unknown): string | null {
  if (value === undefined || value === null) {
    return null;
  }
  const word = String(value).trim();
  return word && word !== 'undefined' ? word : null;
}

function msOf(value: StatusTime): number | null {
  if (value === undefined || value === null || value === '') {
    return null;
  }
  const ms = value instanceof Date ? value.getTime() : typeof value === 'number' ? value : new Date(value).getTime();
  return Number.isFinite(ms) ? ms : null;
}

function textOf(value: unknown): string | null {
  if (value === undefined || value === null) {
    return null;
  }
  const text = String(value);
  return text.trim() ? text : null;
}

export function toPublicRows(devices: GlobalStatusDevice[]): GlobalStatusRow[] {
  return (devices || [])
    .filter((device) => device && device.id)
    .map((device) => ({
      item_id: device.id,
      label: textOf(device.name),
      hw_type: textOf(device.hwType),
      hw_type_label: textOf(device.hwTypeLabel),
      class: textOf(device.class),
      subsystem: textOf(device.subsystem),
      status: stateOf(device.health),
      updatedAt: msOf(device.healthUpdatedAt),
      connection_status: stateOf(device.connection),
      data_status: stateOf(device.data),
      connection_updated_at: msOf(device.connectionUpdatedAt),
      data_updated_at: msOf(device.dataUpdatedAt),
      note: textOf(device.reason),
      ignored: device.ignored === true,
      ignore_reason: textOf(device.ignore_reason),
      parent: textOf(device.parent),
      url: textOf(device.url),
    }));
}

/** hw_type and item_id, exact and case-insensitive, as the health_status route matches them. */
export function filterGlobalStatusRows(rows: GlobalStatusRow[], filters: PublicHealthFilters = {}): GlobalStatusRow[] {
  return filterPublicHealthRows(rows, filters || {});
}
