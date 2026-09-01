import { DefaultValue, EnumType, Required } from "@resolve/hostcfg.metadata";
import { ExtensiveSshDeviceDescription, ExtensiveSshDeviceProps, IHostcfgDataDescription, OldSshDeviceProps } from "./deviceProps";

export enum SampleRate {
  FIVE = 5,
  TEN = 10
}

export class SwizflashProps extends ExtensiveSshDeviceProps {
  @Required
  host: string = undefined;
  @Required
  @DefaultValue(SampleRate.FIVE)
  @EnumType(SampleRate)
  sampleRate: SampleRate = SampleRate.FIVE;

  // @Unrequired
  // @DefaultValue("USD")
  // currency: string = "USD";
  // @Unrequired
  // tier0: number = undefined;
  // @Unrequired
  // tier1: number = undefined;
  // @Unrequired
  // tierSCM: number = undefined;
  // @Unrequired
  // enterpriseDisk: number = undefined;
  // @Unrequired
  // nearlineDisk: number = undefined;
}

export class SwizflashPropsOld extends OldSshDeviceProps {
  "sample-rate": string;
  "tierprice_tier0": string;
  "tierprice_tier0-nl": string;
  "tierprice_tier0-scm": string;
  "tierprice_tier1": string;
  "tierprice_tier2": string;
  "tierprice_currency": string;
}

export const SwizflashDataDescription: IHostcfgDataDescription = {
  host: {
    required: true,
    type: "string",
  },
  sampleRate: {
    required: false,
    type: "number",
    default: 5,
    possibleValues: [5, 10]
  },
  currency: {
    required: false,
    type: "string",
    default: "USD"
  },
  tier0: {
    required: false,
    type: "string",
  },
  tier1: {
    required: false,
    type: "string",
  },
  tierSCM: {
    required: false,
    type: "string",
  },
  enterpriseDisk: {
    required: false,
    type: "string",
  },
  nearlineDisk: {
    required: false,
    type: "string",
  },
  ...ExtensiveSshDeviceDescription
}
