import { ThemeUtil } from "src/util/ThemeUtil";
import { Status } from "../../common/healthStatus.dto";

export type EdgProps = Record<'color' | 'className', string>;
type EdgeStateType = Status | "disabled" | "default";

const defaultEdgeColor: EdgProps = {
  get color() {
    return ThemeUtil.isDarkMode() ? '#939393' : "#3c6c84";
  },
  className: "no-wwn-edge",
};

const disabledEdgeColor: EdgProps = {
  get color() {
    return ThemeUtil.isDarkMode() ? '#303030' : "#cfcfcf";
  },
  className: "disabled-edge",
};

export const edgeProps: Record<EdgeStateType, EdgProps> = {
  default: defaultEdgeColor,
  disabled: disabledEdgeColor,
  ok: {
    color: "#398912",
    className: "ok-edge",
  },
  warning: {
    color: "#faad14",
    className: "warn-edge",
  },
  error: {
    color: "#d9363e",
    className: "error-edge",
  },
  test: disabledEdgeColor,
  ignored: disabledEdgeColor,
  unknown: disabledEdgeColor,
  unsupported: disabledEdgeColor,
  undefined: defaultEdgeColor
};

export const location = {
  SOURCE: "source",
  TARGET: "target",
} as const;

export type Location = typeof location[keyof typeof location];