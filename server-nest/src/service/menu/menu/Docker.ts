import { CHART_TYPE } from '@const/pageResponse.constants';
import { UNIT } from '@const/subsystemMetricsResponse.constants';
import { Color } from '@const/color.constants';
import { MenuFolder, MenuLink, Newable } from '@dto/menuResponse.dto';
import { Page, Tab } from '@dto/pageResponse.dto';
import { HwTypeKey } from '@const/hwTypeKey.constants';
import { ClassKey } from '@const/class.constants';
import { getDataSource } from '@xormon/config/dataSource';
import { ServerGroup } from '@entity/serverGroup.entity';
import { In, IsNull } from 'typeorm';
import { Heatmap } from './Heatmap';
import { Table } from './Table';
import { URL } from './URL';
import { getGroupFoldersMenu } from './AbstractMenu';
import { DefaultFolder, DefaultPage } from './MenuDefinitions';
import { GraphBuilder } from './GraphBuilder';
import { TabFactory } from './TabFactory';
import { CustomTop } from './CustomTop';


export namespace Docker {
  class Folder extends DefaultFolder {
    hwType: string = 'docker';
    serverGroupRepository = getDataSource().getRepository(ServerGroup);
  }

  export class RootFolder extends Folder {
    async getChildren() {
      let menuItems = [];

      menuItems.push(new MenuLink('Totals', this.hwType + '/totals', 'totals'));
      menuItems.push(new MenuLink('Heatmap', this.hwType + '/heatmap', 'heatmap'));
      menuItems.push(new MenuLink('TOP', this.hwType + '/top', 'top'));

      const { groupItems } = await getGroupFoldersMenu(this.request, this.hwType + '/group', 'group', GroupFolder, undefined, this.hwType);
      menuItems.push(...groupItems);

      let hosts = await this.objectItemsRepository.findBy({
        hw_type: this.hwType,
        subsystem: 'host',
      });

      hosts.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
      for (let host of hosts) {
        let path = this.hwType + '/host?ids=' + host.item_id;
        menuItems.push(new MenuFolder(host.label, path, this.hwType, 'host', host.item_id, HostFolder));
      }

      return menuItems;
    }

    async getChildrenAcl() {
      let menuItems = [];

      let hosts = await this.objectItemsRepository.findBy({
        hw_type: this.hwType,
        subsystem: 'host',
      });
      hosts.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
      for (let host of hosts) {
        let path = this.hwType + '/host?ids=' + host.item_id;
        menuItems.push(new MenuLink(host.label, path, 'host', host.item_id));
      }

      return menuItems;
    }
  }

  export class HostFolder extends Folder {
    async getChildren() {
      let menuItems = [];

      const containerCheck = await this.itemRelationsRepository.findOne({
        relations: {
          _child: true
        }, where: {
          parent: this.itemId.toString(),
          _child: {
            subsystem: 'container'
          }
        }
      })
      const volumesCheck = await this.itemRelationsRepository.findOne({
        relations: {
          _child: true
        }, where: {
          parent: this.itemId.toString(),
          _child: {
            subsystem: 'volume'
          }
        }
      })

      const groupedItemId = this.groupedItemId(this.itemId.toString());

      if (containerCheck || volumesCheck) {
        let path = this.hwType + '/host?item_id=' + groupedItemId;
        menuItems.push(new MenuLink('Totals', path, 'host', groupedItemId, true));
      }

      if (containerCheck) {
        let path = this.hwType + '/container-folder?ids=' + groupedItemId;
        menuItems.push(new MenuFolder('Containers', path, this.hwType, 'host', groupedItemId, ContainerfolderFolder));
      }

      if (volumesCheck) {
        let path = this.hwType + '/volume-folder?ids=' + groupedItemId;
        menuItems.push(new MenuFolder('Volumes', path, this.hwType, 'host', groupedItemId, VolumefolderFolder));
      }

      return menuItems;
    }
  }

