import { IDefaultSubsystem, ITechnologyHwType } from '../../Classes';
import { serverspRedfishSubsystems } from './common/shared';

export const hpeoneview: ITechnologyHwType<IDefaultSubsystem> = {
  label: 'HPE OneView',
  status: {
    explicit: "mgmt",
    calculated: ["chassis", "system", "manager"],
  },
  order: 4,
  subsystems: (() => {
    const ret = JSON.parse(JSON.stringify(serverspRedfishSubsystems));
    const toExclude = [
      "IO Bus",
      "Memory Bus",
      "Average Power Output",
    ];
    ret.device.overview.graphs = ret.device.overview.graphs.filter((x) => !toExclude.includes(x.label));
    ret.chassis.overview.simpleGraphs = ret.chassis.overview.simpleGraphs.filter((x) => !toExclude.includes(x.label));
    ret.chassis.overview.graphs = ret.chassis.overview.graphs.filter((x) => !toExclude.includes(x.label));
    ret.device.overview.configurationTable.properties.splice(ret.device.overview.configurationTable.properties.indexOf("manufacturer"), 1);
    ret.device.configuration.host.label = "OneView URL";
    ret.chassis.configuration.host.label = "OneView URL";
    ret.chassis.configuration.ip_address = {
      label: "IP Address",
    };
    ret.chassis.overview.sections.configuration["Service Processor"].keys.push("ip_address");
    return ret;
  })(),
};
