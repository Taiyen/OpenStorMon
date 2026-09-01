import { AbstractFolder } from '../../AbstractMenu';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { MenuFolder, MenuLink, MenuItem } from '@xormon/common/menuResponse.dto';
import { VeeamBackupRepository } from '../repositories/VeeamBackupRepository';
import { VeeamDeviceFolder } from './device/VeeamDeviceFolder';

const HWTYPE = HwTypeKey.VEEAM;

export class VeeamRootFolder extends AbstractFolder {
  hwType: string = HwTypeKey.VEEAM;
  protected backupRepository: VeeamBackupRepository;

  constructor(itemId?: string) {
    super(itemId);
    this.backupRepository = new VeeamBackupRepository(this.objectItemsRepository);
  }

  async getChildren(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [
      //new MenuLink('Overview', `${HWTYPE}/overview`, 'overview'),
      new MenuLink('Health Status', `${HWTYPE}/health-status`, 'healthstatus'),
    ];

    // Get all devices without filter by parentId
    const devices = await this.backupRepository.findBySubsystem('manager', '');

    //console.log(`[VeeamRootFolder.getChildren] Found ${devices.length} devices. JSON: ${JSON.stringify(devices, null, 2)}`);

    for (const device of devices) {
      // // Skip devices that are not root devices
      // if (device.parents.length > 0) {
      //   continue;
      // }

      menuItems.push(
        new MenuFolder(
          device.label,
          `${HWTYPE}/device?ids=${device.item_id}`,
          HWTYPE,
          'manager',
          device.item_id,
          VeeamDeviceFolder
        )
      );
    }

    this.children = menuItems;
    return menuItems;
  }

  async getChildrenAcl(): Promise<MenuItem[]> {
    return this.getChildren();
  }
}