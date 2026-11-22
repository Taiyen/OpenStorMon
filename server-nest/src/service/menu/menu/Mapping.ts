import { getDataSource } from '@xormon/config/dataSource';
import { ItemRelation } from '@entity/itemRelation.entity';
import { StorageMapping } from '@entity/storageMapping.entity';
import { Architecture } from '@xormon/service/architecture/Architecture';
import { ITableColumn, Table } from './Table';
import { URL } from './URL';
import { HtmlTextBox, Tab, TableBox, TopologyBox, TopologyItem, TopologyRequestBox } from '@dto/pageResponse.dto';
import { ItemGroupWrapper } from '@xormon/service/custom_group/ItemGroupWrapper';
import { CustomGroupWrapper } from '@xormon/service/custom_group/CustomGroupWrapper';
import { Item } from '@dto/architecture.dto';
import { HwTypeKey } from '@const/hwTypeKey.constants';
import { ObjectItem } from '@entity/objectItem.entity';
import { In } from 'typeorm';
import { Topology } from './Topology';
import { BOX_TYPE } from '@const/pageResponse.constants';
import { License } from '@xormon/config/License';
import { Request } from 'express';
import { ClassKey } from "../../../common/constants/class.constants";

export enum MappingType {
  storage = 'storage',
  server = 'server',
}

interface IMapping {
  source_id?: string;
  source_label?: string;
  source_hw_type?: string;
  item_id: string;
  hw_type: string;
  subsystem?: string;
  label: string;
  wwn: string;
}

interface IParent {
  item_id: string;
  hw_type: string;
  subsystem: string;
  label: string;
  child: string;
}

export class Mapping {
  private mappings: IMapping[];
  private agentMapping: { [agent_id: string]: string; } = {};
  private agentSourceItems: ObjectItem[] = [];

  private storageMappingRepository = getDataSource().getRepository(StorageMapping);
  private itemRelationsRepository = getDataSource().getRepository(ItemRelation);

  constructor(
    private itemId: string,
    private type: MappingType,
    private hwType?: HwTypeKey) { }

