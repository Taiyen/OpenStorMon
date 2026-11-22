import { BaseChild, Child, GroupChildren } from "./types";
import { TopologyConnection, TopologyItem } from "@dto/pageResponse.dto";
import { location, Location } from "../constants";

import { Order } from "./types";

export const sortByIntersection = (processData: GroupChildren[], connections: TopologyConnection[], order: Order[]) => {
  if (!processData.length)
    return;

  const walkGroups = <T, Nest = string[]>(walk: (group: GroupChildren | Child, nestType?: Nest) => T, nestType?: Nest): T => {
    if (nestType) {
      for (const group of processData) {
        const result = walk(group, nestType);
        if (result)
          return result;
      }

      return;
    }

    for (const group of processData)
      walk(group);
  };

  const typesInOrder = order.map(o => o.type);
  type ConnectedIdKey = 'sourceId' | 'destinationId';
  type AssociatedConnections = Record<Location, (TopologyConnection & { connectedIdKey: ConnectedIdKey; })[]>;
  const endpointKey = (type: string, id: string) => `${type}&${id}`;
  const connectionsByEndpoint = new Map<string, { conn: TopologyConnection, connectedIdKey: ConnectedIdKey; }[]>();
  const addEndpoint = (key: string, conn: TopologyConnection, connectedIdKey: ConnectedIdKey) => {
    const list = connectionsByEndpoint.get(key);
    if (list)
      list.push({ conn, connectedIdKey });
    else
      connectionsByEndpoint.set(key, [{ conn, connectedIdKey }]);
  };

  connections.forEach(conn => {
    addEndpoint(endpointKey(conn.destinationType, conn.destinationId), conn, 'sourceId');
    addEndpoint(endpointKey(conn.sourceType, conn.sourceId), conn, 'destinationId');
  });

  const getAssociatedConnections = (id: string, type: string): AssociatedConnections => {
    const conns: AssociatedConnections = {
      [location.SOURCE]: [],
      [location.TARGET]: []
    };

    const whereAssignConnection = (typeA, typeB): Location => {
      return typesInOrder.indexOf(typeA) < typesInOrder.indexOf(typeB)
        ? location.SOURCE
        : location.TARGET;
    };

    for (const { conn, connectedIdKey } of connectionsByEndpoint.get(endpointKey(type, id)) ?? [])
      conns[whereAssignConnection(conn.destinationType, conn.sourceType)].push({ ...conn, connectedIdKey });

    return conns;
  };

  const refLeafMap = new Map<string, { rowNumber: number, conns: AssociatedConnections; }>();
  const walkLeafNodes = (callBack: (nodeId: string, rowNumber: number, type: string) => void) => {
    const walk = (obj: GroupChildren | Child, rowNumber = 0, typeParm?: string): number => {
      const type = 'type' in obj ? obj.type : typeParm;
      const nestProp: keyof TopologyItem = 'groups' in obj ? 'groups' : 'children';
      if (!(nestProp in obj)) {
        const key = obj.id;
        rowNumber++;
        callBack(key, rowNumber, type);

        return rowNumber;
      }

      if (hasChildren(obj)) {
        obj.children.forEach(ch => {
          const rowNumberNew = walk(ch, rowNumber, type);
          rowNumber = rowNumberNew;
        });

        return rowNumber;
      }

      const sizes: number[] = [];
      obj[nestProp].forEach(ch => {
        sizes.push(walk(ch, rowNumber, type));
      });

      return Math.max(...sizes);
    };

    return walk;
  };

  const buildLeafLookup = walkLeafNodes((nodeId: string, rowNumber: number, type: string) => {
    if (!refLeafMap.has(nodeId))
      refLeafMap.set(nodeId, { rowNumber, conns: getAssociatedConnections(nodeId, type) });
  });

  const changePositionForLeafs = walkLeafNodes((nodeId: string, rowNumber: number) => {
    const data = refLeafMap.get(nodeId);
    data.rowNumber = rowNumber;

    refLeafMap.set(nodeId, data);
  });

  walkGroups<number, number>(buildLeafLookup);

  // It is necessary to distinguish if leaf device is aggregated or has ports.
  function remakeNest(group: GroupChildren, nest: string[]) {
    function recurse(obj: GroupChildren | BaseChild<object>, activeNest: string[] = []) {
      if ('type' in obj)
        activeNest.push(obj.type);

      if (!activeNest.every((t, i) => t === nest[i]))
        return;

      if (nest.length === activeNest.length) {
        const isMatch = nest.every((t, i) => t === activeNest[i]);
        if (isMatch) {
          const isSubsystemWithLeafs = hasChildren(obj) && isLeafData(obj.children[0]);
          const isAggDevice = hasChildren(obj) && hasChildren(obj.children[0]) && obj.children[0].id == obj.children[0].children[0].id; // Aggregated device has only child with is ref on device itself
          if (isAggDevice || isSubsystemWithLeafs)
            return activeNest;

          return [activeNest, DEVICE_TYPE];
        }

        return;
      }

      const nestProp = 'groups' in obj ? 'groups' : 'children';
      for (const ch of obj[nestProp]) {
        const found = recurse(ch, [...activeNest]);

        if (found)
          return found;
      }
    }

    return recurse(group);
  }

  let layers: (Order & { change: boolean; })[] = order.map(o => ({ ...o, nest: walkGroups(remakeNest, o.nest).flat(), change: true }));
  do {
    // The first run should remove most of the intersections. The second run smooths out potential new intersections created during the first run.
    for (let i = 0; i < 2; i++) {
      for (let j = 0; j < layers.length; j++) {

        const runSortForThisOrder = layers[j].change || layers[j - 1]?.change;
        if (!runSortForThisOrder)
          continue;

        const nodes = walkGroups(getNodesOfType, layers[j].nest);
        if (!nodes.length)
          continue;

        nodes.forEach(node => {
          let rowNumberOfFirstLeaf: number; // helper var for changing positions of leafs later
          const medians: Record<string, number> = {};
          node.children.forEach((nodeChild) => {
            const positionsForMedian: number[] = [];
            [location.SOURCE, location.TARGET].forEach(side => {
              const leafs = getAllLeafIds(nodeChild, side);
              leafs.forEach(id => {
                const refLeaf = refLeafMap.get(id);
                if (refLeaf.rowNumber < rowNumberOfFirstLeaf || !rowNumberOfFirstLeaf)
                  rowNumberOfFirstLeaf = refLeaf.rowNumber;
              });

              leafs.forEach(id => {
                if (!refLeafMap.has(id)) {
                  console.tag('WARNING', "NEVER CASE: missing leaf reference", id, { refLeafMap });
                  return;
                }

                const associatedConnections = refLeafMap.get(id).conns[side];
                const connectedToIds = associatedConnections.map(conn => conn[conn.connectedIdKey]);
                connectedToIds.forEach(id => {
                  positionsForMedian.push(refLeafMap.get(id).rowNumber);
                });
              });
            });

            medians[nodeChild.id] = calculateMedian(positionsForMedian);
          });

          const sortedChildren = node.children.sort((a, b) => medians[a.id] - medians[b.id]);
          node.children = sortedChildren;

          // recalculate position of all leaf nodes in the active layer
          changePositionForLeafs(node, rowNumberOfFirstLeaf - 1, layers[j].type);
        });
      };
    };

    const liftAbleLayers = layers.filter(layer => {
      const newNest = layer.nest.slice(0, -1);
      // TODO: use every instead of startsWith
      const canBeLifted = !layers.some(({ nest: nestCompare }) => nestCompare.length > layer.nest.length && nestCompare.join('&').startsWith(newNest.join('&')));
      if (!canBeLifted)
        layer.change = false;

      return canBeLifted;
    });

    for (const layer of liftAbleLayers) {
      if (layer.nest.length <= 1) {
        layer.change = false;
        continue;
      }

      const newNest = layer.nest.slice(0, -1);
      layer.nest = newNest;
      layer.type = newNest[newNest.length - 1];
      layer.change = true;
    }

    layers = layers.reduce<(Order & { change: boolean; })[]>((acc, cur) => {
      if (acc.length === 0 || acc[acc.length - 1].nest.join('&') !== cur.nest.join('&'))
        acc.push(cur);

      return acc;
    }, []);
  } while (layers.some(o => o.change));
};

