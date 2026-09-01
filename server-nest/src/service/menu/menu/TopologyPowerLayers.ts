/**
 * Targets:
 * - reusable power topology layers - per subsytem
 * - general method to create topology
 * - LAYER DATASTRUCTURE: source Sybsystem - id* - target Subsystem - id[]
 *
 *
 * TODO:
 * - define connections of elements connected to virtual network
 * - validation: every layer is iterable on all levels up to id
 *
 * Handling targets:
 * - generate layer
 *    - fetch data = 1 DB call
 *    - data transformation into layer type
 * - layer -> id[] representation for fast checks
 */
import { getDataSource } from '@xormon/config/dataSource';
import { ItemProperty } from '@xormon/entity/itemProperty.entity';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import {
  TopologyRequest,
} from '@xormon/common/pageResponse.dto';
import { Request } from 'express';



export enum PowerTSubsystems {
  SERVER = 'server',
  LPAR = 'lpar',
  VIOS = 'vios',
  CLIENT_NETWORK_ADAPTER = 'client_network_adapter',
  VIRTUAL_NETWORK = 'virtual_network',
  VIRTUAL_SWITCH = 'virtual_switch',
  TRUNK = 'sea_trunk',
  SEA = 'sea_cfg',
  ETHERNET_ADAPTER = 'sea_physical',
}

const SERVER = PowerTSubsystems.SERVER;
const LPAR = PowerTSubsystems.LPAR;
const VIOS = PowerTSubsystems.VIOS;
const CLIENT_NETWORK_ADAPTER = PowerTSubsystems.CLIENT_NETWORK_ADAPTER;
const VIRTUAL_NETWORK = PowerTSubsystems.VIRTUAL_NETWORK;
const VIRTUAL_SWITCH = PowerTSubsystems.VIRTUAL_SWITCH;
const TRUNK = PowerTSubsystems.TRUNK;
const SEA = PowerTSubsystems.SEA;
const ETHERNET_ADAPTER = PowerTSubsystems.ETHERNET_ADAPTER;

/**
 * Standardized configuration names with ID of related item
 */
enum relationPropertyName {
  SERVER = 'server',
  LPAR = 'related_lpar',
  VIOS = 'related_vios',
  VIRTUAL_NETWORK = 'related_virtual_network',
  VIRTUAL_SWITCH = 'related_virtual_switch',
  TRUNK = 'related_trunk',
  SEA = 'related_sea',
  ETHERNET_ADAPTER = 'related_ethernet_adapter',
}

/**
 * Schematic map template
 * Template can be used to verify that every node HAS expected data connections.
 * == consistence verification
 *
 * TODO: 2 layer nesting -> then source layer subsys conveys target -> topology type + subsys definition => layer generated
 * TODO: nesting target for translation -> automated topology from raw trees
 */
const templateVLAN = {};
templateVLAN[SERVER] = [
  LPAR,
  VIOS,
  VIRTUAL_SWITCH,
  ETHERNET_ADAPTER,
];
templateVLAN[LPAR] = [
  CLIENT_NETWORK_ADAPTER
];
templateVLAN[CLIENT_NETWORK_ADAPTER] = [
  VIRTUAL_SWITCH,
  VIRTUAL_NETWORK
];
templateVLAN[VIRTUAL_SWITCH] = [
  CLIENT_NETWORK_ADAPTER,
  VIRTUAL_NETWORK,
  TRUNK,
];
templateVLAN[VIRTUAL_NETWORK] = [
  VIRTUAL_SWITCH,
  CLIENT_NETWORK_ADAPTER
];
templateVLAN[TRUNK] = [
  VIRTUAL_SWITCH,
  VIRTUAL_NETWORK,
  VIOS,
  SEA
];
templateVLAN[VIOS] = [
  TRUNK,
  ETHERNET_ADAPTER,
  SEA
];
templateVLAN[SEA] = [
  TRUNK,
  ETHERNET_ADAPTER
];



/**
 * Only to shorten find block, processing of these results are also similar.
 * This might be removed later
 */
