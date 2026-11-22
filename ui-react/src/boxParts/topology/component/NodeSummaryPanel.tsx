import { BOX_TYPE } from "@const/pageResponse.constants";
import { Box, BoxType, GraphBase, SummaryBox, SummaryBoxConfigurationSection, SummaryResponseDTO, SyncGraphBox, Tab } from "@dto/pageResponse.dto";
import { Collapse, Empty, Segmented, Select, Spin } from "antd";
import { AxiosError } from "axios";
import { FC, memo, useEffect, useState } from "react";
import { TbLayoutBottombar, TbLayoutNavbar, TbLayoutSidebar, TbLayoutSidebarRight } from "react-icons/tb";
import { Link } from "react-router";
import { GraphHeightContext } from "src/component/graph/GraphTypes";
import XmGraphControls from "src/component/graph/XmGraphControls";
import { resolveBoxComponents } from "src/content/basePage/BoxPage";
import { Log } from "src/service/log.service";
import { getApi } from "src/util/apiCalls";
import { DomUtil } from "src/util/DomUtil";
import { GLOB } from "src/util/Glob";
import { useShallow } from "zustand/shallow";
import { SummaryConfigurationSectionData } from "../../summary/SummaryPart";
import { useTopologyStore } from "../store/context";
import { searchIdInNodeTree } from "../store/selection";
import { TopologySlice } from "../store/slice/topology";

interface NodeSummaryPanelProps {
  active: boolean;
  position: SummaryPosition;
  onPositionChange: (position: SummaryPosition) => void;
}

const NodeSummaryPanel = memo(({ active, position, onPositionChange }: NodeSummaryPanelProps) => {
  const { lastSelectElement, isSomethingSelected, nodes, graphControls, setGraphControls } = useTopologyStore(useShallow(state => ({
    lastSelectElement: state.lastSelectElement,
    isSomethingSelected: state.isSomethingSelected,
    nodes: state.snapshot.layoutData.nodes,
    graphControls: state.summaryGraphControls,
    setGraphControls: state.setSummaryGraphControls,
  })));

  const [openSections, setOpenSections] = useState<string[]>([]);
  const itemId = isSomethingSelected && isNodeSelection(lastSelectElement) ? lastSelectElement.key : undefined;
  const selectedType = isNodeSelection(lastSelectElement) ? lastSelectElement.type ?? [] : [];
  const node = itemId ? searchIdInNodeTree(nodes, itemId, [...selectedType]) : undefined;

  const { tab, isLoading, error } = useNodeSummary(itemId, active);
  const unfolded = useUnfolded(active);
  const graphs = tab ? collectGraphBoxes(tab) : [];
  const sections = tab ? collectSections(tab) : [];
  const graphCount = graphs.reduce((n, b) => n + (b.type === BOX_TYPE.SyncGraphBox ? (b as SyncGraphBox).graphs.length : 0), 0);
  const graphColumns = Math.max(1, Math.ceil(Math.sqrt(graphCount)));

  const sectionItems = sections.map(s => ({
    key: s.section,
    label: s.section,
    children: <div className="xm-summary-section">
      {s.data.map(item => <SummaryConfigurationSectionData key={item.label} {...item} />)}
    </div>,
  }));

  const panelClass = `xm-node-summary-panel xm-node-summary-panel-${position}`;
  const center = (content: React.ReactNode) => <div className="xm-node-summary-center">{content}</div>;

  if (!itemId) {
    return <div className={panelClass}>
      {center(<Empty description="Select an item in the topology to view its summary" image={Empty.PRESENTED_IMAGE_SIMPLE} />)}
    </div>;
  }

  const label = node?.longLabel ?? itemId;
  const title = (
    <h3 className="xm-node-summary-title">{node?.url
      ? <Link to={GLOB.menuService.getRouteLink(node.url)}>{label}</Link>
      : label}
    </h3>
  );

  const controls = (
    <div className="xm-node-summary-controls">
      {!!graphs.length && <XmGraphControls value={graphControls} onChange={setGraphControls} />}
      <SummaryPositionSwitch value={position} onChange={onPositionChange} />
    </div>
  );

  const panel = (children: React.ReactNode, style?: React.CSSProperties) => (
    <div className={panelClass} style={style}>
      <div className="xm-node-summary-header">{title}{controls}</div>
      {children}
    </div>
  );

  if (!unfolded)
    return panel(isLoading ? center(<Spin />) : null);

  if (isLoading)
    return panel(center(<Spin />));

  if (error === 'notFound')
    return panel(center(<Empty description="Item not found" style={{ marginBottom: '3em' }} image={Empty.PRESENTED_IMAGE_SIMPLE} />));

  if (error === 'error' || (!graphs.length && !sectionItems.length))
    return panel(center(<Empty description="No data" style={{ marginBottom: '3em' }} image={Empty.PRESENTED_IMAGE_SIMPLE} />));

  return panel(
    <div className="xm-node-summary-body">
      {sectionItems.length > 0 && (
        <div className="xm-node-summary-config">
          <Collapse className="xm-side-collapse"
            items={sectionItems}
            activeKey={openSections}
            onChange={keys => setOpenSections(Array.isArray(keys) ? keys : [keys])} />
        </div>
      )}
      <GraphHeightContext.Provider value={PANEL_GRAPH_HEIGHT} key={itemId}>
        {resolveBoxComponents(graphs, tab.title, null)}
      </GraphHeightContext.Provider>
    </div>,
    { '--panel-graph-cols': graphColumns } as React.CSSProperties
  );
});

