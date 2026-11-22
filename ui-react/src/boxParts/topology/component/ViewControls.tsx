import { MinusOutlined, PlusOutlined } from '@ant-design/icons';
import { Button, Space, Tooltip } from 'antd';
import { TbLayoutSidebar } from 'react-icons/tb';
import XmFullScreenButton from 'src/component/button/XmFullScreenButton';
import { useTopologyStore } from '../store/context';
import { selectLargeTopologyUnconfirmed } from '../store/slice/topology';
import { useTopologyLayout } from '../topologyPrefs';
import { POSITION_ICON } from './NodeSummaryPanel';

export interface Props {
  zoomPercent: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onReset: () => void;
  onFit: () => void;
  /** Lets the canvas measure how much of the viewport these floating controls cover. */
  containerRef?: React.RefObject<HTMLDivElement | null>;
}

const ViewControls = ({ zoomPercent, onZoomIn, onZoomOut, onReset, onFit, containerRef }: Props) => {
  const { isSummaryOpen: summaryWanted, setIsSummaryOpen, summaryPos } = useTopologyLayout();
  const isSideMenuOpen = useTopologyStore(state => state.isSideMenuOpen);
  const setIsSideMenuOpen = useTopologyStore(state => state.setSideMenuOpen);
  const isLargeTopologyUnconfirmed = useTopologyStore(selectLargeTopologyUnconfirmed);
  const isSummaryOpen = summaryWanted && !isLargeTopologyUnconfirmed;

  return (
    <div className={VIEW_CONTROLS_CLASS} ref={containerRef}>
      <div className={GROUP_CLASS}>
        <Space.Compact size="small">
          <Button icon={<MinusOutlined />} onClick={onZoomOut} aria-label="Zoom out" />
          <Tooltip title="Reset to 100%">
            <Button className="xm-zoom-percent" onClick={onReset}>{zoomPercent}%</Button>
          </Tooltip>
          <Button icon={<PlusOutlined />} onClick={onZoomIn} aria-label="Zoom in" />
        </Space.Compact>
        <Tooltip title="Fit topology to screen">
          <Button size="small" onClick={onFit}>Fit</Button>
        </Tooltip>
      </div>
      <div className={GROUP_CLASS}>
        <Tooltip title={isSideMenuOpen ? 'Hide controls' : 'Show controls'}>
          <Button
            size="small"
            className={isSideMenuOpen ? TOGGLE_ACTIVE_CLS : undefined}
            aria-pressed={isSideMenuOpen}
            icon={<TbLayoutSidebar />}
            onClick={() => setIsSideMenuOpen(!isSideMenuOpen)}
          >Controls</Button>
        </Tooltip>
        <Tooltip title={isSummaryOpen ? 'Hide summary' : 'Show summary'}>
          <Button
            size="small"
            className={isSummaryOpen ? TOGGLE_ACTIVE_CLS : undefined}
            aria-pressed={isSummaryOpen}
            icon={POSITION_ICON[summaryPos]}
            disabled={isLargeTopologyUnconfirmed}
            onClick={() => setIsSummaryOpen(!isSummaryOpen)}
          >Summary</Button>
        </Tooltip>
        <XmFullScreenButton type="text" />
      </div>
    </div>
  );
};

const VIEW_CONTROLS_CLASS = 'xm-topology-view-controls' as const;
const GROUP_CLASS = 'xm-view-controls-group' as const;

/** Marks a control standing for something that is currently on. Shared with the context menu. */
export const TOGGLE_ACTIVE_CLS = 'xm-toggle-active' as const;

export default ViewControls;
