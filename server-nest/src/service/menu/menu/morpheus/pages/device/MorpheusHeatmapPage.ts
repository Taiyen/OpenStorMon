import { Tab, Box } from '@xormon/common/pageResponse.dto';
import { UNIT } from '@xormon/common/constants/subsystemMetricsResponse.constants';
import { TABLE_STYLE_CLASS } from '@xormon/common/constants/pageResponse.constants';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { MorpheusPage } from '../../base/MorpheusPage';
import { Heatmap } from '../../../Heatmap';
import { Table } from '../../../Table';
import { URL } from '../../../URL';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';

const HWTYPE = HwTypeKey.MORPHEUS;

/**
 * Global heatmap page -- VM, Host and Appliance heatmap visualisation + tables.
 * Follows the same pattern as NutanixHeatmapPage but uses the Morpheus
 * metric names (cpu_usage_percent, memory_used) stored by the computed-heatmap task.
 */
export class MorpheusHeatmapPage extends MorpheusPage {
  withItemId: boolean = false;

  protected async renderContent(): Promise<Tab<Box>[]> {
    const tabs: Tab<Box>[] = [];

    // --- VM heatmap visualisation ---
    tabs.push({
      title: 'VM',
      content: Object.values(
        await new Heatmap(HWTYPE, 'vm', true).virtHeatmapBox(this.request),
      ),
    });

    // --- VM table ---
    const vmTable = new Table()
      .addHeader({ value: 'VM' })
      .addHeader({ value: 'Host' })
      .addHeader({ value: 'Cluster' })
      .addHeader({ value: 'CPU', unit: UNIT.percent, number: true, styleClass: TABLE_STYLE_CLASS.heatmap })
      .addHeader({ value: 'Memory', unit: UNIT.percent, number: true, styleClass: TABLE_STYLE_CLASS.heatmap });

    let vms = await this.objectItemsRepository.find({
      where: { hw_type: HWTYPE, subsystem: 'vm' },
      relations: { heatmaps: true, parents: { _parent: true } },
    });

    vms = await ACLCheck.filterObjectItemsWithRequest(this.request, vms);

    for (const vm of vms) {
      const host = vm.parents.find(p => p._parent?.subsystem === 'host');
      const cluster = vm.parents.find(p => p._parent?.subsystem === 'cluster');
      const cpu = vm.heatmaps.find(h => h.metric === 'cpu_usage_percent');
      const memory = vm.heatmaps.find(h => h.metric === 'memory_used');
      vmTable.addRow([
        { order: 0, value: vm.label, url: URL.generate(HWTYPE, 'vm', vm.item_id) },
        { order: 1, value: host ? host._parent.label : '', url: host ? URL.generate(HWTYPE, 'host', host.parent) : undefined },
        { order: 2, value: cluster ? cluster._parent.label : '', url: cluster ? URL.generate(HWTYPE, 'cluster', cluster.parent) : undefined },
        { order: 3, value: cpu ? cpu.value : null },
        { order: 4, value: memory ? memory.value : null },
      ]);
    }

    vmTable.sortByIndex(3);
    vmTable.setBoxExport('morpheus-vm-heatmap');

    tabs.push({
      title: 'VM table',
      content: [vmTable.generateBox()],
    });

    // --- Host heatmap visualisation ---
    tabs.push({
      title: 'Host',
      content: Object.values(
        await new Heatmap(HWTYPE, 'host', true).virtHeatmapBox(this.request),
      ),
    });

    // --- Host table ---
    const hostTable = new Table()
      .addHeader({ value: 'Host' })
      .addHeader({ value: 'Cluster' })
      .addHeader({ value: 'CPU', unit: UNIT.percent, number: true, styleClass: TABLE_STYLE_CLASS.heatmap })
      .addHeader({ value: 'Memory', unit: UNIT.percent, number: true, styleClass: TABLE_STYLE_CLASS.heatmap });

    let hosts = await this.objectItemsRepository.find({
      where: { hw_type: HWTYPE, subsystem: 'host' },
      relations: { heatmaps: true, parents: { _parent: true } },
    });

    hosts = await ACLCheck.filterObjectItemsWithRequest(this.request, hosts);

    for (const host of hosts) {
      const cluster = host.parents.find(p => p._parent?.subsystem === 'cluster');
      const cpu = host.heatmaps.find(h => h.metric === 'cpu_usage_percent');
      const memory = host.heatmaps.find(h => h.metric === 'memory_used');
      hostTable.addRow([
        { order: 0, value: host.label, url: URL.generate(HWTYPE, 'host', host.item_id) },
        { order: 1, value: cluster ? cluster._parent.label : '', url: cluster ? URL.generate(HWTYPE, 'cluster', cluster.parent) : undefined },
        { order: 2, value: cpu ? cpu.value : null },
        { order: 3, value: memory ? memory.value : null },
      ]);
    }

    hostTable.sortByIndex(2);
    hostTable.setBoxExport('morpheus-host-heatmap');

    tabs.push({
      title: 'Host table',
      content: [hostTable.generateBox()],
    });

    // --- Appliance heatmap visualisation ---
    tabs.push({
      title: 'Appliance',
      content: Object.values(
        await new Heatmap(HWTYPE, 'device', true).virtHeatmapBox(this.request),
      ),
    });

    // --- Appliance table ---
    const deviceTable = new Table()
      .addHeader({ value: 'Appliance' })
      .addHeader({ value: 'CPU', unit: UNIT.percent, number: true, styleClass: TABLE_STYLE_CLASS.heatmap })
      .addHeader({ value: 'Memory', unit: UNIT.percent, number: true, styleClass: TABLE_STYLE_CLASS.heatmap });

    let devices = await this.objectItemsRepository.find({
      where: { hw_type: HWTYPE, subsystem: 'device' },
      relations: { heatmaps: true },
    });

    devices = await ACLCheck.filterObjectItemsWithRequest(this.request, devices);

    for (const device of devices) {
      const cpu = device.heatmaps.find(h => h.metric === 'cpu_total_load');
      const memory = device.heatmaps.find(h => h.metric === 'memory_percent');
      deviceTable.addRow([
        { order: 0, value: device.label, url: URL.generate(HWTYPE, 'device', device.item_id) },
        { order: 1, value: cpu ? cpu.value : null },
        { order: 2, value: memory ? memory.value : null },
      ]);
    }

    deviceTable.sortByIndex(1);
    deviceTable.setBoxExport('morpheus-device-heatmap');

    tabs.push({
      title: 'Appliance table',
      content: [deviceTable.generateBox()],
    });

    return tabs;
  }

  protected async getPageTitle(): Promise<string> {
    return 'Heatmap';
  }
}