const isLeafData = (obj: object) => !('children' in obj) && !('groups' in obj);
const DEVICE_TYPE = 'child' as const;

type GroupObj = GroupChildren | Child;
type NodeWithChildren = Omit<GroupObj, 'groups' | 'children'> & {
  children: GroupObj[];
};

function hasChildren(node: GroupObj): node is BaseChild<{ children: Child[]; }> {
  return (node as any).children !== undefined;
}

const getNodesOfType = <T extends GroupObj>(obj: T, nestType: string[],): NodeWithChildren[] => {
  const loopHelper = (obj: T, key: "groups" | "children", activeNest: string[] = []): NodeWithChildren[] => {
    const founds: NodeWithChildren[] = [];
    for (const ch of obj[key]) {
      const found = recurse(ch, activeNest);

      if (found)
        founds.push(...found);
    }

    return founds || undefined;
  };

  function recurse(obj: T, activeNest: string[] = []) {
    if ('type' in obj && hasChildren(obj)) {
      activeNest.push(obj.type);
      const isDevice = nestType[nestType.length - 1] === DEVICE_TYPE;
      const comparisonPath = isDevice ? nestType.slice(0, -1) : nestType;

      const isMatch = comparisonPath.every((val, i) => val === activeNest[i]);
      if (isMatch) {
        if (isDevice)
          return obj.children.filter(ch => hasChildren(ch) && ch.children.length > 1);// no need to sort device with only one child

        return obj.children.length > 1 ? [obj] : [];
      }

      if (comparisonPath.length === activeNest.length)
        return;

      return loopHelper(obj, 'children', [...activeNest]);
    }

    const nestProp = 'groups' in obj ? 'groups' : 'children';
    // aggregated group into device
    if (!(nestProp in obj)) {
      const [type] = obj.id.split('-');
      activeNest.push(type);
      if (nestType.every((_, indx) => nestType[indx] == activeNest[indx]))
        return [obj];

      return;
    }

    if (nestProp == 'groups') {
      for (const ch of obj[nestProp]) {
        const found = recurse(ch, [...activeNest]);
        if (found)
          return found;
      }
    }

    return loopHelper(obj, nestProp, [...activeNest]);
  }

  return recurse(obj);
};

const getAllLeafIds = (obj: any, side: Location): string[] => {
  const ids: string[] = [];
  const traverse = (node: any) => {
    if (!node) return;
    const nestProp = 'groups' in node ? 'groups' : 'children';
    if (!(nestProp in node) || node.children?.length === 0) {
      ids.push(node.id);
    } else {
      if (nestProp == 'children') {
        (node.children || []).forEach(traverse);
        return;
      }

      traverse(node.groups[side == location.SOURCE ? node.groups.length - 1 : 0]);
    }
  };

  traverse(obj);
  return ids;
};

function calculateMedian(arr: number[]): number {
  if (arr.length === 0) return 0;
  const sorted = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 !== 0
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}