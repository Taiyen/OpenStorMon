import { BOX_TYPE, CHART_TYPE, METRIC_AGGREGATE, TEXT_STYLE_CLASS } from '@const/pageResponse.constants';
import { MenuFolder, MenuItem, MenuLink, Newable } from '@dto/menuResponse.dto';
import { HeatmapBox, Page, Tab, TextBox } from '@dto/pageResponse.dto';
import { Heatmap } from './Heatmap';
import { getDataSource } from '@xormon/config/dataSource';
import { ItemRelation } from '@entity/itemRelation.entity';
import { ObjectItem } from '@entity/objectItem.entity';
import { ItemProperty } from '@entity/itemProperty.entity';
import { Color } from '@const/color.constants';
import { ConfigurationTable } from './ConfigurationTable';
import { Request } from 'express';
import { ClassKey } from '@const/class.constants';
import { HwTypeKey } from '@const/hwTypeKey.constants';
import { AbstractFolder, AbstractPage } from './AbstractMenu';
import { UNIT } from '@const/subsystemMetricsResponse.constants';
import { URL } from './URL';
import { Table } from './Table';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import { Summary } from './Summary';
import { In } from "typeorm";
import { TabFactory } from './TabFactory';

/**
 * ----------------------------------------------
 * TODO: Mainframe mode switch - DPM or PR/SM => use for menu templating
 *
 * ----------------------------------------------
 *  MENU - Page-folder structure
 * ----------------------------------------------
 *
 *  MainframeConfigurationPage
 *
 *  MainframeTotalFolder
 *
 *    MainframeCpctotalPage
 *    MainframeLpartotalPage
 *    MainframeChanneltotalPage
 *    MainframeProcessortotalPage
 *
 *  MainframeCpcFolder
 *
 *    MainframeCpcsummaryPage
 *    MainframeCpcconfigurationPage
 *    MainframeCpccpuPage
 *    MainframeCpcadapterPage
 *    MainframeCpcchannelPage
 *    MainframeCpcpowerPage
 *
 *    MainframeLparFolder
 *      MainframeLpartotalPage
 *      MainframeLparitemsFolder
 *          MainframeLparPage
 *
 *    MainframeChannelFolder
 *      MainframeChanneltotalPage
 *      MainframeChannelitemsFolder
 *          MainframeChannelPage
 *
*    MainframeAdapterFolder
 *      MainframeAdaptertotalPage
 *      MainframeAdapteritemsFolder
 *          MainframeAdapterPage
 *
 *    MainframeNicFolder
 *      MainframeNictotalPage
 *      MainframeNicitemsFolder
 *          MainframeNicPage
 *
 *    MainframeProcessorFolder
 *      MainframeProcessortotalPage
 *      MainframeProcessoritemsFolder
 *          MainframeProcessorPage
 *
 * ----------------------------------------------
 *
 */

// Custom colors for overall integrity
const CP_COLOR = Color.mainframe.cp;
const IFL_COLOR = Color.mainframe.ifl;
const ICF_COLOR = Color.mainframe.icf;
const IIP_COLOR = Color.mainframe.iip;
const AAP_COLOR = Color.mainframe.aap;

// Only for totals
function getAvailableSubsystems() {
  return [
    { subsystem: 'cpc', label: 'CPC', class: MainframeCpcFolder },
    { subsystem: 'lpar', label: 'LPAR', class: MainframeLparFolder },
    { subsystem: 'adapter', label: 'Adapter' },
    { subsystem: 'nic', label: 'NIC' },
    { subsystem: 'channel', label: 'Channel' },
    { subsystem: 'processor', label: 'Processor' },
  ];
}

export const MainframeTableKeys = {
  cpc: [
    'status',
    'machine_type',
    'machine_model',
    'machine_serial_number',
    'iml_mode_uc',
    'msu_permanent',
    //'number_of_partitions',
    //'storage_customer_central',
    //'storage_customer_available',
    'storage_total_installed',
    'storage_customer',
    'storage_hardware_system_area',
    //'additional_status',
    'cpc_power_consumption',
    'se_version',
    'software_model_permanent',
    //'cpc_serial_number',
    //'processor_count_general_purpose',
    //'software_model_permanent_plus_temporary',
    //'processor_count_ifl',
    //'processor_count_iip',
    //'processor_count_aap',
  ],
  lpar: [
    'status',
    'cluster_name',
    'activation_mode',
    'current_processing_weight',
    'defined_capacity',
    'storage_central_allocation_current',
    'os_type',
    'os_name',

    //'number_general_purpose_processors',
    //'number_reserved_general_purpose_processors',
    //'number_ziip_processors',
    //'number_reserved_ziip_processors',
    //'number_icf_processors',
    //'number_reserved_icf_processors',
    //'number_ifl_processors',
    //'number_reserved_ifl_processors',

    'number_general_purpose_cores',
    'number_reserved_general_purpose_cores',
    'number_ifl_cores',
    'number_reserved_ifl_cores',
    'number_ziip_cores',
    'number_reserved_ziip_cores',
    'number_icf_cores',
    'number_reserved_icf_cores',

    'description',
  ],
  lparDPM: [
    'status',

    'current_cp_processing_weight',
    'current_ifl_processing_weight',

    'initial_memory',
    'os_current_memory',
    'reserved_memory',
    'maximum_memory',

    'os_type',
    'os_name',
    'description',
  ],
  nic: [],
  cpcProcessor: [
    'processor_count_general_purpose',
    'processor_count_pending_general_purpose',

    'processor_count_ifl',
    'processor_count_pending_ifl',

    'processor_count_iip',
    'processor_count_pending_iip',

    'processor_count_aap',
    'processor_count_pending_aap',

    'processor_count_icf',
    'processor_count_pending_icf',

    'processor_count_service_assist',
    'processor_count_pending_service_assist',

    'processor_count_spare',
    'processor_count_pending',
    'processor_count_defective',

    //'processor_running_time_type',
    //'processor_running_time',
  ],
  adapter: [
    'adapter_id',
    'type',
    //'adapter_family',
    'detected_card_type',
    //'used_capacity',
    //'allowed_capacity',
    'status',
    'state',
    'physical_channel_status',
  ],
  environmentals: [
    'zcpc_humidity',
    'zcpc_ambient_temperature',
    'zcpc_exhaust_temperature',
    'zcpc_dew_point',

    'zcpc_heat_load',
    'zcpc_heat_load_forced_air',
    'zcpc_heat_load_water',
    'zcpc_maximum_potential_heat_load',
  ],
  storageGroup: [
    'associated_lpar_id',
    //'associated_lpar_id',
    'type',
    'max_partitions',
    'connectivity',
    'fulfillment_state',
    'active_max_partitions',
    'active_connectivity',
    'description',
  ],
  storageVolume: [
    'associated_lpar_id',
    //'associated_lpar_id',
    'size',
    'active_size',
    'fulfillment_state',
    'usage',
    'description',
  ]

};


// TODO: make it reusable..
async function generateCpcModeMap() {
  let CPCs = await getDataSource().getRepository(ObjectItem).findBy({
    hw_type: 'mainframe',
    subsystem: 'cpc',
  });
  let cpcClasses = await getDataSource().getRepository(ItemProperty).find({
    select: ['item_id', 'property_value'],
    where: {
      item_id: In(CPCs.map(item => item.item_id)),
      property_name: 'iml_mode'
    },
  });
  //console.log(cpcClasses);
  let cpcIdClassMap = {};
  for (let element of cpcClasses) {
    cpcIdClassMap[element.item_id] = element.property_value;
  }
  //console.log(cpcIdClassMap);
  return cpcIdClassMap;
}

async function generateLparClassMap() {
  // DPM == do not show logical-partition class, keep partition class
  let LPARs = await getDataSource().getRepository(ObjectItem).findBy({
    hw_type: 'mainframe',
    subsystem: 'lpar',
  });
  let LPARClasses = await getDataSource().getRepository(ItemProperty).find({
    select: ['item_id', 'property_value'],
    where: {
      item_id: In(LPARs.map(item => item.item_id)),
      property_name: 'class'
    },
  });
  //console.log(LPARClasses);
  let cpcIdClassMap = {};
  for (let element of LPARClasses) {
    cpcIdClassMap[element.item_id] = element.property_value;
  }
  //console.log(cpcIdClassMap);
  return cpcIdClassMap;
}

// TODO: proper typing
// TODO: Adapter - NIC - LPAR ?
// mostly shared, keep as is for extra details
const adapterSharedConf = [
  'adapter_id',
  'type',
  'detected_card_type',
  'status',
  'state',
  'physical_channel_status',

  'used_capacity',
  'allowed_capacity',
  'configured_capacity',
  'maximum_total_capacity',

  'port_count',
];


