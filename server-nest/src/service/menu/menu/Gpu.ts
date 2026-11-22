import { Newable, MenuFolder, MenuLink } from "@dto/menuResponse.dto";
import { AbstractFolder, AbstractPage } from "./AbstractMenu";
import { ACLCheck } from "@xormon/service/acl/ACLCheck";
import { Page, Tab } from "@dto/pageResponse.dto";
import { ConfigurationTable } from "./ConfigurationTable";
import { MPDefault, TabFactory } from "./TabFactory";
import { ClassKey } from "@const/class.constants";
import { HwTypeKey } from "@const/hwTypeKey.constants";
import { Color } from "@const/color.constants";
import { METRIC_AGGREGATE } from "@const/pageResponse.constants";
import { Heatmap } from "./Heatmap";
import { Top } from "./Top";
import { Summary } from "./Summary";

export class GpuFolder extends AbstractFolder {
  hwType: string = 'gpu';
}

export class GpuPage extends AbstractPage {
  hwType: string = 'gpu';
  rootFolder: Newable<AbstractFolder> = GpuRootFolder;
}

export class GpuSubsystemFolder extends GpuFolder {
  subsystem: string;
  itemId: string;

  constructor(itemId?: string) {
    super();
    if (itemId !== null) {
      this.itemId = itemId;
    }
  }
}

export abstract class GpuSingleItemPage extends GpuPage {
  subsystem: string;
}

export class GpuRootFolder extends GpuFolder {

  async _get() {
    let menuItems: MenuFolder[] = [];

    menuItems.push(new MenuLink('Totals', this.hwType + '/totals', 'totals'));
    menuItems.push(new MenuLink('Top', this.hwType + '/top', 'top'));
    menuItems.push(new MenuLink('Heatmap', this.hwType + '/heatmap', 'heatmap'));
    menuItems.push(new MenuLink('Configuration', this.hwType + '/configuration', 'configuration'));
    //menuItems.push(new MenuLink('Overview', this.hwType + '/overview', 'overview'));

    const gpus = await this.objectItemsRepository.findBy({ hw_type: this.hwType, subsystem: 'gpu' });

    for (const gpu of gpus) {
      menuItems.push(new MenuLink(gpu.label, this.hwType + '/gpu?item_id=' + gpu.item_id, 'gpu', gpu.item_id));
    }

    this.children = menuItems;

    return menuItems;
  }

  async getChildren() {
    let menuItems: MenuFolder[] = [];

    menuItems.push(...(await this._get()));
    return menuItems;
  }

  async getChildrenAcl() {
    return this._get();
  }
}

export class GpuConfigurationPage extends GpuPage {
  title: string = 'Configuration';

