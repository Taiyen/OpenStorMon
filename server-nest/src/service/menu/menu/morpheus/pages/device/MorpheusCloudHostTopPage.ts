import { Box, Tab } from '@xormon/common/pageResponse.dto';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { MorpheusPage } from '../../base/MorpheusPage';
import { Top } from '../../../Top';
import { CustomTop } from '../../../CustomTop';

const HWTYPE = HwTypeKey.MORPHEUS;

/**
 * HOST TOP inside a single cloud. Collects every host under the cloud (hosts are parented to
 * `${cloudItemId}` via HostProcessor) and feeds them to the shared Top component, which reads
 * the `top` block from the morpheus host technology config (CPU/Memory/Storage/IOPS/Network).
 * Parent subsystem is cluster so each row shows which cluster the host belongs to.
 */
export class MorpheusCloudHostTopPage extends MorpheusPage {
  protected async renderContent(): Promise<Tab<Box>[]> {
    const hostItems = await this.objectItemsRepository.find({
      where: {
        hw_type: HWTYPE,
        subsystem: 'host',
        parents: {
          parent: this.itemId,
        },
      },
    });

    const top = new Top();
    top.setItemIds(hostItems.map(item => item.item_id));
    top.setSubsystem(HWTYPE, 'host');
    top.setParentSubsystem(['cluster']);
    top.setAcl(this.request);

    const tabs = await top.genTabs();

    const customTop = CustomTop.generateRequestBox(
      HWTYPE,
      'host',
      undefined,
      ['cluster'],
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
    return 'HOST TOP';
  }
}
