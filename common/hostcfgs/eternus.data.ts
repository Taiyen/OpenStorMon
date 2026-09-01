import { Required, Unrequired } from "@resolve/hostcfg.metadata";
import { ExtensiveSshDeviceProps, IHostcfgDataDescription, OldSshDeviceProps, SshDeviceDescription } from "./deviceProps";

export class EternusProps extends ExtensiveSshDeviceProps {
  @Required
  node1Host: string = undefined;
  @Unrequired
  node2Host: string = undefined;
}

export class EternusPropsOld extends OldSshDeviceProps {
  host1: string;
  host2: string;
}

export const EternusDataDescription: IHostcfgDataDescription = {
  ...SshDeviceDescription,
  node1Host: {
    required: true,
    type: "string",
  },
  node2Host: {
    required: false,
    type: "string",
  }
}