const adapterFamilyConfiguration = {
  "roce": { // physical
    "name": "RoCE",
    "type": "network",
    "configuration": [
      ...adapterSharedConf,
    ],
  },
  "osa": { // physical
    "name": "OSA",
    "type": "network",
    "configuration": [
      ...adapterSharedConf,
    ],
  },
  "hipersockets": { //logical
    "name": "HiperSockets",
    "type": "network",
    "configuration": [
      ...adapterSharedConf,
      'maximum_transmission_unit_size',
    ],
  },
  "cna": {
    "name": "CNA",
    "type": "network",
    "configuration": [
      ...adapterSharedConf,
    ],
  },
  "ism": {
    "name": "ISM",
    "type": "network",
    "configuration": [
      ...adapterSharedConf,
    ],
  },
  "ficon": {
    "name": "FICON",
    "type": "storage",
    "configuration": [
      ...adapterSharedConf,
    ],
  },
  "nvme": {
    "name": "NVMe",
    "type": "storage",
    "configuration": [
      ...adapterSharedConf,
    ],
  },
  "zhyperlink": {
    "name": "zHyperLink",
    "type": "storage",
    "configuration": [
      ...adapterSharedConf,
    ],
  },
  "coupling": {
    "name": "Coupling",
    "type": "",
    "configuration": [
      ...adapterSharedConf,
    ],
  },
  "crypto": {
    "name": "Crypto",
    "type": "crypto",
    "configuration": [
      "state",
      "status",
      "adapter_id",
      "crypto_number",
      "io_domain",
      "crypto_type",
      "physical_channel_status",
      "card_location",
      "detected_card_type",
      "udx_loaded",
      "tke_commands_enabled",
      "drawer",
      "description",
    ],
  },
  "accelerator": {
    "name": "Accelerator",
    "type": "accelerator",
    "configuration": [
      ...adapterSharedConf,
    ],
  },
  "not-defined": {
    "name": "Not Defined",
    "type": "none",
    "configuration": [],
  },
};


async function generateAdapterFamilyMap(cpcParentId: String = "") {
  //"hipersockets"  - A virtual HiperSockets card.
  //"osa"           - An OSA card.
  //"ficon"         - A FICON card.
  //"roce"          - An RDMA over Converged Ethernet card.
  //"crypto"        - A cryptographic card.
  //"accelerator"   - Adapter card which provides
  //"nvme"          - Non-volatile Memory Express.
  //"cna"           - A Cloud Network Adapter card.
  //"coupling"      - A coupling card.
  //"ism"           - An Internal Shared Memory card.
  //"zhyperlink"    - A zHyperLink Express.
  //"not-defined"
  let adapters: ObjectItem[] = [];
  if (cpcParentId) {
    adapters = await getDataSource().getRepository(ObjectItem).findBy({
      hw_type: 'mainframe',
      subsystem: 'adapter',
      parents: {
        parent: cpcParentId.toString()
      }
    });
  }
  else {
    adapters = await getDataSource().getRepository(ObjectItem).findBy({
      hw_type: 'mainframe',
      subsystem: 'adapter',
    });
  }

  let AdapterFamily = await getDataSource().getRepository(ItemProperty).find({
    select: ['item_id', 'property_value'],
    where: {
      item_id: In(adapters.map(item => item.item_id)),
      property_name: 'adapter_family'
    },
  });
  //console.log(AdapterFamily);
  let AdapterFamilyMap = {};
  for (let element of AdapterFamily) {
    AdapterFamilyMap[element.item_id] = element.property_value;
  }
  return AdapterFamilyMap;
}


export class MainframePage extends AbstractPage {
  hwType: string = 'mainframe';
  page: Page;
  withItemId: boolean = false;
  rootFolder: Newable<AbstractFolder> = MainframeRootFolder;

  constructor(
    public itemId: string,
    public request: Request
  ) {
    super(itemId, request);
  };

  objectItemsRepository = getDataSource().getRepository(ObjectItem);
  itemRelationsRepository = getDataSource().getRepository(ItemRelation);
  itemPropertiesRepository = getDataSource().getRepository(ItemProperty);

}

export class MainframeFolder extends AbstractFolder {
  hwType: string = 'mainframe';
  children?: Array<MenuItem>;

  constructor(
    public itemId: string,
    public request: Request
  ) {
    super(itemId, request);
  };

  objectItemsRepository = getDataSource().getRepository(ObjectItem);
  itemRelationsRepository = getDataSource().getRepository(ItemRelation);
  itemPropertiesRepository = getDataSource().getRepository(ItemProperty);

  async getChildren(): Promise<Array<MenuItem>> {
    return null;
  }

}

export class MainframeCpcsummaryPage extends MainframePage {
  subsystem = 'cpc';
  title: string = 'Summary';
  itemId: string;
  withItemId: boolean = true;

  async getPage() {
    let title = 'CPC CPU';
    let tabs: Tab[] = [];

    let cpcIdClassMap = await generateCpcModeMap();
    const CpcMode = cpcIdClassMap[this.itemId];
    if (CpcMode == "dpm") {
      const summary = await (new Summary(this.itemId, this.request, 'dpm')).gen();
      if (summary) {
        tabs.push(summary);
      }
    } else {
      const summary = await (new Summary(this.itemId, this.request)).gen();
      if (summary) {
        tabs.push(summary);
      }
    }

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class MainframeRootFolder extends MainframeFolder {
  withItemId: boolean = true;

  async getChildren() {
    let menuItems = [];

    menuItems.push(new MenuLink('Heatmap', `${this.hwType}/heatmap`, 'heatmap'));
    menuItems.push(new MenuLink('Configuration', `${this.hwType}/configuration`, 'configuration'));
    menuItems.push(new MenuFolder('Totals', `${this.hwType}/total`, this.hwType, 'total', null, MainframeTotalFolder));

    let subsystem_server = 'cpc';
    let CPCs = await this.objectItemsRepository.findBy({
      hw_type: this.hwType,
      subsystem: subsystem_server,
    });

    for (let item of CPCs.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }))) {

      let path = `${this.hwType}/${subsystem_server}?ids=${item.item_id}`;
      menuItems.push(new MenuFolder(item.label, path, this.hwType, subsystem_server, item.item_id, MainframeCpcFolder));

    }

    this.children = menuItems;

    return menuItems;
  }
}

/*
 *    MainframeCpctotalPage
 *    MainframeLpartotalPage
 *    MainframeChanneltotalPage
 */
export class MainframeTotalFolder extends MainframeFolder {
  async getChildren() {
    let menuItems = [];
    let excludeSubsystemTotals = [];

    for (let childSubsystem of getAvailableSubsystems()) {
      if (excludeSubsystemTotals.includes(childSubsystem.subsystem)) {
        continue;
      }

      let childSubsystemItems = await this.objectItemsRepository.findOne({
        where: {
          hw_type: this.hwType,
          subsystem: childSubsystem.subsystem
        }
      });

      if (childSubsystemItems) {
        menuItems.push(
          new MenuLink(
            childSubsystem.label,
            `${this.hwType}/${childSubsystem.subsystem}total`,
            childSubsystem.subsystem + 'total'
          )
        );
      }
    }

    this.children = menuItems;
    return menuItems;
  }
}

export class MainframeTotalPage extends MainframePage {
  async getPath(): Promise<MenuItem[]> {
    if (!this.itemId) {
      let root = new MainframeRootFolder(this.itemId, this.request);
      let menuItems = await root.getChildren();
      for (const menuItem of menuItems) {
        if (menuItem.title === 'Totals') {
          const totalsFolder = new MainframeTotalFolder(this.itemId, this.request);
          menuItem.children = await totalsFolder.getChildren();
        }
      }
      return menuItems;
    }
    return await super.getPath();

  }
}

export class MainframeCpctotalPage extends MainframeTotalPage {
  title: string = 'Total';
  withItemId: boolean = true;

