import { useCallback, useEffect, useRef, useState } from "react";
import { NodeSize } from "../store/types";
import { isOnEdgeLabel } from "./component/EdgeLabel";

/**
 * Where the topology sits inside its viewport: a scale and a screen space offset, so a point `u` of
 * the drawing lands at `u * k + t` pixels.
 *
 * Both are state in their own right, which is the whole point — resizing the viewport changes
 * neither, so the drawing keeps its size and its distance from the top left corner on its own. The
 * alternative, deriving the scale from a fixed `viewBox` against a flexible container, makes every
 * layout change a silent zoom.
 */
export interface View {
  /** Pixels per drawing unit; 1 is the topology's native size. */
  k: number;
  tx: number;
  ty: number;
}

export interface ViewActions {
  zoomIn: () => void;
  zoomOut: () => void;
  zoomFit: () => void;
  zoomReset: () => void;
}

export interface ViewportHandlers {
  onWheel: React.WheelEventHandler<SVGSVGElement>;
  onMouseDown: React.MouseEventHandler<SVGSVGElement>;
  onMouseUp: React.MouseEventHandler<SVGSVGElement>;
  onMouseLeave: React.MouseEventHandler<SVGSVGElement>;
  onMouseMove: React.MouseEventHandler<SVGSVGElement>;
}

interface Options {
  size: NodeSize;
  /** Element the view is measured against — the visible viewport. */
  wrapper: React.RefObject<HTMLElement | null>;
  /** The group carrying the transform; its bounding box is the drawing in native units. */
  content: React.RefObject<SVGGElement | null>;
  /** How much the floating header covers at the top */
  getTopInset?: () => number;
  bottomInset?: number;
  onPanStart?: () => void;
  onPanEnd?: () => void;
  onZoom?: () => void;
}

export interface Viewport {
  view: View;
  /** Current zoom relative to the native size, in percent. */
  zoomPercent: number;
  isDragging: React.RefObject<boolean>;
  actions: ViewActions;
  handlers: ViewportHandlers;
}

const INIT_HEADROOM = 30 as const;
const LEADING_GAP = 0.03 as const;
const ZOOM_STEP = 0.2 as const;
const PADDING = 1.06 as const; // space around the topology when fitting
const MAX_ZOOM_OUT = 10 as const;
const DRAG_THRESHOLD = 3 as const;

const IDENTITY: View = { k: 1, tx: 0, ty: INIT_HEADROOM };

