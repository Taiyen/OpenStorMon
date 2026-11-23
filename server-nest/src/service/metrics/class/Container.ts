import { IDefaultSubsystem, ITechnology } from '../Classes';
import { docker } from './container/docker';
import { kubernetes } from './container/kubernetes';
import { openshift } from './container/openshift';
import { tanzu } from './container/tanzu';

export class Container {

  static label: string = "Container";

  static order: number = 6;

  static technology: ITechnology<IDefaultSubsystem> = {
    docker,
    kubernetes,
    openshift,
    tanzu,
  };
}

