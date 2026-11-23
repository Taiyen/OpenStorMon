import { DefaultValue, EnumType, Required, Unrequired } from "@resolve/hostcfg.metadata";
import { IHostcfgDataDescription, OldRestDeviceProps, RestDeviceDescription, RestDeviceProps } from "./deviceProps";
import { PROTO } from "./hostcfgData.types";

export enum ExportTool {
  REST = 'rest', MANAGER = 'manager' //,CCI = 'cci',
}

export enum AccessMethod {
  DIRECT = 'direct', OPS_CENTER = 'opsCenter'
}

export class VspgProps extends RestDeviceProps {
  @Required
  node1Host: string = undefined;
  @Unrequired
  node2Host: string = undefined;
  @Required
  svpHost: string = undefined;
  @Required
  apiUsername: string = undefined;
  @Required
  apiPassword: string = undefined;

  @Required
  @DefaultValue(AccessMethod.DIRECT)
  @EnumType(AccessMethod)
  accessMethod: AccessMethod = AccessMethod.DIRECT;
  @Required
  opsCenterHost: string;
  @Required
  opsUsername: string;
  @Required
  opsPassword: string;
  @Required
  deviceID: string;
  @Unrequired
  cfgManagerHost: string;

  @Required
  @DefaultValue(ExportTool.REST)
  @EnumType(ExportTool)
  exportRadio: ExportTool = ExportTool.REST;
  @DefaultValue(PROTO.HTTPS)
  @EnumType(PROTO)
  restProto: PROTO = PROTO.HTTPS;
  @Unrequired
  hcmHost: string = undefined;
  @DefaultValue(23451)
  hcmPort: number = 23451;
  @DefaultValue(PROTO.HTTPS)
  @EnumType(PROTO)
  hcmProto: PROTO = PROTO.HTTPS;
  @Unrequired
  hcmDeviceId: string = undefined;
  @Unrequired
  cciHorcmFile: string = undefined;
  @Unrequired
  exportToolHome: string = undefined;
}

export class VspgPropsOld extends OldRestDeviceProps {
  "tierprice_fmd_ssd": string;
  "tierprice_ssd": string;
  "tierprice_sas_10k": string;
  "tierprice_sas_15k": string;
  "tierprice_sas_nl": string;
  "tierprice_currency": string;
  "snmp-host": string;
  "host-node": string;
}

export const VspgDataDescription: IHostcfgDataDescription = {
  node1Host: {
    required: true,
    type: "string",
  },
  node2Host: {
    required: false,
    type: "string",
  },
  svpHost: {
    required: true,
    type: "string",
  },
  apiUsername: {
    required: true,
    type: "string",
  },
  apiPassword: {
    required: true,
    type: "string",
  },
  exportRadio: {
    required: false,
    type: "string",
    description: "Specify which export tool to use",
    default: "rest",
    possibleValues: Object.keys(ExportTool).map(key => ExportTool[key])
  },
  restProto: {
    required: false,
    type: "string",
    possibleValues: Object.keys(PROTO).map(key => PROTO[key])
  },
  hcmHost: {
    required: false,
    type: "string",
    description: "Required when export tool (exportRadio) = manager"
  },
  hcmPort: {
    required: false,
    type: "number",
    default: 23451,
    description: "Required when export tool (exportRadio) = manager"
  },
  hcmProto: {
    required: false,
    type: "string",
    description: "Required when export tool (exportRadio) = manager",
    possibleValues: Object.keys(PROTO).map(key => PROTO[key])
  },
  hcmDeviceId: {
    required: false,
    type: "string",
    description: "Required when export tool (exportRadio) = manager"
  },
  currency: {
    required: false,
    type: "string",
    default: "USD"
  },
  tierFmd: {
    required: false,
    type: "string",
  },
  tierSsd: {
    required: false,
    type: "string",
  },
  tierSas10: {
    required: false,
    type: "string",
  },
  tierSas15: {
    required: false,
    type: "string",
  },
  tierSasNl: {
    required: false,
    type: "string",
  },
  ...RestDeviceDescription
};