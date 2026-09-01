import { BaseBackupInfrastructureObject } from "./BaseBackupInfrastructureObject ";

export class WanAcceleratorInfo extends BaseBackupInfrastructureObject {
  wanAcceleratorId: number;
  wanAcceleratorUidInVbr: string;
  version: string;
  capacityBytes: number;
  freeSpaceBytes: number;
  usedSpaceBytes: number;
  cachePath: string;
  streams: number;
  trafficPort: number;
  highBandwidthMode: boolean;

  constructor(data: Partial<WanAcceleratorInfo>) {
    super(data);
    Object.assign(this, data);
  }

  getId(): number {
    return this.wanAcceleratorId;
  }

  getUId(): string {
    return this.wanAcceleratorUidInVbr;
  }
}
