import { Dropdown, MenuProps } from "antd";
import { MouseEventHandler, useCallback, useContext, useLayoutEffect, useRef, useState } from "react";
import { HeaderInsetContext } from "./component/MainWrapper";
import RootSvg from "./svg/RootSvg";
import { NodeSize, NodeType } from "./store/types";
import ViewControls from "./component/ViewControls";
import useViewport, { ViewActions } from "./svg/useViewport";

export interface ContextMenuTarget {
  id?: string; // data-node-id
  type?: string; // data-node-type
  kind?: NodeType; // groupType
  element?: Element;
}

/** Interaction state of the viewport, handed to the children so they can react to it. */
export interface ViewportState {
  isDragging: React.RefObject<boolean>;
}

export interface Props extends Omit<React.SVGProps<SVGSVGElement>, 'onClick'> {
  size: NodeSize;
  onClickIntoSpace: () => void;
  childrenRender: (rootSVG: React.RefObject<SVGSVGElement | null>, state: ViewportState) => React.ReactNode;
  onPanStart?: () => void;
  onPanEnd?: () => void;
  onZoom?: () => void;
  contextMenu?: (target: ContextMenuTarget, actions: ViewActions) => MenuProps | undefined;
}

const DEF_CONTROLS_INSET = 40 as const; // until the real controls are measured
const CONTROLS_GAP = 6 as const;

const TopologyViewport = ({
  className,
  size,
  onClickIntoSpace,
  childrenRender,
  onPanStart,
  onPanEnd,
  onZoom,
  contextMenu,
  ...svgProps
}: Props) => {
  const wrapper = useRef<HTMLDivElement>(null);
  const rootSvg = useRef<SVGSVGElement>(null);
  const content = useRef<SVGGElement>(null);
  const controls = useRef<HTMLDivElement>(null);
  const [controlsInset, setControlsInset] = useState<number>(DEF_CONTROLS_INSET);
  const getHeaderInset = useContext(HeaderInsetContext);

  useLayoutEffect(() => {
    const measure = () => {
      if (!controls.current || !wrapper.current)
        return;

      const inset = Math.max(0, wrapper.current.getBoundingClientRect().bottom - controls.current.getBoundingClientRect().top) + CONTROLS_GAP;
      setControlsInset(prev => prev === inset ? prev : inset);
    };

    measure();
    const observer = new ResizeObserver(measure);
    if (controls.current)
      observer.observe(controls.current);

    return () => observer.disconnect();
  }, []);

  const { view, zoomPercent, isDragging, actions, handlers } = useViewport({
    size,
    wrapper,
    content,
    getTopInset: getHeaderInset,
    bottomInset: controlsInset,
    onPanStart,
    onPanEnd,
    onZoom,
  });

  const [menu, setMenu] = useState<MenuProps>();
  const [menuOpen, setMenuOpen] = useState(false);

  const handleContextMenu: MouseEventHandler<HTMLDivElement> = (e) => {
    if (!contextMenu)
      return;

    e.preventDefault();
    const node = (e.target as Element).closest<SVGGElement>('[data-node-id]');
    const next = contextMenu({
      id: node?.dataset.nodeId,
      type: node?.dataset.nodeType,
      kind: node?.dataset.nodeKind as NodeType,
      element: node ?? undefined,
    }, actions);

    setMenu(next?.items?.length ? next : undefined);
  };

  const handleSpaceClick = useCallback<React.MouseEventHandler<SVGRectElement>>(e => {
    if (!isDragging.current && e.button === 0)
      onClickIntoSpace();
  }, [isDragging, onClickIntoSpace]);

  return (
    <Dropdown
      menu={menu ?? { items: [] }}
      trigger={['contextMenu']}
      disabled={!contextMenu}
      open={menuOpen && Boolean(menu)}
      onOpenChange={setMenuOpen}
      // The container starts panning on mousedown — keep the menu clicks out of it.
      popupRender={popup => <div onMouseDown={e => { e.preventDefault(); e.stopPropagation(); }}>{popup}</div>}
    >
      <div className={`xm-root-svg-container ${className}`} ref={wrapper} onContextMenu={handleContextMenu}>
        <RootSvg {...svgProps}
          svgRef={rootSvg}
          contentRef={content}
          view={view}
          handlers={handlers}
          onSpaceClick={handleSpaceClick}
        >
          {childrenRender(rootSvg, { isDragging })}
        </RootSvg>
        <ViewControls
          containerRef={controls}
          zoomPercent={zoomPercent}
          onZoomIn={actions.zoomIn}
          onZoomOut={actions.zoomOut}
          onReset={actions.zoomReset}
          onFit={actions.zoomFit}
        />
      </div>
    </Dropdown>
  );
};

export default TopologyViewport;
