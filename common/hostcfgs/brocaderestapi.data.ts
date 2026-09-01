import { DefaultValue, Required, Unrequired } from "@resolve/hostcfg.metadata";
import { FabricProps, RestDeviceProps, VfIdProps } from "./deviceProps";
import { PROTO } from "./hostcfgData.types";

export class BrocadeRestProps extends RestDeviceProps implements VfIdProps, FabricProps {
  @Unrequired
  @DefaultValue(PROTO.HTTPS)
  proto = PROTO.HTTPS;
  @Required
  apiPort = 443;
  @Unrequired
  vfId: number;
  @Unrequired
  fabric_id: string;
  @Unrequired
  switchIP: string;
  @Unrequired
  fabric_label: string;
}
