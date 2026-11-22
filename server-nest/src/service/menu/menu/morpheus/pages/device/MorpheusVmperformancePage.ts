import { Tab, Box, GraphTableProperty } from '@dto/pageResponse.dto';
import { HwTypeKey } from '@const/hwTypeKey.constants';
import { ClassKey } from '@const/class.constants';
import { CHART_TYPE } from '@const/pageResponse.constants';
import { Color } from '@const/color.constants';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import { MorpheusPage } from '../../base/MorpheusPage';
import { GraphBuilder } from '../../../GraphBuilder';

const HWTYPE = HwTypeKey.MORPHEUS;

/**
 * VM Performance View -- PerformanceBox over all Morpheus VMs.
 * Resolved via `morpheusPageTypes['vm-performance']`.
 */
export class MorpheusVmperformancePage extends MorpheusPage {
  withItemId: boolean = false;

  async buildBoxIngredients(): Promise<{ itemIds: string[]; properties: GraphTableProperty[]; filterProperties: string[]; builder: GraphBuilder; }> {
    const vms = await this.objectItemsRepository.findBy({ hw_type: HWTYPE, subsystem: 'vm' });
    let vmIds = vms.map(item => item.item_id);
    if (this.request) {
      vmIds = await ACLCheck.filterItemsWithRequest(this.request, vmIds);
    }

    const hostProperty = await GraphBuilder.addParentAsProperty('Host', vmIds, 'host');
    const clusterProperty = await GraphBuilder.addParentAsProperty('Cluster', vmIds, 'cluster');
    const filterProperties = ['Host', 'Cluster'];
    const properties = [hostProperty, clusterProperty];

    const builder = new GraphBuilder(ClassKey.VIRTUALIZATION, HWTYPE, 'vm')
      .addMetric('cpu_usage_percent', CHART_TYPE.line, false, 0, Color.metric.cpu.used)
      .addMetric('cpu_cores_used', CHART_TYPE.line, false, 1, Color.metric.cpu.total)
      .addMetric('memory_used_percent', CHART_TYPE.line, false, 2, Color.metric.memory.used)
      .addItems(vmIds)
      .setAggregated()
      .setItemLabel('VMs')
      .setParent({ label: 'Host', subsystem: 'host' })
      .addProperty(hostProperty)
      .addProperty(clusterProperty)
      .setFilterProperties(filterProperties)
      .addUrl();

    return { itemIds: vmIds, properties, filterProperties, builder };
  }

  protected async renderContent(): Promise<Tab<Box>[]> {
    const { builder } = await this.buildBoxIngredients();
    const box = await builder.generatePerformanceBox();
    return [{ title: 'Performance View', content: [box] }];
  }

  protected async getPageTitle(): Promise<string> {
    return 'Performance View';
  }
}
