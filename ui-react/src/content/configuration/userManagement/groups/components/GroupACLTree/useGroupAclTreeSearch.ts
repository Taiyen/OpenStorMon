import { useMemo } from 'react';
import { iTreeData } from '../../interfaces/types';

interface UseGroupAclTreeSearchParams {
  readonly parentMapping: Record<string, string>;
  readonly searchValue: string;
  readonly treeDataACL: iTreeData[];
}

interface UseGroupAclTreeSearchResult {
  readonly treeDataWithSearch: iTreeData[];
}

const getNodeLabel = (node: iTreeData): string => (typeof node.title === 'string' ? node.title : String(node.key));

const collectMatchedKeys = (nodes: iTreeData[], normalizedSearchValue: string, matchedKeys: Set<string>): void => {
  nodes.forEach((node: iTreeData) => {
    if (getNodeLabel(node).toLowerCase().includes(normalizedSearchValue)) {
      matchedKeys.add(String(node.key));
    }
    if (node.children?.length) {
      collectMatchedKeys(node.children, normalizedSearchValue, matchedKeys);
    }
  });
};

const buildVisibleKeys = (matchedKeys: Set<string>, parentMapping: Record<string, string | undefined>): Set<string> => {
  const visibleKeys: Set<string> = new Set<string>(matchedKeys);
  matchedKeys.forEach((key: string) => {
    let parentKey: string | undefined = parentMapping[key];
    while (parentKey) {
      visibleKeys.add(parentKey);
      parentKey = parentMapping[parentKey];
    }
  });
  return visibleKeys;
};

const filterTreeByVisibleKeys = (nodes: iTreeData[], visibleKeys: Set<string>): iTreeData[] => {
  let hasChanges = false;
  const filteredNodes: iTreeData[] = [];

  for (const node of nodes) {
    if (!visibleKeys.has(String(node.key))) {
      hasChanges = true;
      continue;
    }

    if (!node.children?.length) {
      filteredNodes.push(node);
      continue;
    }

    const filteredChildren = filterTreeByVisibleKeys(node.children, visibleKeys);
    if (filteredChildren !== node.children) {
      hasChanges = true;
      filteredNodes.push({ ...node, children: filteredChildren });
    } else {
      filteredNodes.push(node);
    }
  }

  return hasChanges ? filteredNodes : nodes;
};

// Returns filtered tree without modifying domain data.
const useGroupAclTreeSearch = ({ parentMapping, searchValue, treeDataACL }: UseGroupAclTreeSearchParams): UseGroupAclTreeSearchResult => {
  const treeDataWithSearch: iTreeData[] = useMemo(() => {
    if (!treeDataACL.length || !searchValue.trim()) {
      return treeDataACL;
    }
    const normalizedSearchValue: string = searchValue.toLowerCase();
    const matchedKeys: Set<string> = new Set<string>();
    collectMatchedKeys(treeDataACL, normalizedSearchValue, matchedKeys);
    if (!matchedKeys.size) {
      return treeDataACL;
    }
    const visibleKeys: Set<string> = buildVisibleKeys(matchedKeys, parentMapping);
    return filterTreeByVisibleKeys(treeDataACL, visibleKeys);
  }, [parentMapping, searchValue, treeDataACL]);
  return { treeDataWithSearch };
};

export default useGroupAclTreeSearch;
