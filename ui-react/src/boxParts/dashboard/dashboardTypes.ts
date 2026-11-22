import { DashboardGraph, DashboardGroup, DashboardItem, DashboardTable } from "@dto/dashboard.dto";
import { GraphInterval } from "@dto/pageResponse.dto";
import { GridStack } from "gridstack";
import { createRef, RefObject } from "react";
import { GraphRangeState } from "src/component/graph/GraphPlotUtil";

export enum DASHBOARD_CLS {
  ITEM = 'grid-stack-item',
  MULTI_GROUP = 'xm-dash-multi-group'
}

export class GroupRef extends DashboardGroup {
  parentId: string = null;
  ref: React.RefObject<HTMLDivElement> = null;
  grid: GridStack;
  graphs: never[] = null;
  tables: never[] = null;
  items: ItemRef[] = null;

  constructor(dashGroup: DashboardGroup) {
    super();
    if (dashGroup) {
      for (const key in dashGroup) {
        if (Object.hasOwn(dashGroup, key)) {
          const element = dashGroup[key];
          this[key] = element;
        }
      }
      this.items = [...dashGroup.graphs, ...dashGroup.tables].map(extendDashboardItem);
      this.ref = createRef();
    }
  }
}

export function extendDashboardItem<T extends DashboardItem>(di: T): ItemRef {
  return {
    ...di,
    autoPosition: isNotPositioned(di),
    width: isNotPositioned(di) ? 3 : di.width,
    elRef: createRef()
  };
}

function isNotPositioned(graph: DashboardItem) {
  return graph.x === DashboardGraph.DEFAULT_COORDINATE && graph.y === DashboardGraph.DEFAULT_COORDINATE;
}

export function getGridElUID(el: HTMLElement) {
  return el.closest<HTMLElement>('.' + DASHBOARD_CLS.ITEM).dataset.uid;
}

export function addItemToGrid(item: ItemRef, grid: GridStack) {
  grid.addWidget(item.elRef.current, { w: item.width, h: item.height, maxH: 50, minW: 2, minH: 3, x: item.x, y: item.y, autoPosition: !!item.autoPosition });
}

export function getStart(interval: GraphInterval, durations: GraphRangeState) {
  switch (interval) {
    case 'year':
      return durations.startYear;
    case 'month':
      return durations.startMonth;
    case 'week':
      return durations.startWeek;
    default:
      return durations.startDay;
  }
}

export function getEnd(interval: GraphInterval, durations: GraphRangeState) {
  return interval === 'day' ? durations.endShort : durations.endLong;
}

interface IItemRef {
  elRef: React.RefObject<HTMLDivElement>;
  autoPosition?: boolean;
  /** Bumped to remount the item content so it fetches its data again. */
  reloadKey?: number;
}

export class ItemRef extends DashboardItem implements IItemRef {
  elRef: React.RefObject<HTMLDivElement>;
  autoPosition?: boolean;
  reloadKey?: number;

  static isGraph(di: ItemRef): di is GraphRef {
    return di.type === 'graph' || di.type === 'custom_graph' || di.type === 'FourGraphBox';
  }

  static isMultiGraph(di: ItemRef): di is GraphRef {
    return DashboardGraph.isMultiGraph(di);
  }
}

export class GraphRef extends DashboardGraph implements IItemRef {
  elRef: React.RefObject<HTMLDivElement>;
  autoPosition?: boolean;
  reloadKey?: number;
}

export class TableRef extends DashboardTable implements IItemRef {
  elRef: RefObject<HTMLDivElement>;
  autoPosition?: boolean;
  reloadKey?: number;
}

export class GridStackXM extends GridStack {
  _ignoreCB: boolean;
  _autoColumn: boolean;

  /**
 * Set ignore callback flag on grid
 * @param grid
 * @param ignore false to remove flag
 */
  static setIgnoreCB(grid: GridStack, ignore: boolean) {
    if (ignore)
      (grid as GridStackXM)._ignoreCB = true; // hack: ignore added/removed since we're the one doing the update
    else
      delete (grid as GridStackXM)._ignoreCB;
  }

  /**
   * Check ignore callback flag
   * @param grid
   * @returns true if set to ignore
   */
  static isIgnoreCB(grid: GridStack): boolean {
    return (grid as GridStackXM)._ignoreCB;
  }
}