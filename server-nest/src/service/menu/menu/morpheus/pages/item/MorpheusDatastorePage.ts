import { Tab, Box, SubTab } from '@xormon/common/pageResponse.dto';
import { CHART_TYPE } from '@xormon/common/constants/pageResponse.constants';
import { Color } from '@const/color.constants';
import { ClassKey } from '@xormon/common/constants/class.constants';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { MorpheusPage } from '../../base/MorpheusPage';
import { morpheusItemLabel } from '../../helpers/itemLabel';
import { GraphBuilder } from '../../../GraphBuilder';
import { ConfigurationTableWrapper } from '../../../ConfigurationTable';

/**
 * Datastore detail page -- Capacity tab with Used / Used % sub-tabs,
 * plus a Configuration table. Free-only view was removed (free ~ total made it redundant).
 */
export class MorpheusDatastorePage extends MorpheusPage {
  private newBuilder() {
    return new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.MORPHEUS, 'datastore')
      .addItems([this.itemId]);
  }

  protected async renderContent(): Promise<Tab<Box>[]> {
    const usedBox = this.newBuilder()
      .addMetric('capacity_used', CHART_TYPE.area, true, 0, Color.morpheus.metrics.datastore.used)
      .addMetric('capacity_free', CHART_TYPE.area, true, 1, Color.morpheus.metrics.datastore.free)
      .addMetric('capacity_total', CHART_TYPE.line, false, 2, Color.morpheus.metrics.datastore.total)
      .generateGraph();

    const usedPctBox = this.newBuilder()
      .addMetric('capacity_used_percent', CHART_TYPE.line, false, 0, Color.metric.primary)
      .generateGraph();

    const subTabs: SubTab[] = [
      { title: 'Used', tabId: 'used', content: [usedBox] },
      { title: 'Used %', tabId: 'used-pct', content: [usedPctBox] },
    ];

    const tabs: Tab<Box>[] = [
      {
        title: 'Capacity',
        tabId: 'capacity',
        content: [],
        subTabs,
      },
    ];

    const configTable = ConfigurationTableWrapper.create(
      [this.itemId], ClassKey.VIRTUALIZATION, 'datastore', HwTypeKey.MORPHEUS,
    );
    configTable.setAcl(this.request);
    configTable.disableItemUrl();
    tabs.push({ title: 'Configuration', content: [await configTable.generate()] });

    return tabs;
  }

  protected async getPageTitle(): Promise<string> {
    const item = await this.objectItemsRepository.findOneBy({ item_id: this.itemId });
    return 'Datastore ' + (item ? morpheusItemLabel(item) : this.itemId);
  }
}
