import { VeeamTotalsBase } from '../../base/VeeamTotalsBase';
import { Request } from 'express';
import { VeeamJobRepository } from '../../repositories/VeeamJobRepository';

/**
 * Page for displaying totals for all repositories and jobs of a Veeam device
 */
export class VeeamDevicetotalsPage extends VeeamTotalsBase {
  protected subsystem: string = 'device';
  private jobRepository: VeeamJobRepository;

  constructor(itemId?: string, request?: Request, groupId?: string) {
    super(itemId, request, groupId);
    this.jobRepository = new VeeamJobRepository(this.objectItemsRepository);
  }

  /**
   * Gets the page title
   */
  protected async getPageTitle(): Promise<string> {
    const device = await this.backupRepository.findById(this.itemId);
    return `Veeam Device Totals - ${device?.label || this.itemId}`;
  }

  /**
   * Gets device items to display in graphs
   * For device totals, we need to find all child devices of the given manager
   */
  protected async getGraphItems(): Promise<{ deviceIds?: string[], repositories?: string[], jobs?: string[] }> {
    if (!this.itemId) return { deviceIds: [] };

    // Find all devices that are children of the given manager ID
    const childDevices = await this.backupRepository.findBySubsystem('device', this.itemId);

    // If no child devices found, use the current device ID (it might be a single device)
    const deviceIds = childDevices.length > 0
      ? childDevices.map(device => device.item_id)
      : [this.itemId];

    return {
      deviceIds
    };
  }
}
