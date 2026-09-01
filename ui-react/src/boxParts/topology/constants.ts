import { TMode } from "@const/topology.constants";
import { ThemeUtil } from "src/util/ThemeUtil";

export type TModeWithoutCustom = Exclude<TMode, 'custom'>;
export type EdgProps = Record<'color' | 'className', string>;
type EdgeStateType = "disabled" | "ok" | "warn" | "error" | "noWwn";

export const edgeProps: Record<EdgeStateType, EdgProps> = {
  noWwn: {
    color: ThemeUtil.isDarkMode() ? '#939393' : "#3c6c84",
    className: "no-wwn-edge",
  },
  disabled: {
    color: ThemeUtil.isDarkMode() ? '#303030' : "#cfcfcf",
    className: "disabled-edge",
  },
  ok: {
    color: "#398912",
    className: "ok-edge",
  },
  warn: {
    color: "#faad14",
    className: "warn-edge",
  },
  error: {
    color: "#d9363e",
    className: "error-edge",
  }
};

export const location = {
  SOURCE: "source",
  TARGET: "target",
} as const;

export type Location = typeof location[keyof typeof location];