  async getMapping() {
    if (this.type == MappingType.storage) {

      let queryBuilder = this.storageMappingRepository
        .createQueryBuilder('storage_mappings')
        .select(['object_items.item_id as item_id', 'object_items.hw_type as hw_type', 'object_items.label as label', 'storage_mappings2.wwn as wwn', 'object_items2.label as source_label', 'object_items2.hw_type as source_hw_type', 'object_items2.item_id as source_id'])
        .innerJoin('storage_mappings', 'storage_mappings2', 'storage_mappings.wwn = UPPER(storage_mappings2.wwn) OR storage_mappings.wwn = LOWER(storage_mappings2.wwn)')
        .innerJoin('object_items', 'object_items', 'storage_mappings2.item_id = object_items.item_id')
        .innerJoin('object_items', 'object_items2', 'storage_mappings.item_id = object_items2.item_id');

      if (this.itemId) {
        queryBuilder.where('object_items.subsystem = \'volume\' and storage_mappings.item_id = :item_id', { item_id: this.itemId });
      } else {
        const items = await getDataSource().getRepository(ObjectItem).find({
          where: {
            hw_type: this.hwType,
            subsystem: In(['vm', 'lpar'])
          }, relations: {
            agent: true
          }
        });
        const agentIds: string[] = [];
        items.forEach(item => {
          if (item.agent) {
            this.agentMapping[item.agent.agent_id] = item.item_id;
            this.agentSourceItems.push(item);
            agentIds.push(item.agent.agent_id);
          }
        });
        if (agentIds.length > 0) {
          queryBuilder.where('object_items.subsystem = \'volume\' and storage_mappings.item_id IN (:...itemIds)', { itemIds: agentIds });
        } else {
          queryBuilder.where('object_items.subsystem = \'volume\' and object_items2.hw_type = :hw_type', { hw_type: this.hwType });
        }
      }

      this.mappings = await queryBuilder.getRawMany();

      if (this.agentMapping) {
        this.mappings.forEach(mapping => {
          if (this.agentMapping[mapping.source_id]) {
            const sourceItem = this.agentSourceItems.find(item => item.item_id === this.agentMapping[mapping.source_id]);
            if (sourceItem) {
              mapping.source_label = sourceItem.label;
              mapping.source_hw_type = sourceItem.hw_type;
              mapping.source_id = sourceItem.item_id;
            }
          }
        });
      }

    } else if (this.type == MappingType.server) {
      if (this.itemId) {

        this.mappings = await this.storageMappingRepository
          .createQueryBuilder()
          .select(['object_items2.item_id as source_id', 'object_items.item_id as item_id', 'object_items2.label as source_label', 'object_items2.hw_type as source_hw_type', 'object_items.hw_type as hw_type', 'object_items.subsystem as subsystem', 'object_items.label as label', 'storage_mappings.wwn'])
          .from(StorageMapping, 'storage_mappings')
          .innerJoin('storage_mappings', 'storage_mappings2', 'storage_mappings.wwn = storage_mappings2.wwn')
          .innerJoin('object_items', 'object_items', 'storage_mappings2.item_id = object_items.item_id')
          .innerJoin('object_items', 'object_items2', 'storage_mappings.item_id = object_items2.item_id')
          .where('storage_mappings.item_id != storage_mappings2.item_id and storage_mappings.item_id = :item_id', { item_id: this.itemId })
          .getRawMany();


        //this.mappings = await this.storageMappingRepository.query(
        //  "select oi2.item_id as source_id, oi.item_id as item_id, oi2.label as source_label, oi2.hw_type as source_hw_type, oi.hw_type as hw_type, oi.subsystem as subsytem, oi.label as label, sm.wwn from storage_mapping sm inner join storage_mapping sm2 on sm.wwn = sm2.wwn inner join object_items oi on sm2.item_id = oi.item_id inner join object_items oi2 on sm.item_id = oi2.item_id where sm.item_id != sm2.item_id and sm.item_id = '" +
        //  this.itemId +
        //  "'"
        //);
      } else {
        const hwTypes = (await Architecture.getHwTypes(false, 'storage')).map((hwType) => hwType.hw_type);

        this.mappings = await this.storageMappingRepository
          .createQueryBuilder()
          .select(['object_items2.item_id as source_id', 'object_items.item_id as item_id', 'object_items2.label as source_label', 'object_items2.hw_type as source_hw_type', 'object_items.hw_type as hw_type', 'object_items.subsystem as subsystem', 'object_items.label as label', 'storage_mappings.wwn'])
          .from(StorageMapping, 'storage_mappings')
          .innerJoin('storage_mappings', 'storage_mappings2', 'storage_mappings.wwn = storage_mappings2.wwn')
          .innerJoin('object_items', 'object_items', 'storage_mappings2.item_id = object_items.item_id')
          .innerJoin('object_items', 'object_items2', 'storage_mappings.item_id = object_items2.item_id')
          .where('storage_mappings.item_id != storage_mappings2.item_id and object_items2.subsystem = \'volume\' and object_items2.hw_type IN (:...hw_types)', { hw_types: hwTypes })
          .getRawMany();

        //this.mappings = await this.storageMappingRepository.query(
        //  'select oi2.item_id as source_id, oi.item_id as item_id, oi2.label as source_label, oi2.hw_type as source_hw_type, oi.hw_type as hw_type, oi.label as label, oi.subsystem as subsystem, sm.wwn from storage_mapping sm inner join storage_mapping sm2 on sm.wwn = sm2.wwn inner join object_items oi on sm2.item_id = oi.item_id inner join object_items oi2 on sm.item_id = oi2.item_id where sm.item_id != sm2.item_id and oi2.subsystem = \'volume\' and oi2.hw_type IN ' +
        //  dbArray
        //);
      }
    }
  }

  async isExists() {
    await this.getMapping();
    return this.mappings.length === 0 ? false : true;
  }

