import { VeeamFolder } from './VeeamFolder';

export class VeeamSubsystemFolder extends VeeamFolder {
  subsystem: string;
  itemId: string;

  constructor(itemId?: string) {
    super(itemId);
    if (itemId) this.itemId = itemId;
  }
}