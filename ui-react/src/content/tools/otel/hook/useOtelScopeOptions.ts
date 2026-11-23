import { OTEL_SUBSYSTEM_FIRST_CLASSES } from '@const/otel.constants';
import { useMemo } from 'react';
import { HwTypeOption, SubsystemOption } from '../interface/iOtel';
import { OtelScopeRow } from './useOtelArchitecture';

// storage / san are licensed per class, everything else per hw_type;
// undefined while a hw_type-licensed class has no hw_type picked yet
export const licenseTechnology = (cls?: string, hwType?: string) =>
  hwType || (cls && OTEL_SUBSYSTEM_FIRST_CLASSES.includes(cls) ? cls : undefined);

export default function useOtelScopeOptions(rows: OtelScopeRow[], cls?: string, hwType?: string) {
  const subsystemFirst = !!cls && OTEL_SUBSYSTEM_FIRST_CLASSES.includes(cls);

  const hwTypes = useMemo<HwTypeOption[]>(() => {
    if (!cls || subsystemFirst) {
      return [];
    }

    const seen = new Map<string, HwTypeOption>();
    for (const row of rows) {
      if (row.class === cls && row.hw_type && !seen.has(row.hw_type)) {
        seen.set(row.hw_type, { hw_type: row.hw_type, label: row.hw_type_label ?? row.hw_type });
      }
    }
    return [...seen.values()].sort((a, b) => a.label.localeCompare(b.label));
  }, [rows, cls, subsystemFirst]);

  const subsystems = useMemo<SubsystemOption[]>(() => {
    if (!cls || (!subsystemFirst && !hwType)) {
      return [];
    }

    const matching = subsystemFirst
      ? rows.filter((row) => row.class === cls)
      : rows.filter((row) => row.hw_type === hwType);

    const seen = new Map<string, SubsystemOption>();
    for (const row of matching) {
      if (!seen.has(row.subsystem)) {
        seen.set(row.subsystem, { subsystem: row.subsystem, label: row.label });
      }
    }
    return [...seen.values()].sort((a, b) => a.label.localeCompare(b.label));
  }, [rows, cls, hwType, subsystemFirst]);

  return { hwTypes, subsystems };
}
