import { Export } from "@dto/pageResponse.dto";
import { TableProps } from "antd";
import { DependencyList, Dispatch, SetStateAction, useCallback, useEffect, useRef, useState } from "react";

/**
 * Shared toolbar state machine for the box/DTO tables (Table, TableHeaderGroup, TableCapacityPart).
 */
interface UseTableToolbarOptions<TRow> {
  /** Build the export for the full/unfiltered dataset. Used for the initial
   *  export and on reset. */
  buildInitialExport: () => Export;
  /** Build the export for the current (possibly filtered) rows on table change.
   *  `prev` is the previous export (Table uses it for header fallback; the
   *  others build fresh and ignore it). */
  buildFilteredExport: (prev: Export, rows: TRow[]) => Export;
  /** When set, the export is forwarded to a parent instead of held locally
   *  (Table.tsx's `setTableExport`). */
  setTableExport?: Dispatch<SetStateAction<Export>>;
  /** When provided, the export re-syncs to `buildInitialExport()` whenever these
   *  change — for lazy-loaded tables whose data/columns arrive after mount. */
  resyncDeps?: DependencyList;
  /** Extra side-effect on every table change, e.g. tracking visible row ids. */
  onChange?: (rows: TRow[]) => void;
  /** Extra side-effect on reset, e.g. restoring the default visible row ids. */
  onReset?: () => void;
}

export interface TableToolbar<TRow> {
  /** tscope.XmTable `key` — changing it (via `resetFilters`) remounts the table. */
  tableKey: string;
  /** Current export payload for XmTableUtil. */
  filteredExport: Export;
  /** Whether the reset-filter icon should be active. */
  useReset: boolean;
  /** Pass to XmTableUtil's `setTableKey`. */
  resetFilters: (key: string) => void;
  /** Pass to tscope.XmTable's `onChange`. */
  handleChange: NonNullable<TableProps<TRow>["onChange"]>;
}

export function useTableToolbar<TRow>(opts: UseTableToolbarOptions<TRow>): TableToolbar<TRow> {
  const [filteredExport, setFilteredExport] = useState<Export>(opts.buildInitialExport);
  const [useReset, setUseReset] = useState(false);
  const [tableKey, setTableKey] = useState<string>(() => Math.random().toString());

  // Keep the latest options behind a ref so the returned callbacks stay
  // referentially stable — the XmTable skips re-init when its onChange identity
  // doesn't change (Table.tsx relied on memoizing onChange for this).
  const ref = useRef(opts);
  ref.current = opts;

  const resetFilters = useCallback((key: string) => {
    setTableKey(key);
    setFilteredExport(ref.current.buildInitialExport());
    setUseReset(false);
    ref.current.onReset?.();
  }, []);

  const handleChange = useCallback<NonNullable<TableProps<TRow>["onChange"]>>((_pagination, filters, _sorter, extra) => {
    if (filters && Object.values(filters).some(v => Array.isArray(v) && v.length > 0)) {
      setUseReset(true);
    }
    const rows = extra.currentDataSource;
    const update = (prev: Export) => ref.current.buildFilteredExport(prev, rows);
    if (ref.current.setTableExport) ref.current.setTableExport(update);
    else setFilteredExport(update);
    ref.current.onChange?.(rows);
  }, []);

  // Opt-in re-sync (header-group tables load their rows lazily). A no-op for the
  // eager tables, which don't pass resyncDeps.
  useEffect(() => {
    if (!ref.current.resyncDeps) return;
    setFilteredExport(ref.current.buildInitialExport());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, opts.resyncDeps ?? []);

  return { tableKey, filteredExport, useReset, resetFilters, handleChange };
}
