import { AbstractFolder } from '../../AbstractMenu';
import { HwTypeKey } from '@const/hwTypeKey.constants';
import { MenuFolder, MenuLink } from '@dto/menuResponse.dto';
import { MorpheusRepository } from '../repositories/MorpheusRepository';
import { MorpheusDeviceFolder } from './MorpheusDeviceFolder';
import { Request } from 'express';

const HWTYPE = HwTypeKey.MORPHEUS;

export class MorpheusRootFolder extends AbstractFolder {
  hwType: string = HWTYPE;
  private repository: MorpheusRepository;

  constructor(itemId?: string, request?: Request) {
    super(itemId, request);
    this.repository = new MorpheusRepository(this.objectItemsRepository);
  }

  async getChildren() {
    const menuItems: (MenuFolder | MenuLink)[] = [
      new MenuLink('Heatmap', `${HWTYPE}/heatmap`, 'heatmap'),
      new MenuLink('Configuration', `${HWTYPE}/configuration`, 'configuration'),
      new MenuLink('Health Status', `${HWTYPE}/health-status`, 'health-status'),
      new MenuLink('VM TOP', `${HWTYPE}/top`, 'top'),
      new MenuLink('Performance View', `${HWTYPE}/vm-performance`, 'vm-performance'),
    ];
    const devices = await this.repository.findBySubsystem('device');
    devices.sort((a, b) =>
      a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }),
    );
    for (const device of devices) {
      menuItems.push(
        new MenuFolder(device.label, `${HWTYPE}/device?ids=${device.item_id}`, HWTYPE, 'device', device.item_id, MorpheusDeviceFolder)
      );
    }
    this.children = menuItems;
    return menuItems;
  }

  async getChildrenAcl() {
    return this.getChildren();
  }
}