async function dbGetBasicData(dbCollectorData: {
  hwType: string,
  subsystem: string,
  parentId?: string,
  confSubsysTargetNames?: string[],
  parentDetail?: boolean,
}): Promise<ObjectItem[]> {
  //console.log(dbCollectorData.parentId);
  //console.log(dbCollectorData.confSubsysTargetNames);

  return await getDataSource().getRepository(ObjectItem).find({
    where: {
      hw_type: dbCollectorData.hwType,
      subsystem: dbCollectorData.subsystem,
      properties: dbCollectorData.confSubsysTargetNames?.length > 0
        ?
        dbCollectorData.confSubsysTargetNames.map(
          item => {
            return {
              property_name: item,
            };
          }) : undefined,
      parents: dbCollectorData.parentId ? {
        parent: dbCollectorData.parentId,
      } : undefined,
    },
    relations: dbCollectorData.confSubsysTargetNames?.length > 0
      ? {
        properties: true
      } : undefined,

  });
}


/**
 * Raw Data
 */
class RawMappings {
  rawMappings = {};

  /**
   * init based on target template
   */
  constructor(
    template: Record<string, string[]>
  ) {
    for (const subsys of Object.keys(template)) {
      //console.log(subsys);
      if (!this.rawMappings.hasOwnProperty(subsys)) {
        this.rawMappings[subsys] = {};
      }

      for (const targetSubsys of template[subsys]) {
        //console.log("  ", targetSubsys);
        this.rawMappings[subsys][targetSubsys] = {};

        if (!this.rawMappings.hasOwnProperty(targetSubsys)) {
          this.rawMappings[targetSubsys] = {};
        }
        this.rawMappings[targetSubsys][subsys] = {};

      }
    }
  }

  flushData() {
    this.rawMappings = {};
  }

  private checkInitNode(
    sourceSubsys: PowerTSubsystems,
    targetSubsys: PowerTSubsystems,
    sourceSubsysID
  ) {
    if (!Array.isArray(this.rawMappings[sourceSubsys][targetSubsys][sourceSubsysID])) {
      //console.log("INIT:", sourceSubsys, targetSubsys);
      this.rawMappings[sourceSubsys][targetSubsys][sourceSubsysID] = [];
    }
  }

  private addSubsysConnection(
    sourceSubsys: PowerTSubsystems,
    targetSubsys: PowerTSubsystems,
    sourceSubsysID,
    targetSubsysID
  ) {
    this.checkInitNode(sourceSubsys, targetSubsys, sourceSubsysID);
    // following should be used only during development TODO / or do not use array
    if (!this.rawMappings[sourceSubsys][targetSubsys][sourceSubsysID].includes(targetSubsysID)) {
      this.rawMappings[sourceSubsys][targetSubsys][sourceSubsysID].push(targetSubsysID);
    }
    else {
      //console.log("REPETITION!");
    }
  }

  public addBothsidedSubsysConnections(
    sourceSubsys: PowerTSubsystems,
    targetSubsys: PowerTSubsystems,
    sourceSubsysID,
    targetSubsysID
  ) {
    this.addSubsysConnection(sourceSubsys, targetSubsys, sourceSubsysID, targetSubsysID);
    this.addSubsysConnection(targetSubsys, sourceSubsys, targetSubsysID, sourceSubsysID);
  }

}

/**
 * Idea: set structural modifiables + secondary extensibles for layer
 * = VLAN layer - generate VLAN key, fill with ids
 *
 * TODO:
 * ? Lock subsys extension after layer gets generated
 * abstract Layer, generation function -> customized Layer class -> composite
 * consistent filling of rawMappings + subsystemIdNames
 * rawMappings[sourceSystem][targetSystem][sourceID][TargetID]
 *
 */
class LayersVirtualNetworkSEA {
  // data
  public subsystemIdNames = {};
  public rawMappings = new RawMappings(templateVLAN);
  // NOTE: current state: client_network_adapter (id=unique) = virtualethernet (id=LocationCode, has page)
  // only helpers -> TODO: merge and remove
  // ~ id equivalence
  public cnaLocationMap = {};
  public virtualEthernets = {};
  public seaLocationMap = {};
  public knownVSwitchTranslate = {};
  public knownVSwitchIDTranslate = {};
  // reason: cna - tagged VLAN ID - Tag VLAN ID - trunk
  // cna sees tagged VLAN ID
  // trunk sees tagged
  private VLANTagMask = {};
  // constraints
  private serverId: string;
  private level: string;
  private request?: Request;
  private topologyRequest: TopologyRequest;

