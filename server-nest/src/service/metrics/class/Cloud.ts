import { IDefaultSubsystem, ITechnology } from "../Classes";
import { azure } from './cloud/azure';
import { aws } from './cloud/aws';
import { gcloud } from './cloud/gcloud';
import { ibmcloud } from './cloud/ibmcloud';
import { skytap } from './cloud/skytap';

export class Cloud {

  static label: string = "Cloud";

  static order: number = 7;

  static technology: ITechnology<IDefaultSubsystem> = {
    azure,
    aws,
    gcloud,
    ibmcloud,
    skytap,
  };
}

