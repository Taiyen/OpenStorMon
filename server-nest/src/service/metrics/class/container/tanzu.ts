import { IDefaultSubsystem, ITechnologyHwType } from '../../Classes';
import { kubernetesBase } from './common/shared';

export const tanzu: ITechnologyHwType<IDefaultSubsystem> = {
  ...kubernetesBase,
  label: "VMware Tanzu",
  order: 4,
};