function useViewport({ size, wrapper, content, getTopInset = () => 0, bottomInset = 0, onPanStart, onPanEnd, onZoom }: Options): Viewport {
  const [view, setView] = useState<View>(IDENTITY);
  const frameReqId = useRef<number>(undefined);
  const panning = useRef(false);
  const panOrigin = useRef<{ x: number; y: number; }>(undefined);

  const getContentBox = useCallback((): DOMRect | undefined => content.current?.getBBox(), [content]);
  const getViewportSize = useCallback((): NodeSize | undefined => {
    const { offsetWidth: width, offsetHeight: height } = wrapper.current ?? {};
    return width && height ? { width, height } : undefined;
  }, [wrapper]);

  const alignTopLeft = useCallback((box: DOMRect, k: number): View => {
    const viewport = getViewportSize();
    if (!viewport)
      return { k, tx: 0, ty: 0 };

    const gap = {
      x: Math.min(box.width * LEADING_GAP, Math.max(0, viewport.width / k - box.width)),
      y: Math.min(box.height * LEADING_GAP, Math.max(0, viewport.height / k - box.height)),
    };

    return { k, tx: -(box.x - gap.x) * k, ty: -(box.y - gap.y) * k };
  }, [getViewportSize]);

  const frame = useCallback((box: DOMRect, k: number): View => {
    const aligned = alignTopLeft(box, k);
    const topEdge = box.y * k + aligned.ty;
    return { ...aligned, ty: aligned.ty + Math.max(0, getTopInset() - topEdge) };
  }, [alignTopLeft, getTopInset]);

  const getFitScale = useCallback((): number | undefined => {
    const box = getContentBox();
    const viewport = getViewportSize();
    if (!box?.width || !box.height || !viewport)
      return;

    const availHeight = Math.max(viewport.height - getTopInset() - bottomInset, viewport.height / 2);
    return Math.min(viewport.width / (box.width * PADDING), availHeight / (box.height * PADDING));
  }, [getContentBox, getViewportSize, getTopInset, bottomInset]);

  const getScaleLimits = useCallback((): { min: number; max: number; } => {
    const viewport = getViewportSize();
    const fit = getFitScale();
    return {
      min: viewport
        ? Math.max(viewport.width / (size.width * MAX_ZOOM_OUT), viewport.height / (size.height * MAX_ZOOM_OUT))
        : 0,
      max: Math.max(1, fit ?? 1),
    };
  }, [getViewportSize, getFitScale, size.width, size.height]);

  const clampScale = useCallback((k: number): number => {
    const { min, max } = getScaleLimits();
    return Math.min(Math.max(k, min), max);
  }, [getScaleLimits]);

  const computeInitView = useCallback((): View | undefined => {
    const box = getContentBox();
    const viewport = getViewportSize();
    if (!box?.width || !box.height || !viewport)
      return;

    const fits = box.width <= viewport.width && box.height <= viewport.height;
    const k = fits ? 1 : getFitScale();
    if (!k)
      return;

    return frame(box, k);
  }, [getContentBox, getViewportSize, getFitScale, frame]);

  // Reframe whenever the topology content changes (mount, layout change, or Apply re-selecting
  // nodes), so a new topology always starts framed correctly.
  useEffect(() => {
    setView(computeInitView() ?? IDENTITY);
  }, [size.width, size.height, computeInitView]);

  useEffect(() => () => {
    if (frameReqId.current)
      cancelAnimationFrame(frameReqId.current);
  }, []);

  const handleZoom = useCallback((e: React.WheelEvent<SVGSVGElement>) => {
    // Dragging an edge label must not zoom the whole topology.
    if (isOnEdgeLabel(e.target))
      return;

    onZoom?.();

    if (frameReqId.current)
      cancelAnimationFrame(frameReqId.current);

    const rect = e.currentTarget.getBoundingClientRect();
    const screen = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    // Exponential so a large delta can never produce a zero or negative step.
    const step = Math.exp(e.deltaY * .002);

    // The point under the cursor must not move, so the offset absorbs the whole scale change.
    frameReqId.current = requestAnimationFrame(() => setView(prev => {
      const k = clampScale(prev.k / step);
      if (k === prev.k)
        return prev;

      const unit = { x: (screen.x - prev.tx) / prev.k, y: (screen.y - prev.ty) / prev.k };
      return { k, tx: screen.x - unit.x * k, ty: screen.y - unit.y * k };
    }));
  }, [clampScale, onZoom]);

  const zoomByStep = useCallback((step: number) => {
    onZoom?.();
    if (frameReqId.current)
      cancelAnimationFrame(frameReqId.current);

    const box = getContentBox();
    const viewport = getViewportSize();

    setView(prev => {
      const k = clampScale(prev.k * step);
      if (k === prev.k || !viewport)
        return prev;

      const visible = {
        x: -prev.tx / prev.k,
        y: -prev.ty / prev.k,
        width: viewport.width / prev.k,
        height: viewport.height / prev.k,
      };
      let focus = { x: visible.x + visible.width / 2, y: visible.y + visible.height / 2 };
      if (box?.width && box.height) {
        const left = Math.max(visible.x, box.x);
        const top = Math.max(visible.y, box.y);
        const right = Math.min(visible.x + visible.width, box.x + box.width);
        const bottom = Math.min(visible.y + visible.height, box.y + box.height);
        focus = (right > left && bottom > top)
          ? { x: (left + right) / 2, y: (top + bottom) / 2 }
          : { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      }

      return { k, tx: prev.tx + focus.x * (prev.k - k), ty: prev.ty + focus.y * (prev.k - k) };
    });
  }, [clampScale, getContentBox, getViewportSize, onZoom]);

  const zoomReset = useCallback(() => {
    const box = getContentBox();
    if (box)
      setView(frame(box, 1));
  }, [getContentBox, frame]);

  const zoomFit = useCallback(() => {
    const box = getContentBox();
    const fit = getFitScale();
    if (box && fit)
      setView(frame(box, fit));
  }, [getContentBox, getFitScale, frame]);

  const handleMouseDown = useCallback((e: React.MouseEvent<SVGSVGElement, MouseEvent>) => {
    if (e.button !== 0) // right/middle click opens the context menu, it must not pan
      return;

    e.preventDefault();
    // Dragging an edge label must not drag the whole topology with it.
    if (isOnEdgeLabel(e.target))
      return;

    panOrigin.current = { x: e.clientX, y: e.clientY };
  }, []);

  const handleMouseMove = useCallback((e: React.MouseEvent<SVGSVGElement, MouseEvent>) => {
    e.preventDefault();
    if (!panOrigin.current)
      return;

    const delta = { x: e.clientX - panOrigin.current.x, y: e.clientY - panOrigin.current.y };
    if (!panning.current && Math.hypot(delta.x, delta.y) < DRAG_THRESHOLD)
      return;

    if (frameReqId.current)
      cancelAnimationFrame(frameReqId.current);

    frameReqId.current = requestAnimationFrame(() => {
      panOrigin.current = { x: e.clientX, y: e.clientY };
      panning.current = true;
      onPanStart?.();
      setView(prev => ({ ...prev, tx: prev.tx + delta.x, ty: prev.ty + delta.y }));
    });
  }, [onPanStart]);

  const handleMouseUp = useCallback(() => {
    if (frameReqId.current) {
      cancelAnimationFrame(frameReqId.current);
      frameReqId.current = undefined;
    }

    panOrigin.current = undefined;
    panning.current = false;
    onPanEnd?.();
  }, [onPanEnd]);

  return {
    view,
    zoomPercent: Math.round(view.k * 100),
    isDragging: panning,
    actions: {
      zoomIn: () => zoomByStep(1 + ZOOM_STEP),
      zoomOut: () => zoomByStep(1 - ZOOM_STEP),
      zoomFit,
      zoomReset,
    },
    handlers: {
      onWheel: handleZoom,
      onMouseDown: handleMouseDown,
      onMouseUp: handleMouseUp,
      onMouseLeave: handleMouseUp,
      onMouseMove: handleMouseMove,
    },
  };
}

export default useViewport;
