import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { Ibmts4500FrameConfigurationBase } from '../base/Ibmts4500FrameConfigurationBase';
import { TapeLibraryMenuType } from '../../../../tapelibrary/constants/types';
import { Request } from 'express';

/**
 * IBM TS4500 Frame Slots Configuration Page
 * Shows all slots belonging to a specific frame
 */
export class Ibmts4500FrameSlotsConfigurationPage extends Ibmts4500FrameConfigurationBase {
  public readonly hwType = HwTypeKey.IBMTS4500;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.CONFIGURATION, group_id);
    this.hwType = HwTypeKey.IBMTS4500;
  }

  /**
 * Get the hardware type for TS4500
 * @returns HwTypeKey.IBMTS4500
 */
  protected getHwType(): HwTypeKey {
    return HwTypeKey.IBMTS4500;
  }

  protected getDataKey(): string {
    return 'slots';
  }

  protected getFrameIdProperty(): string {
    return 'frameId';
  }

  protected getComponentType(): string {
    return 'slots';
  }

  protected getComponentName(): string {
    return 'Slots';
  }
}