  export class ContainerfolderFolder extends Folder {
    async getChildren() {
      let menuItems = [];

      const containers = await this.objectItemsRepository.find({
        relations: {
          parents: true
        },
        where: {
          parents: {
            parent: this.itemId.toString()
          },
          subsystem: 'container',
          hw_type: 'docker'
        }
      })

      containers.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
      for (let container of containers) {
        const groupedItemId = this.groupedItemId(container.item_id);
        let path = this.hwType + '/container?item_id=' + groupedItemId;
        menuItems.push(new MenuLink(container.label, path, 'container', groupedItemId));
      }

      return menuItems;
    }
  }

  export class VolumefolderFolder extends Folder {
    async getChildren() {
      let menuItems = [];

      const volumes = await this.objectItemsRepository.find({
        relations: {
          parents: true
        },
        where: {
          parents: {
            parent: this.itemId.toString()
          },
          subsystem: 'volume',
          hw_type: 'docker'
        }
      })

      volumes.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
      for (let volume of volumes) {
        const groupedItemId = this.groupedItemId(volume.item_id);
        let path = this.hwType + '/volume?item_id=' + groupedItemId;
        menuItems.push(new MenuLink(volume.label, path, 'volume', groupedItemId));
      }

      return menuItems;
    }
  }

  export class GroupFolder extends Folder {
    subsystem: string = 'group';

    async getChildren() {
      let menuItems = [];

      const sGroup = await this.serverGroupRepository.findOne({
        where: {
          server_group_id: this.itemId,
          server_group_items: {
            isPrimary: true,
            _item: {
              deletedAt: IsNull(),
              hw_type: this.hwType,
              subsystem: 'container'
            }
          }
        },
        relations: {
          server_group_items: {
            _item: true
          }
        }
      });

      if (!sGroup) {
        return menuItems;
      }

      const containers = sGroup.server_group_items.map(sgi => sgi._item).filter(item => item !== null);

      if (containers.length) {
        menuItems.push(new MenuLink('Totals', this.hwType + '/group-totals?item_id=' + this.itemId, 'group', this.itemId, true));
      }

      containers.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
      for (const container of containers) {
        const groupedItemId = container.item_id + '&group_id=' + this.itemId;
        const path = this.hwType + '/container?item_id=' + groupedItemId;
        menuItems.push(new MenuLink(container.label, path, 'container', groupedItemId));
      }

      return menuItems;
    }
  }

  class DockerPage extends DefaultPage {
    hwType: string = 'docker';
    rootFolder: Newable<DefaultFolder> = RootFolder;

    async getChildIds(hostIds: string[], subsystem: string): Promise<string[]> {
      if (!hostIds.length) {
        return [];
      }

      return (await this.objectItemsRepository.find({
        relations: {
          parents: true
        },
        where: {
          parents: {
            parent: In(hostIds)
          },
          subsystem: subsystem,
          hw_type: this.hwType
        }
      })).map(item => item.item_id);
    }
  }

  class DockerTotalsPage extends DockerPage {
    withItemId: boolean = true;
  }

  const totalsMetricsToNames = {
    'memory_used': 'Memory',
    'read_bytes': 'Read',
    'write_bytes': 'Write',
    'read_io': 'Read IO',
    'write_io': 'Write IO',
    'rx_bytes': 'LAN In',
    'tx_bytes': 'LAN Out',
    'size_root_fs': 'Size',
    'size_rw': 'Size RW',
  };

  const totalsTabs = (containerIds: string[], volumeIds?: string[]): Tab[] => {
    const tabFactory = new TabFactory(ClassKey.CONTAINER, HwTypeKey.DOCKER, 'container', containerIds);
    const options = {
      setAggregated: true,
      parent: {
        label: 'Host',
        subsystem: 'host'
      },
      label: 'Container'
    };

    tabFactory.addTab('CPU%', { metric: 'cpu_usage', type: CHART_TYPE.line, stacked: false, order: 0 }, options);

    for (const metric in totalsMetricsToNames) {
      tabFactory.addTab(totalsMetricsToNames[metric], { metric: metric, type: CHART_TYPE.area, stacked: true, order: 0 }, options);
    }

    if (volumeIds?.length) {
      tabFactory.setSubsystem('volume');
      tabFactory.setItems(volumeIds);
      tabFactory.addTab('Volumes', { metric: 'size', type: CHART_TYPE.area, stacked: true, order: 0 }, { ...options, label: 'Volume' });
    }

    return tabFactory.getTabs();
  };

