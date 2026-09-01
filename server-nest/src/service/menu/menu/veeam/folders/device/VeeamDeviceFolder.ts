import { MenuFolder, MenuLink, MenuItem } from "@xormon/common/menuResponse.dto";
import { VeeamFolder } from '../../base/VeeamFolder';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { VeeamBackupRepository } from '../../repositories/VeeamBackupRepository';
import { VeeamBackupserverFolder } from '../server/VeeamBackupserverFolder';

const HWTYPE = HwTypeKey.VEEAM;

export class VeeamDeviceFolder extends VeeamFolder {
  protected backupRepository: VeeamBackupRepository;

  constructor(itemId?: string) {
    super(itemId);
    this.backupRepository = new VeeamBackupRepository(this.objectItemsRepository);
  }

  async getChildren(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [
      //new MenuLink('Overview', `${this.hwType}/device-overview?item_id=${this.itemId}`, 'overview', this.itemId),
      //new MenuLink('Configuration', `${this.hwType}/device-configuration?item_id=${this.itemId}`, 'configuration', this.itemId),
      new MenuLink('Totals', `${this.hwType}/device-totals?item_id=${this.itemId}`, 'device-totals', this.itemId),
      //new MenuLink('Health status', `${this.hwType}/device-healthstatutes?item_id=${this.itemId}`, 'healthstatus', this.itemId)
    ];

    // Get all backup servers for this device. Backup servers aka device (sub device) are children of device.
    const servers = await this.backupRepository.findBySubsystem('device', this.itemId);

    // Sort servers alphabetically by label
    servers.sort((a, b) => a.label.localeCompare(b.label));

    // Add each server to menu
    servers.forEach(server => {
      menuItems.push(
        new MenuFolder(
          server.label,
          `${HWTYPE}/backupserver?ids=${server.item_id}`,
          HWTYPE,
          'device',
          server.item_id,
          VeeamBackupserverFolder
        )
      );
    });

    this.children = menuItems;
    return menuItems;
  }

  async getChildrenAcl(): Promise<MenuItem[]> {
    return this.getChildren();
  }
}