  constructor(
    level,
    topologyRequest,
    serverId?,
    request?,
  ) {
    this.serverId = serverId;
    this.request = request;
    this.level = level;
    this.topologyRequest = topologyRequest;
    this.knownVSwitchTranslate = {};
    this.knownVSwitchIDTranslate = {};

    // TODO: extract
    this.subsystemIdNames[SERVER] = {};
    this.subsystemIdNames[LPAR] = {};
    this.subsystemIdNames[VIOS] = {};
    this.subsystemIdNames[CLIENT_NETWORK_ADAPTER] = {};
    this.subsystemIdNames[VIRTUAL_SWITCH] = {};
    this.subsystemIdNames[VIRTUAL_NETWORK] = {};
    this.subsystemIdNames[TRUNK] = {};
    this.subsystemIdNames[SEA] = {};
    this.subsystemIdNames[ETHERNET_ADAPTER] = {};
  }

  private serverUniqueVSwitchID(serverUUID: string, vswitchId: string) {
    return `${serverUUID}-vsw-${vswitchId}`;
  }
  private serverUniqueVLANID(serverUUID: string, vswitchId: string, vlanId: string) {
    return `${serverUUID}-vsw-${vswitchId}-vlan-${vlanId}`;
  }

  /**
   * [[ Server/LPAR ]] - Server/CNA - Server/vSwitch - VIOS/Trunk - VIOS/SEA - Server/REA
   *
   * TODO: filter out VIOSs
   */
  async generateLPARLayer() {
    const serverId = this.serverId;
    const request = this.request;

    let allServers = await dbGetBasicData({ hwType: "power", subsystem: "server" });

    if (serverId) {
      allServers = allServers.filter(item => item.item_id == serverId);
    }

    let allLparItems = await getDataSource().getRepository(ObjectItem).find({
      relations: {
        parents: {
          _parent: true
        },
        properties: true,
      },
      where: {
        hw_type: 'power',
        subsystem: 'vm',
        parents: serverId ? {
          parent: serverId,
        } : undefined,
      },
      withDeleted: true,
    });

    if (request) {
      allServers = await ACLCheck.filterObjectItemsWithRequest(request, allServers);
      allLparItems = await ACLCheck.filterObjectItemsWithRequest(request, allLparItems);
    };

    for (const server of allServers) {
      this.subsystemIdNames[SERVER][server.item_id] = server.alias ? server.alias : server.label;
    }

    for (const lpar of allLparItems) {
      // LPAR level = allow only current LPAR
      //if (this.level == 'lpar') {
      //  if (lpar.item_id != this.topologyRequest.item_id) {
      //    continue;
      //  }
      //}
      // map servers
      // collect labels
      let serverId = lpar.parents.filter(par => par._parent.subsystem == 'server')?.[0]?.parent;
      if (!serverId) {
        console.log(`Missing server parent for ${lpar.item_id}`);
        continue;
      }

      const lparType = lpar.properties.filter(property => property.property_name == "PartitionType")[0]?.property_value;
      if (lparType && lparType == 'Virtual IO Server') {
        this.rawMappings.addBothsidedSubsysConnections(SERVER, VIOS, serverId, lpar.item_id);
        //this.rawMappings.addBothsidedSubsysConnections(SERVER, LPAR, serverId, lpar.item_id);
      }
      else {
        this.rawMappings.addBothsidedSubsysConnections(SERVER, LPAR, serverId, lpar.item_id);
      }
      this.subsystemIdNames[LPAR][lpar.item_id] = lpar.alias ? lpar.alias : lpar.label;
    }
  }

