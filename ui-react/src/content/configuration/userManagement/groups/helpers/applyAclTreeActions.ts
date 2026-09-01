import { ITEM_STATUS } from '@const/aclResponse.constants';
import { iTreeData } from '../interfaces/types';

export interface TreeAction {
  readonly node: iTreeData | string;
  readonly status: 'cycle' | 'import' | 'granted' | 'denied';
}

export interface CheckedKeysState {
  readonly checked: string[];
  readonly halfChecked: string[];
}

interface ApplyAclTreeActionsParams {
  readonly actions: TreeAction[];
  readonly checkedACL: Record<string, boolean> | null | undefined;
  readonly checkedKeys: CheckedKeysState;
  readonly managed: Set<string>;
  readonly nodeMap: Map<string, iTreeData>;
  readonly nodeTitles: Record<string, string>;
  readonly parentMapping: Record<string, string>;
  readonly startingACL: string[];
  readonly treeDataACL: iTreeData[];
}

export interface ApplyAclTreeActionsResult {
  readonly checkedACL: Record<string, boolean>;
  readonly checkedKeys: CheckedKeysState;
  readonly isEditedTree: boolean;
  readonly treeDataACL: iTreeData[];
  // Internal index, mutated in place. Do not subscribe.
  readonly nodeMap: Map<string, iTreeData>;
}

const isGrantedLike = (status: string | undefined): boolean =>
  status === ITEM_STATUS.granted || status === ITEM_STATUS.inherited;

const isPartial = (status: string | undefined): boolean => status === ITEM_STATUS.partial;

const applyCheckedDelta = (
  prev: CheckedKeysState,
  addedChecked: Set<string>,
  removedChecked: Set<string>,
  addedHalf: Set<string>,
  removedHalf: Set<string>,
): CheckedKeysState => {
  const prevCheckedSet = new Set(prev.checked);
  const prevHalfSet = new Set(prev.halfChecked);

  const nextChecked: string[] = [];
  for (const k of prev.checked) {
    if (!removedChecked.has(k)) nextChecked.push(k);
  }
  addedChecked.forEach((k) => {
    if (!prevCheckedSet.has(k)) nextChecked.push(k);
  });

  const nextHalf: string[] = [];
  for (const k of prev.halfChecked) {
    if (!removedHalf.has(k)) nextHalf.push(k);
  }
  addedHalf.forEach((k) => {
    if (!prevHalfSet.has(k)) nextHalf.push(k);
  });

  return { checked: nextChecked, halfChecked: nextHalf };
};

