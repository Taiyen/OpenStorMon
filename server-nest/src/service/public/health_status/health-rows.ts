/** Columns HealthStatusService.getDeviceHS already hands over. */
export type DeviceHealthRow = {
  item_id?: string;
  label?: string;
  hw_type?: string;
  status?: string;
  updatedAt?: number;
  ignored?: boolean;
};

export type PublicHealthRow = DeviceHealthRow & {
  subsystem: string | null;
};

export type HostcfgHealthContext = {
  hostcfg_id?: string;
  relations?: {
    _item?: {
      subsystem?: string;
      health_status?: { type?: string }[];
    };
  }[];
};

/** Exact, case-insensitive. Missing means do not narrow. */
export type PublicHealthFilters = {
  hw_type?: string;
  item_id?: string;
};

/** Relation that carries a health row, else the technology's explicit subsystem, else null. */
export function healthSubsystemOf(
  hostcfg: HostcfgHealthContext,
  explicitSubsystem?: string,
): string | null {
  const relations = (hostcfg && hostcfg.relations) || [];
  for (const relation of relations) {
    const item = relation && relation._item;
    if (!item || !item.subsystem) {
      continue;
    }
    const rows = item.health_status || [];
    if (rows.some((row) => row && row.type === 'health')) {
      return item.subsystem;
    }
  }
  return explicitSubsystem || null;
}

/** Each row as it came, with the subsystem its health belongs to. */
export function withSubsystem<T extends DeviceHealthRow>(
  rows: T[],
  hostcfgs: HostcfgHealthContext[] = [],
  explicitSubsystem: (hwType?: string) => string | undefined = () => undefined,
): (T & { subsystem: string | null })[] {
  const byId = new Map<string, HostcfgHealthContext>();
  for (const hostcfg of hostcfgs || []) {
    if (hostcfg && hostcfg.hostcfg_id) {
      byId.set(hostcfg.hostcfg_id, hostcfg);
    }
  }

  return (rows || []).map((row) => {
    const hostcfg = row && row.item_id ? byId.get(row.item_id) : undefined;
    return { ...row, subsystem: healthSubsystemOf(hostcfg || {}, explicitSubsystem(row ? row.hw_type : undefined)) };
  });
}

function sameText(value: unknown, filter: string): boolean {
  return value !== undefined && value !== null && String(value).toLowerCase() === filter.toLowerCase();
}

export function filterPublicHealthRows<T extends DeviceHealthRow>(rows: T[], filters: PublicHealthFilters = {}): T[] {
  return (rows || []).filter((row) => {
    if (filters.hw_type && !sameText(row.hw_type, filters.hw_type)) {
      return false;
    }
    if (filters.item_id && !sameText(row.item_id, filters.item_id)) {
      return false;
    }
    return true;
  });
}
