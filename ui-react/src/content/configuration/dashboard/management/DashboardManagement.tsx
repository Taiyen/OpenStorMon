import { BasicResponseDTO } from "@dto/basicResponse.dto";
import { DashboardGraph, DashboardGroup, DashboardItem, DashboardTable, FindDashboardItemDTO, FindItem, FindItemsDTO, UpdateDashboardDTO, UpdateDashboardFolderDTO, UpdateDashboardGroupDTO } from "@dto/dashboard.dto";
import { DashboardBox, PageResponseDTO } from "@dto/pageResponse.dto";
import { makeDashboardDefault, saveItem } from "@parts/dashboard/dashboardService";
import { Button, Col, GetRef, Row, Tree, TreeNodeProps } from "antd";
import { debounce } from "lodash-es";
import { FC, MouseEvent, useEffect, useMemo, useRef, useState } from "react";
import { FaRegFolder, FaRegStar, FaStar } from "react-icons/fa";
import { GoGraph, GoTable } from "react-icons/go";
import { MdOutlineEdit } from "react-icons/md";
import { RxDashboard, RxGroup } from "react-icons/rx";
import { TbTrashX } from "react-icons/tb";
import { useAppGlobStore } from "src/appGlobalStore";
import cfg1 from 'src/assets/dashboard-cfg1.jpg';
import cfg2 from 'src/assets/dashboard-cfg2.jpg';
import { dashboardDomain } from "src/component/dashboardTree/dashboardDomain";
import { DashTreeSourceNode, loadDashboardTree, mapDashTree } from 'src/component/dashboardTree/dashboardTreeSource';
import { getFresh } from "src/component/dashboardTree/hierarchyMutations";
import { DashboardMenuNode, menuDataNodeAccessors } from "src/component/dashboardTree/menuDataNodeAccessors";
import { TreeMenuConfig, deleteDialogFor, renameDialogFor } from "src/component/dashboardTree/TreeContextMenu";
import { TreeNodeCreateButton } from "src/component/dashboardTree/TreeNodeCreateButton";
import GraphDashboardSelect from "src/component/graph/modal/GraphDashboardSelect";
import { XmSpinner } from "src/component/spinner/XmSpinner";
import { GROUPS_DIVIDER_LABEL } from "src/content/configuration/dashboard/graphBuilder/graphBuilderTypes";
import { API_URL } from "src/data/Api";
import { RoutePath } from "src/data/Routes";
import { useAbortController } from "src/hook/useAbortController";
import { MenuNode } from "src/model/MenuNode";
import { Log } from "src/service/log.service";
import { getApi, postApi, putApi } from "src/util/apiCalls";
import { GLOB } from "src/util/Glob";
import './dashboardManagement.less';

const { DirectoryTree } = Tree;

type MenuDataNode = DashboardMenuNode;
type DashboardItemDTO = DashboardGraph | DashboardTable;

/** Structural subset of the antd drop events this component actually reads. */
interface DropInfo {
  node: MenuDataNode;
  dragNode: MenuDataNode;
}

interface AllowDropInfo {
  dragNode: MenuDataNode;
  dropNode: MenuDataNode;
  dropPosition: number;
}

const ROOT = 'root';

enum Context {
  FOLDER = 'folder', DASHBOARD = 'dashboard', GROUP = 'group', ITEM = 'item'
}

function itemLabel(item: DashboardItemDTO) {
  return (item as DashboardGraph).graphLabel || item.label;
}

function byItemLabel(a: DashboardItemDTO, b: DashboardItemDTO) {
  return itemLabel(a).localeCompare(itemLabel(b));
}

function findGroup(box: DashboardBox, groupId: string) {
  return box.groups.find(g => g.dashboard_group_id === groupId);
}

function stopEvent(e: MouseEvent) {
  e.stopPropagation();
  e.preventDefault();
}

function isFolder(mdn: MenuDataNode) {
  return !mdn.graph && !mdn.table && !mdn.group && !mdn.dashboard;
}

