import { HwTypeKey } from '@const/hwTypeKey.constants';
import { PowerProps } from '@hostcfgs/power.data';
import React from 'react';
import { HostCfgItem } from '../../../ConfigurationTypes';
import { AbstractPlatform } from '../../AbstractPlatform';


export const PowerType = {
  HMC: 'HMC',
  CMC: 'CMC'
} as const;

type PowerTypes = keyof typeof PowerType;

export abstract class Power extends AbstractPlatform<PowerProps> {

  protected installUrl = "https://xormon.com/install-server-virtualization.php#IBMPowerSystems";

  protected type: PowerTypes;

  constructor(props, type: PowerTypes) {
    super(props, HwTypeKey.POWER, PowerProps);
    this.type = type;
  }

  protected canAddDevice(): boolean {
    return super.canAddDevice() && !this.getSubTypeLimit(this.type);
  }

  protected getFormItems(initialCfg: HostCfgItem<PowerProps>): React.ReactNode {
    return;
  }

  protected getCfgToSave(): HostCfgItem<PowerProps> {
    const cfg = super.getCfgToSave();
    cfg.data.licType = cfg.data.type;
    return cfg;
  }

  protected getNewData(): PowerProps {
    const data = super.getNewData();
    data.type = this.type;
    return data;
  }

  protected getNewDialogState() {
    const dlg = super.getNewDialogState();
    dlg.type = this.type;
    return dlg;
  }

  protected getFilteredData(): HostCfgItem<PowerProps>[] {
    if (this.type === PowerType.HMC)
      return super.getFilteredData().filter(cfg => cfg.data.type !== PowerType.CMC);
    return super.getFilteredData().filter(cfg => cfg.data.type === this.type);
  }
};
