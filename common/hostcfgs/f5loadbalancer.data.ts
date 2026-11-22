import { DefaultValue } from "@resolve/hostcfg.metadata";
import { AuthBaseDescription, AuthBaseProps, IHostcfgDataDescription } from "./deviceProps";

/**
 * F5 BIG-IP Load Balancer (LAN class, iControl REST).
 * host/protocol/port/username/password are inherited from AuthBaseProps -
 * that's exactly what POST /mgmt/shared/authn/login needs.
 */
export class F5loadbalancerProps extends AuthBaseProps {
  @DefaultValue(443)
  port: number = 443;
}

export const F5loadbalancerDataDescription: IHostcfgDataDescription = {
  ...AuthBaseDescription,
  port: {
    required: true,
    type: "number",
    default: 443,
  },
};