const PANEL_GRAPH_HEIGHT = 250;

/** True once the panel has been open long enough for its fold animation to be over. */
const useUnfolded = (active: boolean): boolean => {
  const [unfolded, setUnfolded] = useState(active);

  useEffect(() => {
    if (!active) {
      setUnfolded(false);
      return;
    }

    const id = window.setTimeout(() => setUnfolded(true), DomUtil.menuAnimMs());
    return () => window.clearTimeout(id);
  }, [active]);

  return unfolded;
};
type Selection = TopologySlice['lastSelectElement'];
type NodeSelection = Extract<Selection, { key: string; }>;

const isNodeSelection = (selection: Selection): selection is NodeSelection => !!selection && 'key' in selection;

const CACHE_TTL_MS = 5 * 60 * 1000;
const summaryCache = new Map<string, { tab: Tab; timestamp: number; }>();

type NodeSummaryError = 'notFound' | 'error';

interface NodeSummaryState {
  tab: Tab | undefined;
  isLoading: boolean;
  error: NodeSummaryError | null;
}

const useNodeSummary = (itemId: string | undefined, active: boolean): NodeSummaryState => {
  const [tab, setTab] = useState<Tab>();
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<NodeSummaryError | null>(null);

  useEffect(() => {
    if (!itemId) {
      setTab(undefined);
      return;
    }

    if (!active)
      return;

    setError(null);

    const cached = summaryCache.get(itemId);
    if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
      setTab(cached.tab);
      setIsLoading(false);
      return;
    }

    const ac = new AbortController();
    setIsLoading(true);
    getApi<SummaryResponseDTO>(`/api/menu/v1/summary/${encodeURIComponent(itemId)}`, ac.signal).then(
      ({ data }) => {
        summaryCache.set(itemId, { tab: data.data, timestamp: Date.now() });
        setTab(data.data);
      },
      (reason: AxiosError) => {
        if (ac.signal.aborted) return;
        if (reason.response?.status === 404) {
          setError('notFound');
          return;
        }

        setError('error');
        Log.error('Failed to get node summary.', reason);
      }
    ).finally(() => {
      if (!ac.signal.aborted) setIsLoading(false);
    });

    return () => ac.abort();
  }, [itemId, active]);

  return { tab, isLoading, error };
};

export type SummaryPosition = 'left' | 'right' | 'top' | 'bottom';

export const POSITION_ICON: Record<SummaryPosition, React.ReactNode> = {
  left: <TbLayoutSidebar />,
  right: <TbLayoutSidebarRight />,
  top: <TbLayoutNavbar />,
  bottom: <TbLayoutBottombar />,
};

const POSITION_OPTIONS: { value: SummaryPosition; title: string; }[] = [
  { value: 'left', title: 'Left' },
  { value: 'right', title: 'Right' },
  { value: 'top', title: 'Top' },
  { value: 'bottom', title: 'Bottom' },
];

const SummaryPositionSwitch: FC<{ value: SummaryPosition; onChange: (position: SummaryPosition) => void; }> = ({ value, onChange }) => (
  <>
    <Segmented
      className="xm-node-summary-position xm-controls-full"
      title="Panel position"
      value={value}
      options={POSITION_OPTIONS.map(o => ({ value: o.value, title: `Dock ${o.title.toLowerCase()}`, label: POSITION_ICON[o.value] }))}
      onChange={next => onChange(next)}
    />
    <Select<SummaryPosition>
      className="xm-node-summary-position-select xm-controls-compact"
      title="Panel position"
      value={value}
      onChange={onChange}
      popupMatchSelectWidth={false}
      options={POSITION_OPTIONS.map(o => ({ value: o.value, label: <span className="xm-node-summary-position-opt">{POSITION_ICON[o.value]}{o.title}</span> }))}
    />
  </>
);

const GRAPH_BOX_TYPES: readonly BoxType[] = [
  BOX_TYPE.FourGraphBox,
  BOX_TYPE.RegroupedGraphBox,
  BOX_TYPE.SingleGraphBox,
  BOX_TYPE.SingleTimeRangeGraphBox,
  BOX_TYPE.MultiGraphBox,
  BOX_TYPE.PredictionGraphBox,
  BOX_TYPE.EstimatorGraphBox,
  BOX_TYPE.SyncGraphBox,
];

const collectGraphBoxes = (tab: Tab): Box[] => {
  const syncedGraphs: GraphBase[] = [];
  const otherBoxes: Box[] = [];
  const visit = (boxes: Box[] = []) => {
    for (const box of boxes) {
      if (box.type === BOX_TYPE.SyncGraphBox)
        syncedGraphs.push(...(box as SyncGraphBox).graphs);
      else if (GRAPH_BOX_TYPES.includes(box.type))
        otherBoxes.push(box);
      else if (box.type === BOX_TYPE.SummaryBox)
        visit((box as SummaryBox).content);
    }
  };

  visit(tab.content);

  const mergedSync: Box[] = syncedGraphs.length
    ? [{ type: BOX_TYPE.SyncGraphBox, graphs: syncedGraphs } as SyncGraphBox]
    : [];

  return [...mergedSync, ...otherBoxes];
};

const collectSections = (tab: Tab): SummaryBoxConfigurationSection[] => {
  const sections: SummaryBoxConfigurationSection[] = [];
  const visit = (boxes: Box[] = []) => {
    for (const box of boxes) {
      if (box.type === BOX_TYPE.SummaryBox)
        sections.push(...(box as SummaryBox).sections);
    }
  };

  visit(tab.content);
  return sections;
};

export default NodeSummaryPanel;
