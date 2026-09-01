import { BOX_TYPE, CHART_TYPE, METRIC_AGGREGATE, TEXT_STYLE_CLASS, UNIT_PREFIX } from '@xormon/common/constants/pageResponse.constants';
import { MenuFolder, MenuItem, MenuLink, Newable } from '@xormon/common/menuResponse.dto';
import { ChartType, FourGraphBox, HeatmapBox, HtmlTextBox, Metric, MetricAggregate, Page, SingleGraphBox, SingleTimeRangeGraphBox, Tab, TextBox, TopologyRequestBox } from '@xormon/common/pageResponse.dto';
import { Heatmap } from './Heatmap';
import { getDataSource } from '@xormon/config/dataSource';
import { ItemRelation } from '@xormon/entity/itemRelation.entity';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { ItemProperty } from '@xormon/entity/itemProperty.entity';
import { Color } from '@const/color.constants';
import { MetricsWrapper } from '@xormon/service/metrics/MetricsWrapper';
import { ConfigurationTable } from './ConfigurationTable';
import { Request } from 'express';
import { ClassKey } from '@xormon/common/constants/class.constants';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { AbstractFolder, AbstractPage } from './AbstractMenu';
import { UNIT } from '@xormon/common/constants/subsystemMetricsResponse.constants';
import { URL } from './URL';
import { Table } from './Table';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import { Summary } from './Summary';
import { In } from "typeorm";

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


// keep for now..
// TODO: all usage to TabFactory
function makeGraphTab(
  _title: string = "",
  _label: String = "",
  _metrics: Metric[] = [],
  _uuids: String[] = [],
  _aggregated: boolean = false,
  _skipNull: boolean = false,
): Tab {
  return {
    title: _title,
    content: [
      {
        type: BOX_TYPE.FourGraphBox,
        metrics: _metrics,
        uuids: _uuids,
        aggregated: _aggregated,
        skipNull: _skipNull, // NOTE: metrics can differ in between Z versions, temp solution
        label: _label,
      } as FourGraphBox,
    ],
  };
}