  async getPage() {
    let title = 'IBM Z Mainframe CPC Total';
    let tabs: Tab[] = [];

    let items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'cpc'
      }
    });

    let cpc_ids = [];
    for (let i of items) {
      cpc_ids.push(i.item_id);
    }


    const cpc_processor_usage = { metric: 'cpc_processor_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.primary };
    const channel_usage = { metric: 'channel_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.primary };
    const power_usage = { metric: 'power_consumption_watts', type: CHART_TYPE.area, stacked: true, order: 2, color: Color.metric.primary, aggregate: METRIC_AGGREGATE.items };

    const tabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.MAINFRAME, 'cpc', cpc_ids);

    tabFactory.addTab("CPU", [cpc_processor_usage], { label: "CPC", setAggregated: true });

    const all_shared_processor_usage = { metric: 'all_shared_processor_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.primary };
    tabFactory.addTab("Shared", [all_shared_processor_usage], { label: "CPC", setAggregated: true, skipNull: true });

    const all_dedicated_processor_usage = { metric: 'all_dedicated_processor_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.primary };
    tabFactory.addTab("Dedicated", [all_dedicated_processor_usage], { label: "CPC", setAggregated: true, skipNull: true });

    const cp_all_processor_usage = { metric: 'cp_all_processor_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: CP_COLOR };
    const ifl_all_processor_usage = { metric: 'ifl_all_processor_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: IFL_COLOR };
    const icf_all_processor_usage = { metric: 'icf_all_processor_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: ICF_COLOR };
    const iip_all_processor_usage = { metric: 'iip_all_processor_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: IIP_COLOR };

    tabFactory.addTab("CP", [cp_all_processor_usage], { label: "CPC", setAggregated: true, skipNull: true });
    tabFactory.addTab("IFL", [ifl_all_processor_usage], { label: "CPC", setAggregated: true, skipNull: true });
    tabFactory.addTab("ICF", [icf_all_processor_usage], { label: "CPC", setAggregated: true, skipNull: true });
    tabFactory.addTab("IIP", [iip_all_processor_usage], { label: "CPC", setAggregated: true, skipNull: true });

    tabFactory.addTab("Channel", [channel_usage], { label: "CPC", setAggregated: true, skipNull: true });

    // DPM
    tabFactory.addTab("Network", [{ metric: 'network_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: CP_COLOR }], { label: "CPC", setAggregated: true, skipNull: true });
    tabFactory.addTab("Storage", [{ metric: 'storage_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: CP_COLOR }], { label: "CPC", setAggregated: true, skipNull: true });
    tabFactory.addTab("Accelerator", [{ metric: 'accelerator_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: CP_COLOR }], { label: "CPC", setAggregated: true, skipNull: true });
    tabFactory.addTab("Crypto", [{ metric: 'crypto_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: CP_COLOR }], { label: "CPC", setAggregated: true, skipNull: true });

    tabFactory.addTab("Power", [power_usage], { label: "CPC", setAggregated: true });

    this.page = new Page(title, tabs.concat(tabFactory.getTabs()));
    return this.page;
  }
}

export class MainframeLpartotalPage extends MainframeTotalPage {
  title: string = 'Total';
  withItemId: boolean = true;
  itemId: string;

  async getPage() {
    let title = 'IBM Z Mainframe LPAR Total';

    let items = this.itemId
      ?
      await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: 'lpar',
          parents: {
            parent: this.itemId
          }
        }
      })
      :
      await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: 'lpar'
        }
      });

    let cpcIdClassMap = await generateCpcModeMap();
    const CpcMode = cpcIdClassMap[this.itemId];
    const lparClassMap = await generateLparClassMap();

    let item_ids = [];
    for (let item of items) {
      if (this.itemId && (CpcMode == "dpm" && lparClassMap[item.item_id] != "partition")) {
        continue;
      }
      item_ids.push(item.item_id);
    }

    let tabs: Tab[] = [];

    const cpcParent = this.itemId ? {} : { parent: { label: 'CPC', subsystem: 'cpc' } };
    const tabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.MAINFRAME, 'lpar', item_ids);

    const processor_usage = { metric: 'processor_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.primary };

    // CPU
    tabFactory.addTab("CPU", [processor_usage], { label: "LPAR", setAggregated: true, ...cpcParent });

    if (!this.itemId || CpcMode != "dpm") {
      // CP
      const cp_processor_usage = { metric: 'cp_processor_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.primary };
      const ifl_processor_usage = { metric: 'ifl_processor_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.primary };
      const icf_processor_usage = { metric: 'icf_processor_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.primary };
      const iip_processor_usage = { metric: 'iip_processor_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.primary };

      tabFactory.addTab("CP", [cp_processor_usage], { label: "LPAR", setAggregated: true, skipNull: !this.itemId, ...cpcParent });
      tabFactory.addTab("IFL", [ifl_processor_usage], { label: "LPAR", setAggregated: true, skipNull: !this.itemId, ...cpcParent });
      tabFactory.addTab("ICF", [icf_processor_usage], { label: "LPAR", setAggregated: true, skipNull: !this.itemId, ...cpcParent });
      tabFactory.addTab("IIP", [iip_processor_usage], { label: "LPAR", setAggregated: true, skipNull: !this.itemId, ...cpcParent });
    }
    if (!this.itemId || CpcMode == "dpm") {
      let nics = this.itemId ?
        await this.objectItemsRepository.find({
          where: {
            hw_type: this.hwType,
            subsystem: 'nic',
            parents: {
              parent: this.itemId.toString()
            }
          },
          relations: {
            parents: true
          }
        })
        :
        await this.objectItemsRepository.find({
          where: {
            hw_type: this.hwType,
            subsystem: 'nic',
          },
          relations: {
            parents: true
          }
        });

      tabFactory.addSubtab('Network', 'lpar-adapter', 'Adapter', [{ metric: 'network_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: CP_COLOR }], { label: "LPAR", setAggregated: true, skipNull: !this.itemId, ...cpcParent });

      const nic_ids = nics.map(item => item.item_id);
      tabFactory.setSubsystem('nic');
      tabFactory.setItems(nic_ids);
      tabFactory.addSubtab('Network', 'nic-in', 'In', [{ metric: 'bytes_per_second_received', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.network.throughput.read }], { label: "NIC", setAggregated: true, skipNull: true, parent: { label: 'LPAR', subsystem: 'lpar' } });
      tabFactory.addSubtab('Network', 'nic-out', 'Out', [{ metric: 'bytes_per_second_sent', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.network.throughput.write }], { label: "NIC", setAggregated: true, skipNull: true, parent: { label: 'LPAR', subsystem: 'lpar' } });
      tabFactory.setSubsystem('lpar');
      tabFactory.setItems(item_ids);

      tabFactory.addTab("Storage", [{ metric: 'storage_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: CP_COLOR }], { label: "LPAR", setAggregated: true, skipNull: !this.itemId, ...cpcParent });
      tabFactory.addTab("Accelerator", [{ metric: 'accelerator_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: CP_COLOR }], { label: "LPAR", setAggregated: true, skipNull: !this.itemId, ...cpcParent });
      tabFactory.addTab("Crypto", [{ metric: 'crypto_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: CP_COLOR }], { label: "LPAR", setAggregated: true, skipNull: !this.itemId, ...cpcParent });
    }

    this.page = new Page(title, tabs.concat(tabFactory.getTabs()));
    return this.page;
  }
}

export class MainframeAdaptertotalPage extends MainframeTotalPage {
  title: string = 'Total';
  withItemId: boolean = true;
  itemId: string;

  async getPage() {
    let title = 'IBM Z Mainframe Adapter Total';

    // TODO: ref
    let adapters = this.itemId
      ?
      await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: 'adapter',
          parents: {
            parent: this.itemId.toString()
          },
        },
        relations: {
          parents: true
        }
      })
      :
      await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: 'adapter',
        },
        relations: {
          parents: true
        }
      });

    let adapter_ids = [];
    for (let i of adapters) {
      adapter_ids.push(i.item_id);
    }

    const adapter_usage = { metric: 'adapter_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.primary };
    let adapterFamilyMap = await generateAdapterFamilyMap();

    const cpcParent = this.itemId ? {} : { parent: { label: 'CPC', subsystem: 'cpc' } };
    const tabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.MAINFRAME, 'adapter', adapter_ids);

    for (let ad in adapterFamilyConfiguration) {
      const AdapterFamilyName = adapterFamilyConfiguration[ad]["name"];
      const result = adapters.filter((word) => ad == adapterFamilyMap[word.item_id.toString()]);
      if (!result.length) {
        continue;
      }
      tabFactory.setItems(result.map(item => item.item_id));

      if (adapterFamilyConfiguration[ad]["type"] == "network") {
        tabFactory.addSubtab('Network', ad, AdapterFamilyName, [adapter_usage], { label: AdapterFamilyName, setAggregated: true, ...cpcParent });
      } else if (adapterFamilyConfiguration[ad]["type"] == "storage") {
        tabFactory.addSubtab('Storage', ad, AdapterFamilyName, [adapter_usage], { label: AdapterFamilyName, setAggregated: true, ...cpcParent });
      } else {
        tabFactory.addTab(AdapterFamilyName, [adapter_usage], { label: AdapterFamilyName, setAggregated: true, ...cpcParent });
      }
    }

    this.page = new Page(title, tabFactory.getTabs());
    return this.page;
  }
}

export class MainframeNictotalPage extends MainframeTotalPage {
  title: string = 'Total';
  withItemId: boolean = true;
  itemId: string;

  async getPage() {
    let title = 'IBM Z Mainframe NIC Total';

    // TODO: ref
    let items = this.itemId
      ?
      await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: 'nic',
          parents: {
            parent: this.itemId.toString()
          }
        }
      })
      :
      await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: 'nic',
        }
      });

    let nic_ids = [];
    for (let i of items) {
      nic_ids.push(i.item_id);
    }

    const tabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.MAINFRAME, 'nic', nic_ids);

    const nic_bytes_received = { metric: 'bytes_per_second_received', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.network.throughput.read };
    tabFactory.addTab("In", [nic_bytes_received], { label: "NIC", setAggregated: true, parent: { label: 'LPAR', subsystem: 'lpar' } });

    const nic_bytes_sent = { metric: 'bytes_per_second_sent', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.network.throughput.write };
    tabFactory.addTab("Out", [nic_bytes_sent], { label: "NIC", setAggregated: true, parent: { label: 'LPAR', subsystem: 'lpar' } });

    this.page = new Page(title, tabFactory.getTabs());
    return this.page;
  }
}


export class MainframeChanneltotalPage extends MainframeTotalPage {
  title: string = 'Total';
  withItemId: boolean = true;
  itemId: string;

  async getPage() {
    let title = 'IBM Z Mainframe Channel Total';

    // TODO: ref
    let items = this.itemId
      ?
      await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: 'channel',
          parents: {
            parent: this.itemId.toString()
          }
        }
      })
      :
      await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: 'channel',
        }
      });

    let cpc_ids = [];
    for (let i of items) {
      cpc_ids.push(i.item_id);
    }

    const tabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.MAINFRAME, 'channel', cpc_ids);

    const channel_usage = { metric: 'channel_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.primary };

    tabFactory.addTab("Channel", [channel_usage], {
      label: "Channel",
      setAggregated: true,
      ...(this.itemId ? {} : { parent: { label: 'CPC', subsystem: 'cpc' } }),
    });

    this.page = new Page(title, tabFactory.getTabs());
    return this.page;
  }
}

export class MainframeProcessortotalPage extends MainframeTotalPage {
  title: string = 'Total';
  withItemId: boolean = true;
  itemId: string;

  async getPage() {
    let title = 'IBM Z Mainframe Processor Total';

    // TODO: ref
    let items = this.itemId
      ?
      await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: 'processor',
          parents: {
            parent: this.itemId.toString()
          }
        }
      })
      :
      await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: 'processor',
        }
      });

    let ids = [];
    for (let i of items) {
      ids.push(i.item_id);
    }


    const cpcParent = this.itemId ? {} : { parent: { label: 'CPC', subsystem: 'cpc' } };
    const tabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.MAINFRAME, 'processor', ids);

    const processor_usage = { metric: 'processor_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.primary };
    tabFactory.addTab("Usage", [processor_usage], { label: "Processor", setAggregated: true, ...cpcParent });

    const smt_usage = { metric: 'smt_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.primary };
    tabFactory.addTab("SMT", [smt_usage], { label: "Processor", setAggregated: true, ...cpcParent });

    const thread_0_usage = { metric: 'thread_0_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.primary };
    tabFactory.addTab("Thread 0", [thread_0_usage], { label: "Processor", setAggregated: true, ...cpcParent });

    const thread_1_usage = { metric: 'thread_1_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.primary };
    tabFactory.addTab("Thread 1", [thread_1_usage], { label: "Processor", setAggregated: true, ...cpcParent });

    this.page = new Page(title, tabFactory.getTabs());
    return this.page;
  }
}

export class MainframeConfigurationPage extends MainframePage {
  title: string = 'CPC';
  subsystem = 'cpc';

  async getPage() {
    let title = 'CPC';
    let tabs: Tab[] = [];

    let cpcs = await this.objectItemsRepository.findBy({
      hw_type: this.hwType,
      subsystem: 'cpc',
    });
    let lpars = await this.objectItemsRepository.findBy({
      hw_type: this.hwType,
      subsystem: 'lpar', // not perfect
    });
    //----------------------------------------------------------
    const CPCTable = new ConfigurationTable(
      cpcs.map(item => item.item_id),
      MainframeTableKeys.cpc,
      []
    );
    CPCTable.setItemLabel("CPC");
    CPCTable.setAcl(this.request);
    // NOTE: Absolute conf dump for comparison
    //const CPCTableAbs = new ConfigurationTable(
    //    cpcs.map(item => item.item_id),
    //    [],
    //    []
    //  );
    //CPCTableAbs.setItemLabel("CPC");
    //CPCTableAbs.setAcl(this.request);
    //
    let serverTableModals = new Table()
      .addHeader({ value: "CPC" })
      .addHeader({ value: "Configuration", disable: { search: true, sort: true } });
    serverTableModals.setOrientation('vertical');

    let filteredCpcs = cpcs;
    if (this.request) {
      const ids = await ACLCheck.filterItemsWithRequest(this.request, filteredCpcs.map(item => item.item_id));
      filteredCpcs = filteredCpcs.filter(item => ids.includes(item.item_id));
    }

    for (const server of filteredCpcs) {
      // TODO: get from virtualization config?
      let detailMetrics = [
        "name",
        "status",
        "iml_mode_uc",
        "machine_type",
        "machine_model",
        "machine_serial_number",
        "se_version",
        "cpc_node_descriptor",
        "on_off_cod_activation_date",
        "description",
        "cbu_expiration_date",
        "class",
        "last_used_activation_profile",
        "does_wait_state_end_time_slice",
        "object_id",
        "additional_status",
        "object_uri",
        "cbu_number_of_tests_left",
        "cpc_serial_number",
        "cbu_activation_date",
        "next_activation_profile_name",
        "management_enablement_level",
        "msu_permanent",
        "msu_permanent_plus_billable",
        "msu_permanent_plus_temporary",
        "software_model_permanent",
        "software_model_permanent_plus_temporary",
        "software_model_permanent_plus_billable",
        "cpc_power_saving_state",
        "cpc_power_saving",
        "cpc_power_save_allowed",
        "cpc_power_rating",
        "zcpc_power_rating",
        "zcpc_power_saving_state",
        "cpc_power_cap_allowed",
        "cpc_power_consumption",
        "zcpc_maximum_potential_power",
        "cpc_power_capping_state",
        "zcpc_power_capping_state",
        "zcpc_power_cap_allowed",
        "zcpc_power_consumption",
        "zcpc_power_save_allowed",
        "zcpc_power_saving",
        "zcpc_humidity",
        "zcpc_heat_load",
        "zcpc_ambient_temperature",
        "zcpc_exhaust_temperature",
        "zcpc_heat_load_forced_air",
        "zcpc_heat_load_water",
        "zcpc_maximum_potential_heat_load",
        "zcpc_dew_point",
        "storage_customer_central",
        "storage_hardware_system_area",
        "storage_customer_available",
        "storage_customer_expanded",
        "storage_total_installed",
        "storage_customer",
        "processor_count_general_purpose",
        "processor_count_ifl",
        "processor_count_iip",
        "processor_count_aap",
        "processor_count_icf",
        "processor_count_pending_general_purpose",
        "processor_count_pending_aap",
        "processor_count_spare",
        "processor_count_pending",
        "processor_count_pending_icf",
        "processor_running_time_type",
        "processor_count_pending_service_assist",
        "processor_count_service_assist",
        "processor_count_pending_iip",
        "processor_count_defective",
        "processor_count_pending_ifl",
        "processor_running_time",
        "network2_ipv4_alt_ipaddr",
        "network1_ipv4_pri_ipaddr",
        "lan_interface2_type",
        "network1_ipv4_mask",
        "network2_ipv4_mask",
        "lan_interface1_type",
        "network2_ipv4_pri_ipaddr",
        "lan_interface1_address",
        "lan_interface2_address",
        "network1_ipv4_alt_ipaddr",
      ];

      let detailTable = new Table();
      for (const metric of detailMetrics) {
        detailTable
          .addHeader({ value: metric, property: metric });
      }
      await detailTable.addPropertiesItems([server.item_id]);


      serverTableModals.addRow([
        { order: 0, value: server.label ? server.label : null, url: server ? URL.generate(this.hwType, server.subsystem, server.item_id) : undefined },
        {
          order: 1, value: "Detail",
          modal: [
            {
              type: BOX_TYPE.TextBox,
              styleClass: TEXT_STYLE_CLASS.h2,
              text: server.label + " - Detail"
            } as TextBox,
            detailTable.generatePivotBox(),
          ]
        },
      ]);
    }

    tabs.push({
      title: 'CPC',
      content: [
        await CPCTable.generate(),
        //await CPCTableAbs.generate(),
        await serverTableModals.generateBox(),
      ],
    });

    //
    //----------------------------------------------------------
    // label, title, items, conf_keys, parent
    let cpcIdClassMap = await generateCpcModeMap();
    const CpcMode = cpcIdClassMap[this.itemId];
    const lparClassMap = await generateLparClassMap();

    let dpm_item_ids = [];
    for (let item of lpars) {
      if (item.item_id && lparClassMap[item.item_id] != "partition") {
        continue;
      }
      dpm_item_ids.push(item.item_id);
    }

    let prism_item_ids = [];
    for (let item of lpars) {
      if (item.item_id && lparClassMap[item.item_id] != "logical-partition") {
        continue;
      }
      prism_item_ids.push(item.item_id);
    }

    const LPARDPMTable = new ConfigurationTable(
      dpm_item_ids,
      MainframeTableKeys.lparDPM,
      ['cpc']
    );
    LPARDPMTable.setItemLabel("LPAR");
    LPARDPMTable.setAcl(this.request);

    const LPARTable = new ConfigurationTable(
      prism_item_ids,
      MainframeTableKeys.lpar,
      ['cpc']
    );
    LPARTable.setItemLabel("LPAR");
    LPARTable.setAcl(this.request);


    // NOTE: Absolute conf dump for comparison
    const LPARTableAbs = new ConfigurationTable(
      lpars.map(item => item.item_id),
      [],
      ['cpc']
    );
    LPARTableAbs.setItemLabel("LPAR");
    LPARTableAbs.setAcl(this.request);
    //
    let lparTableModals = new Table()
      .addHeader({ value: "LPAR" })
      .addHeader({ value: "CPC" })
      .addHeader({ value: "Configuration", disable: { search: true, sort: true } });

    lparTableModals.setOrientation('vertical');
    let detailMetrics = [
      "cluster_name",
      "current_cf_processing_weight",
      "status",
      "initial_ziip_processing_weight",
      "maximum_ifl_processing_weight",
      "last_used_activation_profile",
      "os_level",
      "activation_mode",
      "minimum_ziip_processing_weight",
      "os_type",
      "initial_aap_processing_weight",
      "partition_identifier",
      "initial_aap_processing_weight_capped",
      "minimum_cf_processing_weight",
      "name",
      "maximum_processing_weight",
      "object_uri",
      "description",
      "current_ziip_processing_weight",
      "defined_capacity",
      "initial_ifl_processing_weight",
      "partition_number",
      "initial_processing_weight",
      "minimum_aap_processing_weight",
      "minimum_ifl_processing_weight",
      "current_aap_processing_weight",
      "current_aap_processing_weight_capped",
      "maximum_aap_processing_weight",
      "current_ifl_processing_weight_capped",
      "next_activation_profile_name",
      "additional_status",
      "initial_cf_processing_weight",
      "sysplex_name",
      "object_id",
      "maximum_ziip_processing_weight",
      "os_ipl_token",
      "os_name",
      "initial_ifl_processing_weight_capped",
      "group_profile_uri",
      "initial_cf_processing_weight_capped",
      "current_ifl_processing_weight",
      "current_ziip_processing_weight_capped",
      "class",
      "maximum_cf_processing_weight",
      "minimum_processing_weight",
      "current_processing_weight",
      "initial_ziip_processing_weight_capped",
      "current_cf_processing_weight_capped",
      "group_profile_capacity",
      "storage_central_allocation_current",
      "storage_central_allocation",
      "number_ifl_processors",
      "number_reserved_ziip_processors",
      "is_ziip_capacity_boost_active",
      "initial_cbp_processing_weight_capped",
      "current_processing_weight_capped",
      "number_general_purpose_cores",
      "number_reserved_ifl_cores",
      "number_reserved_ziip_cores",
      "number_ifl_cores",
      "number_reserved_icf_cores",
      "number_icf_cores",
      "number_ziip_cores",
      "number_reserved_general_purpose_cores",
      "last_used_load_parameter",
      "last_used_logical_unit_number",
      "maximum_vfm_storage",
      "number_ziip_processors",
      "number_reserved_icf_processors",
      "last_used_world_wide_port_name",
      "program_status_word_information",
      "initial_cbp_processing_weight",
      "maximum_cbp_processing_weight",
      "number_reserved_ifl_processors",
      "last_used_boot_record_logical_block_address",
      "last_used_disk_partition_id",
      "number_icf_processors",
      "last_used_operating_system_specific_load_parameters",
      "current_vfm_storage",
      "number_reserved_general_purpose_processors",
      "initial_processing_weight_capped",
      "has_operating_system_messages",
      "is_secure_execution_enabled",
      "last_used_load_type",
      "storage_expanded_allocation",
      "workload_manager_enabled",
      "minimum_cbp_processing_weight",
      "processor_usage",
      "current_cbp_processing_weight",
      "number_general_purpose_processors",
      "last_used_load_address",
      "current_cbp_processing_weight_capped",
      "initial_vfm_storage",
      "is_sub_capacity_boost_active",
      "has_important_unviewed_operating_system_messages",
    ];

    for (const server of cpcs) {
      let lpars_connected = await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: 'lpar',
          parents: {
            parent: server.item_id.toString()
          }
        }
      });
      if (this.request) {
        const ids = await ACLCheck.filterItemsWithRequest(this.request, lpars_connected.map(item => item.item_id));
        lpars_connected = lpars_connected.filter(item => ids.includes(item.item_id));
      }
      for (const lpar of lpars_connected) {
        // TODO: get from virtualization config?


        let detailTable = new Table();
        for (const metric of detailMetrics) {
          detailTable
            .addHeader({ value: metric, property: metric });
        }
        await detailTable.addPropertiesItems([lpar.item_id]);

        lparTableModals.addRow([
          { order: 0, value: lpar.label ? lpar.label : null, url: lpar ? URL.generate(this.hwType, lpar.subsystem, lpar.item_id) : undefined },
          { order: 1, value: server.label ? server.label : null, url: server ? URL.generate(this.hwType, server.subsystem, server.item_id) : undefined },
          {
            order: 2, value: "Detail",
            modal: [
              {
                type: BOX_TYPE.TextBox,
                styleClass: TEXT_STYLE_CLASS.h2,
                text: lpar.label + " - Detail"
              } as TextBox,
              detailTable.generatePivotBox(),
            ]
          },
        ]);
      };
    }

    //
    tabs.push({
      title: 'LPAR',
      content: [
        await LPARTable.generate(),
        await LPARDPMTable.generate(),
        await lparTableModals.generateBox()
      ],
    });
    //----------------------------------------------------------

    // label, title, items, conf_keys, parent
    let adapters = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'adapter',
      },
      relations: {
        parents: true
      }
    });

    let AdapterTable = new ConfigurationTable(
      adapters.map(item => item.item_id),
      MainframeTableKeys.adapter,
      ['cpc']
    );
    AdapterTable.setItemLabel("Adapter");
    AdapterTable.setAcl(this.request);

    let adapterFamilyMap = await generateAdapterFamilyMap();

    let adapterSubtabs = [];
    adapterSubtabs.push({
      title: 'Status',
      content: [
        await AdapterTable.generate(),
      ],
    });

    for (let ad in adapterFamilyConfiguration) {
      const result = adapters.filter((word) => ad == adapterFamilyMap[word.item_id.toString()]);
      let adapterConfKeys = [];
      if (adapterFamilyConfiguration[ad]["configuration"].length) {
        adapterConfKeys = adapterFamilyConfiguration[ad]["configuration"];
      } else {
        adapterConfKeys = MainframeTableKeys.adapter;
      }

      if (result.length) {
        let AdapterFamilyTable = new ConfigurationTable(
          result.map(item => item.item_id),
          adapterConfKeys,
          ['cpc']
        );
        AdapterFamilyTable.setItemLabel("Adapter");
        AdapterFamilyTable.setAcl(this.request);

        adapterSubtabs.push(
          {
            title: adapterFamilyConfiguration[ad]["name"],
            content: [
              await AdapterFamilyTable.generate(),
            ],
          }
        );
      }
    }

    tabs.push({
      title: 'Adapter',
      content: [],
      subTabs: await adapterSubtabs,
    });

    //----------------------------------------------------

    let nics = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'nic',
      },
      relations: {
        parents: true
      }
    });
    let nicTable = new ConfigurationTable(
      nics.map(item => item.item_id),
      MainframeTableKeys.nic,
      ['cpc', 'lpar']
    );
    nicTable.setItemLabel("NIC");
    nicTable.setAcl(this.request);

    tabs.push({
      title: 'NIC',
      content: [
        await nicTable.generate(),
      ],
    });
    //
    // Storage
    //
    // Group
    let storageSubtabs = [];
    let sgps = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'storage_group',
      },
      relations: {
        parents: true
      }
    });
    let SGTable = new ConfigurationTable(
      sgps.map(item => item.item_id),
      MainframeTableKeys.storageGroup,
      ['cpc']
    );
    SGTable.setItemLabel("Storage Group");
    SGTable.setAcl(this.request);
    storageSubtabs.push({
      title: 'Group',
      content: [
        await SGTable.generate(),
      ],
    });
    //
    // Volume
    let sgpv = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'storage_volume',
      },
      relations: {
        parents: true
      }
    });
    let SVTable = new ConfigurationTable(
      sgpv.map(item => item.item_id),
      MainframeTableKeys.storageVolume,
      ['storage_group', 'cpc']
    );
    SVTable.setItemLabel("Volume");
    SVTable.setAcl(this.request);
    storageSubtabs.push({
      title: 'Volume',
      content: [
        await SVTable.generate(),
      ],
    });
    tabs.push({
      title: 'Storage',
      content: [],
      subTabs: await storageSubtabs,
    });
    //----------------------------------------------------
    const CPCProcTable = new ConfigurationTable(
      cpcs.map(item => item.item_id),
      MainframeTableKeys.cpcProcessor,
      []
    );
    CPCProcTable.setItemLabel("CPC");
    CPCProcTable.setAcl(this.request);
    tabs.push({
      title: 'Processor',
      content: [await CPCProcTable.generate()],
    });
    //----------------------------------------------------------
    const CPCEnvironmentalsTable = new ConfigurationTable(
      cpcs.map(item => item.item_id),
      MainframeTableKeys.environmentals,
      []
    );
    CPCEnvironmentalsTable.setItemLabel("CPC");
    CPCEnvironmentalsTable.setAcl(this.request);
    tabs.push({
      title: 'Environmentals',
      content: [await CPCEnvironmentalsTable.generate()],
    });
    //----------------------------------------------------------

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class MainframeHeatmapPage extends MainframePage {
  title: string = 'CPC';
  subsystem = 'cpc';

  async getPage() {
    let title = 'Heatmap';
    let tabs: Tab[] = [];

    const heatmapBox = await new Heatmap(this.hwType, 'lpar', true)
      .virtHeatmapBox(this.request);

    tabs.push({
      title: 'LPAR',
      content:
        Object.values(heatmapBox)
      ,
    });

    // VM table
    let vmTable = new Table()
      .addHeader({ value: 'LPAR' })
      .addHeader({ value: 'CPC' })
      .addHeader({ value: 'CPU', unit: UNIT.percent, number: true, styleClass: 'heatmap' });
    //.addHeader({ value: 'Memory', unit: UNIT.percent, number: true })
    //.addHeader({ value: 'CPU phys', unit: UNIT.percent, number: true })

    let vms = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'lpar'
      },
      relations: {
        parents: {
          _parent: true
        }
      }
    });

    const cpuMetrics = (heatmapBox.heatmapBox as HeatmapBox).metrics.find(m => m.metric === 'processor_usage')?.items;

    for (const vm of vms) {
      const cpu_utilization = cpuMetrics.find(i => i.url.includes(vm.item_id));

      const server = vm.parents.find(parent => parent._parent.subsystem === 'cpc');

      vmTable.addRow([
        { order: 0, value: vm.label ? vm.label : null, url: vm ? URL.generate(this.hwType, vm.subsystem, vm.item_id) : undefined },
        { order: 1, value: server ? server._parent.label : null, url: server ? URL.generate(this.hwType, server._parent.subsystem, server._parent.item_id) : undefined },
        { order: 2, value: cpu_utilization ? cpu_utilization.percent : null },
      ]);
    }

    vmTable.sortByIndex(2);
    vmTable.setBoxExport("mainframe-lpar-heatmap");
    tabs.push({
      title: 'LPAR table',
      content: [
        vmTable.generateBox(),
      ],
    });

    // Server heatmap
    tabs.push({
      title: 'CPC',
      content:
        Object.values(await new Heatmap(this.hwType, 'cpc', true)
          .virtHeatmapBox(this.request))
      ,
    });

    let CPCs = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'cpc'
      },
      relations: {
        heatmaps: true,
        parents: {
          _parent: true
        }
      }
    });

    //
    // CPC
    //
    let serverTable = new Table()
      .addHeader({ value: 'CPC' })
      .addHeader({ value: 'CPU', unit: UNIT.percent, number: true });

    for (const server of CPCs) {
      const cpu_utilization = server.heatmaps.find(heatmap => heatmap.metric === 'cpc_processor_usage');
      serverTable.addRow([
        { order: 0, value: server.label ? server.label : null, url: server ? URL.generate(this.hwType, server.subsystem, server.item_id) : undefined },
        { order: 1, value: cpu_utilization ? cpu_utilization.value : null },
      ]);
    }

    serverTable.sortByIndex(1);
    serverTable.setBoxExport("mainframe-cpc-heatmap");
    tabs.push({
      title: 'CPC table',
      content: [serverTable.generateBox()],
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class MainframeCpcFolder extends MainframeFolder {
  subsystem: string = "cpc";
  itemId: string;

  async getChildren() {
    let menuItems = [];
    let cpcIdClassMap = await generateCpcModeMap();
    const CpcMode = cpcIdClassMap[this.itemId];

    menuItems.push(new MenuLink('Summary', this.hwType + '/cpcsummary?item_id=' + this.itemId, 'cpcsummary', this.itemId, true));
    menuItems.push(new MenuLink('Configuration', `${this.hwType}/cpcconfiguration?item_id=${this.itemId}`, 'cpcconfiguration', this.itemId));

    menuItems.push(new MenuLink('CPU', `${this.hwType}/cpccpu?item_id=${this.itemId}`, 'cpccpu', this.itemId, true));

    if (CpcMode == "dpm") {
      menuItems.push(new MenuLink('Adapter', `${this.hwType}/cpcadapter?item_id=${this.itemId}`, 'cpcadapter', this.itemId));
    } else {
      menuItems.push(new MenuLink('Channel', `${this.hwType}/cpcchannel?item_id=${this.itemId}`, 'cpcchannel', this.itemId));
    }

    menuItems.push(new MenuLink('Power', `${this.hwType}/cpcpower?item_id=${this.itemId}`, 'cpcpower', this.itemId));

    menuItems.push(new MenuFolder('LPAR', `${this.hwType}/lpar?ids=${this.itemId}`, this.hwType, 'lpar', this.itemId, MainframeLparFolder));
    if (CpcMode == "dpm") {
      menuItems.push(new MenuFolder('Adapter', `${this.hwType}/adapter?ids=${this.itemId}`, this.hwType, 'adapter', this.itemId, MainframeAdapterFolder));
      menuItems.push(new MenuFolder('NIC', `${this.hwType}/nic?ids=${this.itemId}`, this.hwType, 'nic', this.itemId, MainframeNicFolder));
    } else {
      menuItems.push(new MenuFolder('Channel', `${this.hwType}/channel?ids=${this.itemId}`, this.hwType, 'channel', this.itemId, MainframeChannelFolder));
    }

    menuItems.push(new MenuFolder('Processor', `${this.hwType}/processor?ids=${this.itemId}`, this.hwType, 'processor', this.itemId, MainframeProcessorFolder));

    this.children = menuItems;

    return menuItems;
  }
}

export class MainframeCpcconfigurationPage extends MainframePage {
  title: string = 'CPC';
  subsystem = 'cpc';
  itemId: string;
  withItemId: boolean = true;

  async getPage() {
    let title = 'CPC';
    let tabs: Tab[] = [];

    let cpcIdClassMap = await generateCpcModeMap();
    const CpcMode = cpcIdClassMap[this.itemId];

    //------------------------------------------------

    //console.log(this.objectItemsRepository);
    let cpcs = await this.objectItemsRepository.findBy({
      hw_type: this.hwType,
      subsystem: 'cpc',
      item_id: this.itemId,
    });

    //----------------------------------------------------------

    let lpars = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: 'lpar',
        parents: {
          parent: this.itemId.toString()
        }
      },
      relations: {
        parents: true
      }
    });


    //
    // CPC
    //
    const CPCTable = new ConfigurationTable(
      cpcs.map(item => item.item_id),
      MainframeTableKeys.cpc,
      []
    );
    CPCTable.setItemLabel("CPC");
    CPCTable.setAcl(this.request);

    tabs.push({
      title: 'CPC',
      content: [await CPCTable.generate()],
    });

    //
    // LPAR
    //
    let LPARConfigSelected = [];
    if (CpcMode == "dpm") {
      LPARConfigSelected = MainframeTableKeys.lparDPM;
    } else {
      LPARConfigSelected = MainframeTableKeys.lpar;
    }

    const lparClassMap = await generateLparClassMap();

    let lpar_item_ids = [];
    if (CpcMode == "dpm") {

      for (let item of lpars) {
        if (item.item_id && lparClassMap[item.item_id] != "partition") {
          continue;
        }
        lpar_item_ids.push(item.item_id);
      }
    } else {
      lpar_item_ids = lpars.map(item => item.item_id);
    }

    const LPARTable = new ConfigurationTable(
      lpar_item_ids,
      LPARConfigSelected,
      ['cpc']
    );
    LPARTable.setItemLabel("LPAR");
    LPARTable.setAcl(this.request);

    tabs.push({
      title: 'LPAR',
      content: [
        await LPARTable.generate(),
      ],
    });

    if (CpcMode == "dpm") {
      //
      // ADAPTERS
      //
      let adapters = await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: 'adapter',
          parents: {
            parent: this.itemId.toString()
          }
        },
        relations: {
          parents: true
        }
      });

      let AdapterTable = new ConfigurationTable(
        adapters.map(item => item.item_id),
        MainframeTableKeys.adapter,
        []
      );
      AdapterTable.setItemLabel("Adapter");
      AdapterTable.setAcl(this.request);

      let adapterFamilyMap = await generateAdapterFamilyMap(this.itemId);

      let adapterSubtabs = [];
      adapterSubtabs.push({
        title: 'Status',
        content: [
          await AdapterTable.generate(),
        ],
      });

      for (let ad in adapterFamilyConfiguration) {
        const result = adapters.filter((word) => ad == adapterFamilyMap[word.item_id.toString()]);

        if (result.length) {
          let adapterConfKeys = [];
          if (adapterFamilyConfiguration[ad]["configuration"].length) {
            adapterConfKeys = adapterFamilyConfiguration[ad]["configuration"];
          } else {
            adapterConfKeys = MainframeTableKeys.adapter;
          }
          let AdapterFamilyTable = new ConfigurationTable(
            result.map(item => item.item_id),
            adapterConfKeys,
            []
          );
          AdapterFamilyTable.setItemLabel("Adapter");
          AdapterFamilyTable.setAcl(this.request);

          adapterSubtabs.push(
            {
              title: adapterFamilyConfiguration[ad]["name"],
              content: [
                await AdapterFamilyTable.generate(),
              ],
            }
          );
        }
      }

      tabs.push({
        title: 'Adapter',
        content: [],
        subTabs: await adapterSubtabs,
      });

      //
      // NIC
      //
      let nics = await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: 'nic',
          parents: {
            parent: this.itemId.toString()
          }
        },
        relations: {
          parents: true
        }
      });
      let nicTable = new ConfigurationTable(
        nics.map(item => item.item_id),
        MainframeTableKeys.nic,
        ['lpar']
      );
      nicTable.setItemLabel("NIC");
      nicTable.setAcl(this.request);

      tabs.push({
        title: 'NIC',
        content: [
          await nicTable.generate(),
        ],
      });

      //
      // Storage
      //
      //
      // Group
      let storageSubtabs = [];
      let sgps = await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: 'storage_group',
          parents: {
            parent: this.itemId.toString()
          }
        },
        relations: {
          parents: true
        }
      });

      let SGTable = new ConfigurationTable(
        sgps.map(item => item.item_id),
        MainframeTableKeys.storageGroup,
        []
      );
      SGTable.setItemLabel("Storage Group");
      SGTable.setAcl(this.request);

      storageSubtabs.push({
        title: 'Group',
        content: [
          await SGTable.generate(),
        ],
      });
      //
      // Volume
      let sgpv = await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: 'storage_volume',
          parents: {
            parent: this.itemId.toString()
          }
        },
        relations: {
          parents: true
        }
      });
      let SVTable = new ConfigurationTable(
        sgpv.map(item => item.item_id),
        MainframeTableKeys.storageVolume,
        ['storage_group']
      );
      SVTable.setItemLabel("Volume");
      SVTable.setAcl(this.request);

      storageSubtabs.push({
        title: 'Volume',
        content: [
          await SVTable.generate(),
        ],
      });

      tabs.push({
        title: 'Storage',
        content: [],
        subTabs: await storageSubtabs,
      });

    }

    //
    // Processor
    //
    const CPCProcTable = new ConfigurationTable(
      cpcs.map(item => item.item_id),
      MainframeTableKeys.cpcProcessor,
      []
    );
    CPCProcTable.setItemLabel("CPC");
    CPCProcTable.setAcl(this.request);
    tabs.push({
      title: 'Processor',
      content: [await CPCProcTable.generate()],
    });

    //
    // Environment
    //
    const CPCEnvironmentalsTable = new ConfigurationTable(
      cpcs.map(item => item.item_id),
      MainframeTableKeys.environmentals,
      []
    );
    CPCEnvironmentalsTable.setItemLabel("CPC");
    CPCEnvironmentalsTable.setAcl(this.request);
    tabs.push({
      title: 'Environmentals',
      content: [await CPCEnvironmentalsTable.generate()],
    });


    this.page = new Page(title, tabs);
    return this.page;

  }
}