  async genTab(): Promise<Tab> {

    let tab: Tab = {
      title: this.type == MappingType.storage ? 'Volumes' : 'VMs',
      content: [],
      subTabs: []
    };

    tab.subTabs.push({
      title: 'Table',
      content: [await this.genTable()],
    });

    let content: Array<HtmlTextBox | TopologyRequestBox> = [];
    const isFree = !(await License.checkTechnology('power'));
    if (isFree) {
      content.push(
        Topology.getTopologyLicenseBox('IBM Power')
      );
    } else {
      content.push({
        type: BOX_TYPE.TopologyRequestBox,
        topologies: [{
          label: "Topology",
          type: "linux-volume",
          hw_type: 'vmware',
          item_id: this.itemId ? this.itemId : undefined
        }]
      } as TopologyRequestBox);
    }

    tab.subTabs.push({
      title: 'Topology',
      content: content,
    });

    const items: Item[] = this.mappings.map(mapping => {
      return {
        item_id: mapping.item_id,
        subsystem: mapping.subsystem,
        hw_type: mapping.hw_type,
        label: mapping.label
      };
    });

    const metrics = await ItemGroupWrapper.getMetricsByData({
      item_ids: items.map(item => item.item_id),
    }, MappingType.storage ? 'volume' : 'vm', undefined, MappingType.storage ? 'storage' : 'virtualization');

    for (const metric of metrics) {
      tab.subTabs.push(
        await CustomGroupWrapper.genTab(
          items,
          metric,
          MappingType.storage ? {
            label: 'Device',
            subsystem: 'device',
          } : undefined,
          MappingType.storage ? 'Volume' : 'VM',
          false,
          undefined,
          undefined,
          undefined,
          undefined, // let genTab auto-detect overrideInterval
          undefined, // hwType not available in mapping context
          undefined  // subsystem not available in mapping context
        )
      );
    }

    return tab;
  }

  async genTable() {
    await this.getMapping();
    if (this.mappings.length >= 1) {
      let mappedIds: string[];
      if (!this.itemId) {
        mappedIds = this.mappings.map((item) => item.source_id).concat(
          this.mappings.map((item) => item.item_id)
        );
      } else if (this.type === MappingType.server) {
        mappedIds = this.mappings.map((item) => item.source_id);
      } else {
        mappedIds = this.mappings.map((item) => item.item_id);
      }

      let mappingTable = new Table();
      if (this.type === MappingType.storage) {

        let parents: IParent[] = await this.itemRelationsRepository
          .createQueryBuilder('item_relations')
          .select(['object_items.item_id as item_id', 'object_items.hw_type as hw_type', 'object_items.subsystem as subsystem', 'object_items.label as label', 'item_relations.child as child'])
          .innerJoin('object_items', 'object_items', 'item_relations.parent = object_items.item_id')
          .where('item_relations.child IN (:...children)', { children: mappedIds })
          .getRawMany();

        //let parents: IParent[] = await this.itemRelationsRepository.query(
        //  'select oi.item_id, oi.hw_type, oi.subsystem, oi.label, ir.child from public.item_relations ir inner join object_items oi on ir.parent = oi.item_id where ir.child IN ' +
        //  dbArray
        //);

        if (!this.itemId) {
          mappingTable
            .addHeader({ value: 'Server' })
            .addHeader({ value: 'LPAR' });
        }

        mappingTable
          .addHeader({ value: 'Storage' })
          .addHeader({ value: 'Volume' })
          .addHeader({ value: 'Pool' })
          .addHeader({ value: 'Disk ID' });

        for (const mapping of this.mappings) {
          let device = parents.find((o) => o.child === mapping.item_id && o.subsystem === 'device');
          let pool = parents.find((o) => o.child === mapping.item_id && o.subsystem === 'pool');

          let columns: ITableColumn[] = [];
          let offset = 0;
          if (!this.itemId) {
            let server = parents.find((o) => o.child === mapping.source_id && o.subsystem === 'server');

            columns.push({ order: 0, value: server ? server.label : 'undefined' });
            columns.push({ order: 1, value: mapping.source_label, url: URL.generate(mapping.source_hw_type, 'vm', mapping.source_id) });
            offset = 2;
          }

          mappingTable.addRow(columns.concat([
            { order: 0, value: device ? device.label : 'undefined', url: device ? URL.generate(device.hw_type, 'device', device.item_id) : undefined },
            { order: 1, value: mapping.label, url: URL.generate(mapping.hw_type, 'volume', mapping.item_id) },
            { order: 2, value: pool ? pool.label : 'undefined', url: pool ? URL.generate(pool.hw_type, 'pool', pool.item_id) : undefined },
            { order: 3, value: mapping.wwn },
          ]));
        }
      } else if (this.type === MappingType.server) {

        let parents: IParent[] = await this.itemRelationsRepository
          .createQueryBuilder()
          .select(['oi.item_id', 'oi.hw_type', 'oi.subsystem', 'oi.label', 'ir.child'])
          .from(ItemRelation, 'item_relations')
          .innerJoin('object_items', 'object_items', 'item_relations.parent = object_items.item_id')
          .where('item_relations.child IN (:...children)', { children: mappedIds })
          .getRawMany();

        //let parens: IParent[] = await this.itemRelationsRepository.query(
        //  'select oi.item_id, oi.hw_type, oi.subsystem, oi.label, ir.child from public.item_relations ir inner join object_items oi on ir.parent = oi.item_id where ir.child IN ' +
        //  dbArray
        //);

        mappingTable
          .addHeader({ value: 'Volume' })
          .addHeader({ value: 'Pool' })
          .addHeader({ value: 'Storage' })
          .addHeader({ value: 'Mapped Hw Type' })
          .addHeader({ value: 'Mapped subsystem' })
          .addHeader({ value: 'Name' });

        for (const mapping of this.mappings) {
          let device = parents.find((o) => o.child === mapping.source_id && o.subsystem === 'device');
          let pool = parents.find((o) => o.child === mapping.source_id && o.subsystem === 'pool');

          mappingTable.addRow([
            { order: 0, value: mapping.source_label, url: URL.generate(mapping.source_hw_type, 'volume', mapping.source_id) },
            { order: 1, value: pool ? pool.label : 'undefined', url: pool ? URL.generate(pool.hw_type, 'pool', pool.item_id) : undefined },
            { order: 2, value: device ? device.label : 'undefined' },
            { order: 3, value: mapping.hw_type },
            { order: 4, value: mapping.subsystem },
            { order: 5, value: mapping.label, url: URL.generate(mapping.hw_type, mapping.subsystem, mapping.item_id) },
          ]);
        }
      }

      return mappingTable.generateBox();
    } else {
      return null;
    }
  }

