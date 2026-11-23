import { TOPOLOGY_CONTENT_CLASS } from '../RootSvg';
import { LabelProps } from '@parts/topology/EdgesWrapper';
import { debounce } from 'lodash-es';
import { useContext, useEffect, useRef, useState } from "react";
import { Location } from '../../constants';
import { Position } from "../../store/types";
import { DefaultProps } from "../context";
type DimensionsKeys = ['width', 'height', 'fontSize', 'edgeGap', 'gapBetweenSides', 'widthOfStartLine'];
export type Dimensions = Record<DimensionsKeys[number], number>;
export interface Wwn {
  isWwn: boolean;
  utilization: number;
  edge: Record<Location | 'targetHandle' | 'sourceHandle', string>;
  edgePath: Record<'sourceRow' | 'targetRow', number>;
  label: {
    wwn: string[];
    utilization: number;
  },
}

type PropsBase<T> = T & React.SVGProps<SVGPathElement> & {
  id: string;
  startPosition: Position;
  dimensions: Dimensions;
  pathProps: EdgePath;
  rootSVGRef: React.RefObject<SVGSVGElement | null>;
};

export type Props = PropsBase<{
  hoverAble: true;
  isEdgeLabelDragged: React.RefObject<boolean>;
  setLabelProps: (callback: (props: LabelProps) => LabelProps) => void;
}> | PropsBase<{ hoverAble: false; }>;


export interface EdgePath {
  edgePath: Wwn['edgePath'];
  mapSize: number;
  center: number;
  shiftX: number;
  cross: number[];
  overlap?: 'left' | 'right';
}

const Basic = ({
  startPosition: { x, y },
  pathProps,
  dimensions,
  rootSVGRef,
  ...rest
}: Props) => {
  const edgePath = setPath(x, y, pathProps, dimensions);
  const className = rest.className ? `xm-edge-path ${rest.className}` : 'xm-edge-path';
  const svgProps: React.SVGProps<SVGPathElement> = {
    className: className,
    d: edgePath,
  };

  let style: React.CSSProperties = {
    fill: 'none'
  };

  if (rest.style)
    style = { ...style, ...rest.style };

  if (rest.hoverAble) {
    const { hoverAble: _, ...restProps } = rest;
    return <PathHoverAble {...restProps} {...svgProps} style={style} rootSVGRef={rootSVGRef} />;
  }

  const { hoverAble: _, ...restProps } = rest;

  return <PathBasic {...restProps} {...svgProps} style={style} />;
};

/** Screen pixels to drawing units. */
export function getPositionOnSVG(svg: SVGSVGElement, x: number, y: number): Position {
  const point = svg.createSVGPoint();
  point.x = x;
  point.y = y;
  const content = svg.querySelector<SVGGElement>(`.${TOPOLOGY_CONTENT_CLASS}`);
  const position = point.matrixTransform((content ?? svg).getScreenCTM()?.inverse());

  return { x: position.x, y: position.y - 20 };
}

const PathBasic = (props: React.SVGProps<SVGPathElement>) => <path {...props} />;

interface PathHoverAbleProps extends React.SVGProps<SVGPathElement> {
  rootSVGRef: React.RefObject<SVGSVGElement | null>;
  setLabelProps: (callback: (props: LabelProps) => LabelProps) => void;
  isEdgeLabelDragged: React.RefObject<boolean>;
}

const PathHoverAble = ({
  onMouseEnter,
  onMouseLeave,
  onMouseMove: _onMouseMove,
  rootSVGRef,
  setLabelProps,
  isEdgeLabelDragged,
  ...rest
}: PathHoverAbleProps) => {
  const { isDragging } = useContext(DefaultProps);
  // Only ever read in guards, never rendered — a ref keeps a move from re-rendering the edge.
  const mousePosition = useRef<Position>(undefined);
  const path = useRef<SVGPathElement>(undefined);
  const frameReqId = useRef<number>(undefined);
  const [init, setInit] = useState(false);
  const rootSVG: SVGSVGElement | undefined = rootSVGRef.current || undefined;
  if (rootSVGRef.current && !init)
    setInit(true);

  useEffect(() => {
    setLabelProps(prev => ({ ...prev, edgeRef: path }));
  }, []);

  const debounceMousePosition = useRef(
    debounce((e: React.MouseEvent<SVGPathElement, MouseEvent>, svg: SVGSVGElement, position: Position) => {
      onMouseEnter?.(e);
      const newPosition = getPositionOnSVG(svg, position.x, position.y);
      setLabelProps(prev => ({ ...prev, mousePosition: newPosition }));
      mousePosition.current = newPosition;
    }, 300)
  ).current;

  const debounceResetMousePosition = useRef(
    debounce(() => {
      setLabelProps(prev => ({ ...prev, mousePosition: undefined }));
      mousePosition.current = undefined;
      if (frameReqId.current) {
        cancelAnimationFrame(frameReqId.current);
        frameReqId.current = undefined;
      }
    }, 300)
  ).current;

  useEffect(() => {
    return () => {
      debounceMousePosition.cancel();
      if (frameReqId.current)
        cancelAnimationFrame(frameReqId.current);
    };
  }, [init]);

  const ignore = () => isEdgeLabelDragged.current || isDragging.current;
  const handleMouseEnter: React.MouseEventHandler<SVGPathElement> = (e) => {
    if (ignore()) // dragging something else, no point opening a label
      return;

    debounceResetMousePosition.cancel();
    debounceMousePosition(e, rootSVG, {
      x: e.clientX,
      y: e.clientY,
    });
  };

  const handleMouseMove: React.MouseEventHandler<SVGPathElement> = (e: React.MouseEvent<SVGPathElement, MouseEvent>) => {
    if (ignore() || !rootSVG || !mousePosition.current)
      return;

    if (frameReqId.current)
      cancelAnimationFrame(frameReqId.current);

    frameReqId.current = requestAnimationFrame(() => {
      const newPosition = getPositionOnSVG(rootSVG, e.clientX, e.clientY);
      setLabelProps(prev => ({ ...prev, mousePosition: newPosition }));
      mousePosition.current = newPosition;
    });
  };

  const handleMouseLeave: React.MouseEventHandler<SVGPathElement> = (e) => {
    if (isEdgeLabelDragged.current)
      return;

    debounceMousePosition.cancel();
    if (frameReqId.current) {
      cancelAnimationFrame(frameReqId.current);
      frameReqId.current = undefined;
    }

    onMouseLeave?.(e);
    if (!mousePosition.current)
      return;

    setLabelProps(prev => ({ ...prev, mousePosition: undefined }));
    mousePosition.current = undefined;
  };

  return <path
    {...rest}
    onMouseEnter={handleMouseEnter}
    onMouseLeave={handleMouseLeave}
    onMouseMove={handleMouseMove}
    ref={path}
  />;
};

