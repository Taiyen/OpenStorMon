import { IConfiguration, IDefaultSubsystem, ITechnology } from '../Classes';
import { MetricGranularity } from "@const/metricGranularity.constants";
import { commvaultTechnology } from '@xormon/service/menu/menu/commvault/config';
import { veeambrTechnology } from '@xormon/service/menu/menu/veeambr';
import { backupConfigurations } from './backup/common/configurations';
import { ibmtsm } from './backup/ibmtsm';
import { netbackup } from './backup/netbackup';
import { veeam } from './backup/veeam';

export class Backup {

  static configurations: IConfiguration = backupConfigurations;

  static order: number = 8;

  static defaultGranularity = MetricGranularity.FIVE_MINUTES;

  static technology: ITechnology<IDefaultSubsystem> = {
    ibmtsm,
    netbackup,
    veeam,
    commvault: commvaultTechnology,
    veeambr: veeambrTechnology,
  };
}

