import { IClassCMDBConfiguration, IDefaultSubsystem, ITechnology } from '../Classes';
import { MetricGranularity } from "@const/metricGranularity.constants";
import { serverspRedfishSubsystems } from './serversp/common/shared';
import { didrac } from './serversp/didrac';
import { hpeilo } from './serversp/hpeilo';
import { lxclarity } from './serversp/lxclarity';
import { supermicro } from './serversp/supermicro';
import { dellome } from './serversp/dellome';
import { hpeoneview } from './serversp/hpeoneview';
import { cucsmanager } from './serversp/cucsmanager';

export class Serversp {

  static label: string = "Server SP";

  static order: number = 1;

  static defaultGranularity = MetricGranularity.FIVE_MINUTES;

  static cmdbConfiguration: IClassCMDBConfiguration = {
    excludedSubsystems: ["fan", "temperature"],
    parentSubsystem: ["device"]
  };

  static excludedSubsystemsForSearch: string[] = [
    "manager",
    "temperature",
    "fan",
    "powersupply",
    "fibrechannel",
    "networkadapter",
    // "chassis",
    "storage",
    "memory",
    "processor",
    "system",
    // "device",
    "mgmt",
    "pcidevice",
    "group",
  ];

  static redfishSubsystems: Record<string, IDefaultSubsystem> = serverspRedfishSubsystems;

  static technology: ITechnology<IDefaultSubsystem> = {
    didrac,
    hpeilo,
    lxclarity,
    supermicro,
    dellome,
    hpeoneview,
    cucsmanager,
  };
}

