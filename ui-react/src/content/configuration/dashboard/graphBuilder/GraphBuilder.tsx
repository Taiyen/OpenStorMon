import { Class, ClassesResponseDTO } from '@dto/architecture.dto';
import { DashboardCustomGraphPreview } from '@dto/dashboard.dto';
import axios, { AxiosError } from 'axios';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAppGlobStore } from 'src/appGlobalStore';
import { dashboardDomain } from 'src/component/dashboardTree/dashboardDomain';
import { DashTreeSourceNode, loadDashboardTree, mapDashTree } from 'src/component/dashboardTree/dashboardTreeSource';
import { TreeMenuConfig } from 'src/component/dashboardTree/TreeContextMenu';
import { XmSpinner } from 'src/component/spinner/XmSpinner';
import XmTabsSticky from 'src/component/stickyTab/XmTabsSticky';
import { listCustomGraphs } from 'src/content/configuration/dashboard/graphBuilder/dashboardCustomGraphService';
import { API_URL } from 'src/data/Api';
import { RoutePath } from 'src/data/Routes';
import { Log } from 'src/service/log.service';
import './GraphBuilder.less';
import GraphBuilderTable from './GraphBuilderTable';
import { graphBuilderTreeAccessors } from './graphBuilderTreeAccessors';
import { GROUPS_DIVIDER_KEY, GROUPS_DIVIDER_LABEL, type GbTreeNode as TreeNode } from './graphBuilderTypes';

const CLASS_ORDER = ['virtualization', 'storage', 'san', 'lan', 'database', 'container', 'cloud', 'backup', 'tape'];

function buildAncestorsByGroupId(tree: TreeNode[]): Map<string, string[]> {
  const map = new Map<string, string[]>();
  function walk(nodes: TreeNode[], path: string[]) {
    for (const n of nodes) {
      const key = String(n.key);
      if (n.selectable && n.isLeaf) {
        map.set(key, path);
      } else if (Array.isArray(n.children)) {
        walk(n.children, [...path, key]);
      }
    }
  }
  walk(tree, []);
  return map;
}

function buildDashGroupTree(src: DashTreeSourceNode[]): TreeNode[] {
  const toNode = (n: DashTreeSourceNode, children: TreeNode[]): TreeNode => {
    const key = n.type === 'dashboard' ? `dash:${n.id}` : n.type === 'group' ? n.id : `folder:${n.id}`;
    return {
      key,
      value: key,
      title: n.label,
      label: n.label,
      isLeaf: n.type === 'group',
      selectable: n.type === 'group',
      ...(n.type === 'group' ? {} : { children }),
      ...(n.groupId == null ? {} : { group_id: n.groupId }),
      ...(n.groupRoot ? { group_root: true } : {}),
    };
  };
  const personal = mapDashTree(src.filter(n => n.type !== 'user_group'), toNode);
  const shared = mapDashTree(src.filter(n => n.type === 'user_group'), toNode);
  if (shared.length) {
    personal.push(
      { key: GROUPS_DIVIDER_KEY, value: GROUPS_DIVIDER_KEY, title: GROUPS_DIVIDER_LABEL, label: '', isLeaf: true, selectable: false, disabled: true },
      ...shared,
    );
  }
  return personal;
}

export default function GraphBuilder() {
  const [loading, setLoading] = useState(true);
  const [graphs, setGraphs] = useState<DashboardCustomGraphPreview[]>([]);
  const [classes, setClasses] = useState<Class[]>([]);
  const [dashGroupTree, setDashGroupTree] = useState<TreeNode[]>([]);
  const [treeComplete, setTreeComplete] = useState(true);
  const dashGroupTreeRef = useRef<TreeNode[]>([]);
  const updateTree = useCallback((tree: TreeNode[]) => {
    dashGroupTreeRef.current = tree;
    setDashGroupTree(tree);
  }, []);
  const [ancestorsByGroupId, setAncestorsByGroupId] = useState<Map<string, string[]>>(() => new Map());
  const treeMenu = useMemo<TreeMenuConfig<TreeNode>>(() => ({
    acc: graphBuilderTreeAccessors,
    domain: dashboardDomain,
    ctx: { getNodes: () => dashGroupTreeRef.current, setNodes: updateTree },
    relabel: (n, label) => { n.title = label; n.label = label; },
  }), [updateTree]);
  const reloadAbortRef = useRef<AbortController>(undefined);

  const reloadGraphs = useCallback(() => {
    reloadAbortRef.current?.abort();
    const controller = new AbortController();
    reloadAbortRef.current = controller;
    listCustomGraphs(controller.signal).then(
      ({ data: { data } }) => { if (!controller.signal.aborted) setGraphs(data); },
      (reason: AxiosError) => { if (!controller.signal.aborted) Log.error('Failed to load custom graphs!', reason); }
    );
  }, []);

  useEffect(() => () => reloadAbortRef.current?.abort(), []);

  const dashMenuChildren = useAppGlobStore(s => s.topMenu.find(mn => mn.key === RoutePath.DASHBOARD)?.children);

  const reloadTree = useCallback(async (signal: AbortSignal) => {
    try {
      const src = await loadDashboardTree(signal);
      if (signal.aborted) return;
      const tree = buildDashGroupTree(src);
      updateTree(tree);
      setTreeComplete(true);
      setAncestorsByGroupId(buildAncestorsByGroupId(tree));
    } catch (reason) {
      if (signal.aborted) return;
      setTreeComplete(false);
      Log.error('Failed to load dashboard tree!', reason as AxiosError);
    }
  }, [updateTree]);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      listCustomGraphs(controller.signal),
      axios.get<ClassesResponseDTO>(`${API_URL.ARCHITECTURE}/classes?active=true&skip_acl=true`, { signal: controller.signal }),
    ]).then(([g, c]) => {
      if (controller.signal.aborted) return;
      setGraphs(g.data.data);
      setClasses(c.data.data);
    }, (reason: AxiosError) => { if (!controller.signal.aborted) Log.error('Failed to load Graph Builder data!', reason); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void reloadTree(controller.signal);
    return () => controller.abort();
  }, [dashMenuChildren, reloadTree]);

  if (loading) return <XmSpinner />;

  const tabs = CLASS_ORDER
    .map(cls => classes.find(c => c.class === cls))
    .filter((c): c is Class => Boolean(c))
    .map(c => ({
      key: c.class,
      label: c.label,
      children: (
        <GraphBuilderTable
          cls={c.class}
          items={graphs.filter(g => g.class === c.class)}
          dashGroupTree={dashGroupTree}
          ancestorsByGroupId={ancestorsByGroupId}
          treeComplete={treeComplete}
          treeMenu={treeMenu}
          onChanged={reloadGraphs}
        />
      ),
    }));

  return <XmTabsSticky className="xm-graph-builder xm-form-no-message" items={tabs} />;
}
