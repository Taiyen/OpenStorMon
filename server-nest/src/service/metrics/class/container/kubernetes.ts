import { IDefaultSubsystem, ITechnologyHwType } from '../../Classes';
import { kubernetesBase } from './common/shared';

export const kubernetes: ITechnologyHwType<IDefaultSubsystem> = {
  ...kubernetesBase,
};
