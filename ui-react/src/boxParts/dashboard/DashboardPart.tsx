import { BasicResponseDTO } from "@dto/basicResponse.dto";
import { DashboardGraph, DashboardGroup, UpdateDashboardDTO, UpdateDashboardGroupDTO } from "@dto/dashboard.dto";
import { DashboardBox } from "@dto/pageResponse.dto";
import { DateUtil } from "@dto/util/DateUtil";
import { DASHBOARD_CLS, getGridElUID, GroupRef, ItemRef } from "@parts/dashboard/dashboardTypes";
import { Button, Tooltip } from "antd";
import axios, { AxiosError } from "axios";
import { GridItemHTMLElement, GridStack } from "gridstack";
import { debounce } from "lodash-es";
import { FC, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { useAppGlobStore } from "src/appGlobalStore";
import XmFullScreenButton from "src/component/button/XmFullScreenButton";
import { useExitFullScreenOnLeave } from "src/hook/useFullScreen";
import { GraphRangeState } from "src/component/graph/GraphPlotUtil";
import { XmButton } from "src/component/button/XmButton";
import { XmHelp } from "src/component/help/XmHelp";
import { API_URL } from "src/data/Api";
import { Const } from "src/data/Const";
import { RoutePath } from "src/data/Routes";
import { MenuNode } from "src/model/MenuNode";
import { putApi } from "src/util/apiCalls";
import { Log } from '../../service/log.service';
import { GLOB } from "../../util/Glob";
import { BoxPart } from "../BoxPart";
import { AUTOPLAY_MIN_DASHBOARDS } from "./autoplay/autoplayConst";
import {
  isAutoplayNavigating, reportDashboardMounted, reportDashboardUnmounted, toggleAutoplayBar, useAutoplayStore
} from "./autoplay/autoplayStore";
import { DashGroup } from "./DashboardGroup";
import './DashboardPart.less';
import { saveItem } from "./dashboardService";
import DashboardPartMobile from "./mobile/DashboardPartMobile";


function saveGroup(group: DashboardGroup) {
  if (GLOB.userInfo.readonly && (MenuNode.getGroupId(GLOB.selectedItem) != null)) {
    return Promise.reject(new Error('Readonly'));
  }

  const dto = new UpdateDashboardGroupDTO(group);
  dto.dashboard_id = GLOB.selectedItem.itemId;
  return putApi<BasicResponseDTO, UpdateDashboardGroupDTO>('/api/dashboard/v1/group/' + group.dashboard_group_id, dto)
    .catch((reason) => {
      Log.error(`Failed to save group ${group.label}!`, reason);
      throw reason;
    });
}

function deleteGroup(group: DashboardGroup) {
  if (GLOB.userInfo.readonly && (MenuNode.getGroupId(GLOB.selectedItem) != null)) {
    return Promise.reject(new Error('Readonly'));
  }

  return axios.delete('/api/dashboard/v1/group/' + group.dashboard_group_id)
    .catch((reason: AxiosError) => {
      Log.error('Failed to delete group ' + group.label, reason);
      throw reason;
    });
}

function saveDashboard(dashUpdate: UpdateDashboardDTO, dashId: string) {
  if (GLOB.userInfo.readonly && (MenuNode.getGroupId(GLOB.selectedItem) != null)) {
    return Promise.reject(new Error('Readonly'));
  }

  return putApi<BasicResponseDTO, UpdateDashboardDTO>(`${API_URL.DASHBOARD}${RoutePath.DASHBOARD}/${dashId}`, dashUpdate)
    .catch((reason: AxiosError) => {
      Log.error(`Failed to update dashboard  ${dashId}`, reason);
      throw reason;
    });
}



// dashboard box has no ID, only a page has
let dashCount = 0;

const DashboardPart: FC<BoxPart<DashboardBox>> = props => {
  const isMobile = useAppGlobStore(s => s.isMobile);
  const tvActive = useAutoplayStore(s => s.tvActive);
  const canAutoplay = useAutoplayStore(s => s.active || (s.folder?.dashboardCount ?? 0) >= AUTOPLAY_MIN_DASHBOARDS);
  // autoplay moving between dashboards keeps the chrome the user hid
  useExitFullScreenOnLeave(isAutoplayNavigating);

  const navigate = useNavigate();
  const [dashId] = useState(() => 'xm-dash-' + dashCount++);
  const mainGridRef = useRef<GridStack>(undefined);
  const dashWidthRef = useRef<number>(undefined);
  const [groups, setGroups] = useState<GroupRef[]>(() => {
    const groups: GroupRef[] = [];
    props.box.groups.forEach(dg => {
      const gr = new GroupRef(dg);
      gr.parentId = dashId;
      const graphsWithMetrics: ItemRef[] = gr.items.filter(graph => {
        if (!ItemRef.isGraph(graph)) return true;

        if (graph.metrics.length)
          return true;

        setTimeout(() => {
          Log.warn(`Invalid metrics prop for graph '${graph.label}'`);
        });

        return false;
      });

      groups.push({ ...gr, items: graphsWithMetrics });
    });

    return groups;
  });
  const [durations, setDurations] = useState<GraphRangeState>(() => ({ ...DateUtil.initShort(), ...DateUtil.initLong() }));
  const [state] = useState({ timeoutShort: 0, timeoutLong: 0 });
  const lastRemovedItem = useRef<ItemRef>(undefined);
  const groupsRef = useRef(groups);
  groupsRef.current = groups;

  useEffect(() => {
    const dashboardId = GLOB.selectedItem?.itemId;
    // autoplay counts a dashboard as shown only once the one it asked for is actually here
    reportDashboardMounted(dashboardId);
    updateShort();
    updateLong();
    return () => {
      window.clearTimeout(state.timeoutShort);
      window.clearTimeout(state.timeoutLong);
      reportDashboardUnmounted(dashboardId);
    };
  }, []);

  const { readonly } = GLOB.userInfo;

  const disableEdits = readonly && (MenuNode.getGroupId(GLOB.selectedItem) != null);

  useLayoutEffect(() => {
    if (isMobile || !groups?.length) {
      return;
    }
    const dashPart = document.querySelector<HTMLElement>(`#${dashId}`);
    if (!dashPart) return;

    dashWidthRef.current ??= Math.max(props.box.width, dashPart.clientWidth - 1);
    dashPart.style.width = dashWidthRef.current + 'px';
    const mg = GridStack.init({
      disableDrag: disableEdits, disableResize: disableEdits,
      resizable: { handles: 'e, se, s' }, handle: '.group-header', cellHeight: '100px', disableOneColumnMode: true,
    }, document.querySelector<HTMLElement>(`#${dashId} .dash-main`));
    mg.batchUpdate();
    mg.removeAll(false);
    groups.forEach(group => {
      mg.makeWidget(group.ref.current, {
        w: group.width, h: group.height, maxH: 50, minW: 2, minH: 2,
        x: group.x === DashboardGraph.DEFAULT_COORDINATE ? -1 : group.x, y: group.y === DashboardGraph.DEFAULT_COORDINATE ? -1 : group.y
      });
    });
    mg.batchUpdate(false);
    mg.on('resizestop', (event, el: GridItemHTMLElement) => {
      const uid = getGridElUID(el);
      const group = groupsRef.current.find(g => g.dashboard_group_id === uid);
      if (!group) {
        Log.warn('No group found for ' + uid);
        return;
      }

      saveChangedGroupsPositionsDelayed(true);

      group.items.forEach(gr => {
        const found = group.grid.getGridItems().find(el => el === gr.elRef.current);
        gr.width = found.gridstackNode.w;
        void saveItem(gr, group);
      });
    });
    mg.on('dragstop', (event, el: GridItemHTMLElement) => {
      const gridUID = getGridElUID(el);
      const group = groupsRef.current.find(g => g.dashboard_group_id === gridUID);
      if (!group) {
        Log.warn('No group for ' + gridUID);
        return;
      }

      saveChangedGroupsPositionsDelayed();
    });

    mainGridRef.current = mg;

    return () => {
      mainGridRef.current = undefined;
      setTimeout(() => {
        mg.destroy(false);
      });
    };
  }, [isMobile]);

  const removeItem = useCallback((item: ItemRef, gr: GroupRef) => {
    if (!item) return;
    lastRemovedItem.current = item;
    setGroups(prev => [...prev.map(g => g.dashboard_group_id === gr.dashboard_group_id ? { ...g, items: g.items.filter(gra => gra.dashboard_item_id !== item.dashboard_item_id) } : g)]);
  }, []);

  const addItem = useCallback((item: ItemRef, group: GroupRef) => {
    setGroups(prev => [...prev.map(g => g.dashboard_group_id === group.dashboard_group_id ? { ...g, items: [item, ...g.items] } : g)]);
  }, []);

  const reloadItem = useCallback((itemId: string, group: GroupRef) => {
    setGroups(prev => {
      // keep the item identity, only its content is remounted to fetch fresh data
      const item = prev.find(g => g.dashboard_group_id === group.dashboard_group_id)?.items.find(i => i.dashboard_item_id === itemId);
      if (!item) {
        Log.warn('No item to reload for ' + itemId);
        return prev;
      }
      item.reloadKey = (item.reloadKey ?? 0) + 1;
      return [...prev];
    });
  }, []);

  const saveAllGroupsPositionsDebounced = useCallback(debounce(() => {
    saveChangedGroupsPositionsDelayed(true);
  }, 1000), []);

  function updateShort() {
    state.timeoutShort = window.setTimeout(() => {
      setDurations({ ...durations, ...DateUtil.initShort() });
      updateShort();
    }, Const.TIMEOUT_SHORT);
  }
  function updateLong() {
    state.timeoutLong = window.setTimeout(() => {
      setDurations({ ...durations, ...DateUtil.initLong() });
      updateLong();
    }, Const.TIMEOUT_LONG);
  }

  function saveChangedGroupsPositionsDelayed(size = false) {
    setTimeout(() => {
      if (!mainGridRef.current) return;

      for (const gridEl of mainGridRef.current.getGridItems()) {
        const gridItem = gridEl.gridstackNode;
        const found = groups.find(gr => gr.ref.current === gridEl);
        if (found?.x !== gridItem.x || found.y !== gridItem.y
          || size && (found.height !== gridItem.h || found.width !== gridItem.w)) {
          found.x = gridItem.x;
          found.y = gridItem.y;
          if (size) {
            found.height = gridItem.h;
            found.width = gridItem.w;
          }
          void saveGroup(found);
        }
      }
    });
  }

  const relayout: React.MouseEventHandler<HTMLElement> = e => {
    mainGridRef.current.compact();
    //save groups
    saveChangedGroupsPositionsDelayed();
    // save dash
    const dashPart = document.querySelector<HTMLElement>(`#${dashId}`);
    const width = dashPart.parentElement.clientWidth - 1;
    dashWidthRef.current = width;
    dashPart.style.width = width + 'px';
    void saveDashboard({ width }, GLOB.selectedItem.itemId);
  };

  const onManage = e => {
    navigate(RoutePath.SETTINGS + RoutePath.CONFIGURATION + RoutePath.SET_DASH_MANAGE);
  };

  return (
    <>
      <div className={`dashboard-part-control-panel${isMobile ? ' dashboard-part-control-panel-mobile' : ''}`}>
        <XmHelp href="https://xormon.com/dashboard.php" title="How it works?" />
        {/* TV mode already fills the screen and owns the only way out of it */}
        {!tvActive && <XmFullScreenButton type="text" />}
        {!tvActive && <Tooltip mouseLeaveDelay={0} mouseEnterDelay={0.2}
          title={canAutoplay ? 'Show or hide the autoplay bar' : 'Folder needs at least 2 dashboards'}>
          <XmButton ignoreReadonly disabled={!canAutoplay} onClick={toggleAutoplayBar} style={{ marginRight: '0.5em' }}>
            Autoplay
          </XmButton>
        </Tooltip>}
        <Button title="Navigate to dashboard management" onClick={onManage} style={{ marginRight: '0.5em' }}>Manage</Button>
        {!isMobile && <Button disabled={disableEdits} title="Compact dashboard groups" onClick={relayout}>Relayout</Button>}
      </div>

      {isMobile
        ? <DashboardPartMobile groups={groups} durations={durations} />
        : (
          <div id={dashId} className="dashboard-part">
            <div className="grid-stack dash-main">
              {groups.map(group => <DashGroup key={group.dashboard_group_id}
                group={group} groups={groups}
                durations={durations}
                addItem={addItem}
                removeItem={removeItem}
                reloadItem={reloadItem}
                lastRemovedItem={lastRemovedItem}
                saveGroupsDebounced={saveAllGroupsPositionsDebounced}
                renameGroup={name => {
                  group.label = name;
                  return saveGroup(group).then(response => {
                    setGroups([...groups]);
                  });
                }}
                removeGroup={() => {
                  return deleteGroup(group).then(() => {
                    mainGridRef.current.removeWidget(group.ref.current.closest<GridItemHTMLElement>('.' + DASHBOARD_CLS.ITEM), false);
                    setGroups(groups.filter(g => g !== group));
                  });
                }} />
              )}
            </div>
          </div>)
      }
    </>
  );
};

export default DashboardPart;