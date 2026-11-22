import { HwTypeKey } from "./hwTypeKey.constants";

export const MirrorHwTypeMap: Partial<Record<HwTypeKey, HwTypeKey>> = {
    [HwTypeKey.SWIZ]: HwTypeKey.SWIZ,
    [HwTypeKey.DS8K]: HwTypeKey.DS8K,
    [HwTypeKey._3PAR]: HwTypeKey._3PAR,
    [HwTypeKey.OCEANSTOR]: HwTypeKey.OCEANSTOR,
    [HwTypeKey.VSPG]: HwTypeKey.VSPG,
    [HwTypeKey.PURE]: HwTypeKey.PURE,
    [HwTypeKey.VMAX]: HwTypeKey.VMAX
};