export class MainframeLparFolder extends MainframeFolder {
  subsystem: string = "lpar";
  itemId: string;

  async getChildren() {
    let menuItems = [];

    menuItems.push(
      new MenuLink(
        "Total",
        `${this.hwType}/lpartotal?item_id=${this.itemId}`,
        'lpartotal',
        `${this.itemId}`
      )
    );

    menuItems.push(new MenuFolder('Items', `${this.hwType}/lparitems?ids=${this.itemId}`, this.hwType, 'lpar', this.itemId, MainframeLparitemsFolder));

    this.children = menuItems;
    return menuItems;
  }
}

export class MainframeLparitemsFolder extends MainframeFolder {
  subsystem: string = "lpar";
  itemId: string;

  async getChildren() {
    let menuItems = [];
    let CPCs = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: "lpar",
        parents: {
          parent: this.itemId.toString()
        }
      },
      relations: {
        parents: true
      }
    });

    const cpcIdClassMap = await generateCpcModeMap();
    const CpcMode = cpcIdClassMap[this.itemId];
    const lparClassMap = await generateLparClassMap();

    for (let item of CPCs.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }))) {

      if (CpcMode == "dpm" && lparClassMap[item.item_id] != "partition") {
        continue;
      }

      menuItems.push(new MenuLink(
        item.label,
        `${this.hwType}/lpar?item_id=${item.item_id}`,
        'lpar',
        `${item.item_id}`
      ));

    }

    this.children = menuItems;
    return menuItems;
  }
}

