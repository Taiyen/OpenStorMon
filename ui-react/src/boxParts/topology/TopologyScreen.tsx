import { Help as HelpDto } from '@dto/pageResponse.dto';
import { Splitter } from 'antd';
import { useContext, useMemo, useRef, useState } from 'react';
import AllowChildModeModal from './component/AllowChildMode';
import { getTopologyHtmlId } from './component/Export';
import NodeSummaryPanel, { SummaryPosition, POSITION_ICON } from './component/NodeSummaryPanel';
import SideMenu from './component/SideMenu';
import { RelationHelper } from './relations';
import { TreeDataNode } from './store/slice/sideMenu';
import { selectLargeTopologyUnconfirmed } from './store/slice/topology';
import TopologyContent, { Props as TopologyContentProps } from './TopologyContent';
import MainWrapper from './component/MainWrapper';
import { TopologyContext, useTopologyStore } from './store/context';
import { useTopologyLayout } from './topologyPrefs';
import useRelationSelection, { RelationSelection } from './useRelationSelection';
import { ItemType } from "antd/lib/menu/interface";
import useFullScreen from "src/hook/useFullScreen";
import { RiFullscreenFill } from "react-icons/ri";
import { TbLayoutSidebar } from "react-icons/tb";
import { TOGGLE_ACTIVE_CLS } from './component/ViewControls';

const TopologyScreen = ({ help, relations }: { help: HelpDto; relations: RelationHelper; }) => {
  const selectedLayout = useTopologyStore(state => state.layoutSelectProps.value);
  const snapshot = useTopologyStore(state => state.snapshot);
  const store = useContext(TopologyContext);

  const {
    isSummaryOpen: summaryWanted, setIsSummaryOpen,
    summaryPos, setSummaryPos,
    summaryVertical, summaryFirst, summarySize, summaryMinSize, onSummaryResize,
    sideMenuWidth, onSideMenuResize
  } = useTopologyLayout();
  const isSideMenuOpen = useTopologyStore(state => state.isSideMenuOpen);
  const setIsSideMenuOpen = useTopologyStore(state => state.setSideMenuOpen);
  const isLargeTopologyUnconfirmed = useTopologyStore(selectLargeTopologyUnconfirmed);
  // An unconfirmed large topology has nothing to show, so the panel stays folded whatever is stored.
  const isSummaryOpen = summaryWanted && !isLargeTopologyUnconfirmed;

  const [exportOpen, setExportOpen] = useState(false);
  const [menuWidth, setMenuWidth] = useLivePanelWidth(sideMenuWidth);
  const [summaryWidth, setSummaryWidth] = useLivePanelWidth(summarySize, summaryPos);
  const { isFullScreen, toggle: toggleFullScreen } = useFullScreen();
  const selection = useRelationSelection(relations);
  const handlers = useRef(selection);
  handlers.current = selection;
  const { apply, filterBySelection, startEmpty, onLayoutChange, onCheck, onSelect } = useMemo<RelationSelection>(() => ({
    apply: () => handlers.current.apply(),
    filterBySelection: () => handlers.current.filterBySelection(),
    startEmpty: () => handlers.current.startEmpty(),
    onLayoutChange: layout => handlers.current.onLayoutChange(layout),
    onCheck: (checked, info) => handlers.current.onCheck(checked, info),
    onSelect: (selectedKeys, info) => handlers.current.onSelect(selectedKeys, info),
  }), []);

  const treeProps = useMemo(() => ({ onCheck, onSelect, checkable: true }), [onCheck, onSelect]);

  // Memoised summary panel, preventing the re-renders when splitter dragging.
  const setSummaryPosRef = useRef(setSummaryPos);
  setSummaryPosRef.current = setSummaryPos;
  const onSummaryPositionChange = useMemo(() => (position: SummaryPosition) => setSummaryPosRef.current(position), []);

  const contextMenu: TopologyContentProps['contextMenu'] = (_target, { zoomFit, zoomReset }) => {
    const { isLoading, isError, isSomethingSelected, setLayout, layoutSelectProps: { options, value: activeLayout } } = store.getState();
    const items: ItemType[] = [];
    if (options.length > 1) {
      items.push(
        ...options.map(o => ({
          key: o.value,
          label: o.label,
          className: o.value === activeLayout ? 'xm-layout-active' : undefined,
        })),
        { key: 'layoutsDivider', type: 'divider' },
      );
    }

    return {
      items: [
        ...items,
        { key: CONTEXT_ACTION.ZOOM_RESET, label: 'Reset to 100%', },
        { key: CONTEXT_ACTION.ZOOM_FIT, label: 'Zoom to fit' },
        { key: 'toggleDivider', type: 'divider' },
        // Everything that is simply on or off, kept together so the state marks read as one set.
        toggleItem(CONTEXT_ACTION.SIDE_MENU, 'Controls', <TbLayoutSidebar />, isSideMenuOpen),
        toggleItem(CONTEXT_ACTION.SUMMARY, 'Summary', POSITION_ICON[summaryPos], isSummaryOpen, isLargeTopologyUnconfirmed),
        toggleItem(CONTEXT_ACTION.FULL_SCREEN, 'Full screen', <RiFullscreenFill />, isFullScreen),
        { key: 'sidebarDivider', type: 'divider' },
        { key: CONTEXT_ACTION.FILTER, label: 'Filter by selection', disabled: !isSomethingSelected },
        { key: CONTEXT_ACTION.EXPORT, label: 'Export Topology', disabled: isLoading || isError || isLargeTopologyUnconfirmed },
      ],
      onClick: info => {
        info.domEvent.preventDefault();
        info.domEvent.stopPropagation();
        switch (info.key as ContextAction) {
          case CONTEXT_ACTION.FILTER: filterBySelection(); break;
          case CONTEXT_ACTION.SIDE_MENU: setIsSideMenuOpen(!isSideMenuOpen); break;
          case CONTEXT_ACTION.SUMMARY: setIsSummaryOpen(!isSummaryOpen); break;
          case CONTEXT_ACTION.ZOOM_FIT: zoomFit(); break;
          case CONTEXT_ACTION.ZOOM_RESET: zoomReset(); break;
          case CONTEXT_ACTION.FULL_SCREEN: toggleFullScreen(); break;
          case CONTEXT_ACTION.EXPORT: setExportOpen(true); break;
          default:
            if (info.key == selectedLayout)
              break;

            setLayout(info.key);
            onLayoutChange(info.key);
        }
      },
    };
  };

  const svgArea = <MainWrapper help={help}>
    <AllowChildModeModal onCustom={startEmpty}>
      <TopologyContent key={selectedLayout}
        className={`xm-mode-${selectedLayout}`}
        id={getTopologyHtmlId(selectedLayout)}
        size={snapshot.size}
        baseConfiguration={snapshot.baseConfiguration}
        nodes={snapshot.layoutData.nodes}
        sections={snapshot.layoutData.sections}
        contextMenu={contextMenu}
      />
    </AllowChildModeModal>
  </MainWrapper>;

  const svgPanel = <Splitter.Panel key="svg" className="xm-svg-splitter-panel" min="20%">{svgArea}</Splitter.Panel>;
  const summaryPanel = <Splitter.Panel key="summary" className="xm-node-summary-splitter-panel"
    size={isSummaryOpen ? (summaryVertical ? undefined : summaryWidth) : 0}
    defaultSize={summaryVertical ? summarySize : undefined}
    min={summaryMinSize}
  >
    <div className="xm-node-summary-slot" inert={!isSummaryOpen} style={{ minWidth: summaryVertical ? undefined : summaryWidth }}>
      <NodeSummaryPanel active={isSummaryOpen} position={summaryPos} onPositionChange={onSummaryPositionChange} />
    </div>
  </Splitter.Panel>;

  const mainArea = <Splitter key={summaryPos}
    className="xm-topology-inner-splitter"
    orientation={summaryVertical ? 'vertical' : 'horizontal'}
    onResize={sizes => setSummaryWidth(Math.round(sizes[summaryFirst ? 0 : 1]))}
    onResizeEnd={onSummaryResize}
  >
    {summaryFirst ? [summaryPanel, svgPanel] : [svgPanel, summaryPanel]}
  </Splitter>;

  return <Splitter className="xm-topology-splitter"
    onResize={sizes => setMenuWidth(Math.round(sizes[0]))}
    onResizeEnd={onSideMenuResize}
  >
    <Splitter.Panel className="xm-side-menu-panel" size={isSideMenuOpen ? menuWidth : 0} min={272}>
      <SideMenu
        style={{ minWidth: menuWidth }}
        onApply={apply}
        onFilterBySelection={filterBySelection}
        exportOpen={exportOpen}
        onExportOpenChange={setExportOpen}
        treeDataModify={treeDataModifier}
        onLayoutChange={onLayoutChange}
        treeProps={treeProps}
        inert={!isSideMenuOpen}
      />
    </Splitter.Panel>
    <Splitter.Panel className="xm-main-splitter-panel">
      <div className="xm-topology-main-area">{mainArea}</div>
    </Splitter.Panel>
  </Splitter>;
};

