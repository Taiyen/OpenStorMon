import { ExclamationCircleOutlined } from "@ant-design/icons";
import { DashboardItem, DashboardTable } from "@dto/dashboard.dto";
import { DashboardMultiGraph } from "@parts/dashboard/DashboardMultigraph";
import { addItemToGrid, DASHBOARD_CLS, getEnd, getGridElUID, getStart, GridStackXM, GroupRef, ItemRef } from "@parts/dashboard/dashboardTypes";
import { Dropdown, Input, MenuProps, Popconfirm } from "antd";
import axios from "axios";
import { GridItemHTMLElement, GridStack, GridStackNode } from "gridstack";
import { DebouncedFunc } from "lodash-es";
import { FC, RefObject, useEffect, useLayoutEffect, useState } from "react";
import { flushSync } from "react-dom";
import { FaShare, FaTimes } from "react-icons/fa";
import { Link } from "react-router";
import { GraphRangeState } from "src/component/graph/GraphPlotUtil";
import { GraphType } from "src/component/graph/GraphTypes";
import { XmGraph } from "src/component/graph/XmGraph";
import { API_URL } from "src/data/Api";
import { RoutePath } from "src/data/Routes";
import { MenuNode } from "src/model/MenuNode";
import { Log } from "src/service/log.service";
import { GLOB } from "src/util/Glob";
import { DashboardItemTable } from "./DashboardItemTable";
import { saveItem } from "./dashboardService";

enum GROUP_OPERATION {
  COMPACT = 'Compact', RENAME = 'Rename', DELETE = 'Delete'
}

function getGridUID(grid: GridStack) {
  return getGridElUID(grid.el);
}

function saveChangedItemsPositionsDelayed(group: GroupRef) {
  setTimeout(() => {
    for (const gridEl of group.grid.getGridItems()) {
      const gridItem = gridEl.gridstackNode;
      const found = group.items.find(gf => gf.elRef.current === gridEl);
      if (found?.x !== gridItem.x || found.y !== gridItem.y) {
        found.x = gridItem.x;
        found.y = gridItem.y;
        void saveItem(found, group);
      }
    }
  });
}

function deleteItem(di: DashboardItem, group: GroupRef) {
  return () => {
    axios.delete(API_URL.DASHBOARD_ITEM + '/' + di.dashboard_item_id).then(() => {
      const item = group.grid.getGridItems().find(i => i.dataset.uid === di.dashboard_item_id);
      if (!item) {
        Log.warn('No item found for ' + di.dashboard_item_id);
        return;
      }
      group.grid.removeWidget(item, false);
      group.items = group.items.filter(g => di !== g);
    }, reason => Log.error('Failed to remove item ' + (di.graphLabel || di.label), reason));
  };
}