  /**
   * Client Network Adapters, Virtual Switch
   *
   * Server/LPAR - [[ Server/CNA - Server/vSwitch ]] - VIOS/Trunk - VIOS/SEA - Server/REA
   *
   */
  async generateVirtualNetworkLayer() {
    const virtualNetworks: ObjectItem[] = await getDataSource().getRepository(ObjectItem).find({
      where: {
        hw_type: 'power',
        subsystem: 'virtual_network',
        properties: [
          {
            property_name: "NetworkVLANID",
          },
          {
            property_name: "VswitchID",
          },
        ],
        parents: this.serverId ? {
          parent: this.serverId,
        } : undefined,
      },
      relations: {
        properties: true,
        parents: {
          _parent: true
        },
      },
      withDeleted: true,
    });

    for (const vNet of virtualNetworks) {
      const serverUUID = vNet.parents.filter(parent => parent._parent.subsystem == "server")?.[0]?._parent?.item_id;
      if (!serverUUID) {
        console.log(`Missing server parent for ${vNet.item_id}`);
        continue;
      }
      const vlanId = vNet.properties.filter(property => property.property_name == "NetworkVLANID")[0]?.property_value;
      if (!vlanId) {
        continue;
      }
      const vswitchId = vNet.properties.filter(property => property.property_name == "VswitchID")[0]?.property_value;
      if (!vswitchId) {
        continue;
      }
      const connectedVSwitchUUID = this.serverUniqueVSwitchID(serverUUID, vswitchId);
      const vlanUUID = this.serverUniqueVLANID(serverUUID, vswitchId, vlanId);

      this.subsystemIdNames[VIRTUAL_NETWORK][vlanUUID] = vNet.alias ? vNet.alias : vNet.label;
      this.subsystemIdNames[VIRTUAL_NETWORK][vlanUUID] = vlanId ? `${this.subsystemIdNames[VIRTUAL_NETWORK][vlanUUID]} (${vlanId})` : this.subsystemIdNames[VIRTUAL_NETWORK][vlanUUID];
      this.rawMappings.addBothsidedSubsysConnections(VIRTUAL_NETWORK, VIRTUAL_SWITCH, vlanUUID, connectedVSwitchUUID);
      this.rawMappings.addBothsidedSubsysConnections(SERVER, VIRTUAL_SWITCH, serverUUID, connectedVSwitchUUID);
    }

  }

  async generateClientNetworkAdapterLayer() {

    const cnas: ObjectItem[] = await getDataSource().getRepository(ObjectItem).find({
      where: {
        hw_type: 'power',
        subsystem: 'client_network_adapter',
        properties: [
          {
            property_name: relationPropertyName.VIRTUAL_SWITCH,
          },
          {
            property_name: relationPropertyName.LPAR,
          },
          {
            property_name: "LocationCode",
          },
          {
            property_name: "VirtualSwitchID",
          },
          {
            property_name: "PortVLANID",
          },
        ],
        parents: this.serverId ? {
          parent: this.serverId,
        } : undefined,
      },
      relations: {
        properties: true,
        parents: {
          _parent: true
        },
      },
      withDeleted: true,
    });

    const virtualEthernetAdapters: ObjectItem[] = await dbGetBasicData({
      hwType: "power",
      subsystem: "virtualethernet",
      parentId: this.serverId,
    });

    for (const virtEth of virtualEthernetAdapters) {
      this.virtualEthernets[virtEth.item_id] = true;
    }

    for (const cna of cnas) {
      const serverUUID = cna.parents.filter(parent => parent._parent.subsystem == "server")?.[0]?._parent?.item_id;
      if (!serverUUID) {
        console.log(`Missing server parent for ${cna.item_id}`);
        continue;
      }

      const vswitch_atomid = cna.properties.filter(property => property.property_name == relationPropertyName.VIRTUAL_SWITCH)[0]?.property_value;
      const vswitch_id = cna.properties.filter(property => property.property_name == "VirtualSwitchID")[0]?.property_value;

      const PVID = cna.properties.filter(property => property.property_name == "PortVLANID")[0]?.property_value;
      if (!PVID) {
        // TODO: check alternative connection
        console.log(`Missing VLAN for ${cna.item_id}`);
        continue;
      }

      const vlanUUID = this.serverUniqueVLANID(serverUUID, vswitch_id, PVID);

      const vswitch_server_unique_uuid = this.serverUniqueVSwitchID(serverUUID, vswitch_id);

      const lparId = cna.properties.filter(property => property.property_name == relationPropertyName.LPAR)[0]?.property_value;
      if (!(lparId in this.subsystemIdNames[LPAR])) {
        continue;
      }

      this.rawMappings.addBothsidedSubsysConnections(LPAR, CLIENT_NETWORK_ADAPTER, lparId, cna.item_id);
      this.rawMappings.addBothsidedSubsysConnections(CLIENT_NETWORK_ADAPTER, VIRTUAL_SWITCH, cna.item_id, vswitch_server_unique_uuid);
      this.rawMappings.addBothsidedSubsysConnections(CLIENT_NETWORK_ADAPTER, VIRTUAL_NETWORK, cna.item_id, vlanUUID);

      this.cnaLocationMap[cna.item_id] = cna.properties.filter(property => property.property_name == "LocationCode")[0]?.property_value;

      this.subsystemIdNames[VIRTUAL_SWITCH][vswitch_server_unique_uuid] = vswitch_server_unique_uuid;
      this.subsystemIdNames[CLIENT_NETWORK_ADAPTER][cna.item_id] = cna.alias ? cna.alias : cna.label;
    }


  }