export class MainframeChannelFolder extends MainframeFolder {
  subsystem: string = "channel";
  itemId: string;

  async getChildren() {
    let menuItems = [];

    menuItems.push(
      new MenuLink(
        "Total",
        `${this.hwType}/channeltotal?item_id=${this.itemId}`,
        'channeltotal',
        `${this.itemId}`
      )
    );

    menuItems.push(new MenuFolder('Items', `${this.hwType}/channelitems?ids=${this.itemId}`, this.hwType, 'channel', this.itemId, MainframeChannelitemsFolder));

    this.children = menuItems;
    return menuItems;
  }
}

export class MainframeAdapterFolder extends MainframeFolder {
  subsystem: string = "adapter";
  itemId: string;

  async getChildren() {
    let menuItems = [];

    menuItems.push(
      new MenuLink(
        "Total",
        `${this.hwType}/adaptertotal?item_id=${this.itemId}`,
        'adatpertotal',
        `${this.itemId}`
      )
    );

    menuItems.push(new MenuFolder('Items', `${this.hwType}/adapteritems?ids=${this.itemId}`, this.hwType, 'adapter', this.itemId, MainframeAdapteritemsFolder));

    this.children = menuItems;
    return menuItems;
  }
}

export class MainframeNicFolder extends MainframeFolder {
  subsystem: string = "nic";
  itemId: string;

