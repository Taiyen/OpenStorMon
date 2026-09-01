import { BasicResponseDTO } from "@dto/basicResponse.dto";
import { DashboardGraph, DashboardGroup, DashboardItem, DashboardTable, UpdateDashboardDTO, UpdateDashboardFolderDTO, UpdateDashboardGroupDTO } from "@dto/dashboard.dto";
import { DashboardBox, PageResponseDTO } from "@dto/pageResponse.dto";
import { makeDashboardDefault, saveItem } from "@parts/dashboard/dashboardService";
import { Button, Col, GetRef, Row, Tree, TreeNodeProps } from "antd";
import { debounce } from "lodash-es";
import { FC, useEffect, useMemo, useRef, useState } from "react";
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
import { API_URL } from "src/data/Api";
import { RoutePath } from "src/data/Routes";
import { useAbortController } from "src/hook/useAbortController";
import { MenuNode } from "src/model/MenuNode";
import { Log } from "src/service/log.service";
import { getApi, putApi } from "src/util/apiCalls";
import { GLOB } from "src/util/Glob";
import './dashboardManagement.less';

const { DirectoryTree } = Tree;

type MenuDataNode = DashboardMenuNode;

const ROOT = 'root';

enum Context {
  FOLDER = 'folder', DASHBOARD = 'dashboard', GROUP = 'group', ITEM = 'item'
}

function sortGraphs(a: DashboardGraph, b: DashboardGraph) {
  return a.graphLabel.localeCompare(b.graphLabel);
}

function sortTables(a: DashboardTable, b: DashboardTable) {
  return a.label.localeCompare(b.label);
}

let nodeToExpand: MenuDataNode;