  static async vmwareTopologyMapping(req: Request, vcenterId?: string, vmId?: string): Promise<TableBox> {

    let id: string;
    let type: string = 'vcenter';
    if (vcenterId) {
      id = vcenterId;
      type = 'vcenter';
    } else if (vmId) {
      id = vmId;
      type = 'vm';
    }

    const topology = await Topology['vmware-vm-topology']({
      item_id: id ?? undefined, type: 'vmware-vm-topology'
    }, req);

    const transformToObject = (items: { id: string, label: string, url?: string, parent?: {}; }[]) => {
      let obj: { [key: string]: { id: string, label: string, url?: string, parent?: {}; }; } = {};
      for (const item of items) {
        obj[item.id] = item;
      }
      return obj;
    };

    let table = new Table();
    if (type === 'vcenter') {
      table.addHeader({ value: 'vCenter' });
    }

    table
      .addHeader({ value: 'VM' })
      .addHeader({ value: 'Datastore' })
      .addHeader({ value: 'Storage' })
      .addHeader({ value: 'Volume' });

    if (topology && topology.content?.[0]) {
      const content = topology.content?.[0] as TopologyBox;

      if (content.groups?.length > 0) {
        let datastores: { [key: string]: { id: string, label: string, url?: string, parent?: {}; }; } = {};
        const vcenters = content.groups.find(group => group.type === 'vcenter');
        for (const vcenter of vcenters.children) {
          Object.assign(datastores,
            transformToObject(vcenter.groups.find(group => group.type === 'datastore')?.children ?? [])
          );
        }

        let volumes: { [key: string]: { id: string, label: string, url?: string, parent?: { label: string; }; }; } = {};
        for (const storage of content.groups.find(group => group.type === 'volume')?.children ?? []) {
          Object.assign(
            volumes,
            transformToObject(storage.children.map(volume => {
              return {
                ...volume,
                parent: {
                  id: storage.id,
                  label: storage.label,
                  url: storage.url
                }
              };
            }))
          );
        }

        const connections: { [source: string]: string[]; } = {};
        for (const connection of content.connections ?? []) {

          if (connection.sourceType === 'volume') {
            const destination = connection.destinationId;
            connection.destinationId = connection.sourceId;
            connection.sourceId = destination;
          }

          if (!connections[connection.sourceId]) {
            connections[connection.sourceId] = [connection.destinationId];
          } else {
            connections[connection.sourceId].push(connection.destinationId);
          }
        }

        const processVm = (vm: TopologyItem, vcenter?: TopologyItem) => {
          if (!connections[vm.id]) {
            return;
          }

          for (const datastoreId of connections[vm.id]) {
            if (!connections[datastoreId]) {
              let row = [];
              let i = 0;
              if (type === 'vcenter') {
                row.push({ order: i, value: vcenter.label });
                i++;
              }
              row = row.concat(
                { order: i, value: vm.label, url: vm.url },
                { order: i + 1, value: datastores[datastoreId]?.label, url: datastores[datastoreId]?.url },
                { order: i + 2, value: "" },
                { order: i + 3, value: "" }
              );
              table.addRow(row);
              continue;
            }

            for (const volumeId of connections[datastoreId]) {
              let row = [];
              let i = 0;
              if (type === 'vcenter') {
                row.push({ order: i, value: vcenter.label });
                i++;
              }
              row = row.concat([
                { order: i, value: vm.label, url: vm.url },
                { order: i + 1, value: datastores[datastoreId]?.label, url: datastores[datastoreId]?.url },
                { order: i + 2, value: volumes[volumeId]?.parent?.label },
                { order: i + 3, value: volumes[volumeId]?.label, url: volumes[volumeId]?.url }
              ]);
              table.addRow(row);
            }
          }
        };

        if (type === 'vcenter') {
          for (const vcenter of vcenters.children) {
            const clusters = vcenter.groups.find(g => g.type === 'vm')?.children ?? [];
            for (const cluster of clusters) {
              for (const vm of cluster.children) {
                processVm(vm, vcenter);
              }
            }
          }
        } else if (type === 'vm') {
          for (const vm of vcenters.children) {
            processVm(vm);
          }
        }
      }
    }

    table.sortByIndex(1, false, true);
    table.setBoxExport("vmware-mapping");

    return table.generateBox();
  }

