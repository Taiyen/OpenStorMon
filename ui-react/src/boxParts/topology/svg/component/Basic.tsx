import debounce, { DebouncedFunc } from "lodash-es/debounce";
import { CSSProperties, forwardRef, memo, PropsWithChildren, SVGProps, useContext, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { GLOB } from "src/util/Glob";
import { Count as ConnectionPoints, NODE_TYPE, NodeSize, NodeType } from "../../store/types";
import { DefaultProps } from "../context";

type NodeTooltip = Partial<{
  onTooltip: boolean;
  onShowTooltip: (x: number, y: number, text: string, uril: string) => void;
  onHideTooltip: () => void;
}>;

interface Common {
  rootSVGRef?: React.RefObject<SVGSVGElement | null>;
}

type Props<T> = T & Common;

export const Node = ({ children, rootSVGRef: _ref, childrenLabel: _label, ...restProps }: Props<PropsWithChildren<React.SVGProps<SVGGElement> & { childrenLabel?: string; }>>) => {
  const className = restProps.className ? `xm-node-body ${restProps.className}` : 'xm-node-body';
  const { colors } = useContext(DefaultProps);
  let style: React.CSSProperties = {
    fill: colors.svgFill,
  };

  if (restProps.style)
    style = { ...style, ...restProps.style };

  if (className.includes('even'))
    style = { ...style, fill: colors.svgFillEvenNode };

  return (
    <g {...restProps} className={className} style={style}>
      {children}
    </g>
  );
};

export const Rect = forwardRef<SVGRectElement, Props<React.SVGProps<SVGRectElement>>>(({ rootSVGRef: _ref, ...restPropsProps }, ref) => {
  const className = restPropsProps.className ? `xm-node-rect ${restPropsProps.className}` : 'xm-node-rect';
  const xPoint = +restPropsProps.x + .5;
  const yPoint = +restPropsProps.y + .5;

  return <rect {...restPropsProps} x={xPoint} y={yPoint} className={className} ref={ref} />;
});

interface LabelProps extends React.SVGTextElementAttributes<SVGTextElement> {
  label: string;
  x?: number; // overwrite
  y?: number; // overwrite
}

export const Label = forwardRef<SVGTextElement, Props<LabelProps>>(({ label, rootSVGRef: _, ...restProps }, ref) => {
  const { colors } = useContext(DefaultProps);
  const textY = restProps.y; // center to the middle in rect
  const textX = restProps.x;
  const className = restProps.className ? `xm-node-label ${restProps.className}` : 'xm-node-label';

  let style: React.CSSProperties = {
    fill: colors.svgText,
  };

  if (restProps.style)
    style = { ...style, ...restProps.style };

  return <text dominantBaseline='middle' {...restProps} style={style} ref={ref} className={className} x={textX + 0.5} y={textY + 0.5}>{label}</text>;
});

interface HeaderNodeProps extends Props<React.SVGProps<SVGSVGElement>> {
  label: string;
  longLabel?: string;
  url?: string;
  tooltip?: NodeTooltip;
}

function svgPositionToScreen(svg: SVGSVGElement, target: SVGGraphicsElement) {
  if (!svg || !target)
    return;

  const bbox = target.getBBox();
  const matrix = target.getScreenCTM();
  if (!matrix)
    return;

  const point = svg.createSVGPoint();
  point.x = bbox.x + bbox.width / 2;
  point.y = bbox.y;

  const transformed = point.matrixTransform(matrix);
  return { x: transformed.x, y: transformed.y };
}

interface TextTooltipHookParm {
  tooltip: NodeTooltip;
  rootSVGRef: React.RefObject<SVGSVGElement | null>;
  textWrapperRef: React.RefObject<SVGTextElement>;
  url: string;
  label: string;
}

const useTextTooltipHandlers = ({
  tooltip,
  rootSVGRef,
  textWrapperRef,
  url,
  label,
}: TextTooltipHookParm) => {
  const { onShowTooltip, onHideTooltip, onTooltip } = tooltip;
  const debounceTooltip = useRef<DebouncedFunc<() => void>>(undefined);
  const [onTooltipPrev, setOnTooltipPrev] = useState(onTooltip);
  const navigate = useNavigate();

  const cancelPending = () => {
    debounceTooltip.current?.cancel();
    debounceTooltip.current = undefined;
  };

  if (onTooltipPrev != onTooltip) {
    setOnTooltipPrev(onTooltip);
    if (onTooltip)
      cancelPending();
  }

  const showToolTip = () => {
    if (!url)
      return;

    cancelPending();
    debounceTooltip.current = debounce(() => {
      const { x: xScreen, y: yScreen } = svgPositionToScreen(rootSVGRef.current, textWrapperRef.current);
      onShowTooltip(xScreen, yScreen, label, url);
      debounceTooltip.current = undefined;
    }, 300);

    debounceTooltip.current();
  };

  const hideToolTip = () => {
    if (!url)
      return;

    cancelPending();
    debounceTooltip.current = debounce(() => {
      onHideTooltip();
      debounceTooltip.current = undefined;
    }, 300);

    debounceTooltip.current();
  };

  const handleDoubleClick = () => {
    if (url)
      navigate(GLOB.menuService.getRouteLink(url));
  };

  return {
    onDoubleClick: handleDoubleClick,
    onMouseEnter: showToolTip,
    onMouseLeave: hideToolTip,
  };
};

const headerStyle: React.CSSProperties = {
  fontWeight: 500,
  textAnchor: 'middle'
};

const HeaderNode = ({ label, longLabel, x, y, url, rootSVGRef, tooltip, ...svgProps }: HeaderNodeProps) => {
  const { width, height, colors } = useContext(DefaultProps);
  const labelY = +y + height / 2;
  const labelX = +x + width / 2;
  const labelRef = useRef<SVGTextElement>(undefined);
  const handlers = useTextTooltipHandlers({
    label: longLabel,
    url,
    rootSVGRef,
    tooltip,
    textWrapperRef: labelRef
  });

  const styleLabel: React.CSSProperties = {
    ...headerStyle,
    fill: colors.svgText,
  };

  if (svgProps.className.includes('xm-inactive'))
    styleLabel.fontWeight = 100;

  return (
    <>
      <Node {...svgProps} rootSVGRef={rootSVGRef}>
        <Rect width={width} height={height} x={x} y={+y + .5} rootSVGRef={rootSVGRef} />
        <Label
          ref={labelRef}
          rootSVGRef={rootSVGRef}
          label={label}
          className="xm-node-header"
          style={styleLabel}
          x={labelX}
          y={labelY}
          {...handlers}
        />
      </Node>
    </>
  );
};

export interface PortProps extends Props<NodeSize> {
  id: string;
  type?: string;
  label?: string;
  longLabel?: string;
  url?: string;
  tooltip?: NodeTooltip;
  connectionPoints: ConnectionPoints;
}

export const Port = ({
  id,
  label,
  width,
  height,
  connectionPoints: _connectionPoints,
  type,
  longLabel,
  x,
  y,
  tooltip,
  url,
  rootSVGRef,
  ...svgProps
}: PortProps & Omit<React.SVGProps<SVGGElement>, 'children'>) => {
  const { onNodeClick, isDragging, fontSize, colors } = useContext(DefaultProps);
  const handleClick: React.MouseEventHandler<SVGSVGElement> = (e) => onNodeClick(e, type, id);
  const conditionalProps = { onMouseUp: ignoreWhileDragging(isDragging, ignoreSecondaryButton(handleClick)) };
  const wrapperRef = useRef<SVGRectElement>(undefined);
  const labelRef = useRef<SVGTextElement>(undefined);

  const { onMouseLeave, ...handlers } = useTextTooltipHandlers({
    label: longLabel,
    url,
    rootSVGRef,
    tooltip,
    textWrapperRef: labelRef
  });

  const labelX = +x + fontSize / 2;
  const labelY = +y + height / 2;

  const styleLabel: React.CSSProperties = {
    fill: colors.svgText,
  };

  if (svgProps.className.includes('xm-node-inactive'))
    styleLabel.fontWeight = 100;

  return (
    <Node {...svgProps} rootSVGRef={rootSVGRef} {...conditionalProps}
      data-node-id={id} data-node-type={type} data-node-kind={NODE_TYPE.port}>
      <Rect width={width} height={height} x={x} y={y} rootSVGRef={rootSVGRef} ref={wrapperRef} onMouseLeave={onMouseLeave} />
      {label && <Label ref={labelRef} label={label} rootSVGRef={rootSVGRef} x={labelX} y={labelY} textAnchor="start" {...handlers} onMouseLeave={onMouseLeave} style={styleLabel} />}
    </Node>
  );
};

export type ObjectWithId<T> = T & { id: string, className?: string; };

export interface DeviceProps extends Props<NodeSize & NodeTooltip> {
  id: string;
  label: string;
  url?: string;
  longLabel?: string;
  type?: string;
  subsystem?: boolean;
  children: ObjectWithId<PortProps>[];
}

/**
 * Memoised, together with {@link Group}: a selection hands back the very nodes it did not touch,
 * so an untouched branch is skipped instead of re-rendered. See `setActiveNodes`.
 */
export const Device = memo(({
  id,
  label,
  url,
  width,
  height,
  children,
  type,
  longLabel,
  x,
  y,
  rootSVGRef,
  onTooltip,
  onHideTooltip,
  onShowTooltip,
  className,
  subsystem: _subsystem,
  ...svgProps
}: DeviceProps & Omit<React.SVGProps<SVGGElement>, 'children'>) => {
  const { onNodeClick, isDragging, height: baseHeight, colors } = useContext(DefaultProps);
  const handleClick: React.MouseEventHandler<SVGSVGElement> = (e) => onNodeClick(e, type, id);
  const conditionalProps = { onMouseUp: ignoreWhileDragging(isDragging, ignoreSecondaryButton(handleClick)) };

  let portY = +y + baseHeight;
  const styleContainer: CSSProperties = {
    fill: 'none',
    stroke: colors.svgNodeBorder
  };

  if (className?.includes('xm-node-active'))
    styleContainer.stroke = colors.svgActive;

  return (
    <g>
      <Node {...svgProps} rootSVGRef={rootSVGRef} className={className}
        data-node-id={id} data-node-type={type} data-node-kind={NODE_TYPE.device}>
        <HeaderNode
          className={className?.includes('xm-node-inactive') ? 'xm-inactive' : ''}
          label={label}
          longLabel={longLabel}
          url={url}
          x={x}
          y={y}
          {...conditionalProps}
          rootSVGRef={rootSVGRef}
          tooltip={{
            onTooltip,
            onHideTooltip,
            onShowTooltip
          }}
        />
        {children.map(({ id: idChild, type: _, ...restProps }, index) => {
          if (index) {
            const { source, target } = children[index - 1].connectionPoints;
            const bigger = source > target ? source : target;
            portY += baseHeight * bigger;
          }

          const className = restProps.className ? restProps.className : '';

          return <Port {...restProps}
            className={id != idChild ? index % 2 ? `odd ${className}` : `even ${className}` : `odd ${className}`}
            rootSVGRef={rootSVGRef}
            label={id != idChild ? restProps.label : undefined}
            type={type}
            id={idChild}
            key={idChild}
            y={portY}
            tooltip={{
              onTooltip,
              onHideTooltip,
              onShowTooltip
            }}
          />;
        })}
        <Rect rootSVGRef={rootSVGRef} className='xm-device-group-container' x={x} y={y} width={width} height={height} style={styleContainer} />
      </Node>
    </g>
  );
});

export interface GroupProps extends Props<NodeSize & NodeTooltip> {
  id: string;
  label: string;
  longLabel?: string;
  url?: string;
  hideLabel?: boolean;
  treeNodeLabel?: string;
  hideBorder?: boolean;
  type?: string;
  disableSelect?: boolean;
  subsystem?: boolean;
  children: (ObjectWithId<GroupProps> & { compType?: NodeType; })[] | (ObjectWithId<DeviceProps> & { compType?: NodeType; })[];
}

export const Group = memo(({
  id,
  label,
  longLabel,
  hideLabel = false,
  hideBorder = false,
  children,
  height,
  width,
  type,
  onClick: _onClick,
  disableSelect = false,
  treeNodeLabel: _treeNodeLabel,
  rootSVGRef,
  onTooltip,
  onHideTooltip,
  onShowTooltip,
  url,
  x,
  y,
  subsystem: _subsystem,
  ...svgProps
}: GroupProps & Omit<SVGProps<SVGGElement>, 'children' | 'onClick'> & { onClick?: SVGProps<SVGTextElement>['onClick']; }) => {
  const className = svgProps.className ? `xm-device-group ${svgProps.className}` : 'xm-device-group';
  const { height: baseHeight, onNodeClick, isDragging } = useContext(DefaultProps);
  const handleClick: React.MouseEventHandler<SVGTextElement> = (e) => onNodeClick(e, type, id);
  const labelRef = useRef<SVGTextElement>(undefined);
  const { colors } = useContext(DefaultProps);

  const conditionalProps = disableSelect ? {} : { onMouseUp: ignoreWhileDragging(isDragging, ignoreSecondaryButton(handleClick)) };
  const handlers = useTextTooltipHandlers({
    label: longLabel,
    url,
    rootSVGRef,
    tooltip: {
      onTooltip,
      onHideTooltip,
      onShowTooltip
    },
    textWrapperRef: labelRef
  });

  // Node width & height => size of children + some spacing
  const labelX = +x + width / 2;
  const labelY = +y + baseHeight / 2;
  const axiosY = hideLabel ? y : +y + baseHeight;

  const styleContainer: CSSProperties = {
    fill: 'none',
    stroke: colors.svgNodeBorder
  };

  if (className?.includes('xm-node-active'))
    styleContainer.stroke = colors.svgActive;

  const styleLabel: CSSProperties = { ...headerStyle };
  if (className?.includes('xm-node-inactive'))
    styleLabel.fontWeight = 100;

  return (
    <Node {...svgProps}
      width={width + 2 * baseHeight}
      height={height + 2 * baseHeight}
      className={className}
      rootSVGRef={rootSVGRef}
      data-node-id={id}
      data-node-type={type}
      data-node-kind={NODE_TYPE.group}
    >
      {!hideLabel && <>
        <Label className='xm-node-header xm-device-group-label'
          ref={labelRef}
          {...conditionalProps}
          {...handlers}
          label={label}
          rootSVGRef={rootSVGRef}
          x={labelX}
          y={labelY}
          style={styleLabel}
        />
      </>}
      {children.map(({ id, compType, type: childType, ...restProps }: GroupProps['children'][number]) => {
        const NodeComponent = nodeComponent[compType];
        return <NodeComponent key={id}
          type={childType ? `${type}&${childType}` : type}
          id={id}
          rootSVGRef={rootSVGRef}
          onTooltip={onTooltip}
          onHideTooltip={onHideTooltip}
          onShowTooltip={onShowTooltip}
          {...restProps}
        />;
      })}
      {!hideBorder && <Rect className='xm-device-group-container' rootSVGRef={rootSVGRef} x={x} y={axiosY} width={width} height={height} style={styleContainer} />}
    </Node>
  );
});

const nodeComponent = {
  [NODE_TYPE.device]: Device,
  [NODE_TYPE.group]: Group
} as const;

export const ignoreWhileDragging = <E,>(isDragging: React.RefObject<boolean>, handler: (e: E) => void) => (e: E) => {
  if (!isDragging.current)
    handler(e);
};

/**
 * Right/middle click belongs to the context menu, so it must not touch the selection — otherwise
 * opening the menu clears what the user had selected and e.g. Filter by selection turns into a no-op.
 */
export const ignoreSecondaryButton = <E extends { button: number; },>(handler: (e: E) => void) => (e: E) => {
  if (e.button === 0)
    handler(e);
};
