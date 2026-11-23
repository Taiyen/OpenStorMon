import { IDefaultSubsystem, ITechnologyHwType } from '../../Classes';
import { serverspRedfishSubsystems } from './common/shared';

export const didrac: ITechnologyHwType<IDefaultSubsystem> = {
  label: 'Dell iDRAC',
  status: {
    explicit: "device",
    calculated: ["chassis", "system", "manager"],
  },
  order: 2,
  subsystems: serverspRedfishSubsystems,
};