export function setPath(
  startX: number,
  startY: number,
  path: EdgePath,
  { height, widthOfStartLine }: Dimensions
) {
  let edgePath = `M ${startX + 1},${startY}`; // + 1 => Exclude right side port border.
  let [x, y] = [startX, startY];
  let pathEdgePath = '';
  const nodeDiff = path.edgePath.targetRow - path.edgePath.sourceRow;
  const pathCenter = path.center - path.shiftX;
  x += pathCenter;
  const centerXY = `L ${x},${y}`;
  y += height * nodeDiff;
  const endXY = `L ${x},${y}`;
  pathEdgePath += `${centerXY}${endXY}L ${x + (path.mapSize - path.center) + path.shiftX},${y}`;
  let newPath = "";

  // shift Y axis to prevent overlaps (bent)
  if (path.overlap) {
    const halfOfChildNodeHeight = height / 2;
    const points = toSvgCmds(pathEdgePath);

    // first bent
    let x = +points[0].split(" ")[1].split(",")[0];
    let y = +points[1].split(" ")[1].split(",")[1];
    y += halfOfChildNodeHeight;
    const firstBent = `L ${x},${y}`;

    if (path.overlap === 'left')
      points.splice(2, 0, firstBent);

    // second bent
    const xy = points[points.length - 1].split(" ")[1];
    [x, y] = [+xy.split(",")[0], +xy.split(",")[1]];

    const secondBent = [
      `L ${x - widthOfStartLine + halfOfChildNodeHeight},${y + halfOfChildNodeHeight}`,
      `L ${x - widthOfStartLine + halfOfChildNodeHeight},${y}`,
    ];

    points.splice(points.length - 1, 0, ...secondBent);
    points.forEach(value => { newPath += value; });
  }

  // make bridges on cross points
  if (path.cross.length) {
    const points = toSvgCmds(newPath || pathEdgePath);
    let newPoints = points;
    path.cross.forEach(shift => {
      const newP = [];
      const crossX = x + path.shiftX - shift;
      for (let indx = 0; indx < newPoints.length; indx++) {
        const [x, y] = newPoints[indx].split(" ")[1].split(",");
        if (+x < crossX) {
          newP.push(newPoints[indx]);
          continue;
        }

        const oneP = 2;

        /// make cross-bridge
        const x1 = crossX - 2 * oneP;
        const yC = +y - 3 * oneP;
        const x2 = crossX + 2 * oneP;
        const curve = [
          `L ${crossX - 2 * oneP},${y}`,
          `C ${x1},${yC} ${x2},${yC} ${x2},${y}`,
        ];

        newPoints = [...newP, ...curve, ...newPoints.slice(indx)];
        break;
      }
    });

    newPath = "";
    newPoints.forEach((val) => (newPath += `${val} `));
  }

  edgePath += newPath.length ? newPath : pathEdgePath;

  return edgePath;
}

export function toSvgCmds(svg: string) {
  const cmds: string[] = [];
  let cmd = '';
  const regx = RegExp('M|L|Q', 'g');
  for (const c of svg) {
    if (regx.exec(c)) {
      if (cmd.length && cmd.split("")[0] !== "Q")
        cmds.push(cmd);

      cmd = `${c} `;
      continue;
    }

    if (c === ",") {
      cmd += " ";
      continue;
    }

    if (cmd.endsWith(' ') && c === " ")
      continue;

    cmd += c;
  }

  cmds.push(cmd);

  return cmds.map(val => {
    const cmd = val.split(" ");
    return `${cmd[0]} ${cmd[1]},${cmd[2]}`;
  });
}

export default Basic;