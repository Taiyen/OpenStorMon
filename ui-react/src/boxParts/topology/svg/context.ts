import { createContext } from "react";
import { calculateDeviceSize, calculateNodeSize } from "./Helper";
import { Dimensions } from "./component/Edge";
import { SVGColors } from "./useCssColors";

export type ProtoType = Dimensions & {
  calculateNodeSize: ReturnType<typeof calculateNodeSize>,
  calculateDeviceSize: ReturnType<typeof calculateDeviceSize>,
  onNodeClick: (e: React.MouseEvent<SVGTextElement | SVGSVGElement, MouseEvent>, type: string, id: string) => void;
  isDragging: React.RefObject<boolean>;
  colors: SVGColors;
};

export type BaseProtoType = Omit<ProtoType, 'isDragging' | 'colors'>;

export const DefaultProps = createContext<ProtoType>(undefined);
