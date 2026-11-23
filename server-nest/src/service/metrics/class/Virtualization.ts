import { ITechnology } from '../Classes';
import { IVirtualizationSubsystem } from './virtualization/common/types';
import { xenserver } from './virtualization/xenserver';
import { proxmox } from './virtualization/proxmox';
import { nutanix } from './virtualization/nutanix';
import { linux } from './virtualization/linux';
import { gpu } from './virtualization/gpu';
import { power } from './virtualization/power';
import { vmware } from './virtualization/vmware';
import { ovirt } from './virtualization/ovirt';
import { windows } from './virtualization/windows';
import { solaris } from './virtualization/solaris';
import { oraclevm } from './virtualization/oraclevm';
import { cloudstack } from './virtualization/cloudstack';
import { mainframe } from './virtualization/mainframe';
import { fusioncompute } from './virtualization/fusioncompute';
import { morpheus } from './virtualization/morpheus';
import { as400 } from './virtualization/as400';

export * from './virtualization/common/types';

export class Virtualization {

  static label: string = "Server";

  static order: number = 0;

  /**
   * Lists subsystems that have CPU/memory Trends data, derived from prediction.trendLevel.
   * @param hwType optional hw type to restrict the result to
   */
  static getTrendSubsystems(hwType?: string): { level: 'cluster' | 'node' | 'vm'; subsystem: string; hwTypes: string[]; }[] {
    const result: Map<string, { level: 'cluster' | 'node' | 'vm'; subsystem: string; hwTypes: string[]; }> = new Map();
    for (const [hwTypeKey, techDef] of Object.entries(this.technology)) {
      if (hwType && hwTypeKey !== hwType) {
        continue;
      }
      for (const [subsystem, definition] of Object.entries(techDef.subsystems ?? {})) {
        const level = definition.prediction?.trendLevel;
        if (!level) {
          continue;
        }
        const key = `${level}::${subsystem}`;
        if (!result.has(key)) {
          result.set(key, { level, subsystem, hwTypes: [] });
        }
        result.get(key)!.hwTypes.push(hwTypeKey);
      }
    }
    return Array.from(result.values());
  }

  static technology: ITechnology<IVirtualizationSubsystem> = {
    xenserver,
    proxmox,
    nutanix,
    linux,
    gpu,
    power,
    vmware,
    ovirt,
    windows,
    solaris,
    oraclevm,
    cloudstack,
    mainframe,
    fusioncompute,
    morpheus,
    as400,
  };
}