  async getChildren() {
    let menuItems = [];

    menuItems.push(
      new MenuLink(
        "Total",
        `${this.hwType}/nictotal?item_id=${this.itemId}`,
        'nictotal',
        `${this.itemId}`
      )
    );

    menuItems.push(new MenuFolder('Items', `${this.hwType}/nicitems?ids=${this.itemId}`, this.hwType, 'nic', this.itemId, MainframeNicitemsFolder));

    this.children = menuItems;
    return menuItems;
  }
}

export class MainframeProcessorFolder extends MainframeFolder {
  subsystem: string = "processor";
  itemId: string;

  async getChildren() {
    let menuItems = [];

    menuItems.push(
      new MenuLink(
        "Total",
        `${this.hwType}/processortotal?item_id=${this.itemId}`,
        'processortotal',
        `${this.itemId}`
      )
    );

    menuItems.push(new MenuFolder('Items', `${this.hwType}/processoritems?ids=${this.itemId}`, this.hwType, 'processor', this.itemId, MainframeProcessoritemsFolder));

    this.children = menuItems;
    return menuItems;
  }
}

export class MainframeProcessoritemsFolder extends MainframeFolder {
  subsystem: string = "processor";
  itemId: string;

  async getChildren() {
    let menuItems = [];

    let processor = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: "processor",
        parents: {
          parent: this.itemId.toString()
        }
      },
      relations: {
        parents: true
      }
    });
    // Items
    for (let item of processor.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }))) {
      menuItems.push(new MenuLink(
        item.label,
        `${this.hwType}/processor?item_id=${item.item_id}`,
        'processor',
        `${item.item_id}`
      ));
    }

    this.children = menuItems;
    return menuItems;
  }
}

