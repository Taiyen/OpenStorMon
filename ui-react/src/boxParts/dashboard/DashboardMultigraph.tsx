import { DashboardGraph, DashboardGroup } from "@dto/dashboard.dto";
import { saveItem } from "@parts/dashboard/dashboardService";
import { addItemToGrid, DASHBOARD_CLS, getEnd, getGridElUID, getStart, GraphRef, GridStackXM, GroupRef } from "@parts/dashboard/dashboardTypes";
import { GridItemHTMLElement, GridStack } from "gridstack";
import { createRef, FC, useLayoutEffect, useMemo, useState } from "react";
import { GraphRangeState } from "src/component/graph/GraphPlotUtil";
import { GraphType } from "src/component/graph/GraphTypes";
import { XmGraph } from "src/component/graph/XmGraph";
import { MenuNode } from "src/model/MenuNode";
import { Log } from "src/service/log.service";
import { GLOB } from "src/util/Glob";

export const DashboardMultiGraph: FC<{ multiGraph: GraphRef; parentGroup: DashboardGroup; durations: GraphRangeState; }> = ({ multiGraph, parentGroup, durations }) => {

  const disableEdits = GLOB.userInfo.readonly && (MenuNode.getGroupId(GLOB.selectedItem) != null);

  const [autoSize] = useState(() => multiGraph.autoPosition);

  const graphs = useMemo<GraphRef[]>(() => multiGraph.uuids.map((uid, index) => ({
    ...multiGraph,
    dashboard_item_id: uid,
    graphLabel: multiGraph.labels[index],
    height: multiGraph.options.per_item_height || 2,
    width: multiGraph.options.per_item_width || 3,
    x: DashboardGraph.DEFAULT_COORDINATE,
    y: DashboardGraph.DEFAULT_COORDINATE,
    type: 'graph',
    uuids: [uid],
    autoPosition: true,
    elRef: createRef()
  })), [multiGraph]);

  const group = useMemo<GroupRef>(() => ({
    ...multiGraph,
    ref: multiGraph.elRef,
    dashboard_group_id: null,
    parentId: null,
    tables: null,
    graphs: null,
    grid: null,
    items: graphs,
  }), [graphs]);

  useLayoutEffect(() => {
    return () => {
      if (group?.grid) {
        GridStackXM.setIgnoreCB(group.grid, true);
        group.grid.destroy(false);
      }
    };
  }, []);

  useLayoutEffect(() => {
    if (group?.grid) {
      GridStackXM.setIgnoreCB(group.grid, true);
      for (const item of group.items) {
        if ((item.elRef.current as GridItemHTMLElement).gridstackNode) continue;
        addItemToGrid(item, group.grid);
      }
      GridStackXM.setIgnoreCB(group.grid, false);
    } else {
      // multiTimeout (2 cycles) so the parent group grid is initialized first and
      // grid.parentGridItem is available for resizeToContent below.
      GLOB.multiTimeout(() => {
        const grid = GridStack.init({
          disableDrag: true, disableResize: disableEdits,
          itemClass: 'sub', float: true,
          column: 'auto',
          cellHeight: '50px', disableOneColumnMode: true,
          resizable: { handles: 'se' }, draggable: { appendTo: 'parent' },
        }, multiGraph.elRef.current.querySelector<HTMLDivElement>('.' + DASHBOARD_CLS.MULTI_GROUP));

        (grid as GridStackXM)._autoColumn = true;
        grid.column(group.width, 'none');
        group.grid = grid;

        grid.batchUpdate();
        grid.removeAll(false);
        group.items.forEach(g => addItemToGrid(g, grid));
        grid.batchUpdate(false);

        grid.on('resizestop', (event, el: GridItemHTMLElement) => {
          const graphUID = getGridElUID(el);
          const resized = group.items.find(g => g.dashboard_item_id === graphUID);
          if (!resized) {
            Log.warn('No graph found for ' + graphUID);
            return;
          }
          const { w, h } = el.gridstackNode;
          multiGraph.options.per_item_height = h;
          multiGraph.options.per_item_width = w;
          void saveItem(multiGraph, parentGroup);
          grid.batchUpdate();
          for (const graph of group.items) {
            graph.width = w;
            graph.height = h;
            if (graph !== resized) {
              grid.update(graph.elRef.current, { w, h });
            }
          }
          grid.compact();
          grid.batchUpdate(false);
        });

        if (autoSize) {
          setTimeout(() => {
            const el = group.ref.current as GridItemHTMLElement;
            const scroll = el.querySelector<HTMLElement>('.scroll');
            scroll.parentElement.style.height = 'auto';
            const parentGrid = grid.parentGridItem.grid;
            parentGrid.resizeToContent(el);
            scroll.parentElement.style.height = '';
          });
        }
      });
    }

  }, [group?.items]);

  return <div className="d-flex flex">
    <div className="scroll flex d-flex">
      <div className={`grid-stack grid-stack-nested dash-nested ${DASHBOARD_CLS.MULTI_GROUP} flex`}>
        {graphs.map(gr => <div key={gr.dashboard_item_id} ref={gr.elRef} data-uid={gr.dashboard_item_id} className={`${DASHBOARD_CLS.ITEM} sub`}>
          <div className="grid-stack-item-content d-flex item-group">
            <div className="graph-header">
              {gr.graphLabel}
            </div>
            <XmGraph box={gr} end={getEnd(gr.interval, durations)} start={getStart(gr.interval, durations)}
              type={GraphType.dashboard} showLegend={multiGraph.options?.legend} interval={gr.interval} />
          </div>
        </div>)}
      </div>
    </div>
  </div>;
};