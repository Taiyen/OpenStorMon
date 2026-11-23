import { BasicResponseDTO } from '@dto/basicResponse.dto';
import axios from 'axios';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Log } from 'src/service/log.service';

interface OtelResponse<T> extends BasicResponseDTO {
  data: T;
}

export interface OtelScopeRow {
  class: string;
  hw_type?: string;
  hw_type_label?: string;
  subsystem: string;
  label: string;
}

export interface OtelArchitecture {
  rows: OtelScopeRow[];
  isLoading: boolean;
  hwTypeLabel: (hwType?: string) => string | undefined;
  subsystemLabel: (subsystem?: string, hwType?: string) => string | undefined;
}

export default function useOtelArchitecture(): OtelArchitecture {
  const [rows, setRows] = useState<OtelScopeRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();

    axios
      .get<OtelResponse<OtelScopeRow[]>>(
        '/api/architecture/v1/subsystems?active=true&type=timeseries&tool=exporter',
        { signal: controller.signal }
      )
      .then((response) => setRows(response.data.data ?? []))
      .catch((error) => Log.error('Failed to load exportable subsystems', error))
      .finally(() => setIsLoading(false));

    return () => controller.abort();
  }, []);

  const hwTypeLabels = useMemo(() => {
    const labels: Record<string, string> = {};
    for (const row of rows) {
      if (row.hw_type && row.hw_type_label) {
        labels[row.hw_type] = row.hw_type_label;
      }
    }
    return labels;
  }, [rows]);

  const hwTypeLabel = useCallback(
    (hwType?: string) => (hwType ? hwTypeLabels[hwType] ?? hwType : undefined),
    [hwTypeLabels]
  );

  const subsystemLabels = useMemo(() => {
    const labels: Record<string, string> = {};
    for (const row of rows) {
      if (row.hw_type) {
        labels[`${row.hw_type}/${row.subsystem}`] = row.label;
      }
      labels[row.subsystem] ??= row.label;
    }
    return labels;
  }, [rows]);

  const subsystemLabel = useCallback(
    (subsystem?: string, hwType?: string) => {
      if (!subsystem) {
        return undefined;
      }
      return (hwType && subsystemLabels[`${hwType}/${subsystem}`]) || subsystemLabels[subsystem] || subsystem;
    },
    [subsystemLabels]
  );

  return { rows, isLoading, hwTypeLabel, subsystemLabel };
}