  async getPage() {
    let title = 'Configuration';
    let tabs: Tab[] = [];

    let gpus = await this.objectItemsRepository.findBy({ hw_type: 'gpu', subsystem: 'gpu' });
    // ACL filter
    gpus = await ACLCheck.filterObjectItemsWithRequest(this.request, gpus);
    let gpuTable = new ConfigurationTable(
      gpus.map(gpu => gpu.item_id),
      ['architecture', 'brand', 'bus_type', 'cuda_capability_major', 'cuda_capability_minor', 'cuda_driver_version', 'driver_version', 'pcie_link_gen', 'pcie_link_width', 'pcie_link_speed', 'operation_mode', 'cuda_cores'],
      [{ subsystem: 'server', label: 'Server' }]
    );
    gpuTable.setItemLabel("GPU");
    gpuTable.setAcl(this.request);

    tabs.push({
      title: 'Linux GPU Configuration',
      content: [await gpuTable.generate()],
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class GpuHeatmapPage extends GpuPage {
  title: string = 'Heatmap';

  async getPage() {
    let title = 'Heatmap';
    let tabs: Tab[] = [];

    // computed heatmap of all GPUs, with the parent Linux server resolved for labels/table
    const heatmap = new Heatmap(this.hwType, 'gpu', true);
    heatmap.addParent('server');
    const heatmapContent = await heatmap.computedHeatmapBox(ClassKey.VIRTUALIZATION, this.request);

    tabs.push({
      title: 'Heatmap',
      content: Object.values(heatmapContent),
    });

    tabs.push({
      title: 'Table',
      content: [heatmap.genTable()],
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}
export class GpuGpuPage extends GpuSingleItemPage {
  subsystem: string = 'gpu';

  async getPage() {
    let item = await this.objectItemsRepository.findOneBy({
      hw_type: this.hwType,
      subsystem: this.subsystem,
      item_id: this.itemId,
    });
    let title = 'GPU ' + (item !== null ? item.label : this.itemId);

    const parent = await this.objectItemsRepository.findOneBy({
      hw_type: "linux",
      subsystem: 'server',
    });

    const tabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.GPU, "gpu", [this.itemId]);
    tabFactory.addTab("GPU [%]", { metric: "gpu_util", default: MPDefault.LINE }, { parent: parent });
    tabFactory.addTab("Memory [%]", { metric: "memory_util_gpu", default: MPDefault.LINE }, { parent: parent });
    tabFactory.addTab("Memory Activity [%]", { metric: "memory_activity", default: MPDefault.LINE }, { parent: parent });

    tabFactory.addTab("Memory", [
      { metric: "memory_total", order: 0, color: Color.metric.memory.total, default: MPDefault.LINE },
      { metric: "memory_used", order: 1, color: Color.metric.memory.used, default: MPDefault.AREA_STACKED },
      { metric: "memory_reserved", order: 2, color: Color.metric.memory.reserved, default: MPDefault.AREA_STACKED },
      { metric: "memory_free", order: 3, color: Color.metric.memory.free, default: MPDefault.AREA_STACKED }
    ], { parent: parent });
    tabFactory.addTab("Power", [
      { metric: "power_usage", order: 0, color: Color.palette.red, default: MPDefault.AREA },
      { metric: "power_usage_cap", order: 1, color: Color.palette.black, default: MPDefault.LINE }
    ], { parent: parent });
    tabFactory.addTab("Temperature", { metric: "temperature", default: MPDefault.LINE }, { parent: parent });
    tabFactory.addTab("Encoder", { metric: "encoder_utilization", default: MPDefault.LINE }, { parent: parent });
    tabFactory.addTab("Decoder", { metric: "decoder_utilization", default: MPDefault.LINE }, { parent: parent });
    tabFactory.addTab("Clocks", [
      { metric: "graphics_clock", order: 0, color: Color.palette.blue, default: MPDefault.LINE },
      { metric: "sm_clock", order: 1, color: Color.palette.green, default: MPDefault.LINE },
      { metric: "memory_clock", order: 2, color: Color.palette.orange, default: MPDefault.LINE }
    ], { parent: parent });
    tabFactory.addTab("PCIe", [
      { metric: "pcie_rx", default: MPDefault.READ_LINE },
      { metric: "pcie_tx", default: MPDefault.WRITE_LINE }
    ], { parent: parent });

    let tabs: Tab[] = [];

    const summary = await (new Summary(this.itemId, this.request)).gen();
    if (summary) {
      tabs.push(summary);
    }

    tabs.push(...tabFactory.getTabs());

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class GpuTotalsPage extends GpuPage {
  title: string = 'Totals';

  async getPage() {
    let title = 'Totals';
    let tabs: Tab[] = [];

    let gpus = await this.objectItemsRepository.findBy({ hw_type: this.hwType, subsystem: 'gpu' });
    // ACL filter
    gpus = await ACLCheck.filterObjectItemsWithRequest(this.request, gpus);
    const itemIds = gpus.map(gpu => gpu.item_id);

    const parent = { label: 'Server', subsystem: 'server' };

    const tabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.GPU, "gpu", itemIds);

    tabs.push(tabFactory.createTab("GPU [%]",
      [{ metric: "gpu_util", default: MPDefault.LINE, aggregate: METRIC_AGGREGATE.items }],
      { parent: parent, setAggregated: true }
    ));
    tabs.push(tabFactory.createTab("Memory [%]",
      [{ metric: "memory_util_gpu", default: MPDefault.LINE, aggregate: METRIC_AGGREGATE.items }],
      { parent: parent, setAggregated: true }
    ));
    tabs.push(tabFactory.createTab("Memory Activity [%]",
      [{ metric: "memory_activity", default: MPDefault.LINE, aggregate: METRIC_AGGREGATE.items }],
      { parent: parent, setAggregated: true }
    ));

    tabs.push({
      title: "Memory",
      content: [],
      subTabs: [
        tabFactory.createTab("Used",
          [{ metric: "memory_used", order: 0, color: Color.metric.memory.used, default: MPDefault.AREA_STACKED, aggregate: METRIC_AGGREGATE.items }],
          { parent: parent, setAggregated: true }),
        tabFactory.createTab("Free",
          [{ metric: "memory_free", order: 1, color: Color.metric.memory.free, default: MPDefault.AREA_STACKED, aggregate: METRIC_AGGREGATE.items }],
          { parent: parent, setAggregated: true }),
        tabFactory.createTab("Reserved",
          [{ metric: "memory_reserved", order: 2, color: Color.metric.memory.reserved, default: MPDefault.AREA_STACKED, aggregate: METRIC_AGGREGATE.items }],
          { parent: parent, setAggregated: true }),
      ],
    });

    tabs.push(tabFactory.createTab("Power",
      [{ metric: "power_usage", order: 0, color: Color.palette.red, default: MPDefault.AREA_STACKED, aggregate: METRIC_AGGREGATE.items }],
      { parent: parent, setAggregated: true }
    ));
    tabs.push(tabFactory.createTab("Temperature",
      [{ metric: "temperature", default: MPDefault.LINE, aggregate: METRIC_AGGREGATE.items }],
      { parent: parent, setAggregated: true }
    ));

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class GpuTopPage extends GpuPage {
  title: string = 'GPU TOP';

  async getPage() {
    let gpus = await this.objectItemsRepository.findBy({ hw_type: this.hwType, subsystem: 'gpu' });
    // ACL filter
    gpus = await ACLCheck.filterObjectItemsWithRequest(this.request, gpus);

    const top = new Top();
    top.setItemIds(gpus.map(gpu => gpu.item_id));
    top.setSubsystem(this.hwType, 'gpu');
    // resolve the parent Linux server as an extra column
    top.setParentSubsystem('server');
    top.setAcl(this.request);

    const tabs = await top.genTabs();

    this.page = new Page(this.title, tabs);
    return this.page;
  }
}
