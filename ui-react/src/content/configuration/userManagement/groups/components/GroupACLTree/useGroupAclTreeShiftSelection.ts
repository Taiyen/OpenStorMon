import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useGroupsAclStore } from '../../../store/storeUserManagement';
import { iTreeData } from '../../interfaces/types';

type SelectableTreeNode = iTreeData & {
  readonly checkable?: boolean;
  readonly disableCheckbox?: boolean;
  readonly disabled?: boolean;
};

interface UseGroupAclTreeShiftSelectionParams {
  readonly groupKey: string | number | undefined;
  readonly parentMapping: Record<string, string>;
  readonly treeDataACL: readonly iTreeData[];
}

interface UseGroupAclTreeShiftSelectionResult {
  readonly getShiftRangeKeys: (nodeKey: string) => string[];
  readonly handleNodeMouseEnter: (nodeKey: string) => void;
  readonly handleTreeMouseLeave: () => void;
  readonly setLastClickedKey: (nodeKey: string) => void;
}

const isTreeNodeSelectable = (node: SelectableTreeNode | undefined): boolean =>
  Boolean(node) && !node?.disabled && node?.disableCheckbox !== true && node?.myDisable !== true && node?.checkable !== false;

// Build parent→children index.
const buildSiblingsByParent = (
  parentMapping: Record<string, string>,
  rootNodes: readonly iTreeData[],
): Map<string | undefined, string[]> => {
  const map = new Map<string | undefined, string[]>();
  for (const [childKey, parentKey] of Object.entries(parentMapping)) {
    const bucket = map.get(parentKey);
    if (bucket) {
      bucket.push(childKey);
    } else {
      map.set(parentKey, [childKey]);
    }
  }
  const rootKeys = rootNodes.map((node) => String(node.key));
  if (rootKeys.length > 0) {
    map.set(undefined, rootKeys);
  }
  return map;
};

const resolveShiftRangeKeys = (
  siblingsByParent: Map<string | undefined, string[]>,
  parentMapping: Record<string, string>,
  nodeMap: Map<string, iTreeData>,
  lastClickedKey: string | null,
  targetNodeKey: string | null,
): string[] => {
  if (!lastClickedKey || !targetNodeKey) return [];
  const lastNode = nodeMap.get(lastClickedKey) as SelectableTreeNode | undefined;
  const targetNode = nodeMap.get(targetNodeKey) as SelectableTreeNode | undefined;
  if (!lastNode || !targetNode) return [];
  if (!isTreeNodeSelectable(lastNode) || !isTreeNodeSelectable(targetNode)) return [];

  const lastParentKey = parentMapping[lastClickedKey];
  const targetParentKey = parentMapping[targetNodeKey];
  if (lastParentKey !== targetParentKey) return [];

  const siblingKeys = siblingsByParent.get(lastParentKey) ?? [];
  const lastIndex = siblingKeys.indexOf(lastClickedKey);
  const targetIndex = siblingKeys.indexOf(targetNodeKey);
  if (lastIndex === -1 || targetIndex === -1) return [];

  const start = Math.min(lastIndex, targetIndex);
  const end = Math.max(lastIndex, targetIndex) + 1;
  const slice = siblingKeys.slice(start, end);

  // Skip nodes that became non-selectable after index was built
  return slice.filter((key) => isTreeNodeSelectable(nodeMap.get(key) as SelectableTreeNode | undefined));
};

const SHIFT_CLASS = 'xm-acl-tree-node-title--shift-selectable';

// Manages shift-range selection and hover preview.
const useGroupAclTreeShiftSelection = ({ groupKey, parentMapping, treeDataACL }: UseGroupAclTreeShiftSelectionParams): UseGroupAclTreeShiftSelectionResult => {
  const lastClickedKeyRef = useRef<string | null>(null);
  const hoveredNodeKeyRef = useRef<string | null>(null);
  const isShiftPressedRef = useRef<boolean>(false);

  // Track previous elements for cleanup outside React cycle.
  const prevHighlightElementsRef = useRef<Element[]>([]);

  // Stable structural index.
  const siblingsByParent = useMemo(() => buildSiblingsByParent(parentMapping, treeDataACL), [parentMapping, treeDataACL]);

  // Reset on group change.
  useEffect(() => {
    lastClickedKeyRef.current = null;
    prevHighlightElementsRef.current = [];
  }, [groupKey]);

  const updateDomHighlights = useCallback((newRangeKeys: string[]) => {
    prevHighlightElementsRef.current.forEach(el => el.classList.remove(SHIFT_CLASS));

    if (newRangeKeys.length === 0) {
      prevHighlightElementsRef.current = [];
      return;
    }

    const elements: Element[] = [];
    newRangeKeys.forEach(key => {
      const el = document.querySelector(`[data-tree-node-key="${key}"]`);
      if (el) {
        el.classList.add(SHIFT_CLASS);
        elements.push(el);
      }
    });

    prevHighlightElementsRef.current = elements;
  }, []);

  const getShiftRangeKeys = useCallback((nodeKey: string): string[] => {
    const nodeMap = useGroupsAclStore.getState().nodeMap;
    return resolveShiftRangeKeys(siblingsByParent, parentMapping, nodeMap, lastClickedKeyRef.current, nodeKey);
  }, [parentMapping, siblingsByParent]);

  const refreshHighlightsRef = useRef<() => void>(() => { /* placeholder */ });
  refreshHighlightsRef.current = () => {
    if (isShiftPressedRef.current && hoveredNodeKeyRef.current) {
      updateDomHighlights(getShiftRangeKeys(hoveredNodeKeyRef.current));
    } else {
      updateDomHighlights([]);
    }
  };

  // Global listeners stable via ref indirection.
  useEffect(() => {
    const handleWindowKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Shift' && !isShiftPressedRef.current) {
        isShiftPressedRef.current = true;
        refreshHighlightsRef.current();
      }
    };
    const handleWindowKeyUp = (event: KeyboardEvent): void => {
      if (event.key === 'Shift') {
        isShiftPressedRef.current = false;
        refreshHighlightsRef.current();
      }
    };
    const handleWindowBlur = (): void => {
      isShiftPressedRef.current = false;
      refreshHighlightsRef.current();
    };
    globalThis.addEventListener('keydown', handleWindowKeyDown);
    globalThis.addEventListener('keyup', handleWindowKeyUp);
    globalThis.addEventListener('blur', handleWindowBlur);
    return () => {
      globalThis.removeEventListener('keydown', handleWindowKeyDown);
      globalThis.removeEventListener('keyup', handleWindowKeyUp);
      globalThis.removeEventListener('blur', handleWindowBlur);
    };
  }, []);

  const handleNodeMouseEnter = useCallback((nodeKey: string): void => {
    if (hoveredNodeKeyRef.current !== nodeKey) {
      hoveredNodeKeyRef.current = nodeKey;
      refreshHighlightsRef.current();
    }
  }, []);

  const handleTreeMouseLeave = useCallback((): void => {
    hoveredNodeKeyRef.current = null;
    refreshHighlightsRef.current();
  }, []);

  const setLastClickedKey = useCallback((nodeKey: string): void => {
    lastClickedKeyRef.current = nodeKey;
  }, []);

  return {
    getShiftRangeKeys,
    handleNodeMouseEnter,
    handleTreeMouseLeave,
    setLastClickedKey,
  };
};

export default useGroupAclTreeShiftSelection;