/** True for the synthetic tree root and for the roots of shared (user group) branches. */
function isRoot(node: MenuDataNode) {
  return node.itemId === ROOT || !!node.group_id;
}

function getGroupId(node: MenuNode): number | null {
  return MenuNode.getGroupId(node) ?? null;
}

/** Folders first, then dashboards, alphabetically; dividers and shared roots keep their place. */
function sortSiblings(a: MenuDataNode, b: MenuDataNode) {
  if (a.divider || b.divider || a.group_id || b.group_id) return 0;
  if (isFolder(a) && b.dashboard) return -1;
  if (isFolder(b) && a.dashboard) return 1;
  return a.titleText.localeCompare(b.titleText);
}

function findNode(cond: (node: MenuDataNode) => boolean, nodes: MenuDataNode[]): MenuDataNode {
  for (const node of nodes ?? []) {
    if (cond(node)) return node;
    const child = findNode(cond, node.children);
    if (child) return child;
  }
  return undefined;
}

function findDefaultDashboardId(): string | undefined {
  const find = (nodes: MenuNode[] | undefined): string | undefined => {
    for (const mn of nodes ?? []) {
      if (mn.styleClass === 'star') return String(mn.itemId);
      const hit = find(mn.children);
      if (hit) return hit;
    }
    return undefined;
  };
  return find(GLOB.menuService.getDashMenu()?.children);
}

/** Groups whose lazily loaded graphs/tables and fetched geometry live only on the tree nodes, by id. */
function collectLoadedGroups(nodes: MenuDataNode[] | undefined, map: Map<string, MenuDataNode>): Map<string, MenuDataNode> {
  for (const node of nodes ?? []) {
    if (node.group && node.children?.length) map.set(String(node.itemId), node);
    collectLoadedGroups(node.children, map);
  }
  return map;
}

/** Warns and returns true when the destination already holds a sibling named like the dragged node. */
/** Drops every node standing for the given one, be it the node itself or a reloaded copy sharing its id. */
function removeNode(siblings: MenuDataNode[], node: MenuDataNode) {
  for (let i = siblings.length - 1; i >= 0; i--) {
    if (menuDataNodeAccessors.equals(siblings[i], node)) siblings.splice(i, 1);
  }
}

function nameTaken(siblings: MenuDataNode[] | undefined, dragNode: MenuDataNode, what: string) {
  if (!siblings?.some(sibling => sibling.titleText === dragNode.titleText)) return false;
  Log.warn(`Destination already has ${what} with same name "${dragNode.titleText}".`);
  return true;
}

/** Ids of the dashboards the node holds, itself included. */
function collectDashboardIds(node: MenuDataNode, ids: Set<string>): Set<string> {
  if (node.dashboard) ids.add(String(node.itemId));
  for (const child of node.children ?? []) collectDashboardIds(child, ids);
  return ids;
}

/** Among items only alerting tables hold alerts; groups and branches may hold them further down. */
function mayCarryAlerts(dragNode: MenuDataNode) {
  return (dragNode.graph || dragNode.table) ? (dragNode as unknown as DashboardItem).type === 'alerting_table' : true;
}

/** Alert placements the dragged node carries along; for nodes passing {@link mayCarryAlerts}. */
function draggedAlerts(dragNode: MenuDataNode, placements: FindItem[]) {
  if (dragNode.graph || dragNode.table)
    return placements.filter(p => p.dashboard_group.dashboard_group_id === String(dragNode.parent.itemId));
  if (dragNode.group)
    return placements.filter(p => p.dashboard_group.dashboard_group_id === String(dragNode.itemId));
  const dashboards = collectDashboardIds(dragNode, new Set());
  return placements.filter(p => dashboards.has(p.dashboard.dashboard_id));
}

