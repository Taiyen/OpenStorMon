import { CapacityTableColumn, OrientationType } from "@dto/pageResponse.dto";
import { Unit } from "@dto/subsystemMetricsResponse.dto";
import { ColumnProps, TableProps } from "antd/es/table";
import { ColumnGroupProps } from "antd/es/table/ColumnGroup";
import { Property } from "csstype";
import { ReactElement } from "react";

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
  children?: ColProps<RecordType>[] | GridChild<RecordType>[];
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
  trimLength?: number;
  unit?: Unit;
  noTooltip?: boolean;
  onFilter?: (...data: [...Parameters<ColumnProps<RecordType>['onFilter']>, isCaseSensitive?: boolean, isRegex?: boolean]) => ReturnType<ColumnProps<RecordType>['onFilter']>;
}

export interface ColGroupProps<RecordType> extends Omit<ColumnGroupProps<Plain<RecordType>>, 'children'> {
  children: ColProps<RecordType>[];
}

export type GridColumnsType<RecordType = unknown> = (ColGroupProps<RecordType> | ColProps<RecordType>)[]; export type GridChild<RecordType> = ReactElement<ColProps<RecordType>>;

export type GridTableType = "plain" | "virtual";

export interface RenderProps {
  noClipboard?: boolean;
  noTooltip?: boolean;
  noTooltipColumns?: string[];
}

export interface GridProps<RecordType> extends Omit<TableProps<RecordType>, 'columns'> {
  children?: GridChild<RecordType> | GridChild<RecordType>[];
  columns?: GridColumnsType<RecordType>;
  renderProps?: RenderProps;
  minColumnWidths?: Record<number, number>;
  summaryRow?: CapacityTableColumn[];
  noScrollY?: boolean;
  topOffset?: number;
  horizontalVirtualization?: boolean;
  maxVisibleColumns?: number;
  syncHeader?: boolean;
}

export interface IGridEntry {
  key?: string | number;
  rendered?: Record<string, Record<string, string | number>>;
  /**
   * True to keep record even if should be filtered out
   */
  noFilter?: boolean;
}