  async generateVirtualSwitchLayer() {

    const vswitches = await getDataSource().getRepository(ObjectItem).find({
      where: {
        hw_type: 'power',
        subsystem: 'virtual_switch',
        properties: [
          {
            property_name: "SwitchID",
          },
        ],
        parents: this.serverId ? {
          parent: this.serverId,
        } : undefined,
      },
      relations: {
        properties: true,
        parents: {
          _parent: true
        },
      },
      withDeleted: true,
    });

    for (const vswitch of vswitches) {
      const serverUUID = vswitch.parents.filter(parent => parent._parent.subsystem == "server")?.[0]?._parent?.item_id;
      if (!serverUUID) {
        console.log(`Missing server parent for ${vswitch.item_id}`);
        continue;
      }
      const vswitch_id = vswitch.properties.filter(property => property.property_name == "SwitchID")[0]?.property_value;
      if (!vswitch_id) {
        console.log(`Missing vswitch_id for ${vswitch.item_id}`);
        continue;
      }
      const vSwitchUUID = this.serverUniqueVSwitchID(serverUUID, vswitch_id);

      // ~ is mapped
      if (this.subsystemIdNames[VIRTUAL_SWITCH][vSwitchUUID]) {
        this.knownVSwitchTranslate[vswitch.item_id] = vSwitchUUID;
        this.knownVSwitchIDTranslate[vswitch.item_id] = vswitch_id;
        this.subsystemIdNames[VIRTUAL_SWITCH][vSwitchUUID] = vswitch.alias ? vswitch.alias : vswitch.label;
      }
    }

  }


