import { HwTypeKey } from "@dto/constants/hwTypeKey.constants";
import { VplexProps } from "@dto/hostcfgs/vplex.data";
import { DeviceRegisterDecorator } from "../../deviceRegister";
import { VPLEX } from "./VPLEX";


@DeviceRegisterDecorator
export class MetroNode extends VPLEX {

  static readonly HW_TYPES = [HwTypeKey.METRONODE];

  protected readonly dataClass = VplexProps;

  getNewHwType(): HwTypeKey {
    return MetroNode.HW_TYPES[0];
  }
}
