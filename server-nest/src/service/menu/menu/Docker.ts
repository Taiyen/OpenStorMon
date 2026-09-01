import { CHART_TYPE } from '@xormon/common/constants/pageResponse.constants';
import { UNIT } from '@xormon/common/constants/subsystemMetricsResponse.constants';
import { Color } from '@const/color.constants';
import { MenuFolder, MenuLink, Newable } from '@xormon/common/menuResponse.dto';
import { Page, Tab } from '@xormon/common/pageResponse.dto';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { ClassKey } from '@xormon/common/constants/class.constants';import { Heatmap } from './Heatmap';
import { Table } from './Table';
import { URL } from './URL';
import { DefaultFolder, DefaultPage } from './MenuDefinitions';
import { GraphBuilder } from './GraphBuilder';
import { CustomTop } from './CustomTop';


export namespace Docker {
  class Folder extends DefaultFolder {
    hwType: string = 'docker';
  }

  export class RootFolder extends Folder {
    async getChildren() {
      let menuItems = [];

      menuItems.push(new MenuLink('Totals', this.hwType + '/totals', 'totals'));
      menuItems.push(new MenuLink('Heatmap', this.hwType + '/heatmap', 'heatmap'));
      menuItems.push(new MenuLink('TOP', this.hwType + '/top', 'top'));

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

      if (containerCheck || volumesCheck) {
        let path = this.hwType + '/host?item_id=' + this.itemId;
        menuItems.push(new MenuLink('Totals', path, 'host', this.itemId, true));
      }

      if (containerCheck) {
        let path = this.hwType + '/container-folder?ids=' + this.itemId;
        menuItems.push(new MenuFolder('Containers', path, this.hwType, 'host', this.itemId, ContainerfolderFolder));
      }

      if (volumesCheck) {
        let path = this.hwType + '/volume-folder?ids=' + this.itemId;
        menuItems.push(new MenuFolder('Volumes', path, this.hwType, 'host', this.itemId, VolumefolderFolder));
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
        let path = this.hwType + '/container?item_id=' + container.item_id;
        menuItems.push(new MenuLink(container.label, path, 'container', container.item_id));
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
        let path = this.hwType + '/volume?item_id=' + volume.item_id;
        menuItems.push(new MenuLink(volume.label, path, 'volume', volume.item_id));
      }

      return menuItems;
    }
  }

  class DockerPage extends DefaultPage {
    hwType: string = 'docker';
    rootFolder: Newable<DefaultFolder> = RootFolder;
  }

  class DockerTotalsPage extends DockerPage {
    withItemId: boolean = true;
  }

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
      let title = 'Totals';

      let tabs: Tab[] = [];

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

      tabs.push({
        title: 'CPU%',
        content: [
          new GraphBuilder(ClassKey.CONTAINER, HwTypeKey.DOCKER, 'container')
            .addItems(containers.map(item => item.item_id))
            .addMetric('cpu_usage', CHART_TYPE.line, false)
            .setAggregated()
            .setParent({
              label: 'Host',
              subsystem: 'host'
            })
            .setLabel('Container')
            .generateGraph()
        ],
      })

      // tabs.push({
      //   title: 'CPU',
      //   content: [
      //     {
      //       type: BOX_TYPE.FourGraphBox,
      //       metrics: [new DockerMetrics.Metric('container', 'cpu_cores_usage').getGraph(CHART_TYPE.area, true)],
      //       uuids: containers.map(item => item.item_id),
      //       aggregated: true,
      //       parent: 'host',
      //       label: 'container'
      //     } as FourGraphBox,
      //   ],
      // });

      tabs.push({
        title: 'Memory',
        content: [
          new GraphBuilder(ClassKey.CONTAINER, HwTypeKey.DOCKER, 'container')
            .addItems(containers.map(item => item.item_id))
            .addMetric('memory_used', CHART_TYPE.area, true)
            .setAggregated()
            .setParent({
              label: 'Host',
              subsystem: 'host'
            })
            .setLabel('Container')
            .generateGraph()
        ],
      })

      tabs.push({
        title: 'Read',
        content: [
          new GraphBuilder(ClassKey.CONTAINER, HwTypeKey.DOCKER, 'container')
            .addItems(containers.map(item => item.item_id))
            .addMetric('read_bytes', CHART_TYPE.area, true)
            .setAggregated()
            .setParent({
              label: 'Host',
              subsystem: 'host'
            })
            .setLabel('Container')
            .generateGraph()
        ],
      })

      tabs.push({
        title: 'Write',
        content: [
          new GraphBuilder(ClassKey.CONTAINER, HwTypeKey.DOCKER, 'container')
            .addItems(containers.map(item => item.item_id))
            .addMetric('write_bytes', CHART_TYPE.area, true)
            .setAggregated()
            .setParent({
              label: 'Host',
              subsystem: 'host'
            })
            .setLabel('Container')
            .generateGraph()
        ],
      })

      tabs.push({
        title: 'Read IO',
        content: [
          new GraphBuilder(ClassKey.CONTAINER, HwTypeKey.DOCKER, 'container')
            .addItems(containers.map(item => item.item_id))
            .addMetric('read_io', CHART_TYPE.area, true)
            .setAggregated()
            .setParent({
              label: 'Host',
              subsystem: 'host'
            })
            .setLabel('Container')
            .generateGraph()
        ],
      })

