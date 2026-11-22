import { IDefaultSubsystem, ITechnologyHwType } from '../../Classes';
import { serverspRedfishSubsystems } from './common/shared';

export const supermicro: ITechnologyHwType<IDefaultSubsystem> = {
  label: 'Supermicro BMC',
  status: {
    explicit: "device",
    calculated: ["chassis", "system", "manager"],
  },
  order: 7,
  subsystems: (() => {
    const ret = JSON.parse(JSON.stringify(serverspRedfishSubsystems));
    const toExclude = [
      "CPU Physical",
      "IO Bus",
      "Memory Bus",
    ];
    ret.device.overview.graphs = ret.device.overview.graphs.filter((x) => !toExclude.includes(x.label));
    ret.chassis.overview.simpleGraphs = ret.chassis.overview.simpleGraphs.filter((x) => !toExclude.includes(x.label));
    ret.chassis.overview.graphs = ret.chassis.overview.graphs.filter((x) => !toExclude.includes(x.label));
    return ret;
  })(),
};