function getIcon(nodeProps: TreeNodeProps) {
  const node = nodeProps.data as MenuDataNode;
  if (node.key === MenuNode.GROUPS_DIVIDER_KEY) return null;
  if (node.graph) return <GoGraph title="Graph" />;
  if (node.table) return <GoTable title="Table" />;
  if (node.group) return <RxGroup title="Group" />;
  if (node.dashboard) return <RxDashboard title="Dashboard" />;
  return <FaRegFolder />;
}

function showExample() {
  GLOB.app.modal.info({
    title: 'How to add graph to dashboard',
    closable: true,
    mask: { closable: true },
    content: <div>
      <p>
        Select a graph and click on the star on the top right
        <img alt="graph_star" src={cfg1} />
      </p>
      <br />
      <p>
        Use the context menu (right click) and create a new dashboard
        <img alt="dashboard_context" src={cfg2} />
      </p>
    </div>
  });
}

const DashboardManagement: FC = () => {

  const { signal } = useAbortController();
  const [dragging, setDragging] = useState(false);
  const [treeData, setTreeData] = useState<MenuDataNode[]>([]);
  const [loading, setLoading] = useState(false);
  const treeRef = useRef<GetRef<typeof DirectoryTree>>(undefined);
  const tdRef = useRef(treeData);
  const ownChildrenRef = useRef(GLOB.menuService.getDashMenu()?.children);
  const ownReload = useRef(false);
  const nodeToExpand = useRef<MenuDataNode>(undefined);
  const expandDebounced = useMemo(() => debounce((node: MenuDataNode) => {
    if (!node || !treeRef?.current) return;
    treeRef.current.state.expandedKeys.push(node.key);
    setTreeData(prev => {
      tdRef.current = [...prev];
      return tdRef.current;
    });
  }, 1000), []);
  const { readonly } = GLOB.userInfo;

  useEffect(() => {
    refresh();
    return () => expandDebounced.cancel();
  }, []);

  const dashMenuChildren = useAppGlobStore(s => s.topMenu.find(mn => mn.key === RoutePath.DASHBOARD)?.children);
  useEffect(() => {
    if (ownReload.current || dashMenuChildren === ownChildrenRef.current) return;
    ownChildrenRef.current = dashMenuChildren;
    refresh();
  }, [dashMenuChildren]);

  function reloadDashboardsLocal() {
    ownReload.current = true;
    return GLOB.menuService.reloadDashboards().then(() => {
      ownChildrenRef.current = GLOB.menuService.getDashMenu()?.children;
    }).finally(() => { ownReload.current = false; });
  }

  function setTD(td: MenuDataNode[]) {
    tdRef.current = td;
    setTreeData(td);
  }

  const cfg: TreeMenuConfig<MenuDataNode> = {
    acc: menuDataNodeAccessors,
    domain: { ...dashboardDomain, reload: () => reloadDashboardsLocal() },
    ctx: { getNodes: () => tdRef.current, setNodes: setTD },
    relabel: (live, label) => { live.titleText = label; live.label = label; live.title = createLabel(live); },
    decorateChild: child => {
      if (child.group) {
        (child as unknown as DashboardGroup).dashboard_group_id = String(child.itemId);
        // here a group holds items and loads them on expand, unlike in the select tree where it is a leaf
        child.isLeaf = false;
        child.children = [];
      }
      child.title = createLabel(child);
    },
  };

  /** The dashboard page, the only source of group geometry and of the graphs/tables a group holds. */
  function fetchDashboardBox(dashboardId: string): Promise<DashboardBox> {
    return getApi<PageResponseDTO>(`${API_URL.DASHBOARD_MENU}/dashboard/${dashboardId}`, signal)
      .then(response => response.data.data.tabs[0].content[0] as DashboardBox);
  }

  function refresh() {
    void loadDashboardTree(signal).then(src => {
      const defaultDashId = findDefaultDashboardId();
      const loadedGroups = collectLoadedGroups(tdRef.current, new Map());
      const toNode = (n: DashTreeSourceNode, children: MenuDataNode[]): MenuDataNode => {
        const mdn = {
          key: n.id, value: n.id, itemId: n.id, titleText: n.label,
          dashboard: n.type === 'dashboard',
          group: n.type === 'group',
          isLeaf: false,
          ...(n.type === 'group' ? { dashboard_group_id: n.id, label: n.label } : {}),
          ...(n.groupRoot ? { group_id: n.groupId } : {}),
          ...(n.type === 'dashboard' && n.id === defaultDashId ? { styleClass: 'star' } : {}),
        } as MenuDataNode;
        if (n.type === 'group') {
          const prev = loadedGroups.get(n.id) as MenuDataNode & Partial<DashboardGroup>;
          if (prev) {
            Object.assign(mdn, { width: prev.width, height: prev.height, x: prev.x, y: prev.y });
            children = prev.children;
          }
        }
        children.forEach(c => { c.parent = mdn; c.title = createLabel(c); });
        mdn.children = children;
        mdn.title = createLabel(mdn);
        return mdn;
      };
      const personal = mapDashTree(src.filter(n => n.type !== 'user_group'), toNode);
      const shared = mapDashTree(src.filter(n => n.type === 'user_group'), toNode);
      if (shared.length) {
        personal.push({
          key: MenuNode.GROUPS_DIVIDER_KEY, itemId: MenuNode.GROUPS_DIVIDER_KEY,
          value: MenuNode.GROUPS_DIVIDER_KEY, disabled: true, isLeaf: true, divider: true, titleText: '',
          title: <span>{GROUPS_DIVIDER_LABEL}</span>
        }, ...shared);
      }
      const root = { titleText: 'Dashboard', itemId: ROOT, key: ROOT, value: ROOT, isLeaf: false } as MenuDataNode;
      root.children = personal;
      personal.forEach(c => c.parent = root);
      root.title = createLabel(root);
      setTD([root]);
    }, reason => Log.error('Failed to load dashboard tree!', reason));
  }

  function makeDefault(dashboard: MenuDataNode) {
    void makeDashboardDefault(dashboard).then(() => {
      const prevDefault = findNode(node => node.dashboard && node.styleClass === 'star', tdRef.current);
      if (prevDefault) {
        prevDefault.styleClass = null;
        refreshTreeData(prevDefault);
      }
      const fresh = getFresh<MenuDataNode>(dashboard, tdRef.current, menuDataNodeAccessors);
      if (fresh) {
        fresh.styleClass = 'star';
        refreshTreeData(fresh);
      }
      void reloadDashboardsLocal();
      Log.success(dashboard.titleText + ' is now default dashboard.');
    });
  }

  function createLabel(mdn: MenuDataNode) {
    const belongsToGroup = (getGroupId(mdn) !== null);
    const disableEdits = (readonly && belongsToGroup);
    const isItem = mdn.graph || mdn.table;

    return <span className="xm-dash-manage-item" data-testid="dashboard-tree-item">
      {mdn.titleText || mdn.title} {mdn.dashboard && mdn.styleClass === 'star' ? <div className="xm-dash-manage-item-star" title='Default dashboard'><FaStar /></div> : ''}
      <span className="xm-dash-manage-item-actions">
        {mdn.dashboard && mdn.styleClass !== 'star' && <Button className="hover-info xm-dash-manage-star" type="text" title="Make default dashboard" icon={<FaRegStar />}
          onClick={e => { stopEvent(e); makeDefault(mdn); }} />}
        {!(disableEdits || mdn.group || isItem) && <TreeNodeCreateButton node={mdn} cfg={cfg} />}
        <Button className="hover-info" disabled={disableEdits || (mdn.itemId === ROOT) || !!mdn.group_id || isItem}
          type="text" icon={<MdOutlineEdit />} title="Rename" data-testid="dashboard-tree-rename-btn"
          onClick={e => {
            stopEvent(e);
            renameDialogFor(mdn, mdn.dashboard ? Context.DASHBOARD : mdn.group ? Context.GROUP : Context.FOLDER, cfg);
          }} />
        <Button className="hover-danger" disabled={disableEdits || (mdn.itemId === ROOT) || !!mdn.group_id}
          type="text" icon={<TbTrashX />} title="Remove" data-testid="dashboard-tree-remove-btn"
          onClick={e => {
            stopEvent(e);
            deleteDialogFor(mdn, mdn.dashboard ? Context.DASHBOARD : mdn.group ? Context.GROUP : isItem ? Context.ITEM : Context.FOLDER, cfg);
          }} />
      </span>
    </span>;
  }

  function refreshTreeData(item: MenuDataNode) {
    item.title = createLabel(item);
    const result = GraphDashboardSelect.refreshRekur(item, tdRef.current);
    if (result) setTD(result);
  }

  function toItemNode(item: DashboardItemDTO, parent: MenuDataNode, kind: 'graph' | 'table'): MenuDataNode {
    const node: MenuDataNode = {
      ...item, parent, key: item.dashboard_item_id, value: item.dashboard_item_id,
      itemId: item.dashboard_item_id, titleText: itemLabel(item), [kind]: true, isLeaf: true
    };
    node.title = createLabel(node);
    return node;
  }

  /** Copies the persisted group's geometry and its graph/table children onto the tree node. */
  function applyGroup(node: MenuDataNode, group: DashboardGroup | undefined) {
    if (group) Object.assign(node, { width: group.width, height: group.height, x: group.x, y: group.y });
    node.children = !group ? [] : [
      ...group.graphs.toSorted(byItemLabel).map(g => toItemNode(g, node, 'graph')),
      ...group.tables.toSorted(byItemLabel).map(t => toItemNode(t, node, 'table')),
    ];
  }

  function loadData(dataNode: MenuDataNode): Promise<void> {
    if (!dataNode.group || !dataNode.parent) return Promise.resolve();
    dataNode.loading = true;
    return fetchDashboardBox(String(dataNode.parent.itemId)).then(box => {
      applyGroup(dataNode, findGroup(box, String(dataNode.itemId)));
      refreshTreeData(dataNode);
    }, reason => {
      Log.error('Failed to get dashboard!', reason);
    }).finally(() => dataNode.loading = false);
  }

  /** Moves the dragged node under the drop target locally, mirroring the move already persisted on the BE. */
  function reposition(e: DropInfo) {
    return reloadDashboardsLocal().then(() => {
      const drag = getFresh<MenuDataNode>(e.dragNode, tdRef.current, menuDataNodeAccessors);
      const drop = getFresh<MenuDataNode>(e.node, tdRef.current, menuDataNodeAccessors);
      const prevParent = drag.parent;
      removeNode(prevParent.children, drag);
      drag.parent = drop;
      // the target can have loaded its items meanwhile, already listing the moved one
      removeNode(drop.children, drag);
      drop.children.splice(0, 0, drag);
      drop.children.sort(sortSiblings);
      let tree = GraphDashboardSelect.refreshRekur(prevParent, tdRef.current);
      tree = GraphDashboardSelect.refreshRekur(drop, tree);
      setTD(tree);
    });
  }

  /** Graph or table dropped onto a group. */
  async function dropItem(e: DropInfo) {
    const item = e.dragNode as unknown as DashboardItem;
    // Alerting tables carry no url/tab/interval, so they all compare equal; the BE merges them instead of refusing.
    const merges = item.type === 'alerting_table';
    const otherGroups = (e.node.parent.children ?? []).filter(group => group !== e.dragNode.parent);
    if (!merges && otherGroups.some(group => (group.children as unknown as DashboardItem[])?.some(c => DashboardItem.equals(c, item)))) {
      Log.warn('Target dashboard already contains this item!');
      return;
    }
    item.y = item.x = DashboardGraph.DEFAULT_COORDINATE;
    const response = await saveItem(item, e.node as unknown as DashboardGroup);
    // A different id back means this table was merged into the alerting table the target dashboard already had.
    await (response.data.data.dashboard_item_id === item.dashboard_item_id ? reposition(e) : absorbItem(e));
  }

  /** Drops the merged-away item from the tree and reloads the target groups, one of which absorbed its alerts. */
  function absorbItem(e: DropInfo) {
    return reloadDashboardsLocal().then(async () => {
      const drag = getFresh<MenuDataNode>(e.dragNode, tdRef.current, menuDataNodeAccessors);
      const drop = getFresh<MenuDataNode>(e.node, tdRef.current, menuDataNodeAccessors);
      const source = drag.parent;
      source.children.splice(source.children.indexOf(drag), 1);
      // The BE merges into any alerting table of the target dashboard, not necessarily the drop group's own.
      const dashboard = drop.parent as MenuDataNode;
      const loaded = (dashboard.children ?? []).filter(node => node.group && node.children?.length);
      if (loaded.length) {
        await fetchDashboardBox(String(dashboard.itemId)).then(
          box => loaded.forEach(node => applyGroup(node, findGroup(box, String(node.itemId)))),
          reason => Log.error('Failed to get dashboard!', reason));
      }
      let tree = GraphDashboardSelect.refreshRekur(source, tdRef.current);
      tree = GraphDashboardSelect.refreshRekur(dashboard, tree) ?? tree;
      setTD(tree);
    });
  }

  /** Group dropped onto a dashboard. */
  async function dropGroup(e: DropInfo) {
    if (nameTaken(e.node.children, e.dragNode, 'group')) return;
    const dragged = (e.dragNode.children ?? []) as unknown as DashboardItem[];
    for (const target of e.node.children ?? []) {
      for (const child of target.children ?? []) {
        if (dragged.some(g => DashboardItem.equals(g, child as unknown as DashboardItem))) {
          Log.warn(`Destination group "${target.titleText}" already contains item "${child.titleText}".`);
          return;
        }
      }
    }

    let group = e.dragNode as unknown as DashboardGroup;
    if (group.width == null) {
      // Geometry is absent on tree-sourced nodes; without it the PUT below would wipe it.
      let fetched: DashboardGroup;
      try {
        const box = await fetchDashboardBox(String(e.dragNode.parent.itemId));
        fetched = findGroup(box, String(e.dragNode.itemId));
      } catch (reason) {
        Log.error(`Failed to load group ${e.dragNode.titleText}!`, reason);
        return;
      }
      if (!fetched) {
        // Group vanished from the source dashboard, i.e. it was changed elsewhere.
        Log.warn(`Group ${e.dragNode.titleText} no longer exists in source dashboard.`);
        return;
      }
      group = fetched;
    }

    const dto = new UpdateDashboardGroupDTO(group);
    dto.dashboard_id = e.node.itemId;
    await putApi<BasicResponseDTO, UpdateDashboardGroupDTO>(`${API_URL.DASHBOARD}/group/${group.dashboard_group_id}`, dto)
      .then(() => reposition(e), reason => Log.error(`Failed to save group ${e.dragNode.titleText}!`, reason));
  }

  /** Dashboard or folder dropped onto a folder; both move through the same re-parenting payload. */
  async function dropBranch(e: DropInfo) {
    const kind = e.dragNode.dashboard ? Context.DASHBOARD : Context.FOLDER;
    const siblings = kind === Context.FOLDER ? e.node.children?.filter(isFolder) : e.node.children;
    if (nameTaken(siblings, e.dragNode, kind)) return;
    const parent = isRoot(e.node) ? null : e.node.itemId;
    await putApi<BasicResponseDTO, UpdateDashboardDTO & UpdateDashboardFolderDTO>(
      `${API_URL.DASHBOARD}/${kind}/${e.dragNode.itemId}`, { parent, group_id: getGroupId(e.node) })
      .then(() => reposition(e), reason => Log.error(`Failed to save ${kind} ${e.dragNode.titleText}!`, reason));
  }

  /**
   * Warns and returns true when the move would put an alert into a dashboard shared with a user group
   * the alert itself is not shared with. Placements are fetched per drop, so drops made earlier cannot
   * make the answer stale; a failed fetch blocks the move.
   */
  async function alertSharingBlocks(e: DropInfo) {
    const targetGroup = getGroupId(e.node);
    // only a move into another user group can expose alerts
    if (targetGroup === null || targetGroup === getGroupId(e.dragNode) || !mayCarryAlerts(e.dragNode)) return false;

    let placements: FindItem[];
    try {
      const response = await postApi<FindItemsDTO, FindDashboardItemDTO>(API_URL.DASHBOARD_FIND_ITEM, { type: 'alerting_table' });
      placements = response.data.data;
    } catch (reason) {
      Log.error('Failed to get alerts in dashboards!', reason);
      return true;
    }

    if (!draggedAlerts(e.dragNode, placements).some(p => p.alerting_shared_group_id !== targetGroup)) return false;
    Log.warn('Alerts can only go to dashboards of the group they are shared with.');
    return true;
  }

  async function handleDrop(e: DropInfo) {
    try {
      setLoading(true);
      if (await alertSharingBlocks(e)) return;
      if (e.dragNode.graph || e.dragNode.table) await dropItem(e);
      else if (e.dragNode.group) await dropGroup(e);
      else await dropBranch(e);
    } finally {
      setLoading(false);
    }
  }

  function allowDrop({ dragNode, dropNode, dropPosition }: AllowDropInfo) {
    if (dragNode.itemId === dropNode.itemId || dropNode.itemId === MenuNode.GROUPS_DIVIDER_KEY) return false;
    if (readonly && (getGroupId(dragNode) !== null || getGroupId(dropNode) !== null)) return false;

    const expanded = treeRef.current.state.expandedKeys.includes(dropNode.key);
    if (dropNode.children?.length) {
      // Dropping between expanded children would reorder rather than re-parent.
      if (expanded && dropPosition !== 0) return false;
    } else if (expanded || dropNode.isLeaf) {
      nodeToExpand.current = null;
      expandDebounced(null);
    } else if (nodeToExpand.current !== dropNode) {
      // Hovering an empty branch expands it, so its children can be targeted directly.
      nodeToExpand.current = dropNode;
      expandDebounced(dropNode);
    }

    if (dragNode.graph || dragNode.table) {
      if (!dropNode.group) return false;
    } else if (dragNode.group) {
      if (!dropNode.dashboard) return false;
    } else if (!isFolder(dropNode)) return false;

    return !dropNode.children?.some(g => g.itemId === dragNode.itemId);
  }

  return <div className="xm-dash-manage">
    <Row>
      <Col sm={24} md={22} lg={20} xl={18} xxl={16}>
        {loading && <XmSpinner />}
        {!!treeData?.length && <DirectoryTree ref={treeRef}
          defaultExpandedKeys={[ROOT]}
          draggable={(node: MenuDataNode) => ((!isRoot(node) || dragging) && (!readonly || (getGroupId(node) === null)))}
          blockNode
          selectable={false}
          treeData={treeData}
          loadData={loadData}
          icon={getIcon}
          onDragStart={() => setDragging(true)}
          onDragEnd={() => setDragging(false)}
          onDrop={e => void handleDrop(e)}
          allowDrop={allowDrop}
        />}
      </Col>
    </Row>
    <Row>
      <Col sm={24} md={22} lg={20} xl={18} xxl={16}>
        <div className="xm-dash-manage-help">
          How to add a item into the dashboard:
          <ul>
            <li><a href="https://xormon.com/dashboard.php" target="_blank">Online documentation</a></li>
            <li>See <a onClick={showExample}>example</a></li>
          </ul>
          If you want to define your dashboard selections based on <a href="https://xormon.com/regular_expression.php" target="_blank">RegEx</a>
          &#32;or <a href="https://xormon.com/tagging.php" target="_blank">Tags</a>, first create a custom group and add it to the dashboard.
        </div>
      </Col>
    </Row>

  </div>;
};


export default DashboardManagement;
