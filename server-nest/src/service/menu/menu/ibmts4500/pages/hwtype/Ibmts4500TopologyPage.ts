import { BOX_TYPE } from '@xormon/common/constants/pageResponse.constants';
import { Box, Page, Tab, TopologyRequestBox, TopologyRequestItem, TopologyType } from '@xormon/common/pageResponse.dto';
import { MetricsWrapper } from '@xormon/service/metrics/MetricsWrapper';
import { ClassKey } from '@xormon/common/constants/class.constants';
import { AbstractPage } from '../../../AbstractMenu';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';

/**
 * Global topology page for IBM TS4500 Tape Library
 * Displays available topology options for each device
 */
export class Ibmts4500TopologyPage extends AbstractPage {
  title: string = 'TS4500 Topology';

  async getPage(): Promise<Page> {
    const tabs: Tab[] = [];

    // Get all TS4500 devices
    const devices = await this.objectItemsRepository.findBy({
      hw_type: HwTypeKey.IBMTS4500,
      subsystem: 'device'
    });

    // Get topology definitions
    const topologyDefinitions = MetricsWrapper.getTopologies(ClassKey.TAPE, HwTypeKey.IBMTS4500);

    // Create topology options for EACH device
    const topologies: TopologyRequestItem[] = [];
    for (const device of devices) {
      for (const topologyKey in topologyDefinitions) {
        const topologyValue = topologyDefinitions[topologyKey];
        const label = typeof topologyValue === 'string' ? topologyValue : topologyValue.label;

        topologies.push({
          label: `${device.label} - ${label}`,
          type: topologyKey as TopologyType,
          item_id: device.item_id,
          hw_type: HwTypeKey.IBMTS4500
        });
      }
    }

    const topologyBox: TopologyRequestBox = {
      type: BOX_TYPE.TopologyRequestBox,
      topologies: topologies
    };

    tabs.push({
      title: 'Topology',
      content: [topologyBox]
    });

    this.page = new Page(this.title, tabs);
    return this.page;
  }
}