  export class HeatmapPage extends DockerPage {
    title: string = 'Heatmap';

    async getPage() {
      let title = 'Heatmap';

      let tabs: Tab[] = [];

      // Container heatmap
      tabs.push({
        title: 'Container',
        content:
          Object.values(await new Heatmap('docker', 'container', true)
            .computedHeatmapBox(ClassKey.CONTAINER))
        ,
      });

      // Container table
      let containerTable = new Table()
        .addHeader({ value: 'Container' })
        .addHeader({ value: 'Host' })
        .addHeader({ value: 'CPU', unit: UNIT.percent, number: true, styleClass: 'heatmap' })

      const containers = await this.objectItemsRepository.find({
        where: {
          hw_type: 'docker',
          subsystem: 'container'
        },
        relations: {
          heatmaps: true,
          parents: {
            _parent: true
          }
        }
      });
      for (const container of containers) {
        const host = container.parents.find(parent => parent._parent?.subsystem === 'host');
        const cpu = container.heatmaps.find(heatmap => heatmap.metric === 'cpu_usage');
        containerTable.addRow([
          { order: 0, value: container.label, url: URL.generate('docker', 'container', container.item_id) },
          { order: 1, value: host ? host._parent.label : 'undefined' },
          { order: 2, value: cpu ? cpu.value : null },
        ]);
      }

      containerTable.sortByIndex(2);
      containerTable.setBoxExport("docker-heatmap");

      tabs.push({
        title: 'Container table',
        content: [containerTable.generateBox()],
      });

      return new Page(title, tabs);
    }
  }



  export class HostPage extends DockerTotalsPage {
    title: string = 'Totals';

    async getPage() {
      const hostIds = [this.itemId.toString()];

      return new Page('Totals', totalsTabs(
        await this.getChildIds(hostIds, 'container'),
        await this.getChildIds(hostIds, 'volume')
      ));
    }
  }

  export class TopPage extends DockerPage {
    title: string = 'TOP';

    async getPage() {
      let tabs: Tab[] = [];

      const customContainerTop = CustomTop.generateRequestBox(
        'docker',
        'container',
        undefined,
        ['host'],
        undefined,
        true,
        true
      );

      const customVolumeTop = CustomTop.generateRequestBox(
        'docker',
        'volume',
        undefined,
        ['host'],
        undefined,
        true,
        true
      );

      tabs.push({
        title: 'Container TOP',
        content: [customContainerTop],
      },);

      tabs.push({
        title: 'Volume TOP',
        content: [customVolumeTop],
      });

      return new Page(this.title, tabs);
    }
  }

  export class TotalsPage extends DockerTotalsPage {
    title: string = 'Totals';

    async getPage() {
      const itemIds = async (subsystem: string) => (await this.objectItemsRepository.findBy({
        hw_type: this.hwType,
        subsystem: subsystem
      })).map(item => item.item_id);

      return new Page('Totals', totalsTabs(await itemIds('container'), await itemIds('volume')));
    }
  }

  export class GrouptotalsPage extends DockerTotalsPage {
    title: string = 'Totals';

    async getPage() {
      const containerIds = (await this.groupItemsRepository.find({
        where: {
          server_group_id: this.itemId,
          _item: {
            deletedAt: IsNull(),
            hw_type: this.hwType,
            subsystem: 'container'
          }
        },
        relations: {
          _item: true
        }
      })).map(sgi => sgi.item_id);

      return new Page('Totals', totalsTabs(containerIds));
    }
  }

  export class ContainerPage extends DockerPage {
    subsystem: string = 'container';