function makeParentGraphTab(
  _title: string = "",
  _label: String = "",
  _metrics: Metric[] = [],
  _uuids: String[] = [],
  _aggregated: boolean = false,
  _parent_label: string = "CPC",
  _subsystem: string = "cpc",
  _skipNull: boolean = false,
): Tab {
  return {
    title: _title,
    content: [
      {
        type: BOX_TYPE.FourGraphBox,
        metrics: _metrics,
        uuids: _uuids,
        aggregated: _aggregated,
        skipNull: _skipNull, // NOTE: metrics can differ in between Z versions, temp solution
        label: _label,
        parent: {
          label: _parent_label,
          subsystem: _subsystem
        }
      } as FourGraphBox,
    ],
  };
}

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

    menuItems.push(new MenuLink('Configuration', `${this.hwType}/configuration`, 'configuration'));
    menuItems.push(new MenuLink('Heatmap', `${this.hwType}/heatmap`, 'heatmap'));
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


    let cpc_processor_usage = await new MainframeMetrics.cpc_processor_usage().init();
    //cpc_processor_usage.aggregationMetricWrap();

    let channel_usage = await new MainframeMetrics.channel_usage().init();
    //channel_usage.aggregationMetricWrap();

    let power_usage = await new MainframeMetrics.power_consumption_watts().init();
    power_usage.aggregationMetricWrap();

    tabs.push(makeGraphTab("CPU", "CPC", [cpc_processor_usage], cpc_ids, true));

    let all_shared_processor_usage = await new MainframeMetrics.all_shared_processor_usage().init();
    //all_shared_processor_usage.aggregationMetricWrap();
    tabs.push(makeGraphTab("Shared", "CPC", [all_shared_processor_usage], cpc_ids, true, true));

    let all_dedicated_processor_usage = await new MainframeMetrics.all_dedicated_processor_usage().init();
    //all_dedicated_processor_usage.aggregationMetricWrap();
    tabs.push(makeGraphTab("Dedicated", "CPC", [all_dedicated_processor_usage], cpc_ids, true, true));

    let cp_all_processor_usage = await new MainframeMetrics.cp_all_processor_usage().init();
    //cp_all_processor_usage.aggregationMetricWrap();
    let ifl_all_processor_usage = await new MainframeMetrics.ifl_all_processor_usage().init();
    //ifl_all_processor_usage.aggregationMetricWrap();
    let icf_all_processor_usage = await new MainframeMetrics.icf_all_processor_usage().init();
    //icf_all_processor_usage.aggregationMetricWrap();
    let iip_all_processor_usage = await new MainframeMetrics.iip_all_processor_usage().init();
    //iip_all_processor_usage.aggregationMetricWrap();

    tabs.push(makeGraphTab("CP", "CPC", [cp_all_processor_usage], cpc_ids, true, true));
    tabs.push(makeGraphTab("IFL", "CPC", [ifl_all_processor_usage], cpc_ids, true, true));
    tabs.push(makeGraphTab("ICF", "CPC", [icf_all_processor_usage], cpc_ids, true, true));
    tabs.push(makeGraphTab("IIP", "CPC", [iip_all_processor_usage], cpc_ids, true, true));

    tabs.push(makeGraphTab("Channel", "CPC", [channel_usage], cpc_ids, true, true));

    // DPM
    tabs.push(makeGraphTab("Network", "CPC", [await new MainframeMetrics.network_usage().init()], cpc_ids, true, true));
    tabs.push(makeGraphTab("Storage", "CPC", [await new MainframeMetrics.storage_usage().init()], cpc_ids, true, true));
    tabs.push(makeGraphTab("Accelerator", "CPC", [await new MainframeMetrics.accelerator_usage().init()], cpc_ids, true, true));
    tabs.push(makeGraphTab("Crypto", "CPC", [await new MainframeMetrics.crypto_usage().init()], cpc_ids, true, true));

    tabs.push(makeGraphTab("Power", "CPC", [power_usage], cpc_ids, true));

    this.page = new Page(title, tabs);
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

    let processor_usage = await new MainframeMetrics.lpar_processor_usage().init();
    //processor_usage.aggregationMetricWrap();

    // CPU
    this.itemId ?
      tabs.push(makeGraphTab("CPU", "LPAR", [processor_usage], item_ids, true))
      :
      tabs.push(makeParentGraphTab("CPU", "LPAR", [processor_usage], item_ids, true, 'CPC', 'cpc'));

    //this.itemId ?
    //tabs.push(makeGraphTab("Processor", "LPAR", [cp_processor_usage, ifl_processor_usage, icf_processor_usage,iip_processor_usage], item_ids, true))
    //:
    //tabs.push(makeParentGraphTab("Processor", "LPAR", [cp_processor_usage, ifl_processor_usage, icf_processor_usage,iip_processor_usage], item_ids, true, 'CPC', 'cpc'))

    if (!this.itemId || CpcMode != "dpm") {
      // CP
      let cp_processor_usage = await new MainframeMetrics.cp_processor_usage().init();
      //cp_processor_usage.aggregationMetricWrap();
      let ifl_processor_usage = await new MainframeMetrics.ifl_processor_usage().init();
      //ifl_processor_usage.aggregationMetricWrap();
      let icf_processor_usage = await new MainframeMetrics.icf_processor_usage().init();
      //icf_processor_usage.aggregationMetricWrap();
      let iip_processor_usage = await new MainframeMetrics.iip_processor_usage().init();
      //iip_processor_usage.aggregationMetricWrap();

      this.itemId ?
        tabs.push(makeGraphTab("CP", "LPAR", [cp_processor_usage], item_ids, true))
        :
        tabs.push(makeParentGraphTab("CP", "LPAR", [cp_processor_usage], item_ids, true, 'CPC', 'cpc', true));

      this.itemId ?
        tabs.push(makeGraphTab("IFL", "LPAR", [ifl_processor_usage], item_ids, true))
        :
        tabs.push(makeParentGraphTab("IFL", "LPAR", [ifl_processor_usage], item_ids, true, 'CPC', 'cpc', true));

      this.itemId ?
        tabs.push(makeGraphTab("ICF", "LPAR", [icf_processor_usage], item_ids, true))
        :
        tabs.push(makeParentGraphTab("ICF", "LPAR", [icf_processor_usage], item_ids, true, 'CPC', 'cpc', true));


      this.itemId ?
        tabs.push(makeGraphTab("IIP", "LPAR", [iip_processor_usage], item_ids, true))
        :
        tabs.push(makeParentGraphTab("IIP", "LPAR", [iip_processor_usage], item_ids, true, 'CPC', 'cpc', true));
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

      let networkTab: Tab = this.itemId ?
        makeGraphTab("Adapter", "LPAR", [await new MainframeMetrics.network_usage().init()], item_ids, true)
        :
        makeParentGraphTab("Adapter", "LPAR", [await new MainframeMetrics.network_usage().init()], item_ids, true, 'CPC', 'cpc', true);

      tabs.push({
        title: 'Network',
        content: [],
        subTabs: [
          await networkTab,
          await makeParentGraphTab("In", "NIC", [await new MainframeMetrics.nic_bytes_received().init()], nics.map(item => item.item_id), true, 'LPAR', 'lpar', true),
          await makeParentGraphTab("Out", "NIC", [await new MainframeMetrics.nic_bytes_sent().init()], nics.map(item => item.item_id), true, 'LPAR', 'lpar', true),
        ],
      });

      this.itemId ?
        tabs.push(makeGraphTab("Storage", "LPAR", [await new MainframeMetrics.storage_usage().init()], item_ids, true))
        :
        tabs.push(makeParentGraphTab("Storage", "LPAR", [await new MainframeMetrics.storage_usage().init()], item_ids, true, 'CPC', 'cpc', true));

      this.itemId ?
        tabs.push(makeGraphTab("Accelerator", "LPAR", [await new MainframeMetrics.accelerator_usage().init()], item_ids, true))
        :
        tabs.push(makeParentGraphTab("Accelerator", "LPAR", [await new MainframeMetrics.accelerator_usage().init()], item_ids, true, 'CPC', 'cpc', true));

      this.itemId ?
        tabs.push(makeGraphTab("Crypto", "LPAR", [await new MainframeMetrics.crypto_usage().init()], item_ids, true))
        :
        tabs.push(makeParentGraphTab("Crypto", "LPAR", [await new MainframeMetrics.crypto_usage().init()], item_ids, true, 'CPC', 'cpc', true));

    }

    this.page = new Page(title, tabs);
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

    let restingTabs: Tab[] = [];

    let adapter_usage = await new MainframeMetrics.single_adapter_usage().init();
    let adapterFamilyMap = await generateAdapterFamilyMap();
    let netSubtabs: Tab[] = [];
    let storageSubtabs: Tab[] = [];

    for (let ad in adapterFamilyConfiguration) {
      if (adapterFamilyConfiguration[ad]["type"] == "network") {
        const AdapterFamilyName = adapterFamilyConfiguration[ad]["name"];
        const result = adapters.filter((word) => ad == adapterFamilyMap[word.item_id.toString()]);
        let adapterConfKeys = [];
        if (adapterFamilyConfiguration[ad]["configuration"].length) {
          adapterConfKeys = adapterFamilyConfiguration[ad]["configuration"];
        } else {
          adapterConfKeys = MainframeTableKeys.adapter;
        }
        if (result.length) {
          this.itemId ?
            netSubtabs.push(makeGraphTab(AdapterFamilyName, AdapterFamilyName, [adapter_usage], result.map(item => item.item_id), true))
            :
            netSubtabs.push(makeParentGraphTab(AdapterFamilyName, AdapterFamilyName, [adapter_usage], result.map(item => item.item_id), true, 'CPC', 'cpc'));
        }

      } else if (adapterFamilyConfiguration[ad]["type"] == "storage") {
        const AdapterFamilyName = adapterFamilyConfiguration[ad]["name"];
        const result = adapters.filter((word) => ad == adapterFamilyMap[word.item_id.toString()]);
        if (result.length) {
          this.itemId ?
            storageSubtabs.push(makeGraphTab(AdapterFamilyName, AdapterFamilyName, [adapter_usage], result.map(item => item.item_id), true))
            :
            storageSubtabs.push(makeParentGraphTab(AdapterFamilyName, AdapterFamilyName, [adapter_usage], result.map(item => item.item_id), true, 'CPC', 'cpc'));
        }

      }
      else {
        const AdapterFamilyName = adapterFamilyConfiguration[ad]["name"];
        const result = adapters.filter((word) => ad == adapterFamilyMap[word.item_id.toString()]);
        if (result.length) {
          this.itemId ?
            restingTabs.push(makeGraphTab(AdapterFamilyName, AdapterFamilyName, [adapter_usage], result.map(item => item.item_id), true))
            :
            restingTabs.push(makeParentGraphTab(AdapterFamilyName, AdapterFamilyName, [adapter_usage], result.map(item => item.item_id), true, 'CPC', 'cpc'));
        }
      }

    }

    let tabs: Tab[] = [];

    tabs.push({
      title: 'Network',
      content: [],
      subTabs: [
        ...netSubtabs,
      ],
    });

    tabs.push({
      title: "Storage",
      content: [],
      subTabs: [
        ...storageSubtabs,
      ]
    });

    tabs = [
      ...tabs,
      ...restingTabs,
    ];

    this.page = new Page(title, tabs);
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

    let tabs: Tab[] = [];

    let nic_bytes_received = await new MainframeMetrics.nic_bytes_received().init();
    tabs.push(makeParentGraphTab("In", "NIC", [nic_bytes_received], nic_ids, true, 'LPAR', 'lpar'));

    let nic_bytes_sent = await new MainframeMetrics.nic_bytes_sent().init();
    tabs.push(makeParentGraphTab("Out", "NIC", [nic_bytes_sent], nic_ids, true, 'LPAR', 'lpar'));

    this.page = new Page(title, tabs);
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

    let tabs: Tab[] = [];

    let channel_usage = await new MainframeMetrics.single_channel_usage().init();
    //channel_usage.aggregationMetricWrap();

    this.itemId ?
      tabs.push(makeGraphTab("Channel", "Channel", [channel_usage], cpc_ids, true))
      :
      tabs.push(makeParentGraphTab("Channel", "Channel", [channel_usage], cpc_ids, true, 'CPC', 'cpc'));

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class MainframeProcessortotalPage extends MainframeTotalPage {
  title: string = 'Total';
  withItemId: boolean = true;
  itemId: string;

  async getPage() {
    let title = 'IBM Z Mainframe Processor Total';

    let tabs: Tab[] = [];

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


    let processor_usage = await new MainframeMetrics.processor_usage().init();
    //processor_usage.aggregationMetricWrap();

    this.itemId ?
      tabs.push(makeGraphTab("Usage", "Processor", [processor_usage], ids, true))
      :
      tabs.push(makeParentGraphTab("Usage", "Processor", [processor_usage], ids, true, 'CPC', 'cpc'));

    let smt_usage = await new MainframeMetrics.smt_usage().init();
    //smt_usage.aggregationMetricWrap();

    this.itemId ?
      tabs.push(makeGraphTab("SMT", "Processor", [smt_usage], ids, true))
      :
      tabs.push(makeParentGraphTab("SMT", "Processor", [smt_usage], ids, true, 'CPC', 'cpc'));

    let thread_0_usage = await new MainframeMetrics.thread_0_usage().init();
    //thread_0_usage.aggregationMetricWrap();

    this.itemId ?
      tabs.push(makeGraphTab("Thread 0", "Processor", [thread_0_usage], ids, true))
      :
      tabs.push(makeParentGraphTab("Thread 0", "Processor", [thread_0_usage], ids, true, 'CPC', 'cpc'));

    let thread_1_usage = await new MainframeMetrics.thread_1_usage().init();
    //thread_1_usage.aggregationMetricWrap();

    this.itemId ?
      tabs.push(makeGraphTab("Thread 1", "Processor", [thread_1_usage], ids, true))
      :
      tabs.push(makeParentGraphTab("Thread 1", "Processor", [thread_1_usage], ids, true, 'CPC', 'cpc'));

    this.page = new Page(title, tabs);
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
    let tabs: Tab[] = [];


    tabs.push({
      title: 'CPU',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new MainframeMetrics.cpc_processor_usage().init()
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'Shared',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new MainframeMetrics.all_shared_processor_usage().init(),
            await new MainframeMetrics.ifl_shared_processor_usage().init(),
            await new MainframeMetrics.icf_shared_processor_usage().init(),
            await new MainframeMetrics.iip_shared_processor_usage().init(),
            await new MainframeMetrics.aap_shared_processor_usage().init(),
          ],
          uuids: [this.itemId],
          skipNull: true,
          aggregated: false,
        } as FourGraphBox,
      ],
    });

    let cpcIdClassMap = await generateCpcModeMap();
    const CpcMode = cpcIdClassMap[this.itemId];
    if (CpcMode != "dpm") {
      tabs.push({
        title: 'Dedicated',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              await new MainframeMetrics.all_dedicated_processor_usage().init(),
              await new MainframeMetrics.ifl_dedicated_processor_usage().init(),
              await new MainframeMetrics.icf_dedicated_processor_usage().init(),
              await new MainframeMetrics.iip_dedicated_processor_usage().init(),
              await new MainframeMetrics.aap_dedicated_processor_usage().init(),
            ],
            uuids: [this.itemId],
            skipNull: true,
            aggregated: false,
          } as FourGraphBox,
        ],
      });
    }
    let cp_all_processor_usage = await new MainframeMetrics.cp_all_processor_usage().init();
    //cp_all_processor_usage.aggregationMetricWrap();
    let ifl_all_processor_usage = await new MainframeMetrics.ifl_all_processor_usage().init();
    //ifl_all_processor_usage.aggregationMetricWrap();
    let icf_all_processor_usage = await new MainframeMetrics.icf_all_processor_usage().init();
    //icf_all_processor_usage.aggregationMetricWrap();
    let iip_all_processor_usage = await new MainframeMetrics.iip_all_processor_usage().init();
    //iip_all_processor_usage.aggregationMetricWrap();

    tabs.push({
      title: 'Processor',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            cp_all_processor_usage,
            ifl_all_processor_usage,
            icf_all_processor_usage,
            iip_all_processor_usage,
          ],
          uuids: [this.itemId],
          skipNull: true,
          aggregated: false,
        } as FourGraphBox,
      ],
    });

    this.page = new Page(title, tabs);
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
    let tabs: Tab[] = [];

    tabs.push({
      title: 'Channel',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new MainframeMetrics.channel_usage().init()
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });


    this.page = new Page(title, tabs);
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
    let tabs: Tab[] = [];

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
    let netSubtabs: Tab[] = [];
    let storageSubtabs: Tab[] = [];
    let adapter_usage = await new MainframeMetrics.single_adapter_usage().init();

    for (let ad in adapterFamilyConfiguration) {
      if (adapterFamilyConfiguration[ad]["type"] == "network") {
        const AdapterFamilyName = adapterFamilyConfiguration[ad]["name"];
        const result = adapters.filter((word) => ad == adapterFamilyMap[word.item_id.toString()]);
        if (result.length) {
          this.itemId ?
            netSubtabs.push(makeGraphTab(AdapterFamilyName, AdapterFamilyName, [adapter_usage], result.map(item => item.item_id), true))
            :
            netSubtabs.push(makeParentGraphTab(AdapterFamilyName, AdapterFamilyName, [adapter_usage], result.map(item => item.item_id), true, 'CPC', 'cpc'));
        }

      }

      if (adapterFamilyConfiguration[ad]["type"] == "storage") {
        const AdapterFamilyName = adapterFamilyConfiguration[ad]["name"];
        const result = adapters.filter((word) => ad == adapterFamilyMap[word.item_id.toString()]);
        if (result.length) {
          this.itemId ?
            storageSubtabs.push(makeGraphTab(AdapterFamilyName, AdapterFamilyName, [adapter_usage], result.map(item => item.item_id), true))
            :
            storageSubtabs.push(makeParentGraphTab(AdapterFamilyName, AdapterFamilyName, [adapter_usage], result.map(item => item.item_id), true, 'CPC', 'cpc'));
        }

      }

    }

    tabs.push({
      title: 'Network',
      content: [],
      subTabs: [
        {
          title: 'CPC',
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [
                await new MainframeMetrics.network_usage().init()
              ],
              uuids: [this.itemId],
              aggregated: false,
            } as FourGraphBox,
          ],
        },
        ...netSubtabs,
      ],
    });

    tabs.push({
      title: "Storage",
      content: [],
      subTabs: [
        {
          title: 'CPC',
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [
                await new MainframeMetrics.storage_usage().init()
              ],
              uuids: [this.itemId],
              aggregated: false,
            } as FourGraphBox,
          ],
        },
        ...storageSubtabs,
      ]
    });
    tabs.push({
      title: 'Accelerator',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new MainframeMetrics.accelerator_usage().init()
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'Crypto',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new MainframeMetrics.crypto_usage().init()
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });

    this.page = new Page(title, tabs);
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
    let tabs: Tab[] = [];

    tabs.push({
      title: 'Power',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new MainframeMetrics.power_consumption_watts().init()
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });


    this.page = new Page(title, tabs);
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
    let tabs: Tab[] = [];


    tabs.push({
      title: 'CPU',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new MainframeMetrics.lpar_processor_usage().init()
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });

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

      tabs.push({
        title: 'Network',
        content: [],
        subTabs: [
          {
            title: 'Adapter',
            content: [
              {
                type: BOX_TYPE.FourGraphBox,
                metrics: [
                  await new MainframeMetrics.network_usage().init()
                ],
                uuids: [this.itemId],
                aggregated: false,
              } as FourGraphBox,
            ],
          },
          await makeParentGraphTab("In", "NIC", [await new MainframeMetrics.nic_bytes_received().init()], nics.map(item => item.item_id), true, 'LPAR', 'lpar'),
          await makeParentGraphTab("Out", "NIC", [await new MainframeMetrics.nic_bytes_sent().init()], nics.map(item => item.item_id), true, 'LPAR', 'lpar'),

        ],
      });

      tabs.push({
        title: 'Storage',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              await new MainframeMetrics.storage_usage().init()
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox,
        ],
      });
      tabs.push({
        title: 'Accelerator',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              await new MainframeMetrics.accelerator_usage().init()
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox,
        ],
      });
      tabs.push({
        title: 'Crypto',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              await new MainframeMetrics.crypto_usage().init()
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox,
        ],
      });

    } else {

      tabs.push({
        title: 'z/VM Paging',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              await new MainframeMetrics.zvm_paging_rate().init()
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox,
        ],
      });
      tabs.push({
        title: 'Processor',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              await new MainframeMetrics.cp_processor_usage().init(),
              await new MainframeMetrics.ifl_processor_usage().init(),
              await new MainframeMetrics.icf_processor_usage().init(),
              await new MainframeMetrics.iip_processor_usage().init(),
            ],
            uuids: [this.itemId],
            aggregated: false,
            skipNull: true,
          } as FourGraphBox,
        ],
      });
      tabs.push({
        title: 'CP',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              await new MainframeMetrics.cp_processor_usage().init()
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox,
        ],
      });
      tabs.push({
        title: 'IFL',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              await new MainframeMetrics.ifl_processor_usage().init()
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox,
        ],
      });
      tabs.push({
        title: 'ICF',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              await new MainframeMetrics.icf_processor_usage().init()
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox,
        ],
      });
      tabs.push({
        title: 'IIP',
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              await new MainframeMetrics.iip_processor_usage().init()
            ],
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox,
        ],
      });

    }

    this.page = new Page(title, tabs);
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
    let tabs: Tab[] = [];


    tabs.push({
      title: 'Usage',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new MainframeMetrics.single_channel_usage().init()
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });

    this.page = new Page(title, tabs);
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
    let tabs: Tab[] = [];


    tabs.push({
      title: 'Usage',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new MainframeMetrics.single_adapter_usage().init()
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });

    this.page = new Page(title, tabs);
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
    let tabs: Tab[] = [];

    tabs.push({
      title: 'In',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new MainframeMetrics.nic_bytes_received().init()
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'Out',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new MainframeMetrics.nic_bytes_sent().init()
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });

    this.page = new Page(title, tabs);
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
    let tabs: Tab[] = [];


    tabs.push({
      title: 'Usage',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new MainframeMetrics.processor_usage().init()
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'SMT',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new MainframeMetrics.smt_usage().init()
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'Thread 0',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new MainframeMetrics.thread_0_usage().init()
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });
    tabs.push({
      title: 'Thread 1',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            await new MainframeMetrics.thread_1_usage().init()
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class MainframeMetrics {


  static Metric = class extends Metric {
    subsystem: string;
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'cpc_processor_usage';
    order: number = 2;
    color = Color.metric.primary;

    init() {
      let hwTypeKey = HwTypeKey.MAINFRAME;

      const metric = MetricsWrapper.getMetric(ClassKey.VIRTUALIZATION, hwTypeKey, this.subsystem, this.metric);
      if (metric) {
        Object.assign(this, metric);
      }

      return this;
    }

    // NOTE..
    aggregationMetricWrap() {
      this.aggregate = METRIC_AGGREGATE.items;
      this.type = CHART_TYPE.area;
      this.stacked = true;
    }
  };

  //
  // CPC
  //
  static cpc_processor_usage = class extends this.Metric {
    subsystem: string = 'cpc';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'cpc_processor_usage';
    order: number = 2;
    color = Color.metric.primary;
  };
  static channel_usage = class extends this.Metric {
    subsystem: string = 'cpc';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'channel_usage';
    order: number = 2;
    color = Color.metric.primary;
  };
  static power_consumption_watts = class extends this.Metric {
    subsystem: string = 'cpc';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'power_consumption_watts';
    order: number = 2;
    color = Color.metric.primary;
  };
  //
  // DPM
  static network_usage = class extends this.Metric {
    subsystem: string = 'cpc';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'network_usage';
    order: number = 2;
    color = CP_COLOR;
  };
  static storage_usage = class extends this.Metric {
    subsystem: string = 'cpc';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'storage_usage';
    order: number = 2;
    color = CP_COLOR;
  };
  static accelerator_usage = class extends this.Metric {
    subsystem: string = 'cpc';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'accelerator_usage';
    order: number = 2;
    color = CP_COLOR;
  };
  static crypto_usage = class extends this.Metric {
    subsystem: string = 'cpc';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'crypto_usage';
    order: number = 2;
    color = CP_COLOR;
  };
  //
  // Processor usage per type
  static cp_shared_processor_usage = class extends this.Metric {
    subsystem: string = 'cpc';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'cp_shared_processor_usage';
    order: number = 2;
    color = CP_COLOR;
  };
  static cp_dedicated_processor_usage = class extends this.Metric {
    subsystem: string = 'cpc';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'cp_dedicated_processor_usage';
    order: number = 2;
    color = CP_COLOR;
  };
  static ifl_shared_processor_usage = class extends this.Metric {
    subsystem: string = 'cpc';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'ifl_shared_processor_usage';
    order: number = 2;
    color = IFL_COLOR;
  };
  static ifl_dedicated_processor_usage = class extends this.Metric {
    subsystem: string = 'cpc';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'ifl_dedicated_processor_usage';
    order: number = 2;
    color = IFL_COLOR;
  };
  static icf_shared_processor_usage = class extends this.Metric {
    subsystem: string = 'cpc';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'icf_shared_processor_usage';
    order: number = 2;
    color = ICF_COLOR;
  };
  static icf_dedicated_processor_usage = class extends this.Metric {
    subsystem: string = 'cpc';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'icf_dedicated_processor_usage';
    order: number = 2;
    color = ICF_COLOR;
  };
  static iip_shared_processor_usage = class extends this.Metric {
    subsystem: string = 'cpc';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'iip_shared_processor_usage';
    order: number = 2;
    color = IIP_COLOR;
  };
  static iip_dedicated_processor_usage = class extends this.Metric {
    subsystem: string = 'cpc';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'iip_dedicated_processor_usage';
    order: number = 2;
    color = IIP_COLOR;
  };
  static aap_shared_processor_usage = class extends this.Metric {
    subsystem: string = 'cpc';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'aap_shared_processor_usage';
    order: number = 2;
    color = AAP_COLOR;
  };
  static aap_dedicated_processor_usage = class extends this.Metric {
    subsystem: string = 'cpc';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'aap_dedicated_processor_usage';
    order: number = 2;
    color = AAP_COLOR;
  };
  // Sum
  static all_shared_processor_usage = class extends this.Metric {
    subsystem: string = 'cpc';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'all_shared_processor_usage';
    order: number = 2;
    color = Color.metric.primary;
  };
  static all_dedicated_processor_usage = class extends this.Metric {
    subsystem: string = 'cpc';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'all_dedicated_processor_usage';
    order: number = 2;
    color = Color.metric.primary;
  };
  //
  // All processor usage / type
  static cp_all_processor_usage = class extends this.Metric {
    subsystem: string = 'cpc';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'cp_all_processor_usage';
    order: number = 2;
    color = CP_COLOR;
  };
  static ifl_all_processor_usage = class extends this.Metric {
    subsystem: string = 'cpc';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'ifl_all_processor_usage';
    order: number = 2;
    color = IFL_COLOR;
  };
  static icf_all_processor_usage = class extends this.Metric {
    subsystem: string = 'cpc';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'icf_all_processor_usage';
    order: number = 2;
    color = ICF_COLOR;
  };
  static iip_all_processor_usage = class extends this.Metric {
    subsystem: string = 'cpc';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'iip_all_processor_usage';
    order: number = 2;
    color = IIP_COLOR;
  };
  //
  // LPAR
  //
  static lpar_processor_usage = class extends this.Metric {
    subsystem: string = 'lpar';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'processor_usage';
    order: number = 2;
    color = Color.metric.primary;
  };
  static zvm_paging_rate = class extends this.Metric {
    subsystem: string = 'lpar';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'zvm_paging_rate';
    order: number = 2;
    color = Color.metric.primary;
  };
  static cp_processor_usage = class extends this.Metric {
    subsystem: string = 'lpar';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'cp_processor_usage';
    order: number = 2;
    color = Color.metric.primary;
  };
  static ifl_processor_usage = class extends this.Metric {
    subsystem: string = 'lpar';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'ifl_processor_usage';
    order: number = 2;
    color = Color.metric.primary;
  };
  static icf_processor_usage = class extends this.Metric {
    subsystem: string = 'lpar';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'icf_processor_usage';
    order: number = 2;
    color = Color.metric.primary;
  };
  static iip_processor_usage = class extends this.Metric {
    subsystem: string = 'lpar';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'iip_processor_usage';
    order: number = 2;
    color = Color.metric.primary;
  };
  //
  // Channel
  //
  static single_channel_usage = class extends this.Metric {
    subsystem: string = 'channel';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'channel_usage';
    order: number = 2;
    color = Color.metric.primary;
  };
  //
  // Adapter
  //
  static single_adapter_usage = class extends this.Metric {
    subsystem: string = 'adapter';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'adapter_usage';
    order: number = 2;
    color = Color.metric.primary;
  };
  //
  // NIC
  //
  static nic_bytes_sent = class extends this.Metric {
    subsystem: string = 'nic';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'bytes_per_second_sent';
    order: number = 2;
    color = Color.metric.network.throughput.write;
  };
  static nic_bytes_received = class extends this.Metric {
    subsystem: string = 'nic';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'bytes_per_second_received';
    order: number = 2;
    color = Color.metric.network.throughput.read;
  };
  //
  // Processor
  //
  static processor_usage = class extends this.Metric {
    subsystem: string = 'processor';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'processor_usage';
    order: number = 2;
    color = Color.metric.primary;
  };
  static smt_usage = class extends this.Metric {
    subsystem: string = 'processor';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'smt_usage';
    order: number = 2;
    color = Color.metric.primary;
  };
  static thread_0_usage = class extends this.Metric {
    subsystem: string = 'processor';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'thread_0_usage';
    order: number = 2;
    color = Color.metric.primary;
  };
  static thread_1_usage = class extends this.Metric {
    subsystem: string = 'processor';
    type: ChartType = CHART_TYPE.line;
    stacked: boolean = false;
    metric: string = 'thread_1_usage';
    order: number = 2;
    color = Color.metric.primary;
  };
}


