import { Box, Tab } from '@xormon/common/pageResponse.dto';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { MorpheusPage } from '../../base/MorpheusPage';
import { Top } from '../../../Top';
import { CustomTop } from '../../../CustomTop';

const HWTYPE = HwTypeKey.MORPHEUS;

export class MorpheusCloudTopPage extends MorpheusPage {
  protected async renderContent(): Promise<Tab<Box>[]> {
    const vmItems = await this.objectItemsRepository.find({
      where: {
        hw_type: HWTYPE,
        subsystem: 'vm',
        parents: {
          parent: this.itemId,
        },
      },
    });

    const top = new Top();
    top.setItemIds(vmItems.map(item => item.item_id));
    top.setSubsystem(HWTYPE, 'vm');
    top.setParentSubsystem(['host', 'cluster']);
    top.setAcl(this.request);

    const tabs = await top.genTabs();

    const customTop = CustomTop.generateRequestBox(
      HWTYPE,
      'vm',
      undefined,
      ['host', 'cluster'],
      undefined,
      true,
      true,
    );

    tabs.push({
      title: 'Custom',
      content: [customTop],
    });

    return tabs;
  }

  protected async getPageTitle(): Promise<string> {
    return 'VM TOP';
  }
}
