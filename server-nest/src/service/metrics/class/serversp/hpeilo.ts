import { IDefaultSubsystem, ITechnologyHwType } from '../../Classes';
import { serverspRedfishSubsystems } from './common/shared';

export const hpeilo: ITechnologyHwType<IDefaultSubsystem> = {
  label: 'HPE iLO',
  status: {
    explicit: "device",
    calculated: ["chassis", "system", "manager"],
  },
  order: 4,
  subsystems: serverspRedfishSubsystems,
};