const DashboardManagement: FC = props => {

  const { signal } = useAbortController();
  const [dragging, setDragging] = useState(false);
  const [treeData, setTreeData] = useState<MenuDataNode[]>([]);
  const [loading, setLoading] = useState(false);
  const treeRef = useRef<GetRef<typeof DirectoryTree>>();
  const tdRef = useRef(treeData);
  const ownChildrenRef = useRef(GLOB.menuService.getDashMenu()?.children);
  const ownReload = useRef(false);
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
      if (child.group) (child as unknown as DashboardGroup).dashboard_group_id = String(child.itemId);
      child.title = createLabel(child);
    },
  };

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

  // Lazily loaded graphs/tables (and fetched geometry) live only on tree nodes;
  function collectLoadedGroups(nodes: MenuDataNode[] | undefined, map: Map<string, MenuDataNode>): Map<string, MenuDataNode> {
    for (const node of nodes ?? []) {
      if (node.group && node.children?.length) map.set(String(node.itemId), node);
      collectLoadedGroups(node.children, map);
    }
    return map;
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
          title: <span>----------------- Group Dashboards ----------------</span>
        }, ...shared);
      }
      const root = { titleText: 'Dashboard', itemId: ROOT, key: ROOT, value: ROOT, isLeaf: false } as MenuDataNode;
      root.children = personal;
      personal.forEach(c => c.parent = root);
      root.title = createLabel(root);
      setTD([root]);
    }, reason => Log.error('Failed to load dashboard tree!', reason));
  }

  function findNode(cond: (node: MenuDataNode) => boolean, nodes: MenuDataNode[]): MenuDataNode {
    if (!nodes) return;
    for (const node of nodes) {
      if (cond(node)) return node;
      const child = findNode(cond, node.children);
      if (child) return child;
    }
  }

  function makeDefault(dashboard: MenuDataNode) {
    void makeDashboardDefault(dashboard).then(() => {
      const prevDefault = findNode((node) => node.dashboard && node.styleClass === 'star', tdRef.current);
      if (prevDefault) {
        prevDefault.styleClass = null;
        refreshTreeData(prevDefault);
      }
      const fresh = getFresh<MenuDataNode>(dashboard, tdRef.current, menuDataNodeAccessors);
      fresh.styleClass = 'star';
      refreshTreeData(fresh);
      void reloadDashboardsLocal();
      Log.success(dashboard.titleText + ' is now default dashboard.');
    });
  }

  function createLabel(mdn: MenuDataNode) {
    const belongsToGroup = (getGroupId(mdn) !== null);
    const disableEdits = (readonly && belongsToGroup);

    return <span className="xm-dash-manage-item" data-testid="dashboard-tree-item">
      {mdn.titleText || mdn.title} {mdn.dashboard && mdn.styleClass === 'star' ? <div className="xm-dash-manage-item-star" title='Default dashboard'><FaStar /></div> : ''}
      <span className="xm-dash-manage-item-actions">
        {mdn.dashboard && mdn.styleClass !== 'star' && <Button className="hover-info xm-dash-manage-star" type="text" title="Make default dashboard" icon={<FaRegStar />}
          onClick={e => {
            e.stopPropagation();
            e.preventDefault();
            makeDefault(mdn);
          }} />}
        {!(disableEdits || mdn.group || mdn.graph || mdn.table) && <TreeNodeCreateButton node={mdn} cfg={cfg} />}
        <Button className="hover-info" disabled={disableEdits || (mdn.itemId === ROOT) || !!mdn.group_id || mdn.graph || mdn.table}
          type="text" icon={<MdOutlineEdit />} title="Rename" data-testid="dashboard-tree-rename-btn" onClick={e => {
            e.stopPropagation();
            e.preventDefault();
            renameDialogFor(mdn, mdn.dashboard ? Context.DASHBOARD : mdn.group ? Context.GROUP : Context.FOLDER, cfg);
          }} />
        <Button className="hover-danger" disabled={disableEdits || (mdn.itemId === ROOT) || !!mdn.group_id}
          type="text" icon={<TbTrashX />} title="Remove" data-testid="dashboard-tree-remove-btn" onClick={e => {
            e.stopPropagation();
            e.preventDefault();
            deleteDialogFor(mdn, mdn.dashboard ? Context.DASHBOARD : mdn.group ? Context.GROUP : (mdn.graph || mdn.table) ? Context.ITEM : Context.FOLDER, cfg);
          }} />
      </span>
    </span>;
  }

  function refreshTreeData(item: MenuDataNode) {
    item.title = createLabel(item);
    const result = GraphDashboardSelect.refreshRekur(item, tdRef.current);
    if (result) {
      setTD(result);
    };
  }

  function loadData(dataNode: MenuDataNode): Promise<any> {
    if (!dataNode.group || !dataNode.parent) return Promise.resolve();
    dataNode.loading = true;
    return getApi<PageResponseDTO>(`${API_URL.DASHBOARD_MENU}/dashboard/${String(dataNode.parent.itemId)}`, signal).then(response => {
      const box = response.data.data.tabs[0].content[0] as DashboardBox;
      const group = box.groups.find(g => g.dashboard_group_id === dataNode.itemId);
      if (group) Object.assign(dataNode, { width: group.width, height: group.height, x: group.x, y: group.y });
      dataNode.children = !group ? [] : [...group.graphs.toSorted(sortGraphs).map(g => {
        const gi: MenuDataNode = { ...g, parent: dataNode, key: g.dashboard_item_id, value: g.dashboard_item_id, titleText: g.graphLabel, itemId: g.dashboard_item_id, graph: true, isLeaf: true };
        gi.title = createLabel(gi);
        return gi;
      }), ...group.tables.toSorted(sortTables).map(t => {
        const mdn: MenuDataNode = { ...t, parent: dataNode, key: t.dashboard_item_id, value: t.dashboard_item_id, titleText: t.label, itemId: t.dashboard_item_id, table: true, isLeaf: true };
        mdn.title = createLabel(mdn);
        return mdn;
      })];
      refreshTreeData(dataNode);
    }, (reason) => {
      Log.error('Failed to get dashboard!', reason);
    }).finally(() => dataNode.loading = false);
  }

  function isFolder(mdn: MenuDataNode) {
    return !mdn.graph && !mdn.table && !mdn.group && !mdn.dashboard;
  }

  function isRoot(node: MenuDataNode) {
    return node.itemId === ROOT || node.group_id;
  }

  function getGroupId(node: MenuNode) {
    if (!node) return null;
    if (node.group_id) return node.group_id;
    return getGroupId(node.parent);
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
          onDragStart={info => setDragging(true)}
          onDragEnd={info => setDragging(false)}
          onDrop={async e => {
            try {
              setLoading(true);

              function reposition() {
                return reloadDashboardsLocal().then(() => {
                  const drag = getFresh<MenuDataNode>(e.dragNode, tdRef.current, menuDataNodeAccessors);
                  const drop = getFresh<MenuDataNode>(e.node, tdRef.current, menuDataNodeAccessors);
                  const prevParent = drag.parent;
                  const prevChildren = prevParent.children;
                  prevChildren.splice(prevChildren.indexOf(drag), 1);
                  drag.parent = drop;
                  drop.children.splice(0, 0, drag);
                  drop.children.sort((a, b) => {
                    if (a.divider || b.divider || a.group_id || b.group_id) return 0;
                    if (isFolder(a) && b.dashboard) return -1;
                    if (isFolder(b) && a.dashboard) return 1;
                    return a.titleText.localeCompare(b.titleText);
                  });
                  let tree = GraphDashboardSelect.refreshRekur(prevParent, tdRef.current);
                  tree = GraphDashboardSelect.refreshRekur(drop, tree);
                  setTD(tree);
                });
              }

              if (e.dragNode.graph || e.dragNode.table) {
                const item = e.dragNode as unknown as DashboardItem;
                if (e.node.parent.children?.some(group => group === e.dragNode.parent ? false : (group.children as unknown as DashboardItem[])?.some(c => DashboardItem.equals(c, item)))) {
                  Log.warn('Target dashboard already contains this item!');
                  return;
                }
                item.y = item.x = DashboardGraph.DEFAULT_COORDINATE;
                await saveItem(item, e.node as unknown as DashboardGroup).then(reposition);
              } else if (e.dragNode.group) {
                if (e.node.children?.some(group => group.titleText === e.dragNode.titleText)) {
                  Log.warn(`Destination already has group with same name "${e.dragNode.titleText}".`);
                  return;
                }
                for (const group of e.node.children) {
                  for (const item of group.children as unknown as DashboardItem[]) {
                    if ((e.dragNode.children as unknown as DashboardItem[])?.some(g => DashboardItem.equals(g, item))) {
                      Log.warn(`Destination group "${group.titleText}" already contains item "${item['graphLabel'] || item.label}".`);
                      return;
                    }
                  }
                }
                let group = e.dragNode as unknown as DashboardGroup;
                if (group.width == null) {
                  // Tree-sourced group nodes lack geometry until expanded; fetch it from the dashboard page.
                  try {
                    const page = await getApi<PageResponseDTO>(`${API_URL.DASHBOARD_MENU}/dashboard/${String(e.dragNode.parent.itemId)}`, signal);
                    const box = page.data.data.tabs[0].content[0] as DashboardBox;
                    const fetched = box.groups.find(g => g.dashboard_group_id === e.dragNode.itemId);
                    if (!fetched) {
                      // Group vanished from the source dashboard (changed elsewhere); a PUT now would wipe its geometry.
                      Log.warn(`Group ${e.dragNode.titleText} no longer exists in source dashboard.`);
                      return;
                    }
                    group = fetched;
                  } catch (reason) {
                    // Abort the move rather than PUT a DTO with wiped geometry.
                    Log.error(`Failed to load group ${e.dragNode.titleText}!`, reason);
                    return;
                  }
                }
                const dto = new UpdateDashboardGroupDTO(group);
                dto.dashboard_id = e.node.itemId;
                await putApi<BasicResponseDTO, UpdateDashboardGroupDTO>(API_URL.DASHBOARD + '/group/' + group.dashboard_group_id, dto)
                  .then(reposition, (reason) => {
                    Log.error(`Failed to save group ${e.dragNode.titleText}!`, reason);
                  });
              } else if (e.dragNode.dashboard) {
                if (e.node.children?.some(dash => dash.titleText === e.dragNode.titleText)) {
                  Log.warn(`Destination already has dashboard with same name "${e.dragNode.titleText}".`);
                  return;
                }
                const dash = e.dragNode;
                let parentID = e.node.itemId;
                if (isRoot(e.node))
                  parentID = null;
                await putApi<BasicResponseDTO, UpdateDashboardDTO>(API_URL.DASHBOARD + '/dashboard/' + dash.itemId, { parent: parentID, group_id: getGroupId(e.node) })
                  .then(reposition, (reason) => {
                    Log.error(`Failed to save dashboard ${e.dragNode.titleText}!`, reason);
                  });
              } else { // folder
                if (e.node.children?.filter(isFolder).some(folder => folder.titleText === e.dragNode.titleText)) {
                  Log.warn(`Destination already has folder with same name "${e.dragNode.titleText}".`);
                  return;
                }
                const folder = e.dragNode;
                let parentID = e.node.itemId;
                if (isRoot(e.node))
                  parentID = null;
                await putApi<BasicResponseDTO, UpdateDashboardFolderDTO>(API_URL.DASHBOARD + '/folder/' + folder.itemId, { parent: parentID, group_id: getGroupId(e.node) })
                  .then(reposition, reason => Log.error(`Failed to save folder ${e.dragNode.titleText}`, reason));
              }
            } finally {
              setLoading(false);
            }
          }}
          allowDrop={({ dragNode, dropNode, dropPosition }) => {
            if (dragNode.itemId === dropNode.itemId || dropNode.itemId === MenuNode.GROUPS_DIVIDER_KEY) return false;
            if (readonly
              && ((getGroupId(dragNode) !== null)
                || (getGroupId(dropNode) !== null))) {
              return false;
            }
            if (dropNode.children?.length) {
              if (treeRef.current.state.expandedKeys.includes(dropNode.key)) {
                if (dropPosition !== 0) return false;
              }
            } else if (dragNode.itemId !== dropNode.itemId) {
              if (treeRef.current.state.expandedKeys.includes(dropNode.key) || dropNode.isLeaf) {
                nodeToExpand = null;
                expandDebounced(null);
              }
              else if (nodeToExpand !== dropNode) {
                nodeToExpand = dropNode;
                expandDebounced(dropNode);
              }
            }

            if (dragNode.graph || dragNode.table) {
              if (!dropNode.group) return false;
            }
            else if (dragNode.group) {
              if (!dropNode.dashboard) return false;
            }
            else if (!isFolder(dropNode)) return false;

            return !dropNode.children?.some(g => g.itemId === dragNode.itemId);
          }}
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