/**
 * Live pixel width of a side panel, seeded from the stored preference and followed during a drag.
 *
 * antd scales every panel proportionally as soon as they all carry a size — which a drag makes them
 * do — so one panel of each splitter has to be driven from here. The other one stays sizeless and
 * swallows whatever room is left, which is what keeps a sidebar as wide as the user left it.
 *
 * `resetOn` re-seeds the width when the stored value stands for something else, such as the summary
 * panel changing from a side dock to a top one.
 */
const useLivePanelWidth = (stored: number, resetOn?: unknown): [number, (px: number) => void] => {
  const [width, setWidth] = useState(stored);
  const [renderedKey, setRenderedKey] = useState(resetOn);

  if (renderedKey !== resetOn) {
    setRenderedKey(resetOn);
    setWidth(stored);
  }

  return [width, setWidth];
};

const toggleItem = (key: ContextAction, label: string, icon: React.ReactNode, active: boolean, disabled?: boolean): ItemType => ({
  key,
  label,
  icon,
  disabled,
  className: active ? `${TOGGLE_ITEM_CLS} ${TOGGLE_ACTIVE_CLS}` : TOGGLE_ITEM_CLS,
});

const treeDataModifier = (treeData: TreeDataNode[]): TreeDataNode[] => [{
  title: "Select All",
  key: "all",
  isLeaf: true,
  className: 'xm-select-all-node',
}, ...treeData];

/** Marks a context menu entry that is a toggle, so its bare react-icons svg can be aligned. */
const TOGGLE_ITEM_CLS = 'xm-toggle-item' as const;

const CONTEXT_ACTION = {
  EXPORT: 'export',
  ZOOM_FIT: 'zoomFit',
  ZOOM_RESET: 'zoomReset',
  FULL_SCREEN: 'fullScreen',
  FILTER: 'filter',
  SIDE_MENU: 'sideMenu',
  SUMMARY: 'summary'
} as const;

type ContextAction = typeof CONTEXT_ACTION[keyof typeof CONTEXT_ACTION];

export default TopologyScreen;
