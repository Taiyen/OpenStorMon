import { DefaultValue, Required, Unrequired } from "@resolve/hostcfg.metadata";
import { OldDeviceProps, ProtoPortBaseDevice } from "./deviceProps";
import { PROTO } from "./hostcfgData.types";

export class CMCProps extends ProtoPortBaseDevice {
  @Required
  host: string = undefined;
  @Required
  clientID: string = undefined;
  @Required
  secret: string = undefined;
  @Unrequired
  proxyUrl: string = undefined;
  @Unrequired
  @DefaultValue(PROTO.HTTPS)
  protocol: PROTO = PROTO.HTTPS;
  @Unrequired
  @DefaultValue("CMC")
  type: string = "CMC";
  @Unrequired
  @DefaultValue("CMC")
  licType?: string = "CMC";
  @Unrequired
  @DefaultValue(443)
  port: number = 443;
}

export class CMCPropsOld extends OldDeviceProps {
  proxy_url: string
  proto: PROTO
  password: string
  username: string
  host: string
}