  /**
   *
   * - SEA Trunk - SEA
   * - SEA Trunk - VIOS
   *
   * Server/LPAR - Server/CNA - Server/vSwitch - [[ VIOS/Trunk - VIOS/SEA ]] - Server/REA
   *
   */
  async generateSEATrunkLayer() {
    const bridges = await dbGetBasicData({
      hwType: "power",
      subsystem: "sea_trunk",
      parentId: this.serverId,
      confSubsysTargetNames: [
        relationPropertyName.VIOS,
        relationPropertyName.VIRTUAL_SWITCH,
        "PortVLANID",
        "TaggedVLANIDs",
      ]
    });
    for (const bridge of bridges) {
      if (!bridge.properties.filter(property => property.property_name == relationPropertyName.VIRTUAL_SWITCH).length) {
        continue;
      }
      const vswitch_id = bridge.properties.filter(property => property.property_name == relationPropertyName.VIRTUAL_SWITCH)[0]?.property_value;

      if (!(vswitch_id in this.knownVSwitchIDTranslate)) {
        console.log("Unknown vswitch_id! ", vswitch_id);
        //console.log(this.knownVSwitchIDTranslate);
        continue;
      }

      const vswitchUUID = this.knownVSwitchIDTranslate[vswitch_id];

      if (!bridge.properties.filter(property => property.property_name == relationPropertyName.VIOS).length) {
        continue;
      }
      const viosId = bridge.properties.filter(property => property.property_name == relationPropertyName.VIOS)[0]?.property_value;
      const PVID = bridge.properties.filter(property => property.property_name == "PortVLANID")[0]?.property_value;
      if (!PVID) {
        // TODO: check alternative connection
        console.log(`Missing VLAN for ${bridge.item_id}`);
        continue;
      }
      const serverUUID = this.rawMappings.rawMappings[VIOS][SERVER][viosId]?.[0];
      if (!serverUUID) {
        continue;
      }
      const vlanUUID = this.serverUniqueVLANID(serverUUID, vswitch_id, PVID);
      const TaggedVLANIDsSTRING = bridge.properties.filter(property => property.property_name == "TaggedVLANIDs")[0]?.property_value;
      if (!TaggedVLANIDsSTRING) {
        console.log(`Missing TaggedVLANIDs for ${bridge.item_id}`);
        continue;
      }
      const TaggedVLANIDs = TaggedVLANIDsSTRING.split(" ");
      for (const taggedVLAN of TaggedVLANIDs) {
        const vlanUUID = this.serverUniqueVLANID(serverUUID, vswitchUUID, taggedVLAN);
        if (vlanUUID in this.subsystemIdNames[VIRTUAL_NETWORK]) {
          //this.subsystemIdNames[VIRTUAL_NETWORK][vlanUUID] = `${this.subsystemIdNames[VIRTUAL_NETWORK][vlanUUID]} / ${PVID}`;
          this.rawMappings.addBothsidedSubsysConnections(TRUNK, VIRTUAL_NETWORK, bridge.item_id, vlanUUID);
        }
      }
    }


    const trunks = await dbGetBasicData({
      hwType: "power",
      subsystem: "sea_trunk",
      parentId: this.serverId,
      confSubsysTargetNames: [
        relationPropertyName.SEA,
        relationPropertyName.VIRTUAL_SWITCH,
        relationPropertyName.VIOS,
        "PortVLANID",
      ]
    });

    for (const trunk of trunks) {
      if (!trunk.properties.filter(property => property.property_name == relationPropertyName.VIRTUAL_SWITCH).length) {
        continue;
      }
      const vswitch_id = trunk.properties.filter(property => property.property_name == relationPropertyName.VIRTUAL_SWITCH)[0]?.property_value;
      if (!(vswitch_id in this.knownVSwitchIDTranslate)) {
        console.log("Unknown vswitch_id! ", vswitch_id);
        //console.log(this.knownVSwitchIDTranslate);
        continue;
      }
      const vswitchNum = this.knownVSwitchIDTranslate[vswitch_id];
      const vswitchUUID = this.knownVSwitchTranslate[vswitch_id]
      if (!trunk.properties.filter(property => property.property_name == relationPropertyName.SEA).length) {
        continue;
      }
      const seaId = trunk.properties.filter(property => property.property_name == relationPropertyName.SEA)[0]?.property_value;

      if (!trunk.properties.filter(property => property.property_name == relationPropertyName.VIOS).length) {
        continue;
      }
      const viosId = trunk.properties.filter(property => property.property_name == relationPropertyName.VIOS)[0]?.property_value;


      const PVID = trunk.properties.filter(property => property.property_name == "PortVLANID")[0]?.property_value;
      if (!PVID) {
        // TODO: check alternative connection
        console.log(`Missing VLAN for ${trunk.item_id}`);
        continue;
      }
      const serverUUID = this.rawMappings.rawMappings[VIOS][SERVER][viosId]?.[0];
      if (!serverUUID) {
        continue;
      }
      const vlanUUID = this.serverUniqueVLANID(serverUUID, vswitchNum, PVID);

      //----------------------------------

      this.rawMappings.addBothsidedSubsysConnections(VIRTUAL_SWITCH, TRUNK, vswitchUUID, trunk.item_id);
      this.rawMappings.addBothsidedSubsysConnections(VIOS, TRUNK, viosId, trunk.item_id);
      this.rawMappings.addBothsidedSubsysConnections(VIOS, SEA, viosId, seaId);
      this.rawMappings.addBothsidedSubsysConnections(SEA, TRUNK, seaId, trunk.item_id);
      this.rawMappings.addBothsidedSubsysConnections(TRUNK, VIRTUAL_NETWORK, trunk.item_id, vlanUUID);

      this.subsystemIdNames[VIOS][viosId] = viosId;
      this.subsystemIdNames[SEA][seaId] = seaId;
      this.subsystemIdNames[TRUNK][trunk.item_id] = trunk.alias ? trunk.alias : trunk.label;
      this.subsystemIdNames[TRUNK][trunk.item_id] = `${this.subsystemIdNames[TRUNK][trunk.item_id]} (${PVID})`;
    }

    const seaItems = await dbGetBasicData({
      hwType: "power",
      subsystem: "sea_cfg",
      parentId: this.serverId,
      confSubsysTargetNames: [
        relationPropertyName.ETHERNET_ADAPTER,
        "LocationCode",
      ]
    });
    // TODO: fox workaround -> modify select
    const seaItemsAll = await dbGetBasicData({
      hwType: "power",
      subsystem: "sea_cfg",
      parentId: this.serverId,
    });

    for (const seaItem of seaItems) {
      if (this.subsystemIdNames[SEA][seaItem.item_id]) {
        this.subsystemIdNames[SEA][seaItem.item_id] = seaItem.alias ? seaItem.alias : seaItem.label;

        const ethernetAdapterId = seaItem.properties.filter(property => property.property_name == relationPropertyName.ETHERNET_ADAPTER)[0]?.property_value;
        // NOTE: 1:1 - might need rework (eg HA)
        this.rawMappings.addBothsidedSubsysConnections(SEA, ETHERNET_ADAPTER, seaItem.item_id, ethernetAdapterId);

        this.subsystemIdNames[ETHERNET_ADAPTER][ethernetAdapterId] = ethernetAdapterId;

        this.seaLocationMap[seaItem.item_id] = seaItem.properties.filter(property => property.property_name == "LocationCode")[0]?.property_value;

      }
    }

    for (const seaItem of seaItemsAll) {
      if (this.subsystemIdNames[SEA][seaItem.item_id]) {
        this.subsystemIdNames[SEA][seaItem.item_id] = seaItem.alias ? seaItem.alias : seaItem.label;
      }
    }

    // These are LPARs! Usage is based on connectivity, getting only names
    const viosItems = await dbGetBasicData({
      hwType: "power",
      subsystem: "vm",
      parentId: this.serverId,
    });

    for (const vios of viosItems) {
      if (this.subsystemIdNames[VIOS][vios.item_id]) {
        this.subsystemIdNames[VIOS][vios.item_id] = vios.alias ? vios.alias : vios.label;
      }
    }

  }