export class MainframeAdapteritemsFolder extends MainframeFolder {
  subsystem: string = "adapter";
  itemId: string;

  async getChildren() {
    let menuItems = [];

    let channels = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: "adapter",
        parents: {
          parent: this.itemId.toString()
        }
      },
      relations: {
        parents: true
      }
    });
    // Items
    for (let item of channels.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }))) {
      menuItems.push(new MenuLink(
        item.label,
        `${this.hwType}/adapter?item_id=${item.item_id}`,
        'adapter',
        `${item.item_id}`
      ));
    }

    this.children = menuItems;
    return menuItems;
  }
}

export class MainframeNicitemsFolder extends MainframeFolder {
  subsystem: string = "nic";
  itemId: string;

  async getChildren() {
    let menuItems = [];

    let nics = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: "nic",
      },
      relations: {
        parents: {
          _parent: true
        },
      }
    });

    nics = nics.filter(nic => nic.parents.filter(
      par => par._parent.item_id == this.itemId.toString()
    ).length > 0
    );

    for (let item of nics) {
      const nicLPAR = item.parents.filter(par => par._parent.subsystem == 'lpar')?.[0]?._parent;
      if (nicLPAR) {
        const nicLabel = nicLPAR.alias ? nicLPAR.alias : nicLPAR.label;
        if (nicLabel) {
          item.label = `${nicLabel}: ${item.label}`;
        }
      }
    }

    for (const item of nics.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }))) {
      menuItems.push(new MenuLink(
        item.label,
        `${this.hwType}/nic?item_id=${item.item_id}`,
        'nic',
        `${item.item_id}`
      ));
    }

    this.children = menuItems;
    return menuItems;
  }
}

export class MainframeChannelitemsFolder extends MainframeFolder {
  subsystem: string = "channel";
  itemId: string;

  async getChildren() {
    let menuItems = [];

    let channels = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: "channel",
        parents: {
          parent: this.itemId.toString()
        }
      },
      relations: {
        parents: true
      }
    });
    // Items
    for (let item of channels.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }))) {
      menuItems.push(new MenuLink(
        item.label,
        `${this.hwType}/channel?item_id=${item.item_id}`,
        'channel',
        `${item.item_id}`
      ));
    }

    this.children = menuItems;
    return menuItems;
  }
}

export class MainframeCpccpuPage extends MainframePage {
  subsystem = 'cpc';
  title: string = 'CPU';
  itemId: string;
  withItemId: boolean = true;

  async getPage() {

    let title = this.title;
    const tabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.MAINFRAME, 'cpc', [this.itemId]);