  static async getMappingTab(itemId: string) {
    // only virt now
    const item = (await getDataSource().getRepository(ObjectItem).findOne({
      where: {
        item_id: itemId,
      }, relations: {
        hw_type_entity: true,
        agent_host: {
          _agent: {
            mappings: true
          }
        },
        parents: {
          _parent: true
        },
        mappings: true
      }
    }));

    if (!item) {
      return null;
    }

    let wwnMapping: { [lunId: string]: string[]; } = {};
    const agentWwns = item.agent_host?._agent?.mappings?.map(mapping => mapping.wwn) ?? [];
    const wwns = item.mappings?.map(mapping => mapping.wwn) ?? [];

    for (const wwn of [...agentWwns, ...wwns]) {
      if (!wwnMapping[wwn]) {
        wwnMapping[wwn] = [];
      }
      wwnMapping[wwn].push(item.item_id);
    }

    const [storageItems, connections] = await Topology.handleStorageVolumes('vm', Object.keys(wwnMapping), wwnMapping, "Volume");
    let volumeIds: string[] = [];
    let volumeItems: Item[] = [];

    for (const storageItem of storageItems) {
      if (storageItem.children) {
        for (const child of storageItem.children) {
          volumeIds.push(child.id);
          volumeItems.push({
            item_id: child.id,
            label: child.label,
          });
        }
      }
    }

    if (volumeIds.length === 0) {
      return null;
    }

    let tab: Tab = {
      title: item.hw_type_entity?.class === 'storage' ? 'VMs' : 'Volumes',
      content: [],
      subTabs: []
    };

    const graphClass = item.hw_type_entity?.class === 'storage' ? ClassKey.VIRTUALIZATION : ClassKey.STORAGE;
    const graphSubsystem = item.hw_type_entity?.class === 'storage' ? 'vm' : 'volume';

    const metrics = await ItemGroupWrapper.getMetricsByData({
      item_ids: volumeIds,
    }, graphSubsystem, undefined, graphClass);

    for (const metric of metrics) {
      tab.subTabs.push(
        await CustomGroupWrapper.genTab(
          volumeItems,
          metric,
          graphClass === ClassKey.STORAGE ? {
            label: 'Device',
            subsystem: 'device',
          } : undefined,
          graphClass === ClassKey.STORAGE ? 'Volume' : 'VM',
          false,
          undefined,
          undefined,
          undefined,
          undefined, // let genTab auto-detect overrideInterval
          undefined, // hwType not available in mapping context
          undefined  // subsystem not available in mapping context
        )
      );
    }

    return tab;
  }
}
