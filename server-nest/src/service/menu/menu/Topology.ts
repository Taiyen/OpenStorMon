import { BOX_TYPE, TOPOLOGY_ITEM_TYPE } from '@xormon/common/constants/pageResponse.constants';
import {
  HtmlTextBox,
  Tab,
  TopologyBox,
  TopologyConnectionWwn,
  TopologyConnection,
  TopologyGroup,
  TopologyItem,
  TopologyRequest,
  TopologyRequestBox
} from '@xormon/common/pageResponse.dto';
import { Mode } from '@xormon/common/constants/topology.constants';
import { getDataSource } from '@xormon/config/dataSource';
import { ItemProperty } from '@xormon/entity/itemProperty.entity';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import { Crypto } from '@xormon/service/configuration/Crypto';
import { Request } from 'express';
import { Any, In, Not } from 'typeorm';
import { Mapping, MappingType } from './Mapping';
import { URL } from './URL';
import { MenuFolder, MenuItem } from "@xormon/common/menuResponse.dto";
import { Class } from "@xormon/entity/class.entity";
import { MetricsWrapper } from "../../metrics/MetricsWrapper";
import { ClassKey } from "@xormon/common/constants/class.constants";
import { createTopologyBuilder } from './TopologyBuilder';
import { createTopologyItemBuilder, TopologyItemBuilder } from './TopologyItemBuilder';
import { License } from "../../../config/License";
import { HwType } from "../../../entity/hwType.entity";
import { StorageMapping } from "../../../entity/storageMapping.entity";
import { ITopology, Storage } from "../../metrics/Classes";
import { PowerTSubsystems, loadSEAData } from './TopologyPowerLayers';
import { Subsystem } from "../../../entity/subsystem.entity";

interface LanTopologyPort {
  item_id: string;
  label: string;
  hw_type: string;
  connected_port: {
    item_id?: string;
    label: string;
  };
  connected_switch: {
    label: string;
    mac: string;
    item_id?: string;
  };
}

function isMacAddress(s: string): boolean {
  return /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(s);
}