export const DashGroup: FC<{
  group: GroupRef, groups: GroupRef[],
  addItem: (graph: ItemRef, group: GroupRef) => void,
  removeItem: (graph: ItemRef, group: GroupRef) => void,
  reloadItem: (itemId: string, group: GroupRef) => void,
  removeGroup(): Promise<unknown>,
  renameGroup(name: string): Promise<unknown>,
  durations: GraphRangeState,
  lastRemovedItem: RefObject<ItemRef>,
  saveGroupsDebounced: DebouncedFunc<() => void>;
}> = ({ durations, lastRemovedItem, addItem, removeItem, reloadItem, ...props }) => {

  const [fresh] = useState(() => ({ ...props }));
  const { readonly } = GLOB.userInfo;
  const disableEdits = readonly && (MenuNode.getGroupId(GLOB.selectedItem) != null);

  useEffect(() => {
    fresh.group = props.group;
    fresh.groups = props.groups;
  }, [props]);

  useLayoutEffect(() => {
    return () => {
      if (fresh.group?.grid) {
        GridStackXM.setIgnoreCB(fresh.group.grid, true);
        fresh.group.grid.destroy(false);
        fresh.group.grid = null;
      }
    };
  }, []);

  useLayoutEffect(() => {
    if (props.group?.grid?.el) {
      GridStackXM.setIgnoreCB(props.group.grid, true);
      for (const item of props.group.items) {
        if ((item.elRef.current as GridItemHTMLElement).gridstackNode) continue;
        addItemToGrid(item, props.group.grid);
      }
      GridStackXM.setIgnoreCB(props.group.grid, false);
    } else {
      setTimeout(() => {
        const grid = GridStack.init({
          disableDrag: disableEdits, disableResize: disableEdits,
          itemClass: 'sub', acceptWidgets: `.${DASHBOARD_CLS.ITEM}.sub`, float: true, handle: '.graph-header', column: 'auto',
          cellHeight: '50px', disableOneColumnMode: true,
          resizable: { handles: 'se' }, draggable: { appendTo: 'parent' },
        }, fresh.group.ref.current.querySelector<HTMLDivElement>('.dash-nested'));

        (grid as GridStackXM)._autoColumn = true;
        grid.column(fresh.group.width, 'none');
        fresh.group.grid = grid;

        grid.batchUpdate();
        grid.removeAll(false);
        fresh.group.items.forEach(g => addItemToGrid(g, grid));
        grid.batchUpdate(false);

        grid.on('resizestop', (event, el: GridItemHTMLElement) => {
          const graphUID = getGridElUID(el);
          const graph = fresh.group.items.find(g => g.dashboard_item_id === graphUID);
          if (!graph) {
            Log.warn('No graph found for ' + graphUID);
            return;
          }
          const item = el.gridstackNode;
          graph.width = item.w;
          graph.height = item.h;
          // TODO: stop grid to change order of items
          item.subGrid?.compact('compact', false);
          void saveItem(graph, fresh.group);
          saveChangedItemsPositionsDelayed(fresh.group);
        });
        grid.on('dragstop', (event, el: GridItemHTMLElement) => {
          const graphUID = getGridElUID(el);
          const graph = fresh.group.items.find(g => g.dashboard_item_id === graphUID);
          if (!graph) {
            Log.warn('No graph for ' + graphUID);
            return;
          }
          saveChangedItemsPositionsDelayed(fresh.group);
        });
        grid.on('added', (ev, items: GridStackNode[]) => {
          if (GridStackXM.isIgnoreCB(grid)) return;
          items.forEach(node => {
            grid.removeWidget(node.el, true, false);
          });
        });
        grid.on('removed', (event, items: GridStackNode[]) => {
          if (GridStackXM.isIgnoreCB(grid)) return;
          items.forEach(i => {
            const graph = fresh.group.items.find(g => g.elRef.current === i.el);
            flushSync(() => {
              removeItem(graph, fresh.group);
            });
          });
        });
        grid.on('dropped', (event, previousWidget: GridStackNode, newWidget: GridStackNode) => {
          const gridTo = newWidget.grid;
          const gridToUID = getGridUID(gridTo);
          const groupTo = fresh.groups.find(g => g.dashboard_group_id === gridToUID);
          if (!groupTo) {
            Log.warn('No target group for ' + gridToUID);
            return;
          }
          const gridFromUID = getGridUID(previousWidget.grid);
          const groupFrom = fresh.groups.find(g => g.dashboard_group_id === gridFromUID);
          if (!groupFrom) {
            Log.warn('No source group for ' + gridFromUID);
            return;
          }
          const graphUID = getGridElUID(newWidget.el);
          const graph = groupTo !== groupFrom ? lastRemovedItem.current : groupFrom.items.find(g => g.dashboard_item_id === graphUID);
          if (!graph) {
            Log.warn('No graph for ' + graphUID);
            return;
          }
          graph.x = newWidget.x;
          graph.y = newWidget.y;

          grid.getGridItems().forEach((item) => {
            if (!fresh.group.items.some(g => g.elRef.current === item)) {
              grid.removeWidget(item, true, false);
            }
          });

          void saveItem(graph, groupTo).then(response => {
            if (groupTo !== groupFrom) {
              const savedItem = response.data.data;
              if (savedItem.dashboard_item_id === graph.dashboard_item_id) {
                addItem(graph, groupTo);
              } else {
                // the dropped alerting table was merged into the one already in the target group, which now has to show its alerts too
                reloadItem(savedItem.dashboard_item_id, groupTo);
              }
            }
          });
          saveChangedItemsPositionsDelayed(fresh.group);
        });

        const autoGraphs = fresh.group.items.filter(gr => gr.autoPosition);
        if (autoGraphs?.length) {
          setTimeout(() => {
            const el = props.group.ref.current as GridItemHTMLElement;
            const scroll = el.querySelector<HTMLElement>('.scroll');
            scroll.parentElement.style.height = 'auto';
            const parentGrid = grid.parentGridItem.grid;
            parentGrid.resizeToContent(el);
            scroll.parentElement.style.height = '100%';

            props.saveGroupsDebounced();

            autoGraphs.forEach(gr => {
              const found = grid.getGridItems().find(gel => gel === gr.elRef.current)?.gridstackNode;
              if (found) {
                gr.x = found.x;
                gr.y = found.y;
                gr.autoPosition = false;
                void saveItem(gr, fresh.group);
              }
            });
          });
        }
      });
    }

  }, [props.group?.items]);

  const menu: MenuProps = {
    onClick: (info) => {
      switch (info.key) {
        case GROUP_OPERATION.COMPACT:
          fresh.group.grid.compact();
          saveChangedItemsPositionsDelayed(fresh.group);
          break;
        case GROUP_OPERATION.RENAME:
          let groupName = fresh.group.label;
          GLOB.app.modal.confirm({
            title: 'Rename group',
            icon: null,
            autoFocusButton: null,
            content: <Input ref={r => {
              if (!r) return;
              setTimeout(() => {
                r.input.focus();
              });
            }} autoFocus={true} placeholder="Enter new name" defaultValue={fresh.group.label}
              onChange={(event) => groupName = event.target.value}
              onPressEnter={(event) => event.currentTarget.closest('.ant-modal-body').querySelector<HTMLButtonElement>('.ant-btn-primary').click()} />,
            okText: 'Rename',
            onOk: () => props.renameGroup(groupName)
          });
          break;
        case GROUP_OPERATION.DELETE:
          GLOB.app.modal.confirm({
            title: 'Delete group',
            icon: <ExclamationCircleOutlined />,
            autoFocusButton: null,
            content: <span>Are you sure to delete group <strong>{fresh.group.label}</strong>?</span>,
            okText: 'Delete',
            okType: 'danger',
            onOk: () => props.removeGroup()
          });
          break;
        default:
          Log.warn('Unknown key selected: ' + info.key);
      }
    },
    items: [
      { key: GROUP_OPERATION.COMPACT, title: "Re-layout grid items to reclaim any empty space", label: GROUP_OPERATION.COMPACT },
      { key: GROUP_OPERATION.RENAME, label: GROUP_OPERATION.RENAME },
      { key: GROUP_OPERATION.DELETE, label: GROUP_OPERATION.DELETE }
    ]
  };

  // the backend sends no label when the page item was deleted; keep a header so the item can still be removed
  function getGraphLabel(item: ItemRef) {
    if (item.graphLabel) return item.graphLabel;
    const tab = [item.tab, item.subtab].filter(Boolean).join(' : ');
    return `${tab}${item.interval ? ' - ' + item.interval : ''} (deleted item)`;
  }

  function getItemHeader(item: DashboardItem, label: string) {
    return <div className="graph-header">
      {label}
      <span className="graph-menu">
        {item.url ? (
          <Link className="hover-info" title="Jump to related page" to={GLOB.menuService.getRouteLink(item.url, item.tab, item.subtab)}><FaShare /></Link>
        ) : item.type === 'alerting_table' && <Link className="hover-info" title="Jump to alerting page" to={RoutePath.SETTINGS + RoutePath.ALERTING}><FaShare /></Link>}
        {!disableEdits && (
          <Popconfirm title={<span>Are you sure to remove <strong>{label}</strong> from dashboard?</span>}
            okText="Delete" onConfirm={deleteItem(item, props.group)}>
            <a className="hover-danger" title="Remove this item from dashboard"><FaTimes /></a>
          </Popconfirm>
        )}
      </span>
    </div>;
  }

  return <div ref={props.group.ref} data-uid={props.group.dashboard_group_id} className={DASHBOARD_CLS.ITEM}>
    <div className="grid-stack-item-content">
      <div className="d-flex item-main">
        <div className="group-header">
          <span className="group-label">{props.group.label}</span>
          {!disableEdits && (<Dropdown menu={menu} ><span className="group-menu">...</span></Dropdown>)}
        </div>
        <div className="scroll flex d-flex">
          <div id={props.group.dashboard_group_id} className="grid-stack grid-stack-nested dash-nested flex">
            {props.group.items.map(item =>
              <div ref={item.elRef} key={item.dashboard_item_id} data-uid={item.dashboard_item_id} className={`${DASHBOARD_CLS.ITEM} sub`}>
                <div className="grid-stack-item-content d-flex item-group">
                  {ItemRef.isGraph(item) ? <>
                    {getItemHeader(item, getGraphLabel(item))}
                    <XmGraph box={item.type === 'custom_graph' ? { ...item, aggregated: item.aggregated ?? true } : item}
                      end={getEnd(item.interval, durations)} start={getStart(item.interval, durations)}
                      type={GraphType.dashboard} showLegend={item.options?.legend} filename={getGraphLabel(item)} interval={item.interval} title={getGraphLabel(item)} />
                  </>
                    : ItemRef.isMultiGraph(item) ? <>
                      {getItemHeader(item, item.graphLabel)}
                      <DashboardMultiGraph multiGraph={item} parentGroup={props.group} durations={durations} />
                    </>
                      : <>
                        {getItemHeader(item, item.label)}
                        <DashboardItemTable key={item.reloadKey} {...item as DashboardTable} />
                      </>}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  </div>;
};