import debounce, { DebouncedFunc } from "lodash-es/debounce";
import { CSSProperties, forwardRef, PropsWithChildren, SVGProps, useContext, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { GLOB } from "src/util/Glob";
import { DefaultProps } from "../RootSvg";
import { Count as ConnectionPoints } from "../../store/slice/topology";

type NodeTooltip = Partial<{
  onTooltip: boolean;
  onShowTooltip: (x: number, y: number, text: string, uril: string) => void;
  onHideTooltip: () => void;
}>;

interface Common {
  rootSVGRef?: React.RefObject<SVGSVGElement>;
}

type Props<T> = T & Common;

export const Node = ({ children, rootSVGRef, childrenLabel, ...restProps }: Props<PropsWithChildren<React.SVGProps<SVGGElement> & { childrenLabel?: string }>>) => {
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

export const Rect = forwardRef<SVGRectElement, Props<React.SVGProps<SVGRectElement>>>(({ rootSVGRef, ...restPropsProps }, ref) => {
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

function svgPositionToScreen(svg: SVGSVGElement, target: SVGRectElement, x: number, y: number) {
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
  rootSVGRef: React.RefObject<SVGSVGElement>;
  textWrapperRef: React.MutableRefObject<SVGRectElement>;
  url: string;
  label: string;
  x: number;
  y: number;
}

const useTextTooltipHandlers = ({
  tooltip,
  rootSVGRef,
  textWrapperRef,
  url,
  label,
  x,
  y,
}: TextTooltipHookParm) => {
  const { onShowTooltip, onHideTooltip, onTooltip } = tooltip;
  const debounceTooltip = useRef<DebouncedFunc<() => void>>();
  const [onTooltipPrev, setOnTooltipPrev] = useState(onTooltip);
  const navigate = useNavigate();

  if (onTooltipPrev != onTooltip) {
    setOnTooltipPrev(onTooltip);
    if (onTooltip && debounceTooltip.current) {
      debounceTooltip.current.cancel();
      debounceTooltip.current = undefined;
    }
  }

  const showToolTip = () => {
    if (!url)
      return;

    debounceTooltip.current = debounce(() => {
      const { x: xScreen, y: yScreen } = svgPositionToScreen(rootSVGRef.current, textWrapperRef.current, +x, +y);
      onShowTooltip(xScreen, yScreen, label, url);
      debounceTooltip.current = undefined;
    }, 300);

    debounceTooltip.current();
  };

  const hideToolTip = () => {
    if (!url)
      return;

    if (debounceTooltip.current) {
      debounceTooltip.current.cancel();
      debounceTooltip.current = undefined;

      return;
    }

    debounceTooltip.current = debounce(() => {
      onHideTooltip();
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
  const headerWrapperRef = useRef<SVGRectElement>();
  const handlers = useTextTooltipHandlers({
    label: longLabel,
    x: +x,
    y: +y,
    url,
    rootSVGRef,
    tooltip,
    textWrapperRef: headerWrapperRef
  });

  let styleLabel: React.CSSProperties = {
    ...headerStyle,
    fill: colors.svgText,
  };

  if (svgProps.className.includes('xm-inactive'))
    styleLabel.fontWeight = 100;

  return (
    <>
      <Node {...svgProps} rootSVGRef={rootSVGRef}>
        <Rect width={width} height={height} x={x} y={+y + .5} ref={headerWrapperRef} rootSVGRef={rootSVGRef} />
        <Label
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

export type NodeSize = Record<'height' | 'width', number>;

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
  connectionPoints,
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
  const conditionalProps = isDragging ? {} : { onMouseUp: handleClick };
  const wrapperRef = useRef<SVGRectElement>();

  const { onMouseLeave, ...handlers } = useTextTooltipHandlers({
    label: longLabel,
    x: +x,
    y: +y,
    url,
    rootSVGRef,
    tooltip,
    textWrapperRef: wrapperRef
  });

  const labelX = +x + fontSize / 2;
  const labelY = +y + height / 2;


  let styleLabel: React.CSSProperties = {
    fill: colors.svgText,
  };

  if (svgProps.className.includes('xm-node-inactive'))
    styleLabel.fontWeight = 100;

  return (
    <Node {...svgProps} rootSVGRef={rootSVGRef} {...conditionalProps}>
      <Rect width={width} height={height} x={x} y={y} rootSVGRef={rootSVGRef} ref={wrapperRef} onMouseLeave={onMouseLeave} />
      {label && <Label label={label} rootSVGRef={rootSVGRef} x={labelX} y={labelY} textAnchor="start" {...handlers} style={styleLabel} />}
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

export const Device = ({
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
  subsystem,
  ...svgProps
}: DeviceProps & Omit<React.SVGProps<SVGGElement>, 'children'>) => {
  const { onNodeClick, isDragging, height: baseHeight, colors } = useContext(DefaultProps);
  const handleClick: React.MouseEventHandler<SVGSVGElement> = (e) => onNodeClick(e, type, id);
  const conditionalProps = isDragging ? {} : { onMouseUp: handleClick };

  let portY = +y + baseHeight;
  let styleContainer: CSSProperties = {
    fill: 'none',
    stroke: colors.svgNodeBorder
  };

  if (className?.includes('xm-node-active'))
    styleContainer.stroke = colors.svgActive;

  return (
    <g>
      <Node {...svgProps} rootSVGRef={rootSVGRef} className={className}>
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
};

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

export const Group = ({
  id,
  label,
  longLabel,
  hideLabel = false,
  hideBorder = false,
  children,
  height,
  width,
  type,
  onClick,
  disableSelect = false,
  treeNodeLabel,
  rootSVGRef,
  onTooltip,
  onHideTooltip,
  onShowTooltip,
  url,
  x,
  y,
  subsystem,
  ...svgProps
}: GroupProps & Omit<SVGProps<SVGGElement>, 'children' | 'onClick'> & { onClick?: SVGProps<SVGTextElement>['onClick']; }) => {
  const className = svgProps.className ? `xm-device-group ${svgProps.className}` : 'xm-device-group';
  const { height: baseHeight, onNodeClick, isDragging } = useContext(DefaultProps);
  const handleClick: React.MouseEventHandler<SVGTextElement> = (e) => onNodeClick(e, type, id);
  const headerWrapperRef = useRef<SVGRectElement>();
  const { colors } = useContext(DefaultProps);

  const conditionalProps = disableSelect || isDragging ? {} : { onMouseUp: handleClick };
  const handlers = useTextTooltipHandlers({
    label: longLabel,
    x: +x,
    y: +y,
    url,
    rootSVGRef,
    tooltip: {
      onTooltip,
      onHideTooltip,
      onShowTooltip
    },
    textWrapperRef: headerWrapperRef
  });

  // Node width & height => size of children + some spacing
  const labelX = +x + width / 2;
  const labelY = +y + baseHeight / 2;
  const axiosY = hideLabel ? y : +y + baseHeight;

  let styleContainer: CSSProperties = {
    fill: 'none',
    stroke: colors.svgNodeBorder
  };

  if (className?.includes('xm-node-active'))
    styleContainer.stroke = colors.svgActive;

  return (
    <Node {...svgProps}
      width={width + 2 * baseHeight}
      height={height + 2 * baseHeight}
      className={className}
      rootSVGRef={rootSVGRef}
    >
      {!hideLabel && <>
        {url && <Rect width={width} height={height} x={x} y={+y + .5} ref={headerWrapperRef} rootSVGRef={rootSVGRef} style={{ fill: 'none' }} />}
        <Label className='xm-node-header xm-device-group-label'
          {...conditionalProps}
          {...handlers}
          label={label}
          rootSVGRef={rootSVGRef}
          x={labelX}
          y={labelY}
          style={headerStyle}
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
};

const NODE_TYPE = {
  port: 'port',
  device: 'device',
  group: 'group',
} as const;

const nodeComponent = {
  [NODE_TYPE.device]: Device,
  [NODE_TYPE.group]: Group
} as const;

export type NodeType = typeof NODE_TYPE[keyof typeof NODE_TYPE];