    tabFactory.addTab('CPU', [{ metric: 'cpc_processor_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.primary }]);
    tabFactory.addTab('Shared', [
      { metric: 'all_shared_processor_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.primary },
      { metric: 'ifl_shared_processor_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: IFL_COLOR },
      { metric: 'icf_shared_processor_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: ICF_COLOR },
      { metric: 'iip_shared_processor_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: IIP_COLOR },
      { metric: 'aap_shared_processor_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: AAP_COLOR },
    ], { skipNull: true });

    let cpcIdClassMap = await generateCpcModeMap();
    const CpcMode = cpcIdClassMap[this.itemId];
    if (CpcMode != "dpm") {
      tabFactory.addTab('Dedicated', [
        { metric: 'all_dedicated_processor_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.primary },
        { metric: 'ifl_dedicated_processor_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: IFL_COLOR },
        { metric: 'icf_dedicated_processor_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: ICF_COLOR },
        { metric: 'iip_dedicated_processor_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: IIP_COLOR },
        { metric: 'aap_dedicated_processor_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: AAP_COLOR },
      ], { skipNull: true });
    }
    const cp_all_processor_usage = { metric: 'cp_all_processor_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: CP_COLOR };
    const ifl_all_processor_usage = { metric: 'ifl_all_processor_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: IFL_COLOR };
    const icf_all_processor_usage = { metric: 'icf_all_processor_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: ICF_COLOR };
    const iip_all_processor_usage = { metric: 'iip_all_processor_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: IIP_COLOR };

    tabFactory.addTab('Processor', [
      cp_all_processor_usage,
      ifl_all_processor_usage,
      icf_all_processor_usage,
      iip_all_processor_usage,
    ], { skipNull: true });

    this.page = new Page(title, tabFactory.getTabs());
    return this.page;
  }
}


export class MainframeCpcchannelPage extends MainframePage {
  subsystem = 'cpc';
  title: string = 'Channel';
  itemId: string;
  withItemId: boolean = true;

  async getPage() {

    let title = this.title;
    const tabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.MAINFRAME, 'cpc', [this.itemId]);

    tabFactory.addTab('Channel', [{ metric: 'channel_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.primary }]);

    this.page = new Page(title, tabFactory.getTabs());
    return this.page;
  }
}

export class MainframeCpcadapterPage extends MainframePage {
  subsystem = 'cpc';
  title: string = 'Adapter';
  itemId: string;
  withItemId: boolean = true;

  async getPage() {

    let title = this.title;
    const tabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.MAINFRAME, 'cpc', [this.itemId]);

    let adapters = this.itemId
      ?
      await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: 'adapter',
          parents: {
            parent: this.itemId.toString()
          },
        },
        relations: {
          parents: true
        }
      })
      :
      await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: 'adapter',
        },
        relations: {
          parents: true
        }
      });

    let adapterFamilyMap = await generateAdapterFamilyMap();
    const adapter_usage = { metric: 'adapter_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.primary };

    tabFactory.addSubtab('Network', 'cpc-network', 'CPC', [{ metric: 'network_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: CP_COLOR }]);
    tabFactory.addSubtab('Storage', 'cpc-storage', 'CPC', [{ metric: 'storage_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: CP_COLOR }]);

    const cpcParent = this.itemId ? {} : { parent: { label: 'CPC', subsystem: 'cpc' } };
    tabFactory.setSubsystem('adapter');

    for (let ad in adapterFamilyConfiguration) {
      const AdapterFamilyName = adapterFamilyConfiguration[ad]["name"];
      const result = adapters.filter((word) => ad == adapterFamilyMap[word.item_id.toString()]);
      if (!result.length) {
        continue;
      }
      tabFactory.setItems(result.map(item => item.item_id));

      if (adapterFamilyConfiguration[ad]["type"] == "network") {
        tabFactory.addSubtab('Network', ad, AdapterFamilyName, [adapter_usage], { label: AdapterFamilyName, setAggregated: true, ...cpcParent });
      }

      if (adapterFamilyConfiguration[ad]["type"] == "storage") {
        tabFactory.addSubtab('Storage', ad, AdapterFamilyName, [adapter_usage], { label: AdapterFamilyName, setAggregated: true, ...cpcParent });
      }
    }

    tabFactory.setSubsystem('cpc');
    tabFactory.setItems([this.itemId]);

    tabFactory.addTab('Accelerator', [{ metric: 'accelerator_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: CP_COLOR }]);
    tabFactory.addTab('Crypto', [{ metric: 'crypto_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: CP_COLOR }]);

    this.page = new Page(title, tabFactory.getTabs());
    return this.page;
  }
}

export class MainframeCpcpowerPage extends MainframePage {
  subsystem = 'cpc';
  title: string = 'Power';
  itemId: string;
  withItemId: boolean = true;

  async getPage() {

    let title = this.title;
    const tabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.MAINFRAME, 'cpc', [this.itemId]);

    tabFactory.addTab('Power', [{ metric: 'power_consumption_watts', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.primary }]);

    this.page = new Page(title, tabFactory.getTabs());
    return this.page;
  }
}

export class MainframeLparPage extends MainframePage {
  subsystem = 'lpar';
  title: string = 'LPAR';
  itemId: string;
  withItemId: boolean = true;

  async getPage() {

    let title = this.title;
    const tabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.MAINFRAME, 'lpar', [this.itemId]);

    tabFactory.addTab('CPU', [{ metric: 'processor_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.primary }]);

    const lparClassMap = await generateLparClassMap();
    const lparClass = lparClassMap[this.itemId];

    if (lparClass == "partition") {
      let nics = await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: 'nic',
          parents: {
            parent: this.itemId.toString()
          }
        },
        relations: {
          parents: true
        }
      });

      tabFactory.addSubtab('Network', 'lpar-adapter', 'Adapter', [{ metric: 'network_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: CP_COLOR }]);

      const nic_ids = nics.map(item => item.item_id);
      tabFactory.setSubsystem('nic');
      tabFactory.setItems(nic_ids);
      tabFactory.addSubtab('Network', 'nic-in', 'In', [{ metric: 'bytes_per_second_received', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.network.throughput.read }], { label: "NIC", setAggregated: true, parent: { label: 'LPAR', subsystem: 'lpar' } });
      tabFactory.addSubtab('Network', 'nic-out', 'Out', [{ metric: 'bytes_per_second_sent', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.network.throughput.write }], { label: "NIC", setAggregated: true, parent: { label: 'LPAR', subsystem: 'lpar' } });
      tabFactory.setSubsystem('lpar');
      tabFactory.setItems([this.itemId]);

      tabFactory.addTab('Storage', [{ metric: 'storage_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: CP_COLOR }]);
      tabFactory.addTab('Accelerator', [{ metric: 'accelerator_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: CP_COLOR }]);
      tabFactory.addTab('Crypto', [{ metric: 'crypto_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: CP_COLOR }]);

    } else {

      tabFactory.addTab('z/VM Paging', [{ metric: 'zvm_paging_rate', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.primary }]);
      tabFactory.addTab('Processor', [
        { metric: 'cp_processor_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: CP_COLOR },
        { metric: 'ifl_processor_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: IFL_COLOR },
        { metric: 'icf_processor_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: ICF_COLOR },
        { metric: 'iip_processor_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: IIP_COLOR },
      ], { skipNull: true });
      tabFactory.addTab('CP', [{ metric: 'cp_processor_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.primary }]);
      tabFactory.addTab('IFL', [{ metric: 'ifl_processor_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.primary }]);
      tabFactory.addTab('ICF', [{ metric: 'icf_processor_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.primary }]);
      tabFactory.addTab('IIP', [{ metric: 'iip_processor_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.primary }]);

    }

    this.page = new Page(title, tabFactory.getTabs());
    return this.page;
  }
}

export class MainframeChannelPage extends MainframePage {
  subsystem = 'channel';
  title: string = 'Channel';
  itemId: string;
  withItemId: boolean = true;

  async getPage() {

    let title = this.title;
    const tabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.MAINFRAME, 'channel', [this.itemId]);

    tabFactory.addTab('Usage', [{ metric: 'channel_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.primary }]);

    this.page = new Page(title, tabFactory.getTabs());
    return this.page;
  }
}

export class MainframeAdapterPage extends MainframePage {
  subsystem = 'adapter';
  title: string = 'Adapter';
  itemId: string;
  withItemId: boolean = true;

  async getPage() {

    let title = this.title;
    const tabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.MAINFRAME, 'adapter', [this.itemId]);

    tabFactory.addTab('Usage', [{ metric: 'adapter_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.primary }]);

    this.page = new Page(title, tabFactory.getTabs());
    return this.page;
  }
}

export class MainframeNicPage extends MainframePage {
  subsystem = 'nic';
  title: string = 'NIC';
  itemId: string;
  withItemId: boolean = true;

  async getPage() {

    let title = this.title;
    const tabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.MAINFRAME, 'nic', [this.itemId]);

    tabFactory.addTab('In', [{ metric: 'bytes_per_second_received', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.network.throughput.read }]);
    tabFactory.addTab('Out', [{ metric: 'bytes_per_second_sent', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.network.throughput.write }]);

    this.page = new Page(title, tabFactory.getTabs());
    return this.page;
  }
}

export class MainframeProcessorPage extends MainframePage {
  subsystem = 'processor';
  title: string = 'Processor';
  itemId: string;
  withItemId: boolean = true;

  async getPage() {

    let title = this.title;
    const tabFactory = new TabFactory(ClassKey.VIRTUALIZATION, HwTypeKey.MAINFRAME, 'processor', [this.itemId]);

    tabFactory.addTab('Usage', [{ metric: 'processor_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.primary }]);
    tabFactory.addTab('SMT', [{ metric: 'smt_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.primary }]);
    tabFactory.addTab('Thread 0', [{ metric: 'thread_0_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.primary }]);
    tabFactory.addTab('Thread 1', [{ metric: 'thread_1_usage', type: CHART_TYPE.line, stacked: false, order: 2, color: Color.metric.primary }]);

    this.page = new Page(title, tabFactory.getTabs());
    return this.page;
  }
}
