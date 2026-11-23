import { CapacityTableColumn, OrientationType } from "@dto/pageResponse.dto";
import { Unit } from "@dto/subsystemMetricsResponse.dto";
import { ColumnProps, TableProps } from "antd/es/table";
import { ColumnGroupProps } from "antd/es/table/ColumnGroup";
import { Property } from "csstype";
import { ReactElement, ReactNode } from "react";
import { MeasureColumn, WidthOptions } from "src/util/columnWidths";

/**
 * POJO — replaces callable (method) property *values* with `never` so methods can't be called,
 * while preserving all data property keys including `any`-typed and generic-typed (e.g. `data: P`).
 * Keys aren't removed via `as`-remapping because that drops keys when the conditional defers on a
 * generic property; mapping values instead keeps the key shape stable while still making methods
 * unusable (calling `never` is a type error).
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Plain<T> = { [K in keyof T]: T[K] extends (...args: any[]) => any ? never : T[K] };

export type FilterType = 'string' | 'number' | 'timestamp';

export class FilterProps {
  field: readonly (string | number)[];
  type?: FilterType = 'string';
  parent?: string;
  isTag?: boolean;
}

export interface ColProps<RecordType> extends Omit<ColumnProps<Plain<RecordType>>, 'children' | 'onFilter' | 'minWidth'> {
  children?: ColProps<RecordType>[] | XmColumnChild<RecordType>[];
  decimal?: number;
  filter?: FilterProps;
  magnitude?: number;
  maxWidth?: Property.MaxWidth<string | number>;
  minWidth?: Property.MinWidth<string | number>;
  name?: string;
  newLines?: boolean;
  number?: boolean;
  orientation?: OrientationType;
  /**
   * Currently just disables copy to clipboard on click
   */
  plainRender?: boolean;
  trim?: boolean;
  /**
   * Cap this column to the available width AND, when a cell's content overflows
   * that width, render an ellipsis + a "…" button that opens the full value in a
   * modal (the box tables' behaviour, now available to hand-written tables).
   * Requires the Grid to run in a non-'full' width mode (widthOptions.mode
   * 'fill'/'none'), which is what makes the engine cap the column.
   *
   * NOTE this is layout-level clipping — it does NOT shorten the value. That is
   * `trim`/`trimLength` (TextUtil.trimMiddle on the text itself), a separate
   * mechanism; this one only implies `trim` towards the WIDTH ENGINE, so the
   * column gets capped. Configure it with the two `overflow*` members below.
   */
  overflowModal?: boolean;
  /**
   * Content for the overflow "…" modal (defaults to the rendered cell). Box tables
   * supply the full, linked values here.
   */
  overflowModalContent?: (value: unknown, record: Plain<RecordType>, index: number) => ReactNode;
  /**
   * Plain text used to decide whether a cell overflows its column (defaults to the
   * cell's value/rendered text). Return '' to suppress the "…" button for a cell —
   * e.g. cells that render their own modal, tags, or a vertical layout.
   */
  overflowText?: (value: unknown, record: Plain<RecordType>, index: number) => string;
  trimLength?: number;
  /**
   * Under `widthOptions.mode: 'fill'`, absorb the container width left over once every
   * column fits its content (shared proportionally among `grow` columns). Columns with
   * an explicit `width` never grow.
   */
  grow?: boolean;
  unit?: Unit;
  noTooltip?: boolean;
  onFilter?: (...data: [...Parameters<ColumnProps<RecordType>['onFilter']>, isCaseSensitive?: boolean, isRegex?: boolean]) => ReturnType<ColumnProps<RecordType>['onFilter']>;
}

export interface ColGroupProps<RecordType> extends Omit<ColumnGroupProps<Plain<RecordType>>, 'children'> {
  children: ColProps<RecordType>[];
}

export type XmColumnsType<RecordType = unknown> = (ColGroupProps<RecordType> | ColProps<RecordType>)[]; export type XmColumnChild<RecordType> = ReactElement<ColProps<RecordType>>;

export type XmTableType = "plain" | "virtual";

export interface RenderProps {
  noClipboard?: boolean;
  noTooltip?: boolean;
  noTooltipColumns?: string[];
}

export interface XmTableProps<RecordType> extends Omit<TableProps<RecordType>, 'columns'> {
  children?: XmColumnChild<RecordType> | XmColumnChild<RecordType>[];
  columns?: XmColumnsType<RecordType>;
  renderProps?: RenderProps;
  minColumnWidths?: Record<number, number>;
  /**
   * Pre-normalized column descriptors for the width engine, supplied by the box/DTO
   * wrappers. Without them XmTable derives its own from `columns`.
   */
  measureColumns?: MeasureColumn[];
  /** Options for the width engine (container width, expand mode, caps). */
  widthOptions?: Partial<WidthOptions>;
  /**
   * Final per-leaf-column widths after each render, in column order — TableGroupPart uses
   * them to line up stacked tables.
   */
  onWidthsComputed?: (widths: number[]) => void;
  summaryRow?: CapacityTableColumn[];
  noScrollY?: boolean;
  /**
   * Size the table body to the space actually available around it, so the page itself does
   * not scroll.
   *
   * The box it fills is whatever it sits in — a dashboard tile if there is one, otherwise the
   * scroll viewport. For tables that ARE the content of that box; a table with anything below
   * it declines on its own, so being LAST on a page is enough, it need not be alone. A table that
   * declines holds `visibleRows`, or one screen at most. Leave it off in forms, graph panels and
   * modals, which cap themselves (`scroll.y`).
   */
  fillHeight?: boolean;
  /**
   * Body height in rows while the table does not fill; the rest scrolls inside the table.
   * Measured from the rendered row, so it follows font size and density. Box tables get it from
   * the backend (`TableBase.setVisibleRows()`).
   */
  visibleRows?: number;
  horizontalVirtualization?: boolean;
  maxVisibleColumns?: number;
  /**
   * Stretch the table to 100% of its container (adds `xm-table-stretch`) instead of the
   * default min-content hug. Pure CSS — distinct from `widthOptions.mode: 'fill'`, which
   * is how the engine sizes columns.
   */
  stretch?: boolean;
  forceVirtual?: boolean;
  /**
   * Rows passing the confirmed search filters (`filter` column prop, not antd's own `filters`) after a
   * `dataSource` change while one is active. antd's `onChange` filter action reports the same rows, but only on user interaction.
   */
  onFilteredDataChange?: (rows: RecordType[]) => void;
}

export interface XmTableEntry {
  key?: string | number;
  rendered?: Record<string, Record<string, string | number>>;
  /**
   * True to keep record even if should be filtered out
   */
  noFilter?: boolean;
}

