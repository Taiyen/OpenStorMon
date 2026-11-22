import { IDefaultSubsystem, ITechnologyHwType } from '../../Classes';
import { serverspRedfishSubsystems } from './common/shared';

export const lxclarity: ITechnologyHwType<IDefaultSubsystem> = {
  label: 'Lenovo XClarity',
  status: {
    explicit: "device",
    calculated: ["chassis", "system", "manager"],
  },
  order: 6,
  subsystems: serverspRedfishSubsystems,
};