// Applies tree actions with structural sharing for performance.
const applyAclTreeActions = ({
  actions,
  checkedACL,
  checkedKeys,
  managed,
  nodeMap,
  nodeTitles,
  parentMapping,
  startingACL,
  treeDataACL,
}: ApplyAclTreeActionsParams): ApplyAclTreeActionsResult => {
  // Patched nodes; originals in nodeMap remain immutable.
  const patchMap = new Map<string, iTreeData>();
  const nextCheckedACL: Record<string, boolean> = checkedACL ? { ...checkedACL } : {};
  const startingACLSet = new Set(startingACL);
  let isEditedTree = false;

  // Delta accumulators for checkedKeys.
  const addedChecked = new Set<string>();
  const removedChecked = new Set<string>();
  const addedHalf = new Set<string>();
  const removedHalf = new Set<string>();
  const pendingDeniedParentKeys = new Set<string>();

  const getCurrent = (key: string): iTreeData | undefined =>
    patchMap.get(key) ?? nodeMap.get(key);

  const getOrClone = (key: string): iTreeData | undefined => {
    const existing = patchMap.get(key);
    if (existing) return existing;
    const original = nodeMap.get(key);
    if (!original) return undefined;
    const clone: iTreeData = { ...original };
    patchMap.set(key, clone);
    return clone;
  };

  const isManagementNode = (node: iTreeData): boolean =>
    managed.has(String(node.key)) || Boolean(node.isAdmin);

  const registerStatusChange = (key: string, prevStatus: string | undefined, newStatus: string): void => {
    if (prevStatus === newStatus) return;
    const wasChecked = isGrantedLike(prevStatus);
    const wasHalf = isPartial(prevStatus);
    const isChecked = isGrantedLike(newStatus);
    const isHalfNow = isPartial(newStatus);
    if (wasChecked && !isChecked) {
      removedChecked.add(key);
      addedChecked.delete(key);
    }
    if (!wasChecked && isChecked) {
      addedChecked.add(key);
      removedChecked.delete(key);
    }
    if (wasHalf && !isHalfNow) {
      removedHalf.add(key);
      addedHalf.delete(key);
    }
    if (!wasHalf && isHalfNow) {
      addedHalf.add(key);
      removedHalf.delete(key);
    }
  };

  const shouldPropagateDenied = (node: iTreeData): boolean => {
    const children = node.children;
    if (!children?.length) return false;
    return children.every((child: iTreeData) => {
      const childStatus = getCurrent(String(child.key))?.status ?? child.status;
      return childStatus === ITEM_STATUS.denied;
    });
  };

  const flushPendingDeniedParents = (): void => {
    while (pendingDeniedParentKeys.size > 0) {
      const parentKey: string | undefined = pendingDeniedParentKeys.values().next().value;
      if (parentKey === undefined) return;
      pendingDeniedParentKeys.delete(parentKey);
      const parentCurrent = getCurrent(parentKey);
      if (!parentCurrent || !shouldPropagateDenied(parentCurrent)) continue;
      const parentClone = getOrClone(parentKey);
      if (!parentClone) continue;
      const prevStatus = parentCurrent.status;
      parentClone.status = ITEM_STATUS.denied;
      registerStatusChange(parentKey, prevStatus, ITEM_STATUS.denied);
      const ancestorKey = parentMapping[parentKey];
      if (ancestorKey) {
        pendingDeniedParentKeys.add(ancestorKey);
      }
    }
  };

  const setParentsStatus = (
    childKey: string,
    status: string,
    stopCondition: (parent: iTreeData) => boolean = (): boolean => false,
  ): void => {
    const parentKey = parentMapping[childKey];
    if (!parentKey) return;
    const parentCurrent = getCurrent(parentKey);
    if (!parentCurrent) return;
    if (stopCondition(parentCurrent)) return;
    const parentClone = getOrClone(parentKey);
    if (!parentClone) return;
    const prev = parentCurrent.status;
    parentClone.status = status;
    registerStatusChange(parentKey, prev, status);
    setParentsStatus(parentKey, status, stopCondition);
  };

  const setStatus = (node: iTreeData | undefined, status: string, shouldQueueDeniedParents: boolean = true): void => {
    if (!node) return;
    const nodeKey = String(node.key);
    const prevStatus = getCurrent(nodeKey)?.status;

    // Management nodes become granted and disabled.
    if (isManagementNode(node)) {
      const clone = getOrClone(nodeKey);
      if (!clone) return;
      clone.disabled = true;
      clone.status = ITEM_STATUS.granted;
      registerStatusChange(nodeKey, prevStatus, ITEM_STATUS.granted);
      clone.children?.forEach((child) => setStatus(child, ITEM_STATUS.inherited));
      return;
    }

    const clone = getOrClone(nodeKey);
    if (!clone) return;
    clone.status = status;
    clone.disabled = false;
    const baseTitle: string = nodeTitles[nodeKey] ?? (typeof clone.title === 'string' ? clone.title : nodeKey);
    clone.title = baseTitle;
    registerStatusChange(nodeKey, prevStatus, status);

    switch (status) {
      case ITEM_STATUS.inherited:
        nextCheckedACL[nodeKey] = false;
        clone.disabled = true;
        clone.children?.forEach((child) => setStatus(child, ITEM_STATUS.inherited));
        return;
      case ITEM_STATUS.granted:
        nextCheckedACL[nodeKey] = true;
        if (!startingACLSet.has(nodeKey) && typeof clone.title === 'string') {
          clone.title = `${clone.title}*`;
        }
        clone.children?.forEach((child) => setStatus(child, ITEM_STATUS.inherited));
        setParentsStatus(nodeKey, ITEM_STATUS.partial);
        return;
      case ITEM_STATUS.denied:
        nextCheckedACL[nodeKey] = false;
        if (startingACLSet.has(nodeKey) && typeof clone.title === 'string') {
          clone.title = `${clone.title}*`;
        }
        clone.children?.forEach((child) => setStatus(child, ITEM_STATUS.denied, false));
        if (shouldQueueDeniedParents) {
          const parentKey = parentMapping[nodeKey];
          if (parentKey) {
            pendingDeniedParentKeys.add(parentKey);
          }
        }
        return;
      case ITEM_STATUS.partial:
        nextCheckedACL[nodeKey] = false;
        clone.children?.forEach((child) => setStatus(child, ITEM_STATUS.granted));
        return;
      default:
        return;
    }
  };

  const cycleStatus = (node: iTreeData | undefined): void => {
    if (!node) return;
    const key = String(node.key);
    const current = getCurrent(key);
    if (!current) return;
    const children: iTreeData[] = current.children ?? [];
    const statusTable: Record<string, string> = children.length
      ? {
        [ITEM_STATUS.denied]: ITEM_STATUS.granted,
        [ITEM_STATUS.granted]: ITEM_STATUS.denied,
        [ITEM_STATUS.partial]: ITEM_STATUS.granted,
      }
      : {
        [ITEM_STATUS.denied]: ITEM_STATUS.granted,
        [ITEM_STATUS.granted]: ITEM_STATUS.denied,
      };
    const nextStatus = statusTable[String(current.status)];
    if (!nextStatus) return;
    setStatus(current, nextStatus);
    flushPendingDeniedParents();
    
    // Denied parent with management children becomes partial.
    const patched = patchMap.get(key);
    if (patched?.status === ITEM_STATUS.denied && children.some((child) => isManagementNode(child))) {
      const prev = patched.status;
      patched.status = ITEM_STATUS.partial;
      registerStatusChange(key, prev, ITEM_STATUS.partial);
    }
  };

  const importStatus = (node: iTreeData | undefined): void => {
    if (!node) return;
    const key = String(node.key);
    const current = getCurrent(key);
    if (!current || current.status === ITEM_STATUS.granted || current.status === ITEM_STATUS.inherited) {
      return;
    }
    isEditedTree = true;
    setStatus(current, ITEM_STATUS.granted);
  };

  // Dispatch actions
  actions.forEach((action: TreeAction) => {
    const targetKey = String(typeof action.node === 'string' ? action.node : action.node.key);
    const targetNode = getCurrent(targetKey);
    switch (action.status) {
      case 'cycle':
        cycleStatus(targetNode);
        isEditedTree = true;
        return;
      case 'import':
        importStatus(targetNode);
        return;
      case ITEM_STATUS.granted:
        setStatus(targetNode, ITEM_STATUS.granted);
        isEditedTree = true;
        return;
      case ITEM_STATUS.denied:
        setStatus(targetNode, ITEM_STATUS.denied);
        flushPendingDeniedParents();
        isEditedTree = true;
        return;
      default:
        throw new Error(`Unknown action: ${String(action.status)}`);
    }
  });

  // No changes; return stable references.
  if (patchMap.size === 0) {
    return {
      checkedACL: nextCheckedACL,
      checkedKeys,
      isEditedTree,
      treeDataACL,
      nodeMap,
    };
  }

  // Collect all keys on the clone path.
  const pathSet = new Set<string>(patchMap.keys());
  patchMap.forEach((_, key) => {
    let p: string | undefined = parentMapping[key];
    while (p && !pathSet.has(p)) {
      pathSet.add(p);
      p = parentMapping[p];
    }
  });

  // Rebuild only nodes in pathSet; others by reference.
  const rebuild = (node: iTreeData): iTreeData => {
    const key = String(node.key);
    if (!pathSet.has(key)) return node;
    const patched = patchMap.get(key);
    const base: iTreeData = patched ?? node;
    const baseChildren = base.children;
    if (!baseChildren || baseChildren.length === 0) {
      return base;
    }
    let childrenChanged = false;
    const newChildren: iTreeData[] = new Array(baseChildren.length);
    for (let i = 0; i < baseChildren.length; i++) {
      const child = baseChildren[i];
      const childKey = String(child.key);
      if (pathSet.has(childKey)) {
        const rebuilt = rebuild(child);
        if (rebuilt !== child) childrenChanged = true;
        newChildren[i] = rebuilt;
      } else {
        newChildren[i] = child;
      }
    }
    if (patched) {
      if (childrenChanged) {
        return { ...patched, children: newChildren };
      }
      return patched;
    }
    if (childrenChanged) {
      return { ...node, children: newChildren };
    }
    return node;
  };

  let rootsChanged = false;
  const nextRoots: iTreeData[] = new Array(treeDataACL.length);
  for (let i = 0; i < treeDataACL.length; i++) {
    const rebuilt = rebuild(treeDataACL[i]);
    if (rebuilt !== treeDataACL[i]) rootsChanged = true;
    nextRoots[i] = rebuilt;
  }
  const nextTreeDataACL: iTreeData[] = rootsChanged ? nextRoots : treeDataACL;

  // Update nodeMap references for pathSet keys.
  const stack: iTreeData[] = nextTreeDataACL.slice();
  while (stack.length > 0) {
    const node = stack.pop();
    if (!node) continue;
    const key = String(node.key);
    if (!pathSet.has(key)) continue;
    nodeMap.set(key, node);
    const kids = node.children;
    if (kids?.length) {
      for (const child of kids) stack.push(child);
    }
  }

  const deltaEmpty =
    addedChecked.size === 0 &&
    removedChecked.size === 0 &&
    addedHalf.size === 0 &&
    removedHalf.size === 0;
  const nextCheckedKeys: CheckedKeysState = deltaEmpty
    ? checkedKeys
    : applyCheckedDelta(checkedKeys, addedChecked, removedChecked, addedHalf, removedHalf);

  return {
    checkedACL: nextCheckedACL,
    checkedKeys: nextCheckedKeys,
    isEditedTree,
    treeDataACL: nextTreeDataACL,
    nodeMap,
  };
};

export default applyAclTreeActions;