  /**
   *
   * SEA - Ethernet Adapter
   *
   * Server/LPAR - Server/CNA - Server/vSwitch - VIOS/Trunk - VIOS/SEA - [[ Server/REA ]]
   *
   */
  async generateEthernetAdapterLayer() {

    const ethItems = await getDataSource().getRepository(ObjectItem).find({
      where: {
        hw_type: 'power',
        subsystem: 'sea_physical',
        properties: {
          property_name: relationPropertyName.VIOS,
        },
        parents: this.serverId ? {
          parent: this.serverId,
        } : undefined,
      },
      relations: {
        properties: true,
        parents: {
          _parent: true
        }
      },
      withDeleted: true,
    });

    for (const ethItem of ethItems) {
      const parentServerId = ethItem.parents.filter(parent => parent._parent.subsystem == "server")?.[0]?._parent?.item_id;
      if (!parentServerId) {
        console.log(`Missing server parent for ${ethItem.item_id}`);
        continue;
      }

      this.rawMappings.addBothsidedSubsysConnections(SERVER, ETHERNET_ADAPTER, parentServerId, ethItem.item_id);
      this.subsystemIdNames[ETHERNET_ADAPTER][ethItem.item_id] = ethItem.alias ? ethItem.alias : ethItem.label;

      if (!ethItem.properties.filter(property => property.property_name == relationPropertyName.VIOS).length) {
        continue;
      }
      const viosId = ethItem.properties.filter(property => property.property_name == relationPropertyName.VIOS)[0]?.property_value;

      this.rawMappings.addBothsidedSubsysConnections(VIOS, ETHERNET_ADAPTER, viosId, ethItem.item_id);
    }

  }

}

/**
 * TODO:
 * - subsystemIdNames -> subsysIdProps - minimal properties
 * - remove necessity of cnaLocationMap, seaLocationMap, virtualEthernets -> make part of minimal props
 * -> extract layers
 * -> Layer Factories
 */
export async function loadSEAData(
  serverId: string,
  level: string,//'all' | 'lpar' | 'vios',
  topologyRequest: TopologyRequest,
  request?: Request,
) {

  const LayersSEA = new LayersVirtualNetworkSEA(
    level,
    topologyRequest,
    serverId,
    request,
  );

  await LayersSEA.generateLPARLayer();
  await LayersSEA.generateVirtualNetworkLayer();
  await LayersSEA.generateClientNetworkAdapterLayer();
  await LayersSEA.generateVirtualSwitchLayer();
  await LayersSEA.generateSEATrunkLayer();
  await LayersSEA.generateEthernetAdapterLayer();

  let subsystemIdNames = LayersSEA.subsystemIdNames;
  let rawMappings = LayersSEA.rawMappings.rawMappings;

  let cnaLocationMap = LayersSEA.cnaLocationMap;
  let virtualEthernets = LayersSEA.virtualEthernets;
  let seaLocationMap = LayersSEA.seaLocationMap;


  return {
    'rawMappings': rawMappings,
    'subsystemIdNames': subsystemIdNames,
    // below - could be unnecessary
    'cnaLocationMap': cnaLocationMap,
    'seaLocationMap': seaLocationMap,
    'virtualEthernets': virtualEthernets,
  };
}



