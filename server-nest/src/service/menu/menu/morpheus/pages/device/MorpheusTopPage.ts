import { Tab, Box } from '@xormon/common/pageResponse.dto';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { MorpheusPage } from '../../base/MorpheusPage';
import { Top } from '../../../Top';
import { CustomTop } from '../../../CustomTop';

const HWTYPE = HwTypeKey.MORPHEUS;

/**
 * VM TOP page -- uses the shared Top class which reads the `top` definition
 * from the morpheus technology config (cpu_usage_percent, memory_used, capacity_used).
 * Parent subsystems are host + cluster so both appear as columns in the table.
 */
export class MorpheusTopPage extends MorpheusPage {
  withItemId: boolean = false;

  protected async renderContent(): Promise<Tab<Box>[]> {
    const top = new Top();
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