    async getPage() {
      let item = await this.objectItemsRepository.findOneBy({
        hw_type: this.hwType,
        subsystem: this.subsystem,
        item_id: this.itemId,
      });
      let title = 'Container ' + (item ? item.label : this.itemId);

      let tabs: Tab[] = [];

      tabs.push({
        title: 'CPU%',
        content: [
          new GraphBuilder(ClassKey.CONTAINER, HwTypeKey.DOCKER, 'container')
            .addItems([this.itemId])
            .addMetric('cpu_usage', CHART_TYPE.line, false, 0, Color.metric.primary)
            .generateGraph()
        ],
      })

      // tabs.push({
      //   title: 'CPU',
      //   content: [
      //     {
      //       type: BOX_TYPE.FourGraphBox,
      //       metrics: [new DockerMetrics.Metric('container', 'cpu_cores_usage').getGraph(CHART_TYPE.area)],
      //       uuids: [this.itemId],
      //       aggregated: false,
      //     } as FourGraphBox,
      //   ],
      // });

      tabs.push({
        title: 'Memory',
        content: [
          new GraphBuilder(ClassKey.CONTAINER, HwTypeKey.DOCKER, 'container')
            .addItems([this.itemId])
            .addMetric('memory_used', CHART_TYPE.area, true, 0, Color.metric.memory.used)
            .addMetric('memory_free', CHART_TYPE.area, true, 1, Color.metric.memory.free)
            .addMetric('memory_available', CHART_TYPE.line, false, 1, Color.metric.memory.available)
            .generateGraph()
        ],
      })

      tabs.push({
        title: 'Data',
        content: [
          new GraphBuilder(ClassKey.CONTAINER, HwTypeKey.DOCKER, 'container')
            .addItems([this.itemId])
            .addMetric('read_bytes', CHART_TYPE.line, false, 1, Color.metric.data.throughput.read)
            .addMetric('write_bytes', CHART_TYPE.line, false, -1, Color.metric.data.throughput.write)
            .generateGraph()
        ],
      })

      tabs.push({
        title: 'IO',
        content: [
          new GraphBuilder(ClassKey.CONTAINER, HwTypeKey.DOCKER, 'container')
            .addItems([this.itemId])
            .addMetric('read_io', CHART_TYPE.line, false, 1, Color.metric.iops.read)
            .addMetric('write_io', CHART_TYPE.line, false, -1, Color.metric.iops.write)
            .generateGraph()
        ],
      })

      tabs.push({
        title: 'LAN',
        content: [
          new GraphBuilder(ClassKey.CONTAINER, HwTypeKey.DOCKER, 'container')
            .addItems([this.itemId])
            .addMetric('rx_bytes', CHART_TYPE.line, false, -1, Color.metric.network.throughput.read)
            .addMetric('tx_bytes', CHART_TYPE.line, false, 1, Color.metric.network.throughput.write)
            .generateGraph()
        ],
      })

      tabs.push({
        title: 'Size',
        content: [
          new GraphBuilder(ClassKey.CONTAINER, HwTypeKey.DOCKER, 'container')
            .addItems([this.itemId])
            .addMetric('size_root_fs', CHART_TYPE.line, false, 0, Color.metric.primary)
            .generateGraph()
        ],
      })

      tabs.push({
        title: 'Size RW',
        content: [
          new GraphBuilder(ClassKey.CONTAINER, HwTypeKey.DOCKER, 'container')
            .addItems([this.itemId])
            .addMetric('size_rw', CHART_TYPE.line, false, 0, Color.metric.primary)
            .generateGraph()
        ],
      })

      const volumes = await this.itemRelationsRepository.findBy({ parent: this.itemId });
      if (volumes.length >= 1) {
        tabs.push({
          title: 'Volumes',
          content: [
            new GraphBuilder(ClassKey.CONTAINER, HwTypeKey.DOCKER, 'volume')
              .addItems(volumes.map(v => v.child))
              .addMetric('size', CHART_TYPE.area, true, 0)
              .setAggregated()
              .generateGraph()
          ],
        })
      }

      return new Page(title, tabs);
    }
  }

  export class VolumePage extends DockerPage {
    subsystem: string = 'volume';

    async getPage() {
      let item = await this.objectItemsRepository.findOneBy({
        hw_type: this.hwType,
        subsystem: this.subsystem,
        item_id: this.itemId,
      });
      let title = 'Volume ' + (item ? item.label : this.itemId);

      let tabs: Tab[] = [];

      tabs.push({
        title: 'Volumes',
        content: [
          new GraphBuilder(ClassKey.CONTAINER, HwTypeKey.DOCKER, 'volume')
            .addItems([this.itemId.toString()])
            .addMetric('size', CHART_TYPE.line, false, 0, Color.metric.primary)
            .generateGraph()
        ],
      })

      return new Page(title, tabs);
    }
  }
}