import { ArrayItemType, DefaultValue, EnumType, Required, Unrequired } from "@resolve/hostcfg.metadata";
import { AbstractContainerProps, BaseDeviceDescription, IHostcfgDataDescription } from "./deviceProps";
import { PROTO } from "./hostcfgData.types";

export class TanzuProps extends AbstractContainerProps {
  @Required
  host: string = undefined;
  @Required
  @DefaultValue(PROTO.HTTPS)
  @EnumType(PROTO)
  protocol = PROTO.HTTPS;
  @Required
  token: string = undefined;
  @Unrequired
  @ArrayItemType(String)
  namespacesAvailable: string[] = [];
  @Required
  @ArrayItemType(String)
  namespacesSelected: string[] = [];
  @Unrequired
  skipContainer: boolean = undefined;
}

export const TanzuDataDescription: IHostcfgDataDescription = {
  protocol: {
    required: true,
    type: "string",
    possibleValues: Object.keys(key => PROTO[key])
  },
  token: {
    required: true,
    type: "string",
  },
  container: {
    required: true,
    type: "string",
  },
  namespaces: {
    required: true,
    type: "string[]",
    description: "Array of namespaces"
  },
  available_namespaces: {
    required: false,
    type: "string[]",
    description: "Array of all namespaces, you can load these from the GUI device configuration"
  },
  ...BaseDeviceDescription
};