      tabs.push({
        title: 'Write IO',
        content: [
          new GraphBuilder(ClassKey.CONTAINER, HwTypeKey.DOCKER, 'container')
            .addItems(containers.map(item => item.item_id))
            .addMetric('write_io', CHART_TYPE.area, true)
            .setAggregated()
            .setParent({
              label: 'Host',
              subsystem: 'host'
            })
            .setLabel('Container')
            .generateGraph()
        ],
      })


      tabs.push({
        title: 'LAN In',
        content: [
          new GraphBuilder(ClassKey.CONTAINER, HwTypeKey.DOCKER, 'container')
            .addItems(containers.map(item => item.item_id))
            .addMetric('rx_bytes', CHART_TYPE.area, true)
            .setAggregated()
            .setParent({
              label: 'Host',
              subsystem: 'host'
            })
            .setLabel('Container')
            .generateGraph()
        ],
      })

      tabs.push({
        title: 'LAN Out',
        content: [
          new GraphBuilder(ClassKey.CONTAINER, HwTypeKey.DOCKER, 'container')
            .addItems(containers.map(item => item.item_id))
            .addMetric('tx_bytes', CHART_TYPE.area, true)
            .setAggregated()
            .setParent({
              label: 'Host',
              subsystem: 'host'
            })
            .setLabel('Container')
            .generateGraph()
        ],
      })

      tabs.push({
        title: 'Size',
        content: [
          new GraphBuilder(ClassKey.CONTAINER, HwTypeKey.DOCKER, 'container')
            .addItems(containers.map(item => item.item_id))
            .addMetric('size_root_fs', CHART_TYPE.area, true)
            .setAggregated()
            .setParent({
              label: 'Host',
              subsystem: 'host'
            })
            .setLabel('Container')
            .generateGraph()
        ],
      })

      tabs.push({
        title: 'Size RW',
        content: [
          new GraphBuilder(ClassKey.CONTAINER, HwTypeKey.DOCKER, 'container')
            .addItems(containers.map(item => item.item_id))
            .addMetric('size_rw', CHART_TYPE.area, true)
            .setAggregated()
            .setParent({
              label: 'Host',
              subsystem: 'host'
            })
            .setLabel('Container')
            .generateGraph()
        ],
      })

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

      tabs.push({
        title: 'Volumes',
        content: [
          new GraphBuilder(ClassKey.CONTAINER, HwTypeKey.DOCKER, 'volume')
            .addItems(volumes.map(item => item.item_id))
            .addMetric('size', CHART_TYPE.area, true)
            .setAggregated()
            .setParent({
              label: 'Host',
              subsystem: 'host'
            })
            .setLabel('Volume')
            .generateGraph()
        ],
      })

      return new Page(title, tabs);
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
    // CPU%, metrics with area, Volumes
    title: string = 'Totals';

    async getPage() {
      const unstackedMetricsToNames = {
        // cpu is unstacked - dealt with separately
        'memory_used': 'Memory',
        'read_bytes': 'Read',
        'write_bytes': 'Write',
        'read_io': 'Read IO',
        'write_io': 'Write IO',
        'rx_bytes': 'LAN In',
        'tx_bytes': 'LAN Out',
        'size_root_fs': 'Size',
        'size_rw': 'Size RW',
      }

      let title: string = 'Totals';

      let tabs: Tab[] = [];

      const containers = await this.objectItemsRepository.find({
        where: {
          hw_type: 'docker',
          subsystem: 'container'
        }
      })

      // CPU%
      tabs.push({
        title: "CPU%",
        content: [
          new GraphBuilder(ClassKey.CONTAINER, HwTypeKey.DOCKER, 'container')
            .addItems(containers.map(item => item.item_id))
            .addMetric('cpu_usage', CHART_TYPE.line, false)
            .setAggregated()
            .setParent({
              label: 'Host',
              subsystem: 'host'
            })
            .setLabel('Container')
            .generateGraph()
        ],
      })

      // other metrics - area
      for (const metric in unstackedMetricsToNames) {
        tabs.push({
          title: unstackedMetricsToNames[metric],
          content: [
            new GraphBuilder(ClassKey.CONTAINER, HwTypeKey.DOCKER, 'container')
              .addItems(containers.map(item => item.item_id))
              .addMetric(metric, CHART_TYPE.area, true)
              .setAggregated()
              .setParent({
                label: 'Host',
                subsystem: 'host'
              })
              .setLabel('Container')
              .generateGraph()
          ],
        })
      }

      // Volumes
      const volumes = await this.objectItemsRepository.find({
        where: {
          hw_type: 'docker',
          subsystem: 'volume'
        }
      })

      tabs.push({
        title: 'Volumes',
        content: [
          new GraphBuilder(ClassKey.CONTAINER, HwTypeKey.DOCKER, 'volume')
            .addItems(volumes.map(item => item.item_id))
            .addMetric('size', CHART_TYPE.area, true)
            .setAggregated()
            .setParent({
              label: 'Host',
              subsystem: 'host'
            })
            .setLabel('Volume')
            .generateGraph()
        ],
      })

      return new Page(title, tabs);

    };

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