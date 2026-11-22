import { Status } from "@dto/healthStatus.dto";
import { TopologyGroup, TopologyItem } from "@dto/pageResponse.dto";
import { Location } from "../constants";

/**
 * Shape of the topology data the store holds — the vocabulary the whole module speaks. Free of
 * React and of the DOM, so it can be imported from anywhere without dragging the store along.
 */

/** The layout every other layout is derived from; also the key it is stored under. */
export const BASE_LAYOUT = 'base' as const;
export type LayoutKey = typeof BASE_LAYOUT | (string & {});

/** One column of the topology and the edges leaving it on either side. */
export type Section = Record<Location, {
  edges: EdgeMap[];
  borderBoxCounter: number;
  shiftXByBorderModifier: number;
}> & {
  spaceBetween: number;
  center: number;
};

/** A single edge: where it starts, where it ends, and what is written on it. */
export type EdgeMap = Record<Location, ConnectionPoint> & {
  disabled: boolean;
  label: EdgeLabel,
  position: Record<Location, number>;
};

export interface ConnectionPoint {
  type: string[];
  id: string;
  handle: number;
  path?: Path[];
}

export type EdgeLabel = Record<Location, string> & {
  utilization?: number;
  /** Additional info shown with the connection */
  text?: string;
  /** Sides are labeled by WWN instead of label */
  isWwn: boolean;
  /** Node urls of the sides; they make the side labels links */
  urls?: Partial<Record<Location, string>>;
  hs?: Status;
};

/** An edge reduced to its endpoints — what the sidebar tree selects. */
export interface Relation {
  source: ConnectionPoint,
  target: ConnectionPoint,
}

/** Endpoint identity without the handle: enough to tell whether a node is part of a selection. */
export type ActiveNode = Pick<ConnectionPoint, 'id' | 'type'>;

/**
 * Drops the handle, i.e. which connector of the node the edge uses. Two endpoints are the same
 * node when they match without it, so every identity comparison goes through this.
 */
export const withoutHandle = ({ handle: _handle, ...rest }: ConnectionPoint): Omit<ConnectionPoint, 'handle'> => rest;
export const nodeKey = ({ id, type }: ActiveNode): string => `${type.join('&')}&${id}`;
export const relationKey = ({ source, target }: Relation): string =>
  `${nodeKey(source)}#${source.handle}|${nodeKey(target)}#${target.handle}`;

export interface Order {
  type: string;
  nest: string[];
  children?: Order[];
};

/** How many connections leave a node to either side. */
export type Count = Record<Location, number>;

export interface PathWithChildren {
  indx: number;
  id: string;
  parent: GroupChildren | Child;
}

export type Path = string | PathWithChildren;

export interface DeviceRef { item: TopologyItem | TopologyGroup, nestId: string[]; };

export const isGroupGuard = (obj: TopologyGroup | TopologyItem): obj is TopologyGroup => (obj as TopologyGroup).type !== undefined;
export const isLeaf = (obj: TopologyGroup | TopologyItem) => (obj as TopologyItem).groups == undefined && obj.children == undefined && (obj as TopologyItem).id !== undefined;
export const isDevice = (obj: TopologyGroup | TopologyItem) => obj.children != undefined && isLeaf(obj.children[0]);

/** Geometry the whole module counts in — user units of the topology SVG, not screen pixels. */
export type NodeSize = Record<'height' | 'width', number>;
export type Position = Record<'x' | 'y', number>;

export const NODE_TYPE = {
  port: 'port',
  device: 'device',
  group: 'group',
} as const;

export type NodeType = typeof NODE_TYPE[keyof typeof NODE_TYPE];

/** Anything drawable: every node carries these, whatever its level in the tree. */
export type Base<T> = T & {
  label: string;
  longLabel: string;
  wwn?: string;
  treeNodeLabel?: string; // custom mode tree node label
  url: string;
  id: string;
  hideLabel?: boolean,
  //TODO: better => hideLabel?: boolean | {noSpace: boolen}, then => noSpaceWhenLabelHidden
  noSpaceWhenLabelHidden?: boolean,
  hideBorder?: boolean,
  subsystem?: boolean,
};

/** A leaf — it has connection points, so edges can start and end on it. */
export type BaseChild<T> = Base<T> & {
  connectionPoints: Count;
};

export type Child = Base<{ children: Child[] }> | Base<{ groups: GroupChildren[] }> | BaseChild<Object>;
export type GroupChildren = Base<{ children: Child[], type: string }> | Base<{ type: string, groups: GroupChildren[] }>;

export type SizedObjectBase<T> = NodeSize & T & Position & {
  className?: string,
  compType?: NodeType,
  hideLabel?: boolean,
  type?: string;
};

/** A node that has been through the layout pass: it knows its size and where it sits. */
export type SizedObject = SizedObjectBase<Base<{ children: SizedObject[]; }>> | SizedObjectBase<BaseChild<Object>>;

export const isPort = (obj: GroupChildren | Child): obj is BaseChild<Object> => (obj as BaseChild<Object>).connectionPoints !== undefined;
export const hasChildren = <T,>(obj: GroupChildren | Child | Base<{ children: T[]; }>): obj is Base<{ children: T[]; }> => (obj as Base<{ children: T[]; }>).children !== undefined;
export const hasGroups = (obj: GroupChildren | Child | Base<{ groups: GroupChildren[]; }>): obj is Base<{ groups: GroupChildren[]; }> => (obj as Base<{ groups: GroupChildren[]; }>).groups !== undefined;