// Normalizes Cisco port names for comparison: strips description suffix, abbreviates prefix, replaces / and . with -
// e.g. "GigabitEthernet0/1 [uplink]" and "Gi0-1" both normalize to "Gi0-1"
function normalizePortName(label: string): string {
  const portPart = label.split(' [')[0];
  return portPart
    .replace(/^TenGigabitEthernet/i, 'Te')
    .replace(/^GigabitEthernet/i,    'Gi')
    .replace(/^FastEthernet/i,       'Fa')
    .replace(/^Ethernet/i,           'Et')
    .replace(/\//g, '-')
    .replace(/\./g, '-');
}

export class Topology {
  public static DEFAULT_LIMIT = 100;

  static async getPage(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {
    if (Topology[topologyRequest.type]) {
      return await Topology[topologyRequest.type](topologyRequest, request);
    }

    return {
      title: 'Topology',
      content: [],
    };
  }

  static async getTopologyRequestTab(hwType: string, subsystem?: string, itemId?: string, tabLabel: string = 'Topology'): Promise<Tab> {
    const hwTypeDefinition = await getDataSource().getRepository(HwType).findOne({ where: { hw_type: hwType }, relations: { _class: true } });
    let content: Array<HtmlTextBox | TopologyRequestBox> = [];
    const isFree = !(await License.checkTechnology(hwType));
    if (isFree) {
      const technologyLabel = ['storage', 'san', 'lan', 'serversp', 'tape'].includes(hwTypeDefinition.class)
        ? hwTypeDefinition._class.label
        : hwTypeDefinition.label;

      content.push(
        Topology.getTopologyLicenseBox(technologyLabel)
      );
    } else {
      let topologies: ITopology = {};
      if (hwTypeDefinition.class === 'storage' && subsystem === 'volume') {
        // tmp workaround until we have per-subsystem topologies
        topologies = Storage.defaultVolumeTopologies;
      } else {
        topologies = MetricsWrapper.getTopologies(hwTypeDefinition.class as ClassKey, hwType, subsystem);
      }

      content.push({
        type: BOX_TYPE.TopologyRequestBox,
        topologies: Object.keys(topologies).map(key => {
          const value = topologies[key];
          return {
            label: typeof value === 'string' ? value : value.label,
            type: key,
            hw_type: hwType,
            item_id: itemId
          };
        })
      } as TopologyRequestBox);
    }

    return {
      title: tabLabel,
      content: content,
    };
  }

  static hasTopology(_class: ClassKey, hwType: string, subsystem?: string): boolean {
    return Object.keys(MetricsWrapper.getTopologies(_class, hwType, subsystem)).length > 0;
  }

  static getTopologyLicenseBox(technology: string): HtmlTextBox {
    return {
      type: BOX_TYPE.HtmlTextBox,
      html: `To view topology, you must have purchased XorMon <a href="https://xormon.com/support-ng.php">${technology} edition</a>.<br><a href="https://xormon.com/Topology.php">Topology examples</a>`,
    };
  }

  static async fabric(topologyRequest: TopologyRequest, request?: Request) {
    return await Topology['switch-switch'](topologyRequest, request);
  }

  static async 'kubernetes-storage'(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {
    const builder = createTopologyBuilder()
      .setLimit(Topology.DEFAULT_LIMIT);

    const clusterItems: TopologyItem[] = [];

    const item = topologyRequest.item_id
      ? await getDataSource().getRepository(ObjectItem).findOne({
        where: {
          item_id: topologyRequest.item_id
        }, relations: {
          parents: {
            _parent: true
          }
        }
      })
      : undefined;
    let clusterId: string = undefined;
    if (item) {
      if (item.subsystem === 'cluster') {
        clusterId = item.item_id;
      } else if (item.parents.findIndex(relation => relation._parent.subsystem === 'cluster') !== -1) {
        clusterId = item.parents.find(relation => relation._parent.subsystem === 'cluster').parent;
      }
    }

    let claims = await ACLCheck.filterObjectItemsWithRequest(request,
      await getDataSource().getRepository(ObjectItem).find({
        relations: {
          children: true,
          parents: {
            _parent: true
          }
        },
        where: [{
          hw_type: topologyRequest.hw_type,
          subsystem: 'persistentvolumeclaim',
          parents: {
            _parent: {
              subsystem: Not(In(['namespace', 'project'])),
            }
          }
        }]
      }));

    if (clusterId) {
      claims = claims.filter(claim => claim.parents.findIndex(relation => relation._parent.subsystem === 'cluster' && relation._parent.item_id === clusterId) !== -1);
    }
    if (item && item.subsystem !== 'cluster') {
      claims = claims.filter(claim => claim.parents.findIndex(relation => relation._parent.item_id === item.item_id) !== -1);
    }
    const pvIds = claims.flatMap(claim => claim.children.map(relation => relation.child));

    let clusters = await ACLCheck.filterObjectItemsWithRequest(request,
      await getDataSource()
        .getRepository(ObjectItem)
        .find({
          where: {
            hw_type: topologyRequest.hw_type,
            subsystem: 'cluster',
            item_id: clusterId
              ? clusterId
              : undefined,
            children: {
              _child: {
                subsystem: 'storageclass',
                children: {
                  child: Any(pvIds)
                }
              },
            },
          },
          relations: {
            children: {
              _child: {
                children: {
                  _child: true
                }
              },
            },
          },
        }));

    const subsystems = await getDataSource().getRepository(Subsystem).findBy({
      hw_type: topologyRequest.hw_type,
    })

    for (const cluster of clusters) {
      const clusterBuilder = createTopologyItemBuilder(cluster.label, cluster.item_id);

      let pvIds = cluster.children.flatMap(relation => relation._child.children.map(rel => rel._child.item_id));
      const clusterClaims = claims.filter(claim => claim.parents.findIndex(rel => rel.parent === cluster.item_id) !== -1);

      let persistentVolumesWithoutStorageClass = await ACLCheck.filterObjectItemsWithRequest(request,
        await getDataSource().getRepository(ObjectItem).find({
          where: {
            hw_type: topologyRequest.hw_type,
            subsystem: 'persistentvolume',
            parents: {
              parent: Any(clusterClaims.flatMap(claim => claim.item_id))
            },
            item_id: Not(In(pvIds))
          }, relations: {
            parents: true
          }
        }));

      const storageItems: TopologyItem[] = [];
      const items: TopologyItem[] = [];

      if (persistentVolumesWithoutStorageClass.length > 0) {
        cluster.children.push({
          _child: {
            label: 'Unclassified PVs',
            item_id: 'unclassified-pvs',
            children: persistentVolumesWithoutStorageClass.map(pv => ({
              _child: pv
            }))
          }
        } as any); // add dummy child to represent unclassified PVs
      }

      for (const relation of cluster.children) {

        const claimItems: TopologyItem[] = [];
        const volumeItems: TopologyItem[] = [];

        const storageClass = relation._child;
        const storageClassBuilder = createTopologyItemBuilder(storageClass.label, storageClass.item_id);

        for (const storageRelation of storageClass.children) {
          const pv = storageRelation._child;

          volumeItems.push(
            createTopologyItemBuilder(pv.label, pv.item_id, true)
              .build()
          );
        }

        const storageVolumeClaims = claims.filter(claim => claim.parents.findIndex(rel => rel.parent === storageClass.item_id) !== -1);
        for (const storageVolumeClaim of storageVolumeClaims) {
          const pvIds = storageVolumeClaim.children.map(relation => relation.child);
          claimItems.push(
            createTopologyItemBuilder(storageVolumeClaim.label, storageVolumeClaim.item_id, true).build()
          );
          pvIds.forEach(pvId => {
            builder.addConnection(
              pvId,
              storageVolumeClaim.item_id,
              'volume',
              'claim'
            );
          });
        }

        storageClassBuilder.addGroup({
          label: 'Volume',
          type: 'volume',
          children: volumeItems
        });

        storageClassBuilder.addGroup({
          label: 'Volume Claim',
          type: 'claim',
          children: claimItems
        });

        storageItems.push(
          storageClassBuilder.build()
        );
      }

      clusterBuilder.addGroup({
        label: 'Storage Class',
        type: 'storage',
        children: storageItems
      });

      let itemIds: string[] = [];
      for (const claim of clusterClaims) {
        for (const parentRelation of claim.parents) {
          const parent = parentRelation._parent;
          if (!parent || parent.subsystem === 'storageclass' || parent.subsystem === 'cluster') {
            continue;
          }

          if (!itemIds.includes(parent.item_id)) {
            const subsystem = subsystems.find(s => s.subsystem === parent.subsystem);
            items.push(
              createTopologyItemBuilder(`${`[${subsystem?.label}] ` || ''}${parent.label}`, parent.item_id, true).build()
            );
            itemIds.push(parent.item_id);
          }

          builder.addConnection(
            claim.item_id,
            parent.item_id,
            'claim',
            'item'
          );
        }
      }

      clusterBuilder.addGroup({
        label: 'Items',
        type: 'item',
        children: items
      });

      clusterItems.push(
        clusterBuilder.build()
      );
    }

    builder
      .addGroup('Cluster', 'cluster', clusterItems);

    builder.setExclude([Mode.PARENT]);

    const topology = await builder.build();

    return {
      title: 'Topology',
      content: [topology],
    };
  }

  static async 'nutanix-topology'(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {
    const builder = createTopologyBuilder()
      .setLimit(Topology.DEFAULT_LIMIT);

    try {
      const storagePoolItems: TopologyItem[] = [];
      const storageContainerItems: TopologyItem[] = [];
      const clusterItems: TopologyItem[] = [];
      const volumeGroupItems: TopologyItem[] = [];


      const item = topologyRequest.item_id
        ? await getDataSource().getRepository(ObjectItem).findOneBy({ item_id: topologyRequest.item_id })
        : undefined;

      let clusterIds: string[] = undefined;
      if (['vdisk', 'storage_container', 'storage_pool', 'volume_group'].includes(item?.subsystem)) {
        const clusters = await getDataSource().getRepository(ObjectItem).find({
          where: {
            subsystem: 'cluster',
            hw_type: 'nutanix',
            children: {
              child: item.item_id
            }
          }, relations: {
            children: true,
          }
        });
        clusterIds = clusters.map(i => i.item_id);
      }

      let clusters = await ACLCheck.filterObjectItemsWithRequest(request,
        await getDataSource()
          .getRepository(ObjectItem)
          .find({
            where: {
              hw_type: 'nutanix',
              subsystem: 'cluster',
              item_id: item?.subsystem === 'cluster'
                ? item.item_id
                : item?.subsystem === 'storage_container'
                  ? In(clusterIds)
                  : undefined,
              children: {
                _child: {
                  subsystem: 'vm',
                  item_id: item?.subsystem === 'vm' ? item.item_id : undefined,
                },
              },
            },
            relations: {
              children: {
                _child: true,
              },
            },
          }));

      const vmIds = clusters.flatMap(i => i.children.map(r => r._child.item_id));

      const storagePools = await ACLCheck.filterObjectItemsWithRequest(request,
        await getDataSource()
          .getRepository(ObjectItem)
          .find({
            where: {
              hw_type: 'nutanix',
              subsystem: 'storage_pool',
              children: {
                _child: {
                  subsystem: 'storage_container',
                }
              }
            }, relations: {
              children: {
                _child: true
              }
            }
          }));

      const storageContainerIds = storagePools.flatMap(i => i.children.map(r => r._child.item_id));

      const vdisks = await ACLCheck.filterObjectItemsWithRequest(request,
        await getDataSource()
          .getRepository(ObjectItem)
          .find({
            where: {
              hw_type: 'nutanix',
              subsystem: 'vdisk',
              item_id: item?.subsystem === 'vdisk' ? item.item_id : undefined,
              parents: {
                parent: Any([...storageContainerIds, ...vmIds])
              }
            },
            relations: {
              parents: {
                _parent: true,
              },
            },
          }));

      for (const storagePool of storagePools) {
        const poolBuilder = createTopologyItemBuilder(storagePool.label, storagePool.item_id, true);

        const storageContainers = storagePool.children.map(relation => relation._child);
        for (const storageContainer of storageContainers) {
          const containerBuilder = createTopologyItemBuilder(storageContainer.label, storageContainer.item_id);
          const virtualDisks = vdisks.filter((vdisk) => vdisk.parents.find((parent) => parent.parent === storageContainer.item_id));

          for (const vdisk of virtualDisks) {
            containerBuilder.addChild(
              createTopologyItemBuilder(vdisk.label, vdisk.item_id, true)
                .withUrl(new URL().generateFromObject(vdisk))
                .build()
            );

            const connectedVm = vdisk.parents.find((parent) => parent._parent.subsystem === 'vm')?._parent;
            if (connectedVm) {
              builder.addConnection(
                connectedVm.item_id,
                vdisk.item_id,
                'vm',
                'vdisk',
                0,
                false
              );
            }

            builder.addConnection(
              vdisk.item_id,
              storagePool.item_id,
              'vdisk',
              'storage_pool',
              0,
              false
            );
          }

          if (containerBuilder.toDebugObject().childrenCount > 0) {
            storageContainerItems.push(
              containerBuilder
                .withUrl(new URL().generateFromObject(storageContainer))
                .withChildrenLabel('Virtual Disk')
                .build()
            );
          }
        }

        storagePoolItems.push(
          poolBuilder
            .withUrl(new URL().generateFromObject(storagePool))
            .build()
        );
      }

      // Fetch volume groups connected to VMs in this topology
      const volumeGroups = vmIds.length > 0 || item?.subsystem === 'volume_group'
        ? await ACLCheck.filterObjectItemsWithRequest(request,
            await getDataSource()
              .getRepository(ObjectItem)
              .find({
                where: {
                  hw_type: 'nutanix',
                  subsystem: 'volume_group',
                  item_id: item?.subsystem === 'volume_group' ? item.item_id : undefined,
                  parents: item?.subsystem === 'volume_group' ? undefined : {
                    parent: Any(vmIds),
                  }
                },
                relations: {
                  parents: {
                    _parent: true,
                  },
                },
              }))
        : [];

      for (const vg of volumeGroups) {
        volumeGroupItems.push(
          createTopologyItemBuilder(vg.label, vg.item_id, true)
            .withUrl(new URL().generateFromObject(vg))
            .build()
        );

        // Connect VG to attached VMs
        const vmParents = vg.parents.filter(p => p._parent?.subsystem === 'vm');
        for (const vmParent of vmParents) {
          builder.addConnection(
            vmParent._parent.item_id,
            vg.item_id,
            'vm',
            'volumegroup',
            0,
            false
          );
        }
      }

      for (const cluster of clusters) {
        const clusterBuilder = createTopologyItemBuilder(cluster.label, cluster.item_id);

        for (const relation of cluster.children) {
          const vm = relation._child;
          if (!vm) continue;

          clusterBuilder.addChild(
            createTopologyItemBuilder(vm.label, vm.item_id, true)
              .withUrl(new URL().generateFromObject(vm))
              .build()
          );
        }

        if (clusterBuilder.toDebugObject().childrenCount > 0) {
          clusterItems.push(
            clusterBuilder
              .withUrl(new URL().generateFromObject(cluster))
              .withChildrenLabel('VM')
              .build()
          );
        }
      }

      builder
        .addGroup('Cluster', 'vm', clusterItems)
        .addGroup('Volume Group', 'volumegroup', volumeGroupItems)
        .addGroup('Storage Container', 'vdisk', storageContainerItems)
        .addGroup('Storage Pool', 'storage_pool', storagePoolItems)
        .setOrder([['vm'], ['volumegroup'], ['vdisk'], ['storage_pool']]);

      if (['storage_container', 'storage_pool', 'vdisk', 'vm', 'volume_group'].includes(item?.subsystem)) {
        builder.setExclude([Mode.PARENT]);
      }

      const topology = await builder.build();

      return {
        title: 'Topology',
        content: [topology],
      };

    } catch (error) {
      console.error('Failed to build topology:', error);

      const emptyTopology = await builder.build();
      return {
        title: 'Topology',
        content: [emptyTopology],
      };
    }
  }

  static async 'proxmox-topology'(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {
    const builder = createTopologyBuilder()
      .setLimit(Topology.DEFAULT_LIMIT);

    let item: ObjectItem = undefined;
    let nodeIds: string[] = undefined;
    if (topologyRequest.item_id) {
      item = await getDataSource().getRepository(ObjectItem).findOne({
        where: {
          item_id: topologyRequest.item_id
        }, relations: {
          parents: {
            _parent: true
          },
          children: {
            _child: true
          }
        }
      });
      if (item.subsystem === 'node') {
        nodeIds = [item.item_id];
      } else if (item.subsystem === 'vm' || item.subsystem === 'lxc' || item.subsystem === 'storage') {
        nodeIds = item.parents.filter(relation => relation._parent?.subsystem === 'node').map((relation) => relation._parent.item_id);
      } else if (item.subsystem === 'cluster') {
        nodeIds = item.children.filter(relation => relation._child?.subsystem === 'node').map((relation) => relation._child.item_id);
      }
    }

    const nodeItems: TopologyItem[] = [];

    let nodes = await ACLCheck.filterObjectItemsWithRequest(request, await getDataSource()
      .getRepository(ObjectItem)
      .find({
        where: {
          hw_type: 'proxmox',
          subsystem: 'node',
          item_id: nodeIds ? Any(nodeIds) : undefined,
          children: {
            _child: {
              subsystem: In(['vm', 'lxc']),
            }
          }
        }, relations: {
          children: {
            _child: {
              children: true
            }
          },
        }
      })
    );

    let diskIds: Set<string> = new Set();
    let vmDisk: { [diskId: string]: string[]; } = {};
    let nodeBuilderMapping: { [nodeId: string]: TopologyItemBuilder; } = {};
    for (const node of nodes) {
      const nodeBuilder = createTopologyItemBuilder(node.label, node.item_id)
        .withUrl(new URL().generateFromObject(node));

      let vmItems: TopologyItem[] = [];

      for (const relation of node.children) {
        const vm = relation._child;

        if (!vm) continue;

        if (item && ((item.subsystem === 'vm' && vm.subsystem === 'vm' && vm.item_id !== item.item_id)
          || (item.subsystem === 'lxc' && vm.subsystem === 'lxc' && vm.item_id !== item.item_id))) {
          continue;
        }

        const subsysLabel = vm.subsystem === 'vm' ? 'VM' : 'LXC';

        if (vm.children) {
          vmItems.push(
            createTopologyItemBuilder(`${subsysLabel} ${vm.label}`, vm.item_id, true)
              .withUrl(new URL().generateFromObject(vm))
              .build()
          );

          for (const vmChildRelation of vm.children) {
            if (vmDisk[vmChildRelation.child]) {
              vmDisk[vmChildRelation.child].push(vm.item_id);
            } else {
              vmDisk[vmChildRelation.child] = [vm.item_id];
            }
            diskIds.add(vmChildRelation.child);
          }
        }
      }

      nodeBuilder.addGroup({
        label: 'VM/LXC',
        type: 'vm',
        children: vmItems
      });

      nodeBuilderMapping[node.item_id] = nodeBuilder;
    }

    const storages = await ACLCheck.filterObjectItemsWithRequest(request, await getDataSource()
      .getRepository(ObjectItem)
      .find({
        where: {
          hw_type: 'proxmox',
          subsystem: 'storage',
          children: {
            _child: {
              item_id: In([...diskIds])
            }
          },
          parents: {
            _parent: {
              subsystem: 'node'
            }
          }
        }, relations: {
          children: {
            _child: true
          },
          mappings: true,
          parents: {
            _parent: true
          }
        }
      })
    );

    let wwnMapping: { [wwn: string]: string; } = {};
    let nodeStorages: { [nodeId: string]: TopologyItem[]; } = {};
    for (const storage of storages) {

      if (item && item.subsystem === 'storage' && storage.item_id !== item.item_id) {
        continue;
      }

      const nodeId = storage.parents[0]?._parent?.item_id;
      if (!nodeId) continue;

      if (!nodeStorages[nodeId]) {
        nodeStorages[nodeId] = [];
      }

      const storageBuilder = createTopologyItemBuilder(storage.label, storage.item_id)
        .withUrl(new URL().generateFromObject(storage));

      if (!storage.mappings) continue;

      for (const relation of storage.children) {
        const disk = relation._child;

        if (vmDisk[disk.item_id]) {
          storageBuilder.addChild(
            createTopologyItemBuilder(disk.label, disk.item_id, true)
              .build()
          );

          for (const vmId of vmDisk[disk.item_id]) {
            builder.addConnection(
              vmId,
              disk.item_id,
              'vm',
              'disk',
            );
          }

          for (const mapping of storage.mappings) {
            wwnMapping[mapping.wwn] = disk.item_id;
          }
        }
      }

      nodeStorages[nodeId].push(
        storageBuilder.build()
      );
    }

    for (const node in nodeStorages) {
      if (nodeBuilderMapping[node]) {
        nodeBuilderMapping[node].addGroup({
          label: 'Storage',
          type: 'disk',
          children: nodeStorages[node]
        });
        nodeItems.push(
          nodeBuilderMapping[node].build()
        );
      }
    }

    const [storageItems, connections] = await this.handleStorageVolumes('disk', Object.keys(wwnMapping), wwnMapping);
    connections.forEach(connection => {
      builder.addConnection(
        connection.sourceWwn,
        connection.destinationWwn,
        connection.sourceType,
        connection.destinationType,
        connection.percent,
        connection.isWwn
      );
    });

    builder
      .addGroup('Node', 'host', nodeItems);

    if (storageItems.length > 0) {
      builder
        .addGroup('Storage', 'volume', storageItems)
        .setOrder([['host'], ['volume']]);
    } else {
      builder.setOrder([['host']]);
    }

    if (item && ['node', 'vm', 'lxc', 'storage'].includes(item.subsystem)) {
      builder.setExclude([Mode.PARENT]);
    }

    const topology = await builder.build();

    return {
      title: 'Topology',
      content: [topology],
    };
  }

  static async 'server-switch-topology'(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {
    const builder = createTopologyBuilder()
      .setLimit(Topology.DEFAULT_LIMIT);

    let item: ObjectItem = undefined;
    let filterWwns: string[] = undefined;
    if (topologyRequest.item_id) {
      item = await getDataSource().getRepository(ObjectItem).findOne({
        where: {
          item_id: topologyRequest.item_id
        }
      });
      if (item.subsystem === 'sanport') {
        // SAN Port side
        filterWwns = (await getDataSource().getRepository(StorageMapping).find({
          where: {
            item_id: item.item_id,
          }
        })).flatMap(m => [m.wwn.toLowerCase(), m.wwn.toUpperCase()]);
      }
    }

    const serverItems: TopologyItem[] = [];
    const switchItems: TopologyItem[] = [];

    const serverSpHwTypes = (await getDataSource().getRepository(HwType).findBy({ class: 'serversp' }))
      .map(h => h.hw_type);
    let servers = await ACLCheck.filterObjectItemsWithRequest(request, await getDataSource()
      .getRepository(ObjectItem)
      .find({
        where: {
          hw_type: In(['vmware', 'power', ...serverSpHwTypes]),
          subsystem: In(['esxi', 'server', 'device']),
          children: {
            _child: {
              subsystem: In(['fibrechannel', 'fiber']),
              mappings: filterWwns ? {
                wwn: Any(filterWwns)
              } : undefined
            }
          },
        },
        relations: {
          children: {
            _child: {
              mappings: true,
            }
          }
        }
      }));

    let wwns: string[] = [];

    let serverWwns: string[] = [];
    for (const server of servers.filter(s => !serverSpHwTypes.includes(s.hw_type))) {
      for (const relation of server.children) {
        const wwn = relation._child.mappings[0]?.wwn?.toUpperCase();
        if (wwn) {
          serverWwns.push(wwn);
        }
      }
    }

    for (const server of servers) {
      server.children = server.children.filter(relation => relation._child.mappings[0] !== undefined); // filter out ports without WWN

      if (server.children.length === 0) {
        continue; // skip servers without any ports with WWN
      }

      const serverBuilder = createTopologyItemBuilder(server.label, server.item_id);

      if (serverSpHwTypes.includes(server.hw_type) && server.children.find(r => r._child.mappings[0]?.wwn && serverWwns.includes(r._child.mappings[0].wwn.toUpperCase())) !== undefined) {
        continue; // skip server SP if it has a port with same WWN as main server to avoid duplicates in topology
      }

      for (const relation of server.children) {
        const item = relation._child;
        if (!item) continue;

        const wwn = relation._child.mappings[0]?.wwn?.toUpperCase();
        if (!wwn) continue;

        wwns.push(wwn);

        serverBuilder.addChild(
          createTopologyItemBuilder(item.label, item.item_id, true)
            .withWwn(wwn)
            .build()
        );
      }

      serverItems.push(
        serverBuilder
          .withUrl(new URL().generateFromObject(server))
          .build()
      );
    }

    let [switchDevices, switchWwnConnections, switchWwnsTarget, switchWwnsSource] = await this.handleSanSwitches('server', wwns);
    wwns.push(...switchWwnsSource);

    for (const switchDevice of switchDevices) {
      // filter ports without connections
      switchDevice.children = switchDevice.children.filter((child) => {
        return child.wwn && wwns.includes(child.wwn);
      });

      if (switchDevice.children.length > 0) {
        const switchBuilder = createTopologyItemBuilder(switchDevice.label, switchDevice.id);

        for (const port of switchDevice.children) {
          switchBuilder.addChild(
            createTopologyItemBuilder(port.label, port.id, true)
              .withUrl(port.url)
              .withWwn(port.wwn)
              .build()
          );
        }

        switchItems.push(
          switchBuilder
            .withUrl(switchDevice.url)
            .build()
        );
      }
    }

    // filter connections
    switchWwnConnections = switchWwnConnections.filter((conn) => {
      return conn.sourceWwn && conn.destinationWwn && wwns.includes(conn.sourceWwn) && wwns.includes(conn.destinationWwn);
    });

    for (const connection of switchWwnConnections) {
      builder.addConnection(
        connection.sourceWwn,
        connection.destinationWwn,
        connection.sourceType,
        connection.destinationType,
        connection.percent,
        connection.isWwn
      );
    }

    builder
      .addGroup('Server', 'server', serverItems)
      .addGroup('Switch', 'san', switchItems)
      .setOrder([['server'], ['san']]);

    if (['switch', 'sanport'].includes(item?.subsystem)) {
      builder.setExclude([Mode.PARENT]);
    }

    const topology = await builder.build();

    return {
      title: 'Topology',
      content: [topology],
    };

  }

  static async 'vmware-rdm-topology'(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {
    const builder = createTopologyBuilder()
      .setLimit(Topology.DEFAULT_LIMIT);

    const vcenterItems = [] as TopologyItem[];

    let item: ObjectItem = undefined;
    let vmIds: string[] = undefined;
    if (topologyRequest.item_id) {
      item = await getDataSource().getRepository(ObjectItem).findOne({
        where: {
          item_id: topologyRequest.item_id
        }, relations: {
          parents: {
            _parent: true
          },
          children: {
            _child: true
          }
        }
      });
      if (item.subsystem === 'vm') {
        vmIds = [item.item_id];
      } else if (item.subsystem === 'cluster' || item.subsystem === 'vcenter') {
        vmIds = item.children.filter(relation => relation._child?.subsystem === 'vm').map((relation) => relation._child.item_id);
      }
    }

    const vms = await getDataSource().getRepository(ObjectItem).find({
      where: {
        item_id: vmIds ? Any(vmIds) : undefined,
        subsystem: 'vm',
        hw_type: 'vmware',
        parents: {
          _parent: {
            subsystem: In(['cluster', 'vcenter']),
          }
        }
      }, relations: {
        mappings: true,
        parents: {
          _parent: true
        }
      }
    });

    const mapping: { [volumeId: string]: string[]; } = {};
    const vmMapping: { [vmId: string]: string[]; } = {};
    for (const vm of vms) {
      vmMapping[vm.item_id] = [];
      for (const m of vm.mappings) {
        if (!mapping[m.wwn]) {
          mapping[m.wwn] = [];
        }
        mapping[m.wwn].push(vm.item_id);
        vmMapping[vm.item_id].push(m.wwn);
      }
    }

    const [storageItems, connections] = await this.handleStorageVolumes('vm', Object.keys(mapping), mapping);

    let vCenterMappingBuilder: { [itemId: string]: TopologyItemBuilder; } = {};
    let clusterMappingBuilder: { [itemId: string]: TopologyItemBuilder; } = {};
    let vCenterClusters: { [vcenterId: string]: string[]; } = {};

    for (const vm of vms) {
      if (connections.findIndex(conn => conn.destinationWwn === vm.item_id) !== -1) {

        const vcenter = vm.parents.find(relation => relation._parent?.subsystem === 'vcenter')?._parent;
        if (!vcenter) continue;
        if (vCenterMappingBuilder[vcenter.item_id] === undefined) {
          vCenterMappingBuilder[vcenter.item_id] = createTopologyItemBuilder(vcenter.label, vcenter.item_id)
            .withUrl(new URL().generateFromObject(vcenter));
          vCenterClusters[vcenter.item_id] = [];
        }

        const cluster = vm.parents.find(relation => relation._parent?.subsystem === 'cluster')?._parent;
        if (!cluster) continue;
        if (clusterMappingBuilder[cluster.item_id] === undefined) {
          clusterMappingBuilder[cluster.item_id] = createTopologyItemBuilder(cluster.label, cluster.item_id);
          vCenterClusters[vcenter.item_id].push(cluster.item_id);
        }

        clusterMappingBuilder[cluster.item_id].addChild(
          createTopologyItemBuilder(vm.label, vm.item_id, true)
            .withUrl(new URL().generateFromObject(vm))
            .build()
        );
      }
    }

    for (const vCenterId in vCenterMappingBuilder) {
      let clusterItems: TopologyItem[] = [];
      const clusterIds = vCenterClusters[vCenterId];
      for (const clusterId of clusterIds) {
        clusterItems.push(
          clusterMappingBuilder[clusterId].build()
        );
      }

      vCenterMappingBuilder[vCenterId].addChildren(clusterItems);

      vcenterItems.push(
        vCenterMappingBuilder[vCenterId].build()
      );
    }

    if (storageItems.length > 0) {
      for (const connection of connections) {
        builder.addConnection(connection.sourceWwn, connection.destinationWwn, connection.sourceType, connection.destinationType, connection.percent, connection.isWwn);
      }
    }

    builder
      .addGroup('vCenter', 'vm', vcenterItems)
      .addGroup('Volume', 'volume', storageItems)
      .setOrder([['vm'], ['volume']]);

    builder.setExclude([Mode.PARENT, Mode.CUSTOM]);

    const topology = await builder.build();

    return {
      title: 'Topology',
      content: [topology],
    };
  }

  static async 'vmware-esxi-topology'(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {
    const builder = createTopologyBuilder()
      .setLimit(Topology.DEFAULT_LIMIT);

    const esxiItems: TopologyItem[] = [];
    const switchItems: TopologyItem[] = [];

    let esxiIds: string[];
    let filterWwns: string[] = [];
    let item: ObjectItem = undefined;
    if (topologyRequest.item_id) {
      item = await getDataSource().getRepository(ObjectItem).findOne({
        where: {
          item_id: topologyRequest.item_id
        }, relations: {
          children: {
            _child: true
          }
        }
      });
      if (item.subsystem === 'esxi') {
        // ESXi side
        esxiIds = [item.item_id];
      } else if (['vcenter', 'cluster'].includes(item.subsystem)) {
        // vcenter or cluster side
        esxiIds = item.children.filter(relation => relation._child?.subsystem === 'esxi').map((relation) => relation._child.item_id);
      } else if (item.subsystem === 'device') {
        // Switch side
        filterWwns = (await getDataSource().getRepository(StorageMapping).find({
          relations: {
            _item: {
              parents: true
            }
          }, where: {
            _item: {
              parents: {
                parent: item.item_id
              }
            }
          }
        })).map(m => m.wwn);
      } else if (item.subsystem === 'sanport') {
        // SAN Port side
        filterWwns = (await getDataSource().getRepository(StorageMapping).find({
          where: {
            item_id: item.item_id,
          }
        })).map(m => m.wwn);
      }
    }

    let esxis = await ACLCheck.filterObjectItemsWithRequest(request, await getDataSource()
      .getRepository(ObjectItem)
      .find({
        where: {
          hw_type: 'vmware',
          subsystem: 'esxi',
          item_id: esxiIds ? Any(esxiIds) : undefined,
          children: {
            _child: {
              subsystem: 'fibrechannel',
              mappings: filterWwns.length > 0 ? {
                wwn: Any(filterWwns)
              } : undefined
            }
          },
        },
        relations: {
          children: {
            _child: {
              mappings: true,
            }
          }
        }
      }));

    let wwns: string[] = [];
    for (const esxi of esxis) {
      const esxiBuilder = createTopologyItemBuilder(esxi.label, esxi.item_id);

      for (const relation of esxi.children) {
        const item = relation._child;
        if (!item) continue;

        const wwn = relation._child.mappings[0]?.wwn;
        wwns.push(wwn);

        esxiBuilder.addChild(
          createTopologyItemBuilder(item.label, item.item_id, true)
            .withUrl(new URL().generateFromObject(item))
            .withWwn(wwn)
            .build()
        );
      }

      esxiItems.push(
        esxiBuilder
          .withUrl(new URL().generateFromObject(esxi))
          .build()
      );
    }

    let [switchDevices, switchWwnConnections, switchWwnsTarget, switchWwnsSource] = await this.handleSanSwitches('esxi', wwns);
    wwns.push(...switchWwnsSource);


    for (const switchDevice of switchDevices) {
      // filter ports without connections
      switchDevice.children = switchDevice.children.filter((child) => {
        return child.wwn && wwns.includes(child.wwn);
      });

      if (switchDevice.children.length > 0) {
        const switchBuilder = createTopologyItemBuilder(switchDevice.label, switchDevice.id);

        for (const port of switchDevice.children) {
          switchBuilder.addChild(
            createTopologyItemBuilder(port.label, port.id, true)
              .withUrl(port.url)
              .withWwn(port.wwn)
              .build()
          );
        }

        switchItems.push(
          switchBuilder
            .withUrl(switchDevice.url)
            .build()
        );
      }
    }

    // filter connections
    switchWwnConnections = switchWwnConnections.filter((conn) => {
      return conn.sourceWwn && conn.destinationWwn && wwns.includes(conn.sourceWwn) && wwns.includes(conn.destinationWwn);
    });

    for (const connection of switchWwnConnections) {
      builder.addConnection(
        connection.sourceWwn,
        connection.destinationWwn,
        connection.sourceType,
        connection.destinationType,
        connection.percent,
        connection.isWwn
      );
    }

    builder
      .addGroup('ESXi', 'esxi', esxiItems)
      .addGroup('Switch', 'san', switchItems)
      .setOrder([['esxi'], ['san']]);

    if (['esxi', 'switch', 'sanport', 'cluster', 'vcenter'].includes(item?.subsystem)) {
      builder.setExclude([Mode.PARENT]);
    }

    const topology = await builder.build();

    return {
      title: 'Topology',
      content: [topology],
    };
  }

  static async 'vmware-datastore-topology'(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {
    const builder = createTopologyBuilder()
      .setLimit(Topology.DEFAULT_LIMIT);

    const vcenterItems: TopologyItem[] = [];
    let vcenters = await ACLCheck.filterObjectItemsWithRequest(request, await getDataSource()
      .getRepository(ObjectItem)
      .find({
        where: {
          subsystem: 'vcenter',
          hw_type: 'vmware',
          children: {
            _child: {
              subsystem: 'datastore'
            }
          }
        }, relations: {
          children: {
            _child: true
          }
        }
      }));

    for (const vcenter of vcenters) {
      const vcenterBuilder = createTopologyItemBuilder(vcenter.label, vcenter.item_id);

      for (const relation of vcenter.children) {
        const datastore = relation._child;
        if (!datastore) continue;

        vcenterBuilder.addChild(
          createTopologyItemBuilder(datastore.label, datastore.item_id, true)
            .withUrl(new URL().generateFromObject(datastore))
            .build()
        );
      }

      vcenterItems.push(
        vcenterBuilder
          .withUrl(new URL().generateFromObject(vcenter))
          .withChildrenLabel('Datastore')
          .build()
      );
    }

    let datastoreIds: string[] = vcenters.flatMap(i => i.children.map(r => r._child.item_id));
    let volumesIds: string[] = [];
    let datastoreMapping: { [itemId: string]: string[]; } = {};
    let wwnToId: { [wwn: string]: string; } = {};
    let properties = await getDataSource()
      .getRepository(ItemProperty)
      .findBy({
        item_id: Any(datastoreIds),
        property_name: 'disk_uids',
        property_value: Not(''),
      });
    for (const property of properties) {
      const vIds = property.property_value.toUpperCase().replace(' ', '').split(',');
      vIds.forEach(vId => {
        wwnToId[vId] = property.item_id;
      });
      volumesIds.push(...vIds);
      datastoreMapping[property.item_id] = vIds;
    }

    const [storageItems, connections] = await this.handleStorageVolumes('datastore', volumesIds, wwnToId);

    connections.forEach(connection => {
      builder.addConnection(
        connection.sourceWwn,
        connection.destinationWwn,
        connection.sourceType,
        connection.destinationType,
        connection.percent,
        connection.isWwn
      );
    });

    builder
      .addGroup('vCenter', 'datastore', vcenterItems)
      .addGroup('Volume', 'volume', storageItems)
      .setOrder([['datastore'], ['volume']]);

    const topology = await builder.build();

    return {
      title: 'Topology',
      content: [topology],
    };
  }

  static async 'vmware-vm-topology'(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {
    const builder = createTopologyBuilder()
      .setLimit(Topology.DEFAULT_LIMIT);

    const vcenterItems: TopologyItem[] = [];

    let item: ObjectItem = undefined;
    let datastoreIds: string[] = [];
    let vmIds: string[] = undefined;
    if (topologyRequest.item_id) {
      item = await getDataSource().getRepository(ObjectItem).findOne({
        where: {
          item_id: topologyRequest.item_id
        }, relations: {
          parents: {
            _parent: true
          },
          children: {
            _child: true
          }
        }
      });
      if (item.subsystem === 'vm') {
        vmIds = [item.item_id];
      } else if (item.subsystem === 'cluster' || item.subsystem === 'vcenter') {
        vmIds = item.children.filter(relation => relation._child?.subsystem === 'vm').map((relation) => relation._child.item_id);
      } else if (item.subsystem === 'datastore') {
        vmIds = item.children.filter(relation => relation._child?.subsystem === 'vm').map((relation) => relation._child.item_id);
      }
    }

    let vms = await ACLCheck.filterObjectItemsWithRequest(request, await getDataSource()
      .getRepository(ObjectItem)
      .find({
        where: {
          subsystem: 'vm',
          hw_type: 'vmware',
          item_id: vmIds ? Any(vmIds) : undefined,
          parents: {
            _parent: {
              subsystem: In(['cluster', 'vcenter', 'datastore']),
            }
          }
        }, relations: {
          parents: {
            _parent: true
          }
        }
      }));

    let vCenterMappingBuilder: { [itemId: string]: TopologyItemBuilder; } = {};
    let clusterMappingBuilder: { [itemId: string]: TopologyItemBuilder; } = {};
    let datastoreMappingBuilder: { [itemId: string]: TopologyItemBuilder; } = {};

    let vCenterDatastores: { [vcenterId: string]: string[]; } = {};
    let vCenterClusters: { [vcenterId: string]: string[]; } = {};

    for (const vm of vms) {
      const vcenter = vm.parents.find(relation => relation._parent?.subsystem === 'vcenter')?._parent;
      if (!vcenter) continue;
      if (vCenterMappingBuilder[vcenter.item_id] === undefined) {
        vCenterMappingBuilder[vcenter.item_id] = createTopologyItemBuilder(vcenter.label, vcenter.item_id)
          .withUrl(new URL().generateFromObject(vcenter));
        vCenterDatastores[vcenter.item_id] = [];
        vCenterClusters[vcenter.item_id] = [];
      }
      const cluster = vm.parents.find(relation => relation._parent?.subsystem === 'cluster')?._parent;
      if (!cluster) continue;
      if (clusterMappingBuilder[cluster.item_id] === undefined) {
        clusterMappingBuilder[cluster.item_id] = createTopologyItemBuilder(cluster.label, cluster.item_id);
        vCenterClusters[vcenter.item_id].push(cluster.item_id);
      }
      const dastastores = vm.parents.filter(relation => relation._parent?.subsystem === 'datastore').map((relation) => relation._parent);
      for (const datastore of dastastores) {
        if (datastoreMappingBuilder[datastore.item_id] === undefined) {
          datastoreMappingBuilder[datastore.item_id] = createTopologyItemBuilder(datastore.label, datastore.item_id, true)
            .withUrl(new URL().generateFromObject(datastore));
          vCenterDatastores[vcenter.item_id].push(datastore.item_id);
          datastoreIds.push(datastore.item_id);
        }

        builder.addConnection(
          vm.item_id,
          datastore.item_id,
          'vm',
          'datastore',
          0,
          false
        );
      }

      clusterMappingBuilder[cluster.item_id].addChild(
        createTopologyItemBuilder(vm.label, vm.item_id, true)
          .withUrl(new URL().generateFromObject(vm))
          .build()
      );
    }

    for (const vCenterId in vCenterMappingBuilder) {
      const datastoresIds = vCenterDatastores[vCenterId];
      let datastoreItems: TopologyItem[] = [];
      for (const datastoreId of datastoresIds) {
        datastoreItems.push(
          datastoreMappingBuilder[datastoreId].build()
        );
      }

      let clusterItems: TopologyItem[] = [];
      const clusterIds = vCenterClusters[vCenterId];
      for (const clusterId of clusterIds) {
        clusterItems.push(
          clusterMappingBuilder[clusterId].build()
        );
      }

      vCenterMappingBuilder[vCenterId].addGroups([{
        label: 'Cluster',
        children: clusterItems,
        type: 'vm'
      }, {
        label: 'Datastore',
        children: datastoreItems,
        type: 'datastore'
      }]);

      vcenterItems.push(
        vCenterMappingBuilder[vCenterId].build()
      );
    }

    let volumesIds: string[] = [];
    let datastoreMapping: { [itemId: string]: string[]; } = {};
    let wwnToId: { [wwn: string]: string; } = {};
    let properties = await getDataSource()
      .getRepository(ItemProperty)
      .findBy({
        item_id: Any(datastoreIds),
        property_name: 'disk_uids',
        property_value: Not(''),
      });
    for (const property of properties) {
      const vIds = property.property_value.toUpperCase().replace(' ', '').split(',');
      vIds.forEach(vId => {
        wwnToId[vId] = property.item_id;
      });
      volumesIds.push(...vIds);
      datastoreMapping[property.item_id] = vIds;
    }

    const [storageItems, connections] = await this.handleStorageVolumes('datastore', volumesIds, wwnToId);

    connections.forEach(connection => {
      builder.addConnection(
        connection.sourceWwn,
        connection.destinationWwn,
        connection.sourceType,
        connection.destinationType,
        connection.percent,
        connection.isWwn
      );
    });

    builder
      .addGroup('vCenter', 'vcenter', vcenterItems)
      .addGroup('Volume', 'volume', storageItems)
      .setOrder([['vcenter'], ['volume']]);

    if (['datastore', 'vm'].includes(item?.subsystem)) {
      builder.setExclude([Mode.PARENT]);
    }

    const topology = await builder.build();

    return {
      title: 'Topology',
      content: [topology],
    };
  }

  static async 'storage-vm-topology'(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {
    const builder = createTopologyBuilder()
      .setLimit(Topology.DEFAULT_LIMIT)
      .setAcl(request);

    const virtItems: TopologyItem[] = [];

    let item: ObjectItem = undefined;
    let lunIdFilter: string[] = undefined;
    if (topologyRequest.item_id) {
      item = await getDataSource().getRepository(ObjectItem).findOneBy({ item_id: topologyRequest.item_id });
      if (['device', 'pool', 'volume'].includes(item?.subsystem)) {
        const itemWithMappings = await getDataSource().getRepository(ObjectItem).find({
          where: {
            subsystem: 'volume',
            item_id: item.subsystem === 'volume' ? topologyRequest.item_id : undefined,
            parents: ['pool', 'device'].includes(item.subsystem) ? { parent: item.item_id } : undefined
          }, relations: {
            mappings: true,
            properties: true, // tmp
            parents: ['pool', 'device'].includes(item.subsystem) ? true : undefined
          }
        });
        lunIdFilter = [...itemWithMappings.flatMap(i => i.mappings.map(m => m.wwn)), itemWithMappings.flatMap(i => i.properties.find(p => p.property_name === 'lun_id')?.property_value)].flat().filter(Boolean);
      }
    }

    const items = (await getDataSource().getRepository(ObjectItem).find({
      where: {
        item_id: item?.subsystem === 'vm' ? item.item_id : undefined,
        subsystem: In(['node', 'host', 'server', 'vm', 'ec2']),
        hw_type_entity: {
          class: 'virtualization'
        }
      }, relations: {
        hw_type_entity: true,
        agent_host: true,
        parents: {
          _parent: true
        },
        mappings: true
      }
    }));

    let parentsMapping: { [itemId: string]: string; } = {};
    let parents: { [itemId: string]: TopologyItemBuilder; } = {
      'os-agent': createTopologyItemBuilder('OS Agent', 'os-agent'),
    };

    items.forEach(i => {
      if (['server', 'host', 'node'].includes(i.subsystem) && i.hw_type !== 'linux') {
        const serverFakeId = i.item_id + "-parent";
        parents[serverFakeId] = createTopologyItemBuilder(i.label, serverFakeId);
        parentsMapping[i.item_id] = serverFakeId;
      } else {
        for (const parent of i.parents.filter(p => ['server', 'node', 'host', 'esxi'].includes(p._parent?.subsystem))) {
          if (!parents[parent._parent.item_id]) {
            parents[parent._parent.item_id] = createTopologyItemBuilder(parent._parent.label, parent._parent.item_id);
          }
          parentsMapping[i.item_id] = parent._parent.item_id;
        }
      }
    });

    let wwns: string[] = [];
    let wwnMapping: { [lunId: string]: string[]; } = {};

    let agentMapped: { [itemId: string]: string[]; } = {};
    for (const item of items.filter(i => i.hw_type === 'linux' && i.agent_host && i.mappings.length > 0)) {
      agentMapped[item.agent_host.item_id] = item.mappings.map(m => m.wwn);
    }

    // vmware datastore volume ids
    const vmwareVmToVolumeIds: { [vmId: string]: string[]; } = {};
    const vmwareVmIds = items.filter(i => i.hw_type === 'vmware').map(i => i.item_id);
    const vmWithDatastores = await getDataSource().getRepository(ObjectItem).find({
      where: {
        item_id: Any(vmwareVmIds),
        parents: {
          _parent: {
            subsystem: 'datastore',
            properties: {
              property_name: 'disk_uids',
              property_value: Not('')
            }
          }
        }
      }, relations: {
        parents: {
          _parent: {
            properties: true
          }
        }
      }
    });
    for (const vm of vmWithDatastores) {
      const lunIds = new Set();
      for (const datastore of vm.parents) {
        for (const property of datastore._parent?.properties) {
          const vIds = property.property_value.toUpperCase().replace(' ', '').split(',');
          vIds.forEach(vId => lunIds.add(vId));
        }
      }
      vmwareVmToVolumeIds[vm.item_id] = Array.from(lunIds) as string[];
    }

    for (const item of items.filter(i => i.hw_type === 'vmware')) {
      const volumeIds = vmwareVmToVolumeIds[item.item_id] || [];
      if (volumeIds.length > 0 || agentMapped[item.item_id]) {
        if (volumeIds.length > 0) {

          wwns.push(...volumeIds);

          volumeIds.forEach(vId => {
            if (wwnMapping[vId]) {
              wwnMapping[vId].push(item.item_id);
            } else {
              wwnMapping[vId] = [item.item_id];
            }
          });
        }

        if (parentsMapping[item.item_id]) {
          parents[parentsMapping[item.item_id]].addChild(
            createTopologyItemBuilder(item.label, item.item_id, true)
              .withUrl(new URL().generateFromObject(item))
              .build()
          );
        }
      }
    }

    for (const item of items.filter(i => i.mappings.length > 0 || agentMapped[i.item_id])) {
      if (item.mappings.length > 0) {
        wwns.push(...item.mappings.map(m => m.wwn));
      }

      item.mappings.forEach(m => {
        if (wwnMapping[m.wwn]) {
          wwnMapping[m.wwn].push(item.agent_host?.item_id ? item.agent_host?.item_id : item.item_id);
        } else {
          wwnMapping[m.wwn] = [item.agent_host?.item_id ? item.agent_host?.item_id : item.item_id];
        }
      });

      if (parentsMapping[item.item_id]) {
        parents[parentsMapping[item.item_id]].addChild(
          createTopologyItemBuilder(['server', 'host', 'node'].includes(item.subsystem) ? `Server` : item.label, item.item_id, true)
            .withUrl(new URL().generateFromObject(item))
            .build()
        );
      } else if (item.hw_type === 'linux' && !item.agent_host) {
        // without mapping
        parents['os-agent'].addChild(
          createTopologyItemBuilder(item.label, item.item_id, true)
            .withUrl(new URL().generateFromObject(item))
            .build()
        );
      }
    }

    for (const itemId in parents) {
      if (parents[itemId].toDebugObject().childrenCount > 0) {
        virtItems.push(parents[itemId].build());
      }
    }

    if (lunIdFilter) {
      let wwnMappingFiltered: { [lunId: string]: string[]; } = {};
      for (const lunId of lunIdFilter) {
        if (wwnMapping[lunId.toLocaleLowerCase()]) {
          wwnMappingFiltered[lunId.toLocaleLowerCase()] = wwnMapping[lunId.toLocaleLowerCase()];
        } else if (wwnMapping[lunId.toUpperCase()]) {
          wwnMappingFiltered[lunId.toUpperCase()] = wwnMapping[lunId.toUpperCase()];
        }
      }
      wwnMapping = wwnMappingFiltered;
    }

    const [storageItems, connections] = await this.handleStorageVolumes('vm', Object.keys(wwnMapping), wwnMapping);

    connections.forEach(connection => {
      builder.addConnection(
        connection.sourceWwn,
        connection.destinationWwn,
        connection.sourceType,
        connection.destinationType,
        connection.percent,
        connection.isWwn
      );
    });

    builder
      .addGroup('Server', 'vm', virtItems)
      .addGroup('Volume', 'volume', storageItems)
      .setOrder([['vm'], ['volume']]);

    if (['device', 'pool', 'volume'].includes(item?.subsystem)) {
      builder.setExclude([Mode.PARENT]);
    }

    const topology = await builder.build();

    return {
      title: 'Topology',
      content: [topology],
    };
  }

  static async 'linux-volume'(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {
    const builder = createTopologyBuilder()
      .setLimit(Topology.DEFAULT_LIMIT);

    const [fsItems, vgItems, diskItems] = [[] as TopologyItem[], [] as TopologyItem[], [] as TopologyItem[]];
    let order = [[]];

    const server = await getDataSource().getRepository(ObjectItem).findOneBy({
      item_id: topologyRequest.item_id,
    });

    const fsDataProperties = await getDataSource().getRepository(ItemProperty).findBy({
      property_name: In(['volgroup_list', 'linux_volgroup_list']),
      item_id: server.item_id,
    });

    const linuxVolGroupProperty = fsDataProperties.find(p => p.property_name === 'linux_volgroup_list');
    const volGroupProperty = fsDataProperties.find(p => p.property_name === 'volgroup_list');

    const volumeToDiskMapping: { [volumeId: string]: string[]; } = {};

    if (linuxVolGroupProperty) {
      const volumeGroups: {
        [volume_group: string]: {
          logical_volumes?: { [lv: string]: { filesystem?: string; disks?: string[]; }; };
          disks?: Record<string, string>;
        };
      } = JSON.parse(linuxVolGroupProperty.property_value);

      const vIds: string[] = [];

      for (const volumeGroupName in volumeGroups) {

        // TMP FIX - skip volume groups without disks
        let emptyDisks: boolean = true;
        for (const logicalVolume in volumeGroups[volumeGroupName].logical_volumes) {
          const lDisks = volumeGroups[volumeGroupName].logical_volumes[logicalVolume].disks || [];
          if (lDisks.length > 0) {
            emptyDisks = false;
            break;
          }
        }
        if (emptyDisks) {
          continue;
        }
        // END TMP FIX

        const volumeGroup = createTopologyItemBuilder(volumeGroupName, volumeGroupName);

        const fileSystems: TopologyItem[] = [];
        const disks: TopologyItem[] = [];
        const lVolumes: TopologyItem[] = [];

        for (const logicalVolume in volumeGroups[volumeGroupName].logical_volumes) {
          const filesystem = volumeGroups[volumeGroupName].logical_volumes[logicalVolume].filesystem;

          const id = `${volumeGroupName}-${logicalVolume}-${filesystem}`;

          if (fileSystems.find(fs => fs.id === id) === undefined) {
            fileSystems.push(
              createTopologyItemBuilder(filesystem, id, true)
                .build()
            );

            builder.addConnection(
              id,
              logicalVolume,
              'filesystem',
              'logicalvolume',
              0,
              false
            );
          }

          const lDisks = volumeGroups[volumeGroupName].logical_volumes[logicalVolume].disks || [];
          for (const disk of lDisks) {
            if (disks.find(d => d.id === disk) === undefined) {
              disks.push(
                createTopologyItemBuilder(disk, disk, true)
                  .build()
              );

              builder.addConnection(
                logicalVolume,
                disk,
                'logicalvolume',
                'disk',
                0,
                false
              );
            }
          }

          lVolumes.push(
            createTopologyItemBuilder(logicalVolume, logicalVolume, true)
              .build()
          );
        }

        volumeGroup.addGroups([
          {
            label: 'File System',
            type: 'filesystem',
            children: fileSystems,
          },
          {
            label: 'Volume',
            type: 'logicalvolume',
            children: lVolumes,
          },
          {
            label: 'Disk',
            type: 'disk',
            children: disks,
          }
        ]);

        for (const disk in volumeGroups[volumeGroupName].disks) {
          if (volumeGroups[volumeGroupName].disks[disk] !== '-') {
            vIds.push(volumeGroups[volumeGroupName].disks[disk]);
            if (volumeToDiskMapping[volumeGroups[volumeGroupName].disks[disk]]) {
              volumeToDiskMapping[volumeGroups[volumeGroupName].disks[disk]].push(disk);
            } else {
              volumeToDiskMapping[volumeGroups[volumeGroupName].disks[disk]] = [disk];
            }
          }
        }

        vgItems.push(volumeGroup.build());
      }

      builder
        .addGroup('Volume Group', 'volumegroup', vgItems);
      order = [['volumegroup']];

    } else if (volGroupProperty) {

      const volumeGroups: {
        [vgName: string]: {
          filesystems?: string[];
          'disk-lun_id'?: { [disk: string]: string; };
        };
      } = JSON.parse(volGroupProperty.property_value);

      for (const volumeGroupName in volumeGroups) {

        vgItems.push(
          createTopologyItemBuilder(volumeGroupName, volumeGroupName, true)
            .build()
        );

        const filesystems = volumeGroups[volumeGroupName].filesystems || [];
        for (const filesystem of filesystems) {
          if (!filesystem || filesystem === '-') continue;
          const id = await Crypto.md5(filesystem);

          fsItems.push(
            createTopologyItemBuilder(filesystem, id, true)
              .build()
          );

          builder.addConnection(
            id,
            volumeGroupName,
            'filesystem',
            'volumegroup',
            0,
            false
          );
        }

        const diskMap = volumeGroups[volumeGroupName]['disk-lun_id'] || {};
        for (const disk in diskMap) {
          const lunId = diskMap[disk]?.toLowerCase();

          diskItems.push(
            createTopologyItemBuilder(disk, disk, true)
              .build()
          );

          builder.addConnection(
            volumeGroupName,
            disk,
            'volumegroup',
            'disk',
            0,
            false
          );

          if (lunId && lunId !== '-') {
            volumeToDiskMapping[lunId] = [disk];
          }
        }
      }

      builder
        .addGroup('File System', 'filesystem', fsItems)
        .addGroup('Volume Group', 'volumegroup', vgItems)
        .addGroup('Disk', 'disk', diskItems);

      order = [['filesystem'], ['volumegroup'], ['disk']];
    }

    const [storageItems, connections] = await this.handleStorageVolumes('disk', Object.keys(volumeToDiskMapping), volumeToDiskMapping);

    if (storageItems.length > 0) {
      for (const connection of connections) {
        builder.addConnection(connection.sourceWwn, connection.destinationWwn, connection.sourceType, connection.destinationType, connection.percent, connection.isWwn);
      }
      builder.addGroup('Volume', 'volume', storageItems);
      order.push(['volume']);
      builder.setOrder(order);
    } else {
      builder.setOrder(order);
    }

    builder.setExclude([Mode.PARENT, Mode.CUSTOM]);

    const topology = await builder.build(undefined, undefined, undefined, false);

    return {
      title: 'Topology',
      content: [topology],
    };
  }

  static async 'san-overview'(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {
    const builder = createTopologyBuilder()
      .setLimit(Topology.DEFAULT_LIMIT);

    const switchItems: TopologyItem[] = [];
    const storageAndTapesItems: TopologyItem[] = [];

    const mergeSanDevices = (items: TopologyItem[]) => {
      for (const switchItem of items) {
        const existingSwitch = switchItems.find(i => i.id === switchItem.id);
        if (!existingSwitch) {
          switchItems.push(switchItem);
        } else {
          // merge children
          for (const child of switchItem.children) {
            if (!existingSwitch.children.find(c => c.id === child.id)) {
              existingSwitch.children.push(child);
            }
          }
        }
      }
    };

    const addConnections = (connections: TopologyConnection[], rewriteSourceType?: string, rewriteDestinationType?: string, isWwn?: boolean) => {
      for (const connection of connections) {
        builder.addConnection(
          connection.sourceId,
          connection.destinationId,
          rewriteSourceType || connection.sourceType,
          rewriteDestinationType || connection.destinationType,
          connection.percent,
          isWwn === true // already resolved IDs from a built topology
        );
      }
    };

    const addTopology = async (type: string, groups: { [group: string]: Function; }, rewriteSourceType?: string, rewriteDestinationType?: string, isWwn?: boolean) => {
      if (this[type] === undefined) return;
      const topology = await this[type](topologyRequest, request) as Tab<TopologyBox>;
      const content = topology.content[0];
      for (const item of content.groups) {
        if (groups[item.type]) {
          groups[item.type](item.children);
        } else {
          builder.addGroup(item.label, item.type, item.children);
        }
      }
      addConnections(content.connections, rewriteSourceType, rewriteDestinationType, isWwn);
    };

    let promises: Promise<void>[] = [];

    // Server - Switch
    promises.push(
      addTopology('server-switch-topology', {
        'san': (children: TopologyItem[]) => {
          mergeSanDevices(children);
        }
      }, undefined, undefined, true)
    );

    // Switch - Tape
    promises.push(
      addTopology('switch-tape', {
        'san': (children: TopologyItem[]) => {
          mergeSanDevices(children);
        },
        'tape': (children: TopologyItem[]) => {
          for (const tapeItem of children) {
            storageAndTapesItems.push({
              ...tapeItem,
              childrenLabel: undefined, // remove children label
            });
          }
        }
      }, undefined, 'storage', true)
    );

    // Switch - Storage
    promises.push(
      addTopology('switch-storage', {
        'san': (children: TopologyItem[]) => {
          mergeSanDevices(children);
        },
        'storage': (children: TopologyItem[]) => {
          for (const storageItem of children) {
            storageAndTapesItems.push({
              ...storageItem,
              childrenLabel: undefined, // remove children label
            });
          }
        }
      }, undefined, undefined, true)
    );

    // Disabled for now
    // Switch - Switch
    // promises.push(
    //   addTopology('switch-switch', {
    //     'san': (children: TopologyItem[]) => {
    //       mergeSanDevices(children);
    //     },
    //     'switch': (children: TopologyItem[]) => {
    //       mergeSanDevices(children);
    //     }
    //   }, 'san', 'san', true)
    // );

    await Promise.all(promises);

    builder.addGroup('SAN', 'san', switchItems);
    builder.addGroup('Storage/Tape', 'storage', storageAndTapesItems);

    builder.setOrder([['server'], ['san'], ['storage']]);

    const topology = await builder.build(undefined, undefined, false);

    return {
      title: 'Topology',
      content: [topology],
    };
  }

  static async 'switch-switch'(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {
    const builder = createTopologyBuilder()
      .setLimit(Topology.DEFAULT_LIMIT);

    let fabric: ObjectItem = undefined;
    if (topologyRequest.item_id) {
      fabric = await getDataSource().getRepository(ObjectItem).findOneBy({
        item_id: topologyRequest.item_id,
      });
    }

    let devices = await this.#getSanSwitches(topologyRequest.item_id, fabric ? fabric.hw_type === 'sancisco' : undefined);

    // ACL Check
    if (request) {
      devices = await ACLCheck.filterObjectItemsWithRequest(request, devices);
    }

    const switchItems: TopologyItem[] = [];
    let [sourceWwns, targetWwns] = [[] as string[], [] as string[]];

    for (const device of devices) {
      const switchBuilder = createTopologyItemBuilder(device.label, device.item_id)
        .withUrl(new URL().generateFromObject(device));

      for (const relation of device.children) {
        const port = relation._child;

        const myWwn = port.mappings.find((wwn) => wwn.target === false)?.wwn;
        const targetWwn = port.mappings.find((wwn) => wwn.target === true)?.wwn;

        // skip ports without own WWN
        if (myWwn) {
          switchBuilder.addChild(
            createTopologyItemBuilder(port.label, port.item_id, true)
              .withWwn(myWwn)
              .withUrl(URL.generate(port.hw_type, port.subsystem, port.item_id))
              .build()
          );

          if (targetWwn) {
            targetWwns.push(targetWwn);
          }
          sourceWwns.push(myWwn);

          if (targetWwn && !targetWwns.includes(myWwn)) {
            let data_in_util: number;
            let data_out_util: number;
            if (port.heatmaps.length >= 2) {
              data_in_util = port.heatmaps.find((heatmap) => heatmap.metric === 'data_in_util')?.value;
              data_out_util = port.heatmaps.find((heatmap) => heatmap.metric === 'data_out_util')?.value;
            }

            builder.addConnection(
              myWwn,
              targetWwn,
              'switch',
              'switch',
              data_out_util !== undefined && data_in_util !== undefined
                ? +((data_out_util + data_in_util) / 2).toFixed(2)
                : undefined,
              true
            );
          }
        }
      }

      if (switchBuilder.toDebugObject().childrenCount > 0) {
        switchItems.push(
          switchBuilder
            .withChildrenLabel('Port')
            .build()
        );
      }
    }

    builder
      .addGroup('Switch', 'switch', switchItems)
      .setOrder([['switch']]);

    const topology = await builder.build();

    return {
      title: 'Switch Switch',
      content: [topology],
    };
  }

  static async 'switch-storage'(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {
    const builder = createTopologyBuilder()
      .setLimit(Topology.DEFAULT_LIMIT);

    let item: ObjectItem = undefined;
    if (topologyRequest.item_id) {
      item = await getDataSource().getRepository(ObjectItem).findOne({
        where: {
          item_id: topologyRequest.item_id
        }, relations: {
          hw_type_entity: true
        }
      });
    }

    let devices = await this.#getSanSwitches(undefined, undefined, item?.hw_type_entity.class === 'san' && item?.subsystem === 'device' ? topologyRequest.item_id : undefined, item?.hw_type_entity.class === 'san' && item?.subsystem !== 'device' ? topologyRequest.item_id : undefined);

    // ACL Check
    if (request) {
      devices = await ACLCheck.filterObjectItemsWithRequest(request, devices);
    }

    const switchItems: TopologyItem[] = [];
    const storageItems: TopologyItem[] = [];
    const allConnections: TopologyConnectionWwn[] = [];
    let wwns: string[] = [];

    for (const device of devices) {
      const switchBuilder = createTopologyItemBuilder(device.label, device.item_id)
        .withUrl(new URL().generateFromObject(device));

      for (const relation of device.children) {
        const port = relation._child;
        const myWwn = port.mappings.find((wwn) => wwn.target === false)?.wwn;

        // skip ports without own WWN
        if (myWwn) {
          switchBuilder.addChild(
            createTopologyItemBuilder(port.label, port.item_id, true)
              .withWwn(myWwn)
              .withUrl(URL.generate(port.hw_type, port.subsystem, port.item_id))
              .build()
          );

          for (const mapping of port.mappings) {
            if (mapping.target === false) {
              continue;
            }
            wwns.push(mapping.wwn);

            let data_in_util: number;
            let data_out_util: number;
            if (port.heatmaps.length >= 2) {
              data_in_util = port.heatmaps.find((heatmap) => heatmap.metric === 'data_in_util')?.value;
              data_out_util = port.heatmaps.find((heatmap) => heatmap.metric === 'data_out_util')?.value;
            }

            allConnections.push({
              sourceWwn: myWwn,
              destinationWwn: mapping.wwn,
              sourceType: 'san',
              destinationType: 'storage',
              percent: data_out_util !== undefined && data_in_util !== undefined
                ? +((data_out_util + data_in_util) / 2).toFixed(2)
                : undefined,
              isWwn: true,
              text: ''
            });
          }
        }
      }

      if (switchBuilder.toDebugObject().childrenCount > 0) {
        switchItems.push(
          switchBuilder
            .withChildrenLabel('Port')
            .build()
        );
      }
    }

    let mappedDevices = await getDataSource()
      .getRepository(ObjectItem)
      .find({
        relations: {
          hw_type_entity: true,
          children: {
            _child: {
              mappings: true,
            },
          },
        },
        where: {
          item_id: item?.hw_type_entity.class === 'storage' && item.subsystem === 'device' ? item.item_id : undefined,
          hw_type_entity: {
            class: 'storage',
          },
          subsystem: 'device',
          children: {
            _child: {
              subsystem: In(['port', 'fcport', 'feport']),
              item_id: item?.hw_type_entity.class === 'storage' && item.subsystem !== 'device' ? item.item_id : undefined,
              mappings: {
                wwn: In(wwns),
                target: false,
              },
            },
          },
        },
      });

    // ACL Check
    if (request) {
      mappedDevices = await ACLCheck.filterObjectItemsWithRequest(request, mappedDevices);
    }

    for (const device of mappedDevices) {
      const storageBuilder = createTopologyItemBuilder(device.label, device.item_id)
        .withUrl(new URL().generateFromObject(device));

      for (const child of device.children) {
        const childItem = child._child;
        if (!childItem) continue;

        const wwn = childItem.mappings[0] ? childItem.mappings[0].wwn : undefined;

        storageBuilder.addChild(
          createTopologyItemBuilder(childItem.label, childItem.item_id, true)
            .withWwn(wwn)
            .withUrl(URL.generate(childItem.hw_type, childItem.subsystem, childItem.item_id))
            .build()
        );

        const connection = allConnections.find(conn => conn.destinationWwn === wwn);
        if (connection) {
          builder.addConnection(
            connection.sourceWwn,
            wwn,
            connection.sourceType,
            connection.destinationType,
            connection.percent,
            connection.isWwn,
            connection.text
          );
        }
      }

      if (storageBuilder.toDebugObject().childrenCount > 0) {
        storageItems.push(
          storageBuilder
            .withChildrenLabel('Port')
            .build()
        );
      }
    }

    builder
      .addGroup('SAN', 'san', switchItems)
      .addGroup('Storage', 'storage', storageItems)
      .setOrder([['san'], ['storage']]);

    if (item) {
      builder.setExclude([Mode.PARENT]);
    }

    const topology = await builder.build();

    return {
      title: 'Topology',
      content: [topology],
    };
  }

  /**
   * Switch-Tape Topology - SAN/Port → Tape/Port topology using Builder Pattern
   * Clean implementation using SwitchTapeTopologyBuilder and SwitchTapeTopologyFactory
   */
  static async 'switch-tape'(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {
    const startTime = Date.now();

    try {
      // Import topology classes (dynamic import to avoid circular dependencies)
      const { SwitchTapeTopologyFactory, SwitchTapeTopologyBuilder } = await import('./topology/index');

      //console.log('[Topology] switch-tape: Building topology using Builder Pattern');

      // Create builder configuration
      const config = {
        itemId: topologyRequest.item_id,
        hwType: topologyRequest.hw_type,
        limit: Topology.DEFAULT_LIMIT
      };

      // Use factory to create hierarchy
      const hierarchy = await SwitchTapeTopologyFactory.createHierarchy(config, request);
      //console.log(`[Topology] switch-tape: Created hierarchy with ${hierarchy.connections.length} connections`);

      // Use builder to create topology
      const result = await SwitchTapeTopologyBuilder.buildFor(hierarchy, config);

      if (result.errors.length > 0) {
        console.error('[Topology] switch-tape: Build errors:', result.errors);
        const emptyTopology: TopologyBox = await createTopologyBuilder()
          .setLimit(Topology.DEFAULT_LIMIT)
          .build();
        return {
          title: 'SAN - Tape',
          content: [emptyTopology],
        };
      }

      //console.log(`[Topology] switch-tape: Built successfully in ${result.buildTimeMs}ms`);
      //console.log(`[Topology] switch-tape: ${result.switchCount} switches, ${result.tapeDeviceCount} tape devices, ${result.connectionCount} connections`);

      return {
        title: 'SAN - Tape',
        content: [result.topology]
      };

    } catch (error) {
      console.error('[Topology] switch-tape: Failed to build topology:', error);
      const emptyTopology: TopologyBox = await createTopologyBuilder()
        .setLimit(Topology.DEFAULT_LIMIT)
        .build();
      return {
        title: 'SAN - Tape',
        content: [emptyTopology],
      };
    }
  }

  static async 'switch-power'(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {
    const builder = createTopologyBuilder()
      .setLimit(Topology.DEFAULT_LIMIT);

    let viosName: string;
    let item: ObjectItem = undefined;
    if (topologyRequest.item_id) {
      item = await getDataSource()
        .getRepository(ObjectItem)
        .findOne({
          where: {
            item_id: topologyRequest.item_id,
          },
          relations: {
            parents: {
              _parent: true,
            },
            properties: true,
          },
        });
      if (item?.subsystem === 'server') {
      } else if (item?.subsystem === 'vm') {
        const type = item.properties.find((prop) => prop.property_name === 'PartitionType');
        if (type && type.property_value === 'Virtual IO Server') {
          viosName = item.label;
        }
      }
    }

    let wwns = new Set<string>();
    const [serverItems, switchItems] = [[] as TopologyItem[], [] as TopologyItem[], [] as TopologyItem[]];

    let servers = await getDataSource()
      .getRepository(ObjectItem)
      .find({
        relations: {
          children: {
            _child: {
              mappings: true,
            },
          },
        },
        where: {
          item_id: item?.subsystem === 'server' ? item.item_id : undefined,
          hw_type: 'power',
          subsystem: 'server',
          children: {
            _child: [{
              subsystem: 'virtualfibrenpiv',
              mappings: {
                //wwn: In(wwns.concat(wwns.map((w) => w.toLowerCase()))),
                target: false,
              },
            }, {
              subsystem: 'vm'
            }]
          },
        },
      });


    // ACL Check
    if (request) {
      servers = await ACLCheck.filterObjectItemsWithRequest(request, servers);
    }

    // Map NPIV properties
    const npivIds: string[] = [];
    servers.forEach((device) => {
      npivIds.push(...device.children.filter(r => r._child.subsystem === 'virtualfibrenpiv').map((r) => r.child));
    });

    let npivMapping: { [item_id: string]: {}; } = {};
    const npivProperties = await getDataSource()
      .getRepository(ItemProperty)
      .findBy({
        property_name: In(['AssociatedLogicalPartition', 'PartitionName', 'AdapterName', 'viosName']),
        item_id: In(npivIds),
      });
    npivProperties.forEach((prop) => {
      if (!npivMapping[prop.item_id]) {
        npivMapping[prop.item_id] = {
          [prop.property_name]: prop.property_value,
        };
      } else {
        npivMapping[prop.item_id][prop.property_name] = prop.property_value;
      }
    });

    for (const server of servers) {
      const serverBuilder = createTopologyItemBuilder(server.label, server.item_id)
        .withUrl(new URL().generateFromObject(server));

      const [vmItems, viosItems] = [[] as TopologyItem[], [] as TopologyItem[]];

      const lpars = server.children.filter(r => r._child.subsystem === 'vm').map(r => r._child);
      let connectedLparIds = new Set<string>();

      for (const virtualfibrenpivRelation of server.children.filter(r => r._child.subsystem === 'virtualfibrenpiv')) {
        const virtualfibrenpiv = virtualfibrenpivRelation._child;
        if (!virtualfibrenpiv) continue;

        if (npivMapping[virtualfibrenpiv.item_id]) {
          if (!npivMapping[virtualfibrenpiv.item_id]['AssociatedLogicalPartition']) {
            continue;
          }

          if (item?.subsystem === 'vm' && npivMapping[virtualfibrenpiv.item_id]['AssociatedLogicalPartition'].toLowerCase() !== item.item_id.toLowerCase()
            || (viosName && (viosName !== npivMapping[virtualfibrenpiv.item_id]['viosName']))) {
            continue;
          }

          const vios = lpars.find(
            (lpar) => lpar.label === npivMapping[virtualfibrenpiv.item_id]['viosName']
          );
          if (!vios) {
            continue;
          }

          const wwn = virtualfibrenpiv.mappings[0] ? virtualfibrenpiv.mappings[0].wwn.toUpperCase() : undefined;
          wwns.add(wwn);

          const connectedLpar = npivMapping[virtualfibrenpiv.item_id]['AssociatedLogicalPartition'].toLowerCase();
          if (!connectedLparIds.has(connectedLpar)) {
            connectedLparIds.add(connectedLpar);
          }

          let viosTopologyItem = viosItems.find(v => v.id === vios.item_id);
          if (!viosTopologyItem) {
            viosTopologyItem = createTopologyItemBuilder(vios.label, vios.item_id)
              .withUrl(new URL().generateFromObject(vios))
              .setEmptyGroups()
              .build();
            viosItems.push(viosTopologyItem);
          }

          let vhostGroup = viosTopologyItem.groups?.find(g => g.type === 'vhost');
          if (!vhostGroup) {
            vhostGroup = {
              type: 'vhost',
              label: 'vhost',
              children: [],
            };
            viosTopologyItem.groups.push(vhostGroup);
          }

          vhostGroup.children.push(
            createTopologyItemBuilder(npivMapping[virtualfibrenpiv.item_id]['AdapterName'], virtualfibrenpiv.item_id, true)
              .build()
          );

          let fcGroup = viosTopologyItem.groups?.find(g => g.type === 'fcport');
          if (!fcGroup) {
            fcGroup = {
              type: 'fcport',
              label: 'FC Port',
              children: [],
            };
            viosTopologyItem.groups.push(fcGroup);
          }

          if (!fcGroup.children.find(c => c.id === wwn)) {
            fcGroup.children.push(
              createTopologyItemBuilder(virtualfibrenpiv.label.split(' ')[1], wwn, true)
                .withWwn(wwn)
                .build()
            );
          }

          builder.addConnection(
            wwn,
            virtualfibrenpiv.item_id,
            'fcport',
            'vhost',
            0,
            false
          );

          builder.addConnection(
            virtualfibrenpiv.item_id,
            npivMapping[virtualfibrenpiv.item_id]['AssociatedLogicalPartition'],
            'vhost',
            'vm',
            0,
            false
          );
        }
      }

      for (const lpar of lpars.filter(l => connectedLparIds.has(l.item_id.toLowerCase()))) {
        if (!lpar) continue;

        vmItems.push(
          createTopologyItemBuilder(lpar.label, lpar.item_id, true)
            .withUrl(new URL().generateFromObject(lpar))
            .build()
        );
      }

      if (viosItems.length > 0 && vmItems.length > 0) {

        serverBuilder.addGroups([{
          type: 'vm',
          label: 'VM',
          children: vmItems,
        }, {
          type: 'vios',
          label: 'VIOS',
          children: viosItems,
        }]);

        serverItems.push(
          serverBuilder
            .build()
        );
      }
    }

    let [switchDevices, switchWwnConnections, switchWwnsTarget, switchWwnsSource] = await this.handleSanSwitches('fcport', Array.from(wwns));
    switchWwnsSource.forEach(wwn => wwns.add(wwn));

    for (const switchDevice of switchDevices) {
      // filter ports without connections
      switchDevice.children = switchDevice.children.filter((child) => {
        return child.wwn && (wwns.has(child.wwn.toLocaleUpperCase()) || wwns.has(child.wwn.toLowerCase()));
      });

      if (switchDevice.children.length > 0) {
        const switchBuilder = createTopologyItemBuilder(switchDevice.label, switchDevice.id);

        for (const port of switchDevice.children) {
          switchBuilder.addChild(
            createTopologyItemBuilder(port.label, port.id, true)
              .withUrl(port.url)
              .withWwn(port.wwn)
              .build()
          );
        }

        switchItems.push(
          switchBuilder
            .withUrl(switchDevice.url)
            .build()
        );
      }
    }

    // filter connections
    switchWwnConnections = switchWwnConnections.filter((conn) => {
      return conn.sourceWwn && conn.destinationWwn && wwns.has(conn.sourceWwn) && wwns.has(conn.destinationWwn);
    });

    for (const connection of switchWwnConnections) {
      builder.addConnection(
        connection.sourceWwn,
        connection.destinationWwn,
        connection.sourceType,
        connection.destinationType,
        connection.percent,
        connection.isWwn
      );
    }

    builder
      .addGroup('Server', 'server', serverItems)
      .addGroup('SAN', 'san', switchItems)
      .setOrder([['server'], ['san']]);

    builder.setLayouts([
      { label: 'VIOS - SAN', excludeTypes: ['vm', 'vhost', 'fcport'] },
      { label: 'LPAR - VIOS - SAN', excludeTypes: ['vhost', 'fcport'] }
    ], { overview: false, all: true });

    const topology = await builder.build();

    return {
      title: 'Topology',
      content: [topology],
    };
  }

  /**
   * IBM Power: SEA Topology
   * TODO outline:
   * - use topology builder
   * - use guiding nesting tree (-> reshape for free)
   */
  static async 'power-sea'(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {

    let tab: Tab = {
      title: 'VIOS - Adapter',
      content: [],
    };

    const level = topologyRequest.level ? topologyRequest.level : 'all';

    let pageServerId: string = topologyRequest.item_id;
    if (level == 'vios' || level == 'lpar') {
      const item = await getDataSource().getRepository(ObjectItem).findOne({
        where: {
          item_id: topologyRequest.item_id,
        },
        relations: {
          parents: {
            _parent: true,
          },
          properties: true,
        },
        withDeleted: true,
      });

      const server = item?.parents.find((parent) => parent._parent.subsystem === 'server');
      pageServerId = server ? server._parent.item_id : undefined;
    }

    const data = await loadSEAData(pageServerId, level, topologyRequest, request);

    const rawMappings = data.rawMappings;
    const subsystemIdNames = data.subsystemIdNames;
    const cnaLocationMap = data.cnaLocationMap;
    const seaLocationMap = data.seaLocationMap;
    const virtualEthernets = data.virtualEthernets;

    //console.dir(rawMappings, {depth: null});

    //-----------------------------------------------------------------------------------------------------------------
    //
    // LOAD CONNECTIONS INTO TOPOLOGYBOX
    //
    let connections: TopologyConnectionWwn[] = [];

    // arrays below could be handled during prev generation of connections
    // TODO: automatic for each subsys


    let groups: Record<string, TopologyGroup> = {
      server_all_groups: {
        label: "Server",
        children: [],
        type: "server"
      },
    };

    for (const serverId in subsystemIdNames[PowerTSubsystems.SERVER]) {
      const serverName = subsystemIdNames[PowerTSubsystems.SERVER][serverId];

      try {

        let connectionsToLPAR: Record<'CNA' | 'SEA' | 'vSwitch' | 'VLAN' | 'trunk' | 'REA', string[]> = {
          'CNA': [],
          'vSwitch': [],
          'VLAN': [],
          'SEA': [],
          'trunk': [],
          'REA': [],
        };

        if (
          !rawMappings[PowerTSubsystems.SERVER][PowerTSubsystems.LPAR][serverId]?.length
          || !rawMappings[PowerTSubsystems.SERVER][PowerTSubsystems.VIRTUAL_SWITCH][serverId]?.length
          || !rawMappings[PowerTSubsystems.SERVER][PowerTSubsystems.VIOS][serverId]?.length
        ) {
          continue;
        }

        let singleServerLparsChildren = [];
        let singleServerAdaptersChildren = [];
        let singleServerVSwitchChildren = [];
        let singleServerREAChildren = [];
        let singleServerVIOSChildren = [];

        for (const lparId of rawMappings[PowerTSubsystems.SERVER][PowerTSubsystems.LPAR][serverId]) {

        if (level == 'lpar') {
          if (topologyRequest.item_id != lparId) {
            continue;
          }
        }

        if (!rawMappings[PowerTSubsystems.LPAR][PowerTSubsystems.CLIENT_NETWORK_ADAPTER][lparId]?.length) {
          continue;
        }

        singleServerLparsChildren.push({
          label: subsystemIdNames[PowerTSubsystems.LPAR][lparId],
          id: lparId,
          url: URL.generate('power', 'vm', lparId),
          wwn: lparId,
        });

        for (const clientAdaperId of rawMappings[PowerTSubsystems.LPAR][PowerTSubsystems.CLIENT_NETWORK_ADAPTER][lparId]) {
          singleServerAdaptersChildren.push({
            label: subsystemIdNames[PowerTSubsystems.CLIENT_NETWORK_ADAPTER][clientAdaperId],
            id: clientAdaperId,
            url: cnaLocationMap[clientAdaperId] ?
              virtualEthernets[cnaLocationMap[clientAdaperId]] ?
                URL.generate('power', 'virtualethernet', cnaLocationMap[clientAdaperId])
                :
                undefined
              :
              undefined,
            wwn: clientAdaperId,
          });
          connectionsToLPAR.CNA.push(clientAdaperId);
          connections.push({
            sourceWwn: lparId,
            destinationWwn: clientAdaperId,
            sourceType: "lpar",
            destinationType: "cna",
            percent: 0,
            text: "",
            isWwn: false
          });


        }
        }

        //
        // vSwitch / VLAN
        //
        // - unique identifier of VLAN on vSwitch is combination: VLAN ID + vSwitch ID
        for (const vswitchId of rawMappings[PowerTSubsystems.SERVER][PowerTSubsystems.VIRTUAL_SWITCH][serverId]) {
        if (!rawMappings[PowerTSubsystems.VIRTUAL_SWITCH][PowerTSubsystems.VIRTUAL_NETWORK][vswitchId]?.length) {
          continue;
        }
        if (!Array.isArray(rawMappings[PowerTSubsystems.VIRTUAL_SWITCH][PowerTSubsystems.CLIENT_NETWORK_ADAPTER][vswitchId])) {
          console.log("Power Topology: No connection: VIRTUAL_SWITCH - CLIENT_NETWORK_ADAPTER: ", vswitchId);
          continue;
        }

        let groupSingleVSwitchVLAN = {
          label: serverName,
          id: `${serverId}-${vswitchId}-vlan`,
          children: [],
          childrenLabel: "VLAN"
        };

        for (const clientAdaperId of rawMappings[PowerTSubsystems.VIRTUAL_SWITCH][PowerTSubsystems.CLIENT_NETWORK_ADAPTER][vswitchId]) {
          if (!connectionsToLPAR.CNA.includes(clientAdaperId)) {
            // iterate through them instead?
            continue;
          }

          if (!Array.isArray(rawMappings[PowerTSubsystems.CLIENT_NETWORK_ADAPTER][PowerTSubsystems.VIRTUAL_NETWORK][clientAdaperId])) {
            console.log("Power Topology: No connection: Client Adapter - VLAN: ", clientAdaperId);
            continue;
          }

          for (const VLANUID of rawMappings[PowerTSubsystems.CLIENT_NETWORK_ADAPTER][PowerTSubsystems.VIRTUAL_NETWORK][clientAdaperId]) {

            if (!connectionsToLPAR.VLAN.includes(VLANUID)) {
              if (!connectionsToLPAR.VLAN.includes(VLANUID)) {
                connectionsToLPAR.VLAN.push(VLANUID);
                groupSingleVSwitchVLAN.children.push({
                  label: `${subsystemIdNames[PowerTSubsystems.VIRTUAL_NETWORK][VLANUID]}`,
                  id: VLANUID,
                  wwn: VLANUID,
                });
              }
            }

            if (!Array.isArray(rawMappings[PowerTSubsystems.VIRTUAL_NETWORK][PowerTSubsystems.TRUNK][VLANUID])) {
              console.log("Power Topology: No connection: VIRTUAL_NETWORK - TRUNK: ", VLANUID);
              continue;
            }

            for (const trunkId of rawMappings[PowerTSubsystems.VIRTUAL_NETWORK][PowerTSubsystems.TRUNK][VLANUID]) {
              if (!connectionsToLPAR.trunk.includes(trunkId)) {
                connectionsToLPAR.trunk.push(trunkId);
              }
            }

            connections.push({
              sourceWwn: clientAdaperId,
              destinationWwn: VLANUID,
              sourceType: "cna",
              destinationType: "vlan",
              percent: 0,
              text: "",
              isWwn: false
            });


          }
        }

        if (!connectionsToLPAR.vSwitch.includes(vswitchId)) {
          if (!groupSingleVSwitchVLAN.children.length) {
            continue;
          }
          connectionsToLPAR.vSwitch.push(vswitchId);
          singleServerVSwitchChildren.push({
            label: subsystemIdNames[PowerTSubsystems.VIRTUAL_SWITCH][vswitchId],
            id: vswitchId,
            //url: URL.generate('power', 'vm', vswitchId),
            children: groupSingleVSwitchVLAN.children,
            //groups: [
            //  {
            //    label: 'VLAN',
            //    children: groupSingleVSwitchVLAN.children,
            //    type: 'vlan'
            //  },
            //],
          });

          if (!rawMappings[PowerTSubsystems.VIRTUAL_SWITCH][PowerTSubsystems.TRUNK][vswitchId]?.length) {
            continue;
          }
          //for (const trunkId of rawMappings[PowerTSubsystems.VIRTUAL_SWITCH][PowerTSubsystems.TRUNK][vswitchId]) {
          //  if (!connectionsToLPAR.trunk.includes(trunkId)) {
          //    connectionsToLPAR.trunk.push(trunkId);
          //  }
          //}
        }

        }

        //
        // SEA TRUNK
        //
        for (const viosId of rawMappings[PowerTSubsystems.SERVER][PowerTSubsystems.VIOS][serverId]) {
        const viosName = subsystemIdNames[PowerTSubsystems.VIOS][viosId];

        let groupSingleVIOSTrunk = {
          label: viosName,
          id: `${viosId}-trunk`,
          children: [],
          childrenLabel: "Trunk"
        };

        if (!Array.isArray(rawMappings[PowerTSubsystems.VIOS][PowerTSubsystems.TRUNK][viosId])) {
          console.log("Power Topology: No connection: VIOS - TRUNK: ", viosId);
          continue;
        }


        for (const trunkId of rawMappings[PowerTSubsystems.VIOS][PowerTSubsystems.TRUNK][viosId]) {
          if (!connectionsToLPAR.trunk.includes(trunkId)) {
            continue;
          }
          if (!Array.isArray(rawMappings[PowerTSubsystems.TRUNK][PowerTSubsystems.VIRTUAL_NETWORK][trunkId])) {
            console.log("Power Topology: No connection: TRUNK - VIRTUAL_NETWORK: ", trunkId);
            continue;
          }

          groupSingleVIOSTrunk.children.push({
            label: subsystemIdNames[PowerTSubsystems.TRUNK][trunkId],
            id: trunkId,
            url: virtualEthernets[trunkId.replace("-trunk", "")]
              ?
              URL.generate('power', 'virtualethernet', trunkId.replace("-trunk", ""))
              :
              undefined,
            wwn: trunkId,
          });

          for (const VLANUID of rawMappings[PowerTSubsystems.TRUNK][PowerTSubsystems.VIRTUAL_NETWORK][trunkId]) {
            if (!Array.isArray(rawMappings[PowerTSubsystems.TRUNK][PowerTSubsystems.VIRTUAL_SWITCH][trunkId])) {
              console.log("Power Topology: No connection: TRUNK - VIRTUAL_SWITCH: ", trunkId);
              continue;
            }
            for (const vSwitch of rawMappings[PowerTSubsystems.TRUNK][PowerTSubsystems.VIRTUAL_SWITCH][trunkId]) {

              if (!rawMappings[PowerTSubsystems.VIRTUAL_SWITCH][PowerTSubsystems.VIRTUAL_NETWORK][vSwitch].includes(VLANUID)) {
                continue;
              }
              if (!connectionsToLPAR.VLAN.includes(VLANUID)) {
                continue;
              }

              connections.push({
                sourceWwn: VLANUID,
                destinationWwn: trunkId,
                sourceType: "vlan",
                destinationType: "sea_trunk",
                percent: 0,
                text: "",
                isWwn: false
              });
            }
          }
        }

        //
        // SEA
        //
        let groupSingleVIOSSea = {
          label: viosName,
          id: `${viosId}-sea`,
          children: [],
          childrenLabel: "SEA"
        };

        if (!Array.isArray(rawMappings[PowerTSubsystems.VIOS][PowerTSubsystems.TRUNK][viosId])) {
          console.log("Power Topology: No connection: VIOS - TRUNK: ", viosId);
          continue;
        }

        for (const seaId of rawMappings[PowerTSubsystems.VIOS][PowerTSubsystems.SEA][viosId]) {

          if (!Array.isArray(rawMappings[PowerTSubsystems.SEA][PowerTSubsystems.TRUNK][seaId])) {
            console.log("Power Topology: No connection: SEA - TRUNK: ", seaId);
            continue;
          }
          for (const trunkId of rawMappings[PowerTSubsystems.SEA][PowerTSubsystems.TRUNK][seaId]) {
            if (!connectionsToLPAR.trunk.includes(trunkId)) {
              continue;
            }
            if (!connectionsToLPAR.SEA.includes(seaId)) {
              connectionsToLPAR.SEA.push(seaId);

              groupSingleVIOSSea.children.push({
                label: subsystemIdNames[PowerTSubsystems.SEA][seaId],
                id: seaId,
                url: seaLocationMap[seaId] ? URL.generate('power', 'sea', seaLocationMap[seaId]) : undefined,
                wwn: seaId,
              });

            }

            connections.push({
              sourceWwn: trunkId,
              destinationWwn: seaId,
              sourceType: "sea_trunk",
              destinationType: "sea",
              percent: 0,
              text: "",
              isWwn: false
            });
          }
        }


        if (groupSingleVIOSTrunk.children.length && groupSingleVIOSSea.children.length) {
          singleServerVIOSChildren.push({
            label: viosName,
            id: viosId,
            url: URL.generate('power', 'vm', viosId),
            groups: [
              {
                label: 'SEA Trunk (PVID)',
                children: groupSingleVIOSTrunk.children,
                type: 'sea_trunk'
              },
              {
                label: 'SEA',
                children: groupSingleVIOSSea.children,
                type: 'sea'
              }
            ],
          });
        }

        }

        //
        // Physical Adapter
        //

        if (!rawMappings[PowerTSubsystems.SERVER][PowerTSubsystems.ETHERNET_ADAPTER].hasOwnProperty(serverId)) {
          console.log(`No Ethernet Adapter found at ${subsystemIdNames[PowerTSubsystems.SERVER][serverId]}`);
          continue;
        }

        for (const reaId of rawMappings[PowerTSubsystems.SERVER][PowerTSubsystems.ETHERNET_ADAPTER][serverId]) {

        for (const seaId in subsystemIdNames[PowerTSubsystems.SEA]) {
          if (!connectionsToLPAR.SEA.includes(seaId)) {
            continue;
          }

          if (!rawMappings[PowerTSubsystems.SEA][PowerTSubsystems.ETHERNET_ADAPTER][seaId]) {
            //console.log("SKIPPING - no mapping");
            //console.log(reaId);
            //console.log(seaId);
            continue;
          }

          if (rawMappings[PowerTSubsystems.SEA][PowerTSubsystems.ETHERNET_ADAPTER][seaId] == reaId) {
            if (!connectionsToLPAR.REA.includes(reaId)) {
              connectionsToLPAR.REA.push(reaId);
              singleServerREAChildren.push({

                label: subsystemIdNames[PowerTSubsystems.ETHERNET_ADAPTER][reaId],
                id: reaId,
                url: subsystemIdNames[PowerTSubsystems.ETHERNET_ADAPTER][reaId].match(/\(.*\)/) ?
                  URL.generate('power', 'generic', reaId.replace("-sea_physical", ""))
                  :
                  undefined,
                wwn: reaId,
              });
            }
            connections.push({
              sourceWwn: seaId,
              destinationWwn: reaId,
              sourceType: "sea",
              destinationType: "sea_physical",
              percent: 0,
              text: "",
              isWwn: false
            });
          }
        }

        }

        //
        // fill SERVER
        //
        const serverBuilder = createTopologyItemBuilder(serverName, serverId)
          .withUrl(URL.generate('power', 'server', serverId));

        if (singleServerLparsChildren.length) {
          serverBuilder.addGroups(
            [
              {
                label: 'LPAR',
                children: singleServerLparsChildren,
                type: 'lpar'
              },
              {
                label: 'CNA',
                children: singleServerAdaptersChildren,
                type: 'cna'
              },
              {
                label: 'vSwitch / VLAN',
                children: singleServerVSwitchChildren,
                type: 'vlan'
              },
              {
                label: 'VIOS',
                children: singleServerVIOSChildren,
                type: 'vios'
              },
              {
                label: 'REA',
                children: singleServerREAChildren,
                type: 'sea_physical'
              }
            ]
          );
          groups.server_all_groups.children.push(serverBuilder.build());
        }
      }
      catch (error) {
        if (pageServerId === serverId) {
          throw new Error(error);
        } else {
          console.warn("ERROR: Power SEA Topology - " + serverName);
          console.warn(error);
        }

      }
    }

    const topologyBuilder = createTopologyBuilder()
      .addConnections(connections)
      .setExclude([Mode.PARENT])
      .setLimit(100)
      .addGroup(groups.server_all_groups.label, groups.server_all_groups.type, groups.server_all_groups.children)
      .setOrder([["server"]]); // lpar + cna + vSwitch + trunk + sea + rea

    // // TEST
    // topologyBuilder.setLayouts([
    //   {
    //     label: "LPAR - REA",
    //     excludeTypes: ['cna', 'vlan', 'vios'],
    //   }
    // ], { overview: false, all: true });
    // // END TEST

    //let fs = require('fs');
    //fs.writeFile("/home/lpar2rrd/nextgen/nextgen/topology_debug.json", JSON.stringify(custom_data), function(err) {
    //    if (err) {
    //        console.log(err);
    //    }
    //});
    //fs.writeFile("/home/lpar2rrd/nextgen/nextgen/topology_debug_subsystems.json", JSON.stringify(subsystemIdNames), function(err) {
    //    if (err) {
    //        console.log(err);
    //    }
    //});
    //fs.writeFile("/home/lpar2rrd/nextgen/nextgen/topology_debug_raw_mapping.json", JSON.stringify(rawMappings), function(err) {
    //    if (err) {
    //        console.log(err);
    //    }
    //});


    return {
      title: 'Topology',
      content: [await topologyBuilder.build()],
    };
  }


  /**
   * IBM Power SR-IOV Topology
   *
   * Topology Structure:
   *
   * - Server / LPAR
   * - LPAR - LP 1:n
   * - VIOS / LP
   * - LP - SR-IOV Physical n:1
   * - Server / SR-IOV Physical
   * - SR-IOV Physical - SR-IOV 1:1
   * - Server / SR-IOV
   *
   * Server/LPAR - VIOS/SR-IOV Logical - Server/SR-IOV Physical - Server/SR-IOV
   *
   */
  static async 'power-sriov'(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {

    let tab: Tab = {
      title: 'SR-IOV',
      content: [],
    };

    const level = topologyRequest.level ? topologyRequest.level : 'all';
    let serverId: string = topologyRequest.item_id;

    if (level == 'vios' || level == 'lpar') {
      const item = await getDataSource().getRepository(ObjectItem).findOne({
        where: {
          item_id: topologyRequest.item_id,
        },
        relations: {
          parents: {
            _parent: true,
          },
          properties: true,
        },
        withDeleted: true,
      });

      const server = item?.parents.find((parent) => parent._parent?.subsystem === 'server');
      serverId = server ? server._parent.item_id : undefined;
    }

    enum mappingPrescription {
      server_LPAR,  // Server / LPAR
      LPAR_LP,      // LPAR - LP 1:n

      server_VIOS,
      VIOS_LP,      // VIOS / LP
      LP_SRIOV,     // LP - SR-IOV n:1
      LP_VIOS, // mapping helper

      LP_SRIOV_PHYS,
      SERVER_SRIOV_PHYS,  // Server / SR-IOV Physical

      SERVER_SRIOV, // Server / SR-IOV
      SRIOV_PHYS_SRIOV,   // SR-IOV - SR-IOV Physical 1:1
    }

    let rawMappings = {};
    rawMappings[mappingPrescription.server_LPAR] = {};
    rawMappings[mappingPrescription.server_VIOS] = {};
    rawMappings[mappingPrescription.LPAR_LP] = {};
    rawMappings[mappingPrescription.VIOS_LP] = {};
    rawMappings[mappingPrescription.LP_SRIOV] = {};
    rawMappings[mappingPrescription.LP_VIOS] = {};
    rawMappings[mappingPrescription.LP_SRIOV_PHYS] = {};
    rawMappings[mappingPrescription.SERVER_SRIOV_PHYS] = {};
    rawMappings[mappingPrescription.SERVER_SRIOV] = {};
    rawMappings[mappingPrescription.SRIOV_PHYS_SRIOV] = {};

    enum Subsystems {
      server = 'server',
      LPAR = 'lpar',
      VIOS = 'vios',
      sriovlogical = 'sriovlogical',
      sriovphysical = 'sriovphysical',
      sriov = 'sriov',
    }

    let subsystemIdNames = {};
    subsystemIdNames[Subsystems.server] = {};
    subsystemIdNames[Subsystems.LPAR] = {};
    subsystemIdNames[Subsystems.VIOS] = {};
    subsystemIdNames[Subsystems.sriovlogical] = {};
    subsystemIdNames[Subsystems.sriovphysical] = {};
    subsystemIdNames[Subsystems.sriov] = {};

    enum relationPropertyName {
      SERVER = 'server',
      VIOS = 'related_vios',
      LPAR = 'related_lpar',
      SRIOV = 'related_sriov',
      SRIOV_PHYS = 'related_sriov_physical',
    }


    // TODO: filter out VIOSs
    //
    // Servers
    //
    {

      let allServers = await getDataSource().getRepository(ObjectItem).find({
        where: {
          hw_type: 'power',
          subsystem: 'server',
        },
      });

      if (serverId) {
        allServers = allServers.filter(item => item.item_id == serverId);
      }

      if (request) {
        allServers = await ACLCheck.filterObjectItemsWithRequest(request, allServers);
      };
      for (let server of allServers) {
        subsystemIdNames[Subsystems.server][server.item_id] = server.alias ? server.alias : server.label;
      }

    }
    //
    // LPAR
    //
    {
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
        allLparItems = await ACLCheck.filterObjectItemsWithRequest(request, allLparItems);
      };

      for (const lpar of allLparItems) {
        // LPAR level = allow only current LPAR
        subsystemIdNames[Subsystems.LPAR][lpar.item_id] = lpar.alias ? lpar.alias : lpar.label;

        // map servers
        // collect labels
        const serverId = lpar.parents.filter(par => par._parent.subsystem == 'server')?.[0]?.parent;
        if (!serverId) {
          console.log(`Missing server parent for ${lpar}`);
          continue;
        }
        const lparType = lpar.properties.filter(property => property.property_name == "PartitionType")[0]?.property_value;
        if (lparType && lparType == 'Virtual IO Server') {
          if (!Array.isArray(rawMappings[mappingPrescription.server_VIOS][serverId]) || !rawMappings[mappingPrescription.server_VIOS][serverId].length) {
            rawMappings[mappingPrescription.server_VIOS][serverId] = [];
          }
          rawMappings[mappingPrescription.server_VIOS][serverId].push(lpar.item_id);

        }

        if (level == 'lpar') {
          if (lpar.item_id != topologyRequest.item_id) {
            continue;
          }
        }

        if (!Array.isArray(rawMappings[mappingPrescription.server_LPAR][serverId]) || !rawMappings[mappingPrescription.server_LPAR][serverId].length) {
          rawMappings[mappingPrescription.server_LPAR][serverId] = [];
        }

        rawMappings[mappingPrescription.server_LPAR][serverId].push(lpar.item_id);
      }

    }
    //
    // SR-IOV Logical
    //
    {

      const sriovLogical: ObjectItem[] = await getDataSource().getRepository(ObjectItem).find({
        where: {
          hw_type: 'power',
          subsystem: 'sriovlogical',
          properties: [
            {
              property_name: relationPropertyName.LPAR,
            },
            {
              property_name: relationPropertyName.VIOS,
            },
            {
              property_name: relationPropertyName.SRIOV,
            },
            {
              property_name: relationPropertyName.SRIOV_PHYS,
            },
          ],
          parents: serverId ? {
            parent: serverId,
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

      for (const item of sriovLogical) {
        let sriovLogLabel = item.alias ? item.alias : item.label;
        //sriovLogLabel = sriovLogLabel.replace(/.+\-S/i, "S");
        sriovLogLabel = sriovLogLabel.replace(/.+\./i, "");
        subsystemIdNames[Subsystems.sriovlogical][item.item_id] = sriovLogLabel;
        //
        // LPAR - LP
        //
        let LPARID = item.properties.filter(property => property.property_name == relationPropertyName.LPAR)[0]?.property_value;

        if (level == 'lpar') {
          if (LPARID != topologyRequest.item_id) {
            continue;
          }
        }

        if (!Array.isArray(rawMappings[mappingPrescription.LPAR_LP][LPARID]) || !rawMappings[mappingPrescription.LPAR_LP][LPARID].length) {
          rawMappings[mappingPrescription.LPAR_LP][LPARID] = [];
        }
        rawMappings[mappingPrescription.LPAR_LP][LPARID].push(item.item_id);

        //
        // SERVER - LP
        //
        //let serverId  = item.parents.filter(par=>par._parent.subsystem=='server')[0].parent;
        //if (! Array.isArray(rawMappings[mappingPrescription.SERVER_LP][serverId]) || ! rawMappings[mappingPrescription.SERVER_LP][serverId].length) {
        //    rawMappings[mappingPrescription.SERVER_LP][serverId] = [];
        //}
        //rawMappings[mappingPrescription.SERVER_LP][serverId].push(item.item_id)
        //
        // VIOS - LP
        //
        const VIOSID = item.properties.filter(property => property.property_name == relationPropertyName.VIOS)[0]?.property_value;
        if (!Array.isArray(rawMappings[mappingPrescription.VIOS_LP][VIOSID]) || !rawMappings[mappingPrescription.VIOS_LP][VIOSID].length) {
          rawMappings[mappingPrescription.VIOS_LP][VIOSID] = [];
        }
        rawMappings[mappingPrescription.VIOS_LP][VIOSID].push(item.item_id);
        //rawMappings[mappingPrescription.LP_VIOS][item.item_id] = [VIOSID];

        //
        // LP - SRIOV
        //
        const SRIOVID = item.properties.filter(property => property.property_name == relationPropertyName.SRIOV)[0]?.property_value;
        if (!Array.isArray(rawMappings[mappingPrescription.LP_SRIOV][item.item_id]) || !rawMappings[mappingPrescription.LP_SRIOV][item.item_id].length) {
          rawMappings[mappingPrescription.LP_SRIOV][item.item_id] = [];
        }
        rawMappings[mappingPrescription.LP_SRIOV][item.item_id].push(SRIOVID);
        //
        // LP - SRIOV PHYSICAL
        //
        const SRIOVPHYSID = item.properties.filter(property => property.property_name == relationPropertyName.SRIOV_PHYS)[0]?.property_value;
        subsystemIdNames[Subsystems.sriovphysical][SRIOVPHYSID] = SRIOVPHYSID;
        if (!Array.isArray(rawMappings[mappingPrescription.LP_SRIOV_PHYS][item.item_id]) || !rawMappings[mappingPrescription.LP_SRIOV_PHYS][item.item_id].length) {
          rawMappings[mappingPrescription.LP_SRIOV_PHYS][item.item_id] = [];
        }
        rawMappings[mappingPrescription.LP_SRIOV_PHYS][item.item_id].push(SRIOVPHYSID);
      }

    }
    //
    // SR-IOV Phys
    //
    {

      const sriovPhysical: ObjectItem[] = await getDataSource().getRepository(ObjectItem).find({
        where: {
          hw_type: 'power',
          subsystem: 'sriovphysical',
          properties: [
            {
              property_name: relationPropertyName.LPAR,
            },
            {
              property_name: relationPropertyName.SRIOV,
            },
            //{
            //  property_name: "PhysicalPortID",
            //},
          ],
          parents: serverId ? {
            parent: serverId,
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

      for (const item of sriovPhysical) {
        //
        // SERVER - Phys Port
        //
        if (level == "lpar") {
          if (!(item.item_id in subsystemIdNames[Subsystems.sriovphysical])) {
            continue;
          }
        }
        //
        // SERVER / SR-IOV Physical
        //
        let sriovphysLabel = item.alias ? item.alias : item.label;
        //sriovphysLabel = sriovphysLabel.replace(/.+\-T/i, "T");
        sriovphysLabel = sriovphysLabel.replace(/.+\./i, "");
        //let sriovPortID  = item.properties.filter(property=>property.property_name=="PhysicalPortID")[0].property_value;
        subsystemIdNames[Subsystems.sriovphysical][item.item_id] = sriovphysLabel;

        const serverId = item.parents.filter(par => par._parent.subsystem == 'server')?.[0]?.parent;
        if (!serverId) {
          console.log(`Missing server parent for ${item}`);
          continue;
        }
        if (!Array.isArray(rawMappings[mappingPrescription.SERVER_SRIOV_PHYS][serverId]) || !rawMappings[mappingPrescription.SERVER_SRIOV_PHYS][serverId].length) {
          rawMappings[mappingPrescription.SERVER_SRIOV_PHYS][serverId] = [];
        }
        rawMappings[mappingPrescription.SERVER_SRIOV_PHYS][serverId].push(item.item_id);
        //
        // Server / SR-IOV
        //
        const sriovID = item.properties.filter(property => property.property_name == relationPropertyName.SRIOV)[0]?.property_value;
        if (!Array.isArray(rawMappings[mappingPrescription.SERVER_SRIOV][serverId]) || !rawMappings[mappingPrescription.SERVER_SRIOV][serverId].length) {
          rawMappings[mappingPrescription.SERVER_SRIOV][serverId] = [];
        }
        rawMappings[mappingPrescription.SERVER_SRIOV][serverId].push(sriovID);
        //
        // SR-IOV Physical - SR-IOV
        //
        if (!Array.isArray(rawMappings[mappingPrescription.SRIOV_PHYS_SRIOV][item.item_id]) || !rawMappings[mappingPrescription.SRIOV_PHYS_SRIOV][item.item_id].length) {
          rawMappings[mappingPrescription.SRIOV_PHYS_SRIOV][item.item_id] = [];
        }
        rawMappings[mappingPrescription.SRIOV_PHYS_SRIOV][item.item_id].push(sriovID);

      }

    }

    //console.dir(rawMappings, { depth: null });

    //-----------------------------------------------------------------------------------------------------------------
    // MAPPING INTO TOPOLOGY BOX
    //-----------------------------------------------------------------------------------------------------------------
    let connections: TopologyConnectionWwn[] = [];

    let groups: Record<string, TopologyGroup> = {
      server_all_groups: {
        label: "Server",
        children: [],
        type: "server"
      },
    };

    for (const serverId in subsystemIdNames[Subsystems.server]) {
      const serverName = subsystemIdNames[Subsystems.server][serverId];

      if (!rawMappings[mappingPrescription.server_VIOS][serverId]) {
        continue;
      }


      let groupSingleServerLpars = {
        label: serverName,
        id: `${serverId}-lpar`,
        url: URL.generate('power', 'server', serverId),
        children: [],
        childrenLabel: "LPAR"
      };
      let groupSingleServerVIOSSriovlogical = {
        label: serverName,
        id: `${serverId}-sriovlog`,
        url: URL.generate('power', 'server', serverId),
        children: [],
        childrenLabel: "SR-IOV Phys"
      };

      let groupSingleServerPhysPorts = {
        label: serverName,
        id: `${serverId}-sriovphys`,
        url: URL.generate('power', 'server', serverId),
        children: [],
        childrenLabel: "SR-IOV Phys"
      };

      let groupSingleServerSriovAdapter = {
        label: serverName,
        id: `${serverId}-sriov`,
        url: URL.generate('power', 'server', serverId),
        children: [],
        childrenLabel: "SR-IOV Adapter"
      };
      //
      // SERVER/LPAR
      //
      for (const lparId of rawMappings[mappingPrescription.server_LPAR][serverId]) {
        if (!rawMappings[mappingPrescription.LPAR_LP][lparId]) {
          continue;
        }
        groupSingleServerLpars.children.push({
          label: subsystemIdNames[Subsystems.LPAR][lparId],
          id: lparId,
          url: URL.generate('power', 'vm', lparId),
          wwn: lparId,
        });
      }
      if (!groupSingleServerLpars.children.length) {
        continue;
      }

      //
      // VIOS/LP
      //
      for (const viosID of rawMappings[mappingPrescription.server_VIOS][serverId]) {

        const viosName = subsystemIdNames[Subsystems.LPAR][viosID];
        let groupSingleVIOSLogPorts = {
          label: viosName,
          id: `${viosID}-sriovlogical`,
          url: URL.generate('power', 'vm', viosID),
          children: [],
          childrenLabel: "SR-IOV Logical"
        };

        if (!rawMappings[mappingPrescription.VIOS_LP][viosID]) {
          continue;
        }
        for (const LogPort of rawMappings[mappingPrescription.VIOS_LP][viosID]) {
          groupSingleVIOSLogPorts.children.push({
            label: subsystemIdNames[Subsystems.sriovlogical][LogPort],
            id: LogPort,
            url: URL.generate('power', 'sriovlogical', LogPort),
            wwn: LogPort,
          });

        }

        if (groupSingleVIOSLogPorts.children.length) {
          groupSingleServerVIOSSriovlogical.children.push({
            label: viosName,
            id: viosID,
            groups: [
              {
                label: 'SR-IOV Logical',
                children: groupSingleVIOSLogPorts.children,
                type: 'sriovlogical'
              },
            ],
          });

        }

      }

      //
      // LPAR - LP
      // VIOS/SRIOV Phys
      // LP - SRIOV Phys
      //
      let connectedPhysPorts = [];
      let connectedPhysToSriov = [];

      for (const lparId of rawMappings[mappingPrescription.server_LPAR][serverId]) {
        if (!rawMappings[mappingPrescription.LPAR_LP][lparId]) {
          continue;
        }
        for (const LogPort of rawMappings[mappingPrescription.LPAR_LP][lparId]) {
          //let cna_combined_label = `${subsystemIdNames[Subsystems.LPAR][lparId]}`;
          connections.push({
            sourceWwn: lparId,
            destinationWwn: LogPort,
            sourceType: "lpar",
            destinationType: "sriovlogical",
            percent: 0,
            text: "",
            isWwn: false
          });

          for (const PhysPort of rawMappings[mappingPrescription.LP_SRIOV_PHYS][LogPort]) {
            if (!connectedPhysPorts.includes(PhysPort)) {
              connectedPhysPorts.push(PhysPort);
              groupSingleServerPhysPorts.children.push({
                label: subsystemIdNames[Subsystems.sriovphysical][PhysPort],//subsystemIdNames[Subsystems.sriovlogical][LogPort],
                id: PhysPort,
                url: URL.generate('power', 'sriovphysical', PhysPort),
                wwn: PhysPort,
              });
            }
            connections.push({
              sourceWwn: LogPort,
              destinationWwn: PhysPort,
              sourceType: "sriovlogical",
              destinationType: "sriovphysical",
              percent: 0,
              text: "",
              isWwn: false
            });

            for (const sriov of rawMappings[mappingPrescription.SRIOV_PHYS_SRIOV][PhysPort]) {
              if (!connectedPhysToSriov.includes(PhysPort)) {
                connectedPhysToSriov.push(PhysPort);
                groupSingleServerSriovAdapter.children.push({
                  label: sriov,//subsystemIdNames[Subsystems.sriovlogical][LogPort],
                  id: sriov,
                  wwn: sriov,
                });

                connections.push({
                  sourceWwn: PhysPort,
                  destinationWwn: sriov,
                  sourceType: "sriovphysical",
                  destinationType: "sriov",
                  percent: 0,
                  text: "",
                  isWwn: false
                });
              }
            }
          }
        }
      }

      if (!groupSingleServerPhysPorts.children.length) {
        console.log("Skipping: groupSingleServerPhysPorts.children.length")
        continue;
      }


      const serverBuilder = createTopologyItemBuilder(serverName, serverId)
        .withUrl(URL.generate('power', 'server', serverId));

      if (groupSingleServerPhysPorts.children.length) {
        serverBuilder.addGroups(
          [
            {
              label: 'LPAR',
              children: groupSingleServerLpars.children,
              type: 'lpar'
            },
            {
              label: 'VIOS',
              children: groupSingleServerVIOSSriovlogical.children,
              type: 'vios'
            },
            {
              label: 'SR-IOV Physical',
              children: groupSingleServerPhysPorts.children,
              type: 'sriovphysical'
            },
            {
              label: 'SR-IOV Adapter',
              children: groupSingleServerSriovAdapter.children,
              type: 'sriov'
            },
          ]
        );
        groups.server_all_groups.children.push(serverBuilder.build());

      }



    } // eof server cycle

    const topologyBuilder = createTopologyBuilder()
      .addConnections(connections)
      .setExclude([Mode.PARENT])
      .setLimit(300)
      .addGroup(groups.server_all_groups.label, groups.server_all_groups.type, groups.server_all_groups.children)
      .setOrder([["server"]]);

    //console.dir(custom_data, {depth: null});

    return {
      title: 'Topology',
      content: [await topologyBuilder.build()],
    };
  }

  static async handleStorageVolumes(destinationType: string, volumeIds: string[], destinationLunToId: { [lunId: string]: string | string[]; }): Promise<[TopologyItem[], TopologyConnectionWwn[]]> {
    const storageItems: TopologyItem[] = [];
    const connections: TopologyConnectionWwn[] = [];

    const storages = await getDataSource().getRepository(ObjectItem).find({
      relations: {
        children: {
          _child: {
            mappings: true,
            properties: true // tmp
          }
        }
      }, where: {
        subsystem: 'device',
        children: {
          // Backing storage exposed to a VMware datastore can be a file
          // 'volume' (NFS) or a block 'lun' (FC/iSCSI). NetApp models FC LUNs
          // as subsystem 'lun' with the host NAA in storage_mappings, so both
          // must be matched or LUN-backed VMFS datastores never pair.
          _child: [{
            subsystem: In(['volume', 'lun']),
            mappings: [
              {
                target: false,
                wwn: Any(volumeIds.map((v) => v.toLowerCase())),
              },
              {
                target: false,
                wwn: Any(volumeIds.map((v) => v.toUpperCase())),
              },
            ]
          }, {
            subsystem: In(['volume', 'lun']),
            properties: [{
              property_name: 'lun_id',
              property_value: Any(volumeIds.map((v) => v.toLowerCase())),
            }, {
              property_name: 'lun_id',
              property_value: Any(volumeIds.map((v) => v.toUpperCase())),
            }]
          }]
        },
      }
    });

    for (const storage of storages) {
      const storageBuilder = createTopologyItemBuilder(storage.label, storage.item_id);

      for (const relation of storage.children) {
        const volume = relation?._child;
        if (!volume) {
          continue;
        }

        let mappingLunId = volume.mappings.find(m => !m.target)?.wwn;
        let propertyLunId = volume.properties.find(p => p.property_name === 'lun_id')?.property_value;

        storageBuilder.addChild(
          createTopologyItemBuilder(volume.label, volume.item_id, true)
            .withUrl(new URL().generateFromObject(volume))
            //.withWwn(lunId)
            .build()
        );

        const validId = (id: string | undefined) => id && id !== '-' ? id : undefined;
        const mLun = validId(mappingLunId);
        const pLun = validId(propertyLunId);
        const destination = (mLun ? destinationLunToId[mLun.toLowerCase()] || destinationLunToId[mLun.toUpperCase()] : undefined)
          || (pLun ? destinationLunToId[pLun.toLowerCase()] || destinationLunToId[pLun.toUpperCase()] : undefined);

        if (!destination) {
          continue;
        }

        if (Array.isArray(destination)) {
          for (const dest of destination) {
            if (validId(dest)) {
              connections.push({
                sourceWwn: volume.item_id,
                destinationWwn: dest,
                sourceType: 'volume',
                destinationType: destinationType,
                percent: 0,
                text: '',
                isWwn: false,
              });
            }
          }
        } else {
          connections.push({
            sourceWwn: volume.item_id,
            destinationWwn: destination,
            sourceType: 'volume',
            destinationType: destinationType,
            percent: 0,
            text: '',
            isWwn: false,
          });
        }
      }

      storageItems.push(
        storageBuilder
          .withUrl(new URL().generateFromObject(storage))
          .build()
      );
    }

    return [storageItems, connections];
  }

  static async handleSanSwitches(destinationType: string, destinationWwns?: string[]): Promise<[TopologyItem[], TopologyConnectionWwn[], string[], string[]]> {
    const devices = await this.#getSanSwitches();
    let wwnConnections: TopologyConnectionWwn[] = [];
    let items: TopologyItem[] = [];
    let wwnsTarget: string[] = [];
    let wwnsSource: string[] = [];

    for (const device of devices) {
      let children: TopologyItem[] = [];
      for (const relation of device.children) {
        const port = relation._child;

        const myWwn = port.mappings.find((wwn) => wwn.target === false);

        // skip ports without own WWN
        if (myWwn) {
          for (const mapping of port.mappings) {
            if (mapping.target === false) {
              continue;
            }

            if (destinationWwns && !destinationWwns.includes(mapping.wwn)) {
              continue;
            }

            wwnsTarget.push(mapping.wwn);
            wwnsSource.push(myWwn.wwn);

            if (port.heatmaps.length >= 2) {
              const data_in_util = port.heatmaps.find((heatmap) => heatmap.metric === 'data_in_util');
              const data_out_util = port.heatmaps.find((heatmap) => heatmap.metric === 'data_out_util');
              if (data_out_util && data_in_util) {
                wwnConnections.push({
                  sourceWwn: myWwn.wwn,
                  destinationWwn: mapping.wwn,
                  sourceType: 'san',
                  destinationType: destinationType,
                  percent: +((data_out_util.value + data_in_util.value) / 2).toFixed(2),
                  text: '',
                  isWwn: true,
                });
              }
            } else {
              wwnConnections.push({
                sourceWwn: myWwn.wwn,
                destinationWwn: mapping.wwn,
                sourceType: 'san',
                destinationType: destinationType,
                percent: 0,
                text: '',
                isWwn: true,
              });
            }
          }
          children.push({
            label: port.label,
            id: port.item_id,
            url: new URL().generateFromObject(port),
            wwn: myWwn.wwn,
          });
        }
      }
      items.push({
        label: device.label,
        id: device.item_id,
        url: new URL().generateFromObject(device),
        childrenLabel: 'Port',
        children: children,
      });
    }

    return [items, wwnConnections, wwnsTarget, wwnsSource];
  }

  static async #getSanSwitches(fabric_id?: string, cisco?: boolean, device_id?: string, port_id?: string): Promise<ObjectItem[]> {
    return await getDataSource()
      .getRepository(ObjectItem)
      .find({
        relations: {
          hw_type_entity: true,
          children: {
            _child: {
              mappings: true,
              heatmaps: true,
              parents: cisco && fabric_id ? true : undefined,
            },
          },
          parents: !cisco && fabric_id ? true : undefined,
        },
        where: {
          subsystem: 'device',
          item_id: device_id,
          hw_type_entity: {
            class: 'san',
          },
          children: {
            _child: {
              subsystem: 'sanport',
              mappings: true,
              item_id: port_id,
              parents:
                cisco && fabric_id
                  ? {
                    parent: fabric_id,
                  }
                  : undefined,
            },
          },
          parents:
            !cisco && fabric_id
              ? {
                parent: fabric_id,
              }
              : undefined,
        },
      });
  }

  static async getLanSwitches(request: Request): Promise<{ [switchId: string]: { label: string; item_id: string; ports: LanTopologyPort[]; }; }> {
    let devices = await getDataSource().getRepository(ObjectItem).find({
      relations: {
        children: {
          _child: true
        },
        hw_type_entity: true
      },
      where: {
        hw_type_entity: {
          class: 'lan'
        },
        subsystem: 'device',
      }
    });

    devices = await ACLCheck.filterObjectItemsWithRequest(request, devices);

    const portIds: string[] = [];
    devices.forEach(device => {
      device.children.forEach(relation => {
        if (relation._child) {
          portIds.push(relation._child.item_id);
        }
      });
    });

    // CDP: also load cdpLocChassisId (MAC-based lookup) and sysName (hostname-based lookup)
    const devicesProperties = await getDataSource().getRepository(ItemProperty).find({
      where: {
        item_id: In(devices.map(device => device.item_id)),
        property_name: In(['lldpLocChassisId', 'cdpLocChassisId', 'sysName'])
      }, relations: {
        _item: true
      }
    });
    // MAC → device: used for LLDP (lldp_neighbor_mac) and CDP when remote_system is a MAC
    const devicePropertiesMap = new Map<string, { label: string; item_id: string; }>();
    // sysName → device: used for CDP when remote_system is a hostname
    const deviceSysNameMap = new Map<string, { label: string; item_id: string; }>();
    devicesProperties.forEach(prop => {
      if (prop.property_name === 'sysName') {
        deviceSysNameMap.set(prop.property_value.toLowerCase(), {
          label: prop._item.label,
          item_id: prop.item_id
        });
      } else {
        devicePropertiesMap.set(prop.property_value, {
          label: prop._item.label,
          item_id: prop.item_id
        });
      }
    });

    //console.log(devicePropertiesMap);

    // CDP: also load remote_system and remote_port (stored by LanCisco.pm from cdpCacheDeviceId/cdpCacheDevicePort)
    const properties = await getDataSource().getRepository(ItemProperty).find({
      where: {
        item_id: In(portIds),
        property_name: In(['lldp_neighbor_mac', 'lldp_neighbor_name', 'lldp_neighbor_port', 'remote_system', 'remote_port'])
      }
    });
    const propertiesMap = new Map<string, { lldp_neighbor_mac: string; lldp_neighbor_name: string; lldp_neighbor_port: string; remote_system: string; remote_port: string; }>();
    properties.forEach(prop => {
      if (!propertiesMap.has(prop.item_id)) {
        propertiesMap.set(prop.item_id, {
          lldp_neighbor_mac: '',
          lldp_neighbor_name: '',
          lldp_neighbor_port: '',
          remote_system: '',
          remote_port: ''
        });
      }
      propertiesMap.get(prop.item_id)[prop.property_name] = prop.property_value;
    });

    const switchWithPorts: { [switchId: string]: { label: string; item_id: string; ports: LanTopologyPort[]; }; } = {};
    for (const device of devices) {
      const connectedPorts: LanTopologyPort[] = [];
      for (const relation of device.children) {
        const port = relation._child;

        // skip soft deleted ports
        if (!port) {
          continue;
        }

        const portProperties = propertiesMap.get(port.item_id);
        // skip ports wihtout properties
        //if (!portProperties) {
        //  continue;
        //}

        // CDP takes priority over LLDP; LLDP is used as fallback when no CDP data is available
        const remoteSystem = portProperties?.remote_system;
        const hasLldp = !!(portProperties?.lldp_neighbor_mac || portProperties?.lldp_neighbor_port);

        let neighborPort: string;
        let connectedSwitchInfo: { label: string; mac: string; item_id: string; };

        if (remoteSystem) {
          // CDP – has priority; remote_system is either a MAC or a hostname (sysName)
          neighborPort = portProperties.remote_port;
          let resolvedSwitch: { label: string; item_id: string; } | undefined;
          if (isMacAddress(remoteSystem)) {
            resolvedSwitch = devicePropertiesMap.get(remoteSystem);
          } else {
            resolvedSwitch = deviceSysNameMap.get(remoteSystem.toLowerCase());
          }
          connectedSwitchInfo = {
            label: resolvedSwitch?.label ?? remoteSystem,
            mac: remoteSystem,
            item_id: resolvedSwitch?.item_id ?? null
          };
        } else if (hasLldp) {
          // LLDP – fallback
          const neighborMac = portProperties.lldp_neighbor_mac;
          neighborPort = portProperties.lldp_neighbor_port;
          connectedSwitchInfo = {
            label: devicePropertiesMap.get(neighborMac)?.label ?? null,
            mac: neighborMac,
            item_id: devicePropertiesMap.get(neighborMac)?.item_id ?? null
          };
        }

        connectedPorts.push({
          item_id: port.item_id,
          label: port.label,
          hw_type: port.hw_type,
          connected_port: {
            label: neighborPort,
            item_id: null
          },
          connected_switch: connectedSwitchInfo ?? { label: null, mac: null, item_id: null }
        });
      }
      switchWithPorts[device.item_id] = {
        label: device.label,
        item_id: device.item_id,
        ports: connectedPorts
      };
    }

    // connect ports
    for (const switchId in switchWithPorts) {
      for (const port of switchWithPorts[switchId].ports) {
        if (!port.connected_port.item_id && port.connected_switch.item_id) {
          const connectedDevice = switchWithPorts[port.connected_switch.item_id];
          if (connectedDevice) {
            // normalizePortName handles full Cisco names (e.g. "Ethernet0/1") and abbreviated ones (e.g. "Et0-1")
            const needle = normalizePortName(port.connected_port.label);
            const connectedPort = connectedDevice.ports.find(p => normalizePortName(p.label) === needle);
            if (connectedPort) {
              port.connected_port.item_id = connectedPort.item_id;
              port.connected_port.label = connectedPort.label;
            }
          }
        }
      }
    }

    //console.log(JSON.stringify(switchWithPorts, null, 2));

    return switchWithPorts;
  }

  static async 'tape-topology-v2'(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {
    try {
      const {
        TapeTopologyBuilder,
        TapeTopologyFactory
      } = await import('./topology/index');

      // Determine vendor and hardware type from request
      const hwType = topologyRequest.hw_type as string;
      const vendor = TapeTopologyFactory.getVendorFromHwType(hwType);

      // // Validate supported hardware type
      // if (!TapeTopologyFactory.isSupportedHwType(hwType)) {
      //   const warningBox = new TextBox();
      //   warningBox.text = `Unsupported hardware type for tape topology: ${hwType}`;
      //   return {
      //     title: 'Topology',
      //     content: [warningBox]
      //   };
      // }

      // Build hierarchy using factory
      const hierarchy = await TapeTopologyFactory.createHierarchy(
        topologyRequest.item_id || '',
        vendor,
        hwType as any,
        request
      );

      // Build topology with validation
      const buildResult = await TapeTopologyBuilder.buildFor(
        vendor,
        hwType as any,
        hierarchy
      );

      // Create response tab
      const tab: Tab = {
        title: 'Topology',
        content: []
      };

      if (buildResult.errors.length > 0) {
        console.error(`Tape Topology V2: Errors=${buildResult.errors}`);
        const emptyTopology: TopologyBox = await createTopologyBuilder()
          .setLimit(Topology.DEFAULT_LIMIT)
          .setExclude([Mode.CHILD])
          .build();
        tab.content.push(emptyTopology);
      } else {
        // Show topology
        tab.content.push(buildResult.topology);

        // // Show warnings if any
        // if (buildResult.warnings.length > 0) {
        //   const warningHtml = `
        //     <div class="alert alert-warning">
        //       <h6>Topology Warnings</h6>
        //       <ul>
        //         ${buildResult.warnings.map(w => `<li>${w}</li>`).join('')}
        //       </ul>
        //       <small>Build time: ${buildResult.buildTimeMs}ms</small>
        //     </div>
        //   `;

        //   const warningBox = new HtmlTextBox();
        //   warningBox.html = warningHtml;
        //   tab.content.push(warningBox);
        // }
      }

      return tab;

    } catch (error) {
      console.warn(`Tape Topology V2: Error=${error}`);
      const emptyTopology: TopologyBox = await createTopologyBuilder()
        .setLimit(Topology.DEFAULT_LIMIT)
        .setExclude([Mode.CHILD])
        .build();
      return {
        title: 'Topology',
        content: [emptyTopology],
      };
    }
  }

  static async getTopologyMenuTree(rootItems: MenuItem[], request?: Request): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [];
    const stupidClasses = [ClassKey.STORAGE, ClassKey.LAN, ClassKey.SAN];

    const isActiveMap: Record<string, boolean> = {};
    for (const rootItem of rootItems) {
      if (rootItem.isActive && rootItem.class) {
        isActiveMap[rootItem.class] = true;
        for (const child of rootItem.children || []) {
          isActiveMap[child.hwType || ''] = true;
        }
      }
    }

    const allClasses = await getDataSource().getRepository(Class).find({ select: ["_class", "label"], order: { class_order: "ASC" } });
    for (const className of allClasses) {
      if (!isActiveMap[className._class]) {
        continue;
      }
      const classDefinition = MetricsWrapper.getFullClassDefinition(className._class as ClassKey);
      if (!classDefinition) continue;
      if (classDefinition.topology?.isRootLevel) {
        // Add root level class to menu
        menuItems.push(
          {
            ...classDefinition.topology.menuItem,
            class: className._class,
          }
        );
      } else {
        let folder = null;
        if (!stupidClasses.includes(className._class as ClassKey)) {
          for (const [techKey, tech] of Object.entries(classDefinition.technology).sort((a, b) => a[1].order - b[1].order)) {
            if (!isActiveMap[techKey]) {
              continue;
            }
            if (tech.topology && tech.topology.menuItem) {
              if (!folder) {
                folder = new MenuFolder(className.label, className._class + "-topology");
                folder.class = className._class,
                folder.children = [];
              }
              folder.children.push({
                ...tech.topology.menuItem,
                hw_type: techKey,
              });
            }
          }
        }
        if (folder && folder.children.length) {
          menuItems.push(folder);
        }
      }
    }

    return menuItems;
  }

  static async 'lan'(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {
    const builder = createTopologyBuilder()
      .setLimit(Topology.DEFAULT_LIMIT);

    try {
      // Get data
      const lanSwitches = await this.getLanSwitches(request);

      // Prepare switch items
      const switchItems: TopologyItem[] = [];
      const connectedIds: string[] = [];

      // Filter for connected ports
      const idsFilter: string[] = [];
      for (const itemId in lanSwitches) {
        for (const port of lanSwitches[itemId].ports) {
          if (port.connected_port.item_id) {
            idsFilter.push(port.connected_port.item_id, port.item_id);
          }
        }
      }

      // Create switch items with ports using TopologyItemBuilder
      for (const itemId in lanSwitches) {
        const device = lanSwitches[itemId];
        let hwType: string;

        // Use TopologyItemBuilder for the switch device
        const switchBuilder = createTopologyItemBuilder(device.label, device.item_id);

        for (const port of device.ports) {
          if (idsFilter.includes(port.item_id)) {
            // Add port as child using TopologyItemBuilder
            switchBuilder.addChild(
              createTopologyItemBuilder(port.label, port.item_id, true)
                .withWwn(port.item_id)
                .withUrl(URL.generate(port.hw_type, 'physical', port.item_id))
                .build()
            );

            // Add connection via builder
            if (port.connected_port.item_id && !connectedIds.includes(port.connected_port.item_id)) {
              builder.addConnection(
                port.item_id,
                port.connected_port.item_id,
                'switch',
                'switch',
                0,
                false
              );
              connectedIds.push(port.connected_port.item_id, port.item_id);
            }

            if (!hwType) {
              hwType = port.hw_type;
            }
          }
        }

        // Only add switch if it has ports
        if (switchBuilder.toDebugObject().childrenCount > 0) {
          switchItems.push(
            switchBuilder
              .withUrl(URL.generate(hwType, 'device', device.item_id))
              .withChildrenLabel('Port')
              .build()
          );
        }
      }

      // Build topology
      builder
        .addGroup('Switch', 'switch', switchItems)
        .setOrder([['switch']]);

      const topology = await builder.build();

      return {
        title: 'LAN',
        content: [topology],
      };

    } catch (error) {
      console.error('Failed to build LAN topology:', error);

      const emptyTopology = await builder.build();
      return {
        title: 'LAN',
        content: [emptyTopology],
      };
    }
  }

  /**
   * FortiGate topology dispatcher. Builds a per-device or fleet-wide
   * topology graph from FortiGate ecosystem data (FortiLink, FortiAP,
   * HA, VPN tunnels) using the FortigateTopologyBuilder helper.
   *
   * Reached via POST /v1/topology with body {type: 'fortigate', item_id?}.
   */
  static async 'fortigate'(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {
    try {
      const { FortigateTopologyBuilder } = await import('./topology/builders/FortigateTopologyBuilder');
      const topology = topologyRequest.item_id
        ? await FortigateTopologyBuilder.buildForDevice(topologyRequest.item_id, request)
        : await FortigateTopologyBuilder.buildAll(request);

      return {
        title: 'FortiGate',
        content: [topology],
      };
    } catch (error) {
      console.error('Failed to build FortiGate topology:', error);
      const emptyTopology = await createTopologyBuilder().build();
      return {
        title: 'FortiGate',
        content: [emptyTopology],
      };
    }
  }


  /**
   * Example method demonstrating TopologyBuilder usage
   * Refactored version of simple topology with automatic validation
   */
  static async 'example-topology'(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {
    try {
      // Create builder with configuration
      const builder = createTopologyBuilder()
        .setLimit(Topology.DEFAULT_LIMIT)
        .setExclude([Mode.CUSTOM]); // Exclude custom mode from UI

      // Create servers using TopologyItemBuilder for cleaner construction
      const servers = [
        createTopologyItemBuilder('Server 1', 'srv1')
          .withWwn('srv1-wwn')
          .withUrl('/server/1')
          .build(),
        createTopologyItemBuilder('Server 2', 'srv2')
          .withWwn('srv2-wwn')
          .withUrl('/server/2')
          .build()
      ];

      // Create complex switch with ports using TopologyItemBuilder
      const switchWithPorts = createTopologyItemBuilder('Switch A', 'sw1')
        .withWwn('sw1-wwn')
        .withUrl('/switch/1')
        .addChild(
          createTopologyItemBuilder('Port 1', 'sw1-p1', true)
            .withWwn('sw1-p1-wwn')
            .build()
        )
        .addChild(
          createTopologyItemBuilder('Port 2', 'sw1-p2', true)
            .withWwn('sw1-p2-wwn')
            .build()
        )
        .withChildrenLabel('Port')
        .build();

      // Add groups - TopologyBuilder can now accept builders or items
      builder
        .addGroup('Servers', 'server', servers)
        .addGroup('Switches', 'switch', [switchWithPorts]);

      // Add connections with automatic validation
      builder
        .addConnection('srv1-wwn', 'sw1-p1-wwn', 'server', 'switch', 85.5, true, 'High traffic')
        .addConnection('srv2-wwn', 'sw1-p2-wwn', 'server', 'switch', 42.3, true);

      // Can add invalid connection for validation demonstration
      builder.addConnection('non-existent', 'also-fake', 'server', 'switch', 0, false);

      // Set display order
      builder.setOrder([['server'], ['switch']]);

      // Get statistics before building
      const stats = builder.getStats();
      console.log('Topology stats:', stats);

      // Build topology with automatic filtering of invalid connections
      const topology = await builder.build(false, true); // non-strict, auto-filter

      return {
        title: 'Example Topology (Builder Pattern)',
        content: [topology],
      };

    } catch (error) {
      console.error('Failed to build topology:', error);

      // Fallback - empty topology
      const emptyTopology = await createTopologyBuilder()
        .setLimit(Topology.DEFAULT_LIMIT)
        .build();

      return {
        title: 'Example Topology (Error)',
        content: [emptyTopology],
      };
    }
  }
}
