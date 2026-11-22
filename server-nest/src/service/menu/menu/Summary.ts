import { SingleGraphBox, SummaryBox, Tab, TableBox, SyncGraphBox, GraphBase, FourGraphBox, MultiGraphBox, Box, GraphBaseInterval, SummaryBoxConfigurationSectionData, Metric } from '@dto/pageResponse.dto';
import { HwTypeKey } from '@const/hwTypeKey.constants';
import { BOX_TYPE, CHART_TYPE, GRAPH_INTERVAL } from '@const/pageResponse.constants';
import { getDataSource } from '@xormon/config/dataSource';
import { ObjectItem } from '@entity/objectItem.entity';
import { MetricsWrapper } from '@xormon/service/metrics/MetricsWrapper';
import { Color } from '@const/color.constants';
import { ItemProperty } from '@entity/itemProperty.entity';
import { In } from 'typeorm';
import { AgentMapping } from '@entity/agentMapping.entity';
import { Table } from './Table';
import { buildLinuxMetrics, getDatabaseAgent, LinuxMetrics, LinuxStatusPage } from './Linux';
import { ItemPropertiesWrapper } from '@xormon/service/configuration/ItemPropertiesWrapper';
import { SHORTCUT } from '@const/subsystemMetricsResponse.constants';
import { ClassKey } from '@const/class.constants';
import { HealthStatus } from './HealthStatus';
import { HealthStatus as HealthStatusEntity, StatusType } from "@entity/healthStatus.entity";
import { STATUS } from "@const/healthStatus.constants";
import { metricTypes } from '@xormon/service/metrics/Definitions';
import { Request } from 'express';
import { Subsystem } from '@entity/subsystem.entity';
import { IOverviewDefinition, IOverviewPerformanceTable } from '@xormon/service/metrics/Classes';
import { GraphBuilder } from './GraphBuilder';
import { PTGroup, PerformanceTable } from './PerformanceTable';
import { AnalyzerPredictCapacityResponse, Prediction } from '@xormon/service/metrics/Prediction';
import { IMetric } from '@dto/architecture.dto';
import { ConfigurationTable } from './ConfigurationTable';
import { User as UserEntity } from '@entity/user.entity';
import { User } from '@xormon/service/users/User';
import { As400 } from './As400';
import { HostCfg } from '@entity/hostcfg.entity';
import { vendorsStorage } from '@const/vendors.constants';
import { DateUtil } from '@common/util/DateUtil';
import { TagValue } from '@entity/tagValue.entity';
import { ItemInterface } from '@entity/itemInterface.entity';
import { Overview } from "./Overview";

export class Summary {
  private item: ObjectItem;
  private summary: SummaryBox;
  private definition: Omit<IOverviewDefinition, 'variants'>;
  private metrics: IMetric[];
  private user: UserEntity;

  private DEFAULT_VISIBLE_ROWS = 20;

  constructor(
    private itemId: string,
    private request: Request,
    private variant?: string,
    private group_id?: string
  ) {
    this.summary = {
      type: BOX_TYPE.SummaryBox,
      sections: [],
      content: [],
      item_id: this.itemId,
    };
  }

  configTable(itemIds: string[], properties?: string[], parentSubsystems?: string[]): ConfigurationTable {
    return new ConfigurationTable(itemIds, properties, parentSubsystems).setGroup(this.group_id);
  }

  table(): Table {
    return new Table().setGroup(this.group_id);
  }

  /**
   * Like gen(), but never throws — for pages where Summary is just one tab
   * (e.g. SAN/LAN Total), so a Summary failure doesn't take the whole page down.
   */
  async genSafe(): Promise<Tab | undefined> {
    try {
      return await this.gen();
    } catch (e) {
      console.error('[Summary] gen error (' + this.itemId + '): ' + e);
      return undefined;
    }
  }

  async gen(): Promise<Tab> {
    if (this.itemId.startsWith("skytap_")) {
      this.itemId = this.itemId.replace("skytap_", '');
    }
    else if (this.itemId.startsWith("cloud_power_")) {
      this.itemId = this.itemId.replace("cloud_power_", '');
    }
    this.item = await getDataSource()
      .getRepository(ObjectItem)
      .findOne({
        where: {
          item_id: this.itemId,
        },
        relations: {
          hw_type_entity: true,
        },
      });

    if (!this.item) {
      throw new Error(`Item ${this.itemId} not found`);
    }

    this.user = await User.getUserByRequest(this.request, true);

    this.definition = MetricsWrapper.getOverviewDefinition(
      this.item.hw_type_entity.class as ClassKey,
      this.item.hw_type,
      this.item.subsystem,
      this.variant
    );

    if (!this.definition) {
      return null;
    }

    let tab: Tab = {
      title: 'Summary',
      content: [],
    };

    if (this[this.item.hw_type]) {
      await this[this.item.hw_type]();
    } else {
      await this.default();
    }

    if (this.summary.sections.length > 0 && this.summary.content.length > 0) {
      tab.content.push(this.summary);
      const customLabel = 'overview-' + this.item.subsystem + "-" + this.item.label;

      tab.export = await Overview.createPdfExport("summary", tab, undefined, customLabel);

      return tab;
    } else {
      return null;
    }
  }

  async default(): Promise<void> {
    if (this.definition.sections) {
      // Get sections in specified order or default order
      const sectionsOrder = this.definition.sectionsOrder || ['configuration', 'healthStatus', 'capacity', 'environment'];

      for (const section of sectionsOrder) {
        // Only process sections that are actually defined in sections
        if (!(section in this.definition.sections)) continue;

        switch (section) {
          case 'configuration':
            await this.addConfigurationCategories();
            break;
          case 'healthStatus':
            if (this.item.hw_type === 'linux') {
              await this.addAgentHealthStatus();
            } else {
              await this.addHealthStatus();
            }
            break;
          case 'capacity':
            await this.addCapacity();
            break;
          case 'environment':
            await this.addEnvironment(this.definition.sections[section]);
            break;
          case 'tags':
            await this.addTags();
            break;
        }
      }

      await this.addItemInterfaces(this.itemId);
    }

    const syncGraphBox: SyncGraphBox = {
      type: BOX_TYPE.SyncGraphBox,
      graphs: [],
    };

    if (this.definition.simpleGraphs) {
      for (const graph of this.definition.simpleGraphs) {
        const gb = new GraphBuilder(
          this.item.hw_type_entity.class as ClassKey,
          this.item.hw_type as HwTypeKey,
          this.item.subsystem
        )
          .addItems([this.itemId])
          .setGraphLabel(graph.label)
          .addMetric(graph.metric, CHART_TYPE.line, false, 0);
        gb.getMetrics()[0].label = graph.label;
        syncGraphBox.graphs.push({ ...gb.generateGraph() } as GraphBase);
      }
    }

    if (this.definition.graphs) {
      const children: { [subsystem: string]: string[]; } = {};

      for (const graph of this.definition.graphs) {
        // Prepare all subsystems to check
        const subsystems = graph.childSubsystem
          ? Array.isArray(graph.childSubsystem)
            ? graph.childSubsystem
            : [graph.childSubsystem]
          : [];

        let ids = [this.itemId];
        if (subsystems.length > 0) {
          let allIds: string[] = [];

          for (const subsystem of subsystems) {
            if (!children[subsystem]) {
              children[subsystem] = await GraphBuilder.resolveItemIds({
                parentId: this.itemId,
                subsystem,
                relations: { parents: true },
                withDeleted: true
              });
            }
            allIds = [...allIds, ...children[subsystem]];
          }

          ids = allIds;
        }

        const subsystemForMetric = subsystems.length > 0 ? subsystems[0] : this.item.subsystem;

        const gb = new GraphBuilder(
          this.item.hw_type_entity.class as ClassKey,
          this.item.hw_type as HwTypeKey,
          subsystemForMetric
        ).addItems(ids);
        if (subsystems.length > 0) gb.setAggregated();
        if (graph.parent) gb.setParent(graph.parent);
        gb.setGraphLabel(graph.label);
        if (graph.overrideInterval) gb.setOverrideInterval(graph.overrideInterval);
        if (graph.skipNull) gb.setSkipNull(graph.skipNull);

        let metrics: Partial<Metric>[];
        if (graph.fullMetrics) {
          metrics = graph.fullMetrics;
        } else {
          for (const metric of graph.partialMetrics) {
            gb.addMetric(metric.metric, metric.type, metric.stacked, metric.order, metric.color, metric.aggregate);
            if (metric.label) gb.getMetrics().at(-1).label = metric.label;
          }
          metrics = gb.getMetrics();
        }

        const built = graph.fullMetrics
          ? { ...gb.generateGraph(), metrics }
          : gb.generateGraph();

        syncGraphBox.graphs.push({ ...built } as GraphBase);
      }
    }

    this.summary.content.push(syncGraphBox);


    await this.addConfigurationTable();

    await this.addPerformanceTable();

    if (this.item.hw_type_entity.class === 'database') {
      //await this.addDatabaseAgentData();
    } else if (this.item.hw_type === 'solaris') {
      await this.addSolarisAgentData();
    } else {
      await this.addAgentData();
    }

    await this.addTriggeredAlerts();

    //await this.addCapacityPrediction();
    this.checkTemplate();
  }

  checkTemplate(): void {
    const templates = MetricsWrapper.getTemplate(
      this.item.hw_type_entity.class as ClassKey,
      this.item.hw_type,
      this.item.subsystem
    );
    this.summary.template = templates !== null;
  }

  async addDatabaseAgentData(): Promise<void> {
    const agent = await getDatabaseAgent(this.itemId);

    if (agent) {
      const properties = await this.addAgentSection(agent, true);

      const syncGraphBox = this.summary.content.find((c) => c.type === BOX_TYPE.SyncGraphBox) as SyncGraphBox;

      syncGraphBox.graphs.unshift({
        metrics: buildLinuxMetrics('memoryFree', 'memoryUsed', 'memoryFSCache'),
        uuids: [agent.item_id],
        aggregated: false,
        graphLabel: 'Memory',
      });

      syncGraphBox.graphs.unshift({
        metrics: [
          new LinuxMetrics.Metric('server', 'logical_processors')
            .getGraph(CHART_TYPE.line, false, 1, Color.metric.cpu.available),
          new LinuxMetrics.Metric('server', 'cpu_core')
            .getGraph(CHART_TYPE.line, false, 1, Color.metric.cpu.used),
        ],
        uuids: [agent.item_id],
        aggregated: false,
        graphLabel: 'CPU Core',
      });

      syncGraphBox.graphs.unshift({
        metrics: buildLinuxMetrics('cpuSys', 'cpuUsr', 'cpuWait', 'cpuIdle'),
        uuids: [agent.item_id],
        aggregated: false,
        graphLabel: 'CPU OS',
      });

      if (properties && properties.find(p => p.property_name == 'FS')) {
        let fs = await getDataSource()
          .getRepository(ObjectItem)
          .find({
            where: {
              hw_type: 'linux',
              subsystem: 'fs',
              parents: {
                parent: agent.item_id,
              },
            },
            relations: {
              parents: true,
            },
          });
        let fsIds = fs.map((i) => i.item_id);

        const filesystem_label = await ItemPropertiesWrapper.getProperty(fsIds, 'filesystem');
        syncGraphBox.graphs.push({
          metrics: [
            new LinuxMetrics.Metric('fs', 'fs_usage')
              .getAggrGraph(CHART_TYPE.line, false, 1)],
          uuids: fsIds,
          aggregated: true,
          graphLabel: 'Filesystems',
          label: 'Mounted on',
          properties: [
            {
              label: 'Filesystem',
              values: filesystem_label,
            },
          ],
        });
      }
    }
  }

  async addSolarisAgentData(): Promise<void> {
    const syncGraphBox = this.summary.content.find((c) => c.type === BOX_TYPE.SyncGraphBox) as SyncGraphBox;

    if (this.item.subsystem === 'cdom') {
      const osagentId = this.itemId + '_osagent';

      syncGraphBox.graphs.push(
        {
          metrics: [{ ...MetricsWrapper.getMetric(ClassKey.VIRTUALIZATION, 'solaris', 'cdom', 'cpu_utilization'), metric: 'cpu_utilization', type: CHART_TYPE.line, stacked: false, order: 0 }] as any[],
          uuids: [this.itemId],
          aggregated: false,
          graphLabel: 'CPU Utilization',
        },
        {
          metrics: [{ ...MetricsWrapper.getMetric(ClassKey.VIRTUALIZATION, 'solaris', 'cdom', 'memory_allocated'), metric: 'memory_allocated', type: CHART_TYPE.line, stacked: false, order: 0 }] as any[],
          uuids: [this.itemId],
          aggregated: false,
          graphLabel: 'MEM Allocated',
        },
      );

      const sanItems = await getDataSource().getRepository(ObjectItem).find({
        where: { hw_type: 'solaris', subsystem: 'sancdom', parents: { parent: this.itemId } },
        relations: { parents: true },
      });
      if (sanItems.length > 0) {
        syncGraphBox.graphs.push({
          metrics: [
            { ...MetricsWrapper.getMetric(ClassKey.VIRTUALIZATION, 'solaris', 'sancdom', 'bytes_read'),  metric: 'bytes_read',  type: CHART_TYPE.line, stacked: false, order: 0 },
            { ...MetricsWrapper.getMetric(ClassKey.VIRTUALIZATION, 'solaris', 'sancdom', 'bytes_write'), metric: 'bytes_write', type: CHART_TYPE.line, stacked: false, order: 1 },
          ] as any[],
          uuids: sanItems.map(i => i.item_id),
          aggregated: true,
          graphLabel: 'SAN',
        });
      }

      syncGraphBox.graphs.push(
        {
          metrics: [
            { ...MetricsWrapper.getMetric(ClassKey.VIRTUALIZATION, 'solaris', 'osagent', 'cpu_idle'),   metric: 'cpu_idle',   type: CHART_TYPE.area, stacked: true, order: 4, color: Color.palette.green },
            { ...MetricsWrapper.getMetric(ClassKey.VIRTUALIZATION, 'solaris', 'osagent', 'cpu_system'), metric: 'cpu_system', type: CHART_TYPE.area, stacked: true, order: 0, color: Color.palette.blue },
            { ...MetricsWrapper.getMetric(ClassKey.VIRTUALIZATION, 'solaris', 'osagent', 'cpu_user'),   metric: 'cpu_user',   type: CHART_TYPE.area, stacked: true, order: 1, color: Color.palette.yellow },
            { ...MetricsWrapper.getMetric(ClassKey.VIRTUALIZATION, 'solaris', 'osagent', 'cpu_wait'),   metric: 'cpu_wait',   type: CHART_TYPE.area, stacked: true, order: 2, color: Color.palette.red },
          ] as any[],
          uuids: [osagentId],
          aggregated: false,
          graphLabel: 'CPU OS',
        },
        {
          metrics: [{ ...MetricsWrapper.getMetric(ClassKey.VIRTUALIZATION, 'solaris', 'osagent', 'mem_percent'), metric: 'mem_percent', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.palette.red }] as any[],
          uuids: [osagentId],
          aggregated: false,
          graphLabel: 'Memory %',
        },
      );

      const lanItems = await getDataSource().getRepository(ObjectItem).find({
        where: { hw_type: 'solaris', subsystem: 'netcdom', parents: { parent: this.itemId } },
        relations: { parents: true },
      });
      if (lanItems.length > 0) {
        syncGraphBox.graphs.push({
          metrics: [
            { ...MetricsWrapper.getMetric(ClassKey.VIRTUALIZATION, 'solaris', 'netcdom', 'read_bytes'),  metric: 'read_bytes',  type: CHART_TYPE.line, stacked: false, order: 0 },
            { ...MetricsWrapper.getMetric(ClassKey.VIRTUALIZATION, 'solaris', 'netcdom', 'write_bytes'), metric: 'write_bytes', type: CHART_TYPE.line, stacked: false, order: 1 },
          ] as any[],
          uuids: lanItems.map(i => i.item_id),
          aggregated: true,
          graphLabel: 'LAN',
        });
      }

      const fsItems = await getDataSource().getRepository(ObjectItem).find({
        where: { hw_type: 'solaris', subsystem: 'fs', parents: { parent: this.itemId } },
        relations: { parents: true },
      });
      if (fsItems.length > 0) {
        syncGraphBox.graphs.push({
          metrics: [{ ...MetricsWrapper.getMetric(ClassKey.VIRTUALIZATION, 'solaris', 'fs', 'fs_usage'), metric: 'fs_usage', type: CHART_TYPE.line, stacked: false, order: 0 }] as any[],
          uuids: fsItems.map(i => i.item_id),
          aggregated: true,
          graphLabel: 'FS Usage %',
        });
      }

      const osagent = await getDataSource().getRepository(ObjectItem).findOne({ where: { item_id: osagentId } });
      if (osagent) {
        await this.addAgentSection(osagent);
      }

    } else if (this.item.subsystem === 'osagent') {
      const baseId = this.itemId.endsWith('_osagent') ? this.itemId.slice(0, -'_osagent'.length) : this.itemId;

      const ldomItem = await getDataSource().getRepository(ObjectItem).findOne({
        where: { item_id: baseId, hw_type: 'solaris', subsystem: 'ldom' },
      });

      if (ldomItem) {
        syncGraphBox.graphs.push(
          {
            metrics: [{ ...MetricsWrapper.getMetric(ClassKey.VIRTUALIZATION, 'solaris', 'ldom', 'cpu_utilization'), metric: 'cpu_utilization', type: CHART_TYPE.line, stacked: false, order: 0 }] as any[],
            uuids: [baseId],
            aggregated: false,
            graphLabel: 'CPU Utilization',
          },
          {
            metrics: [{ ...MetricsWrapper.getMetric(ClassKey.VIRTUALIZATION, 'solaris', 'ldom', 'memory_allocated'), metric: 'memory_allocated', type: CHART_TYPE.line, stacked: false, order: 0 }] as any[],
            uuids: [baseId],
            aggregated: false,
            graphLabel: 'MEM Allocated',
          },
        );
      }

      const sanItems = await getDataSource().getRepository(ObjectItem).find({
        where: { hw_type: 'solaris', subsystem: 'sanldom', parents: { parent: baseId } },
        relations: { parents: true },
      });
      if (sanItems.length > 0) {
        syncGraphBox.graphs.push({
          metrics: [
            { ...MetricsWrapper.getMetric(ClassKey.VIRTUALIZATION, 'solaris', 'sanldom', 'bytes_read'),  metric: 'bytes_read',  type: CHART_TYPE.line, stacked: false, order: 0 },
            { ...MetricsWrapper.getMetric(ClassKey.VIRTUALIZATION, 'solaris', 'sanldom', 'bytes_write'), metric: 'bytes_write', type: CHART_TYPE.line, stacked: false, order: 1 },
          ] as any[],
          uuids: sanItems.map(i => i.item_id),
          aggregated: true,
          graphLabel: 'SAN',
        });
      }

      syncGraphBox.graphs.push(
        {
          metrics: [
            { ...MetricsWrapper.getMetric(ClassKey.VIRTUALIZATION, 'solaris', 'osagent', 'cpu_idle'),   metric: 'cpu_idle',   type: CHART_TYPE.area, stacked: true, order: 4, color: Color.palette.green },
            { ...MetricsWrapper.getMetric(ClassKey.VIRTUALIZATION, 'solaris', 'osagent', 'cpu_system'), metric: 'cpu_system', type: CHART_TYPE.area, stacked: true, order: 0, color: Color.palette.blue },
            { ...MetricsWrapper.getMetric(ClassKey.VIRTUALIZATION, 'solaris', 'osagent', 'cpu_user'),   metric: 'cpu_user',   type: CHART_TYPE.area, stacked: true, order: 1, color: Color.palette.yellow },
            { ...MetricsWrapper.getMetric(ClassKey.VIRTUALIZATION, 'solaris', 'osagent', 'cpu_wait'),   metric: 'cpu_wait',   type: CHART_TYPE.area, stacked: true, order: 2, color: Color.palette.red },
          ] as any[],
          uuids: [this.itemId],
          aggregated: false,
          graphLabel: 'CPU OS',
        },
        {
          metrics: [{ ...MetricsWrapper.getMetric(ClassKey.VIRTUALIZATION, 'solaris', 'osagent', 'mem_percent'), metric: 'mem_percent', type: CHART_TYPE.line, stacked: false, order: 0, color: Color.palette.red }] as any[],
          uuids: [this.itemId],
          aggregated: false,
          graphLabel: 'Memory %',
        },
      );

      const lanItems = await getDataSource().getRepository(ObjectItem).find({
        where: { hw_type: 'solaris', subsystem: 'netldom', parents: { parent: baseId } },
        relations: { parents: true },
      });
      if (lanItems.length > 0) {
        syncGraphBox.graphs.push({
          metrics: [
            { ...MetricsWrapper.getMetric(ClassKey.VIRTUALIZATION, 'solaris', 'netldom', 'read_bytes'),  metric: 'read_bytes',  type: CHART_TYPE.line, stacked: false, order: 0 },
            { ...MetricsWrapper.getMetric(ClassKey.VIRTUALIZATION, 'solaris', 'netldom', 'write_bytes'), metric: 'write_bytes', type: CHART_TYPE.line, stacked: false, order: 1 },
          ] as any[],
          uuids: lanItems.map(i => i.item_id),
          aggregated: true,
          graphLabel: 'LAN',
        });
      }

      const fsItems = await getDataSource().getRepository(ObjectItem).find({
        where: { hw_type: 'solaris', subsystem: 'fs', parents: { parent: this.itemId } },
        relations: { parents: true },
      });
      if (fsItems.length > 0) {
        syncGraphBox.graphs.push({
          metrics: [{ ...MetricsWrapper.getMetric(ClassKey.VIRTUALIZATION, 'solaris', 'fs', 'fs_usage'), metric: 'fs_usage', type: CHART_TYPE.line, stacked: false, order: 0 }] as any[],
          uuids: fsItems.map(i => i.item_id),
          aggregated: true,
          graphLabel: 'FS Usage %',
        });
      }

      await this.addAgentSection(this.item);

    } else if (this.item.subsystem === 'ldom') {
      syncGraphBox.graphs.push(
        {
          metrics: [{ ...MetricsWrapper.getMetric(ClassKey.VIRTUALIZATION, 'solaris', 'ldom', 'cpu_utilization'), metric: 'cpu_utilization', type: CHART_TYPE.line, stacked: false, order: 0 }] as any[],
          uuids: [this.itemId],
          aggregated: false,
          graphLabel: 'CPU',
        },
        {
          metrics: [{ ...MetricsWrapper.getMetric(ClassKey.VIRTUALIZATION, 'solaris', 'ldom', 'memory_allocated'), metric: 'memory_allocated', type: CHART_TYPE.line, stacked: false, order: 0 }] as any[],
          uuids: [this.itemId],
          aggregated: false,
          graphLabel: 'Memory',
        },
      );

      const osagent = await getDataSource().getRepository(ObjectItem).findOne({ where: { item_id: this.itemId + '_osagent' } });
      if (osagent) {
        await this.addAgentSection(osagent);
      }
    }
  }

  async addAgentSection(agent: ObjectItem, returnProperties = false): Promise<null | ItemProperty[]> {

    if (!agent) {
      return null;
    }

    const itemProperties = await getDataSource()
      .getRepository(ItemProperty)
      .find({ where: { item_id: agent.item_id, property_name: In(['FS', 'version', 'ip_address', 'uptime', 'hostname', 'volgroup_list', 'disk_space', 'Cores', 'OS', 'OS_version', 'TotalVisibleMemory', 'cpu_count']) } });

    const versionProperty = itemProperties.find((p) => p.property_name == 'version');
    const ipAddressProperty = itemProperties.find((p) => p.property_name == 'ip_address');
    const uptimeProperty = itemProperties.find((p) => p.property_name == 'uptime');
    const hostnameProperty = itemProperties.find((p) => p.property_name == 'hostname');
    const diskspaceProperty = itemProperties.find((p) => p.property_name == 'disk_space');
    const coresProperty = itemProperties.find((p) => p.property_name == 'Cores');
    const osProperty = itemProperties.find((p) => p.property_name == 'OS');
    const osVersionProperty = itemProperties.find((p) => p.property_name == 'OS_version');
    const totalVisibleMemoryProperty = itemProperties.find((p) => p.property_name == 'TotalVisibleMemory');
    const vCPU = itemProperties.find((p) => p.property_name == 'cpu_count');

    if (versionProperty) {
      DateUtil.setOffset(this.user.timezone);
      const winData = [];

      const data = [
        {
          label: 'Version',
          value: [versionProperty.property_value],
        },
        hostnameProperty && {
          label: 'Hostname',
          value: [hostnameProperty.property_value],
        },
        ipAddressProperty && {
          label: 'IP Address',
          value: [ipAddressProperty.property_value],
        },
        uptimeProperty && {
          label: 'Uptime',
          value: [uptimeProperty.property_value],
        },
        diskspaceProperty && {
          label: 'Disk space',
          value: [Number(diskspaceProperty.property_value)],
          ...metricTypes.memory
        },
        coresProperty && {
          label: 'Cores',
          value: [Number(coresProperty.property_value)],
        },
        vCPU && {
          label: 'CPU(s)',
          value: [Number(vCPU.property_value)],
        },
        osProperty && {
          label: 'Operating System',
          value: [osProperty.property_value],
        },
        osVersionProperty && {
          label: 'OS Version',
          value: [osVersionProperty.property_value],
        },
        totalVisibleMemoryProperty && {
          label: 'Total Visible Memory',
          value: [Number(totalVisibleMemoryProperty.property_value)],
          ...metricTypes.memory
        },
        {
          label: 'Last update',
          value: [DateUtil.getDateISO(agent.updatedAt.getTime())],
        },
      ].filter(Boolean);

      const sectionData: SummaryBoxConfigurationSectionData[] = [...data];
      if (agent.hw_type === 'linux') {
        sectionData.push(...await this.getAgentHealthData(agent.item_id));
      }

      this.summary.sections.push({
        section: 'OS Agent',
        data: sectionData,
      });
    }

    await this.addItemInterfaces(agent.item_id);

    return returnProperties ? itemProperties : null;
  }

  // The architecture "interfaces" payload is the structured home for MAC/IP, so
  // every item that emits one gets this section -- not just OS agents. Rows
  // derived from a plain mac_address property have no interface_name and are
  // skipped: they carry nothing more than the Network section already shows.
  async addItemInterfaces(itemId: string): Promise<void> {
    const interfaces = (await getDataSource().getRepository(ItemInterface).find({
      relations: {
        _ips: true
      },
      where: {
        item_id: itemId
      }
    })).filter(iface => iface.interface_name);

    if (interfaces.length === 0) {
      return;
    }

    const data: SummaryBoxConfigurationSectionData[] = interfaces.map(iface => ({
      label: `${iface.interface_name} [${iface.mac}]`,
      value: iface._ips.map(ip => ip.ip),
    }));

    // The Network section holds the same ip/mac, so it is redundant now --
    // unless no interface reports an IP (a hypervisor host uplink has a MAC
    // only), where it stays as the only place the item's own IP is shown
    if (data.some(entry => entry.value.length > 0)) {
      this.summary.sections = this.summary.sections.filter(s => s.section !== 'Network');
    }

    this.summary.sections.push({
      section: 'Interfaces',
      data,
    });
  }

  async addAgentData(): Promise<void> {
    const agent = await getDataSource()
      .getRepository(AgentMapping)
      .findOne({
        where: {
          item_id: this.itemId,
        },
        relations: {
          _agent: true,
        },
      });

    if (agent) {
      const syncGraphBox = this.summary.content.find((c) => c.type === BOX_TYPE.SyncGraphBox) as SyncGraphBox;

      if (agent.agent_id.startsWith('as400_')) {
        const page = await new As400.ServerPage(agent.agent_id, this.request).getPage();

        for (const tabLabel of ['WRKACTJOB', 'Jobs', 'Pool Size', 'ASP Free', 'ASP Data', 'ASP IO']) {
          const tab = page.tabs.find((t) => t.title === tabLabel);
          if (tab) {
            const fourGraphBox = tab.content.find((c) => c.type == 'FourGraphBox') as FourGraphBox;
            if (fourGraphBox) {
              syncGraphBox.graphs.push({
                metrics: fourGraphBox.metrics,
                uuids: fourGraphBox.uuids,
                aggregated: fourGraphBox.aggregated,
                graphLabel: tabLabel,
                properties: fourGraphBox.properties,
                noSyncColors: true,
              });
            } else {
              const multiGraphBox = tab.content.find((c) => c.type == 'MultiGraphBox') as MultiGraphBox<GraphBaseInterval>;
              if (multiGraphBox && multiGraphBox.graphs.length > 0) {
                syncGraphBox.graphs.push({
                  metrics: multiGraphBox.graphs[0].metrics,
                  uuids: multiGraphBox.graphs[0].uuids,
                  aggregated: multiGraphBox.graphs[0].aggregated,
                  graphLabel: tabLabel,
                  properties: multiGraphBox.graphs[0].properties,
                  noSyncColors: true,
                });
              }
            }
          }
        }
      } else if (agent.agent_id.startsWith('Solaris_')) {
        await this.addAgentSection(agent._agent!);

        syncGraphBox.graphs.unshift(
          {
            metrics: [
              { ...MetricsWrapper.getMetric(ClassKey.VIRTUALIZATION, 'solaris', 'osagent', 'mem_free'), metric: 'mem_free', type: CHART_TYPE.area, stacked: true, order: 2 },
              { ...MetricsWrapper.getMetric(ClassKey.VIRTUALIZATION, 'solaris', 'osagent', 'mem_in_use_client'), metric: 'mem_in_use_client', type: CHART_TYPE.area, stacked: true, order: 1 },
              { ...MetricsWrapper.getMetric(ClassKey.VIRTUALIZATION, 'solaris', 'osagent', 'mem_used'), metric: 'mem_used', type: CHART_TYPE.area, stacked: true, order: 0 },
            ] as any[],
            uuids: [agent.agent_id],
            aggregated: false,
            graphLabel: 'Memory',
          },
          {
            metrics: [
              { ...MetricsWrapper.getMetric(ClassKey.VIRTUALIZATION, 'solaris', 'osagent', 'cpu_idle'), metric: 'cpu_idle', type: CHART_TYPE.area, stacked: true, order: 4 },
              { ...MetricsWrapper.getMetric(ClassKey.VIRTUALIZATION, 'solaris', 'osagent', 'cpu_system'), metric: 'cpu_system', type: CHART_TYPE.area, stacked: true, order: 0 },
              { ...MetricsWrapper.getMetric(ClassKey.VIRTUALIZATION, 'solaris', 'osagent', 'cpu_user'), metric: 'cpu_user', type: CHART_TYPE.area, stacked: true, order: 1 },
              { ...MetricsWrapper.getMetric(ClassKey.VIRTUALIZATION, 'solaris', 'osagent', 'cpu_wait'), metric: 'cpu_wait', type: CHART_TYPE.area, stacked: true, order: 2 },
            ] as any[],
            uuids: [agent.agent_id],
            aggregated: false,
            graphLabel: 'CPU OS',
          },
        );
      } else {

        if (agent.agent_id.startsWith('cloud_power') || agent.agent_id.startsWith('skytap_')) {
          syncGraphBox.graphs.push({
            metrics: [
              new LinuxMetrics.Metric('server', 'phys_processors')
                .getGraph(CHART_TYPE.line, false, 1, Color.linux.processors),
              new LinuxMetrics.Metric('server', 'cpu_physical')
                .getGraph(CHART_TYPE.line, false, 1, Color.linux.cpu.physical),
              new LinuxMetrics.Metric('server', 'cpu_core')
                .getGraph(CHART_TYPE.line, false, 1, Color.linux.cpu.core),
            ],
            uuids: [agent.agent_id],
            aggregated: false,
            graphLabel: 'CPU Core',
            skipNull: true
          });
        }

        if (agent.agent_id.startsWith('Linux_') || agent.agent_id.startsWith('power_') || agent.agent_id.startsWith('cloud_power') || agent.agent_id.startsWith('skytap_')) {
          syncGraphBox.graphs.push({
            metrics: buildLinuxMetrics('cpuSys', 'cpuUsr', 'cpuWait', 'cpuIdle'),
            uuids: [agent.agent_id],
            aggregated: false,
            graphLabel: 'CPU OS',
          });
        }


        if (agent.agent_id.startsWith('power_') || agent.agent_id.startsWith('cloud_power') || agent.agent_id.startsWith('skytap_')) {
          syncGraphBox.graphs.push({
            metrics: buildLinuxMetrics('memory2', 'memoryFree', 'memoryUsed', 'memoryFSCache'),
            uuids: [agent.agent_id],
            aggregated: false,
            graphLabel: 'Memory',
          });
        } else if (agent.agent_id.startsWith('Linux_')) {
          syncGraphBox.graphs.push({
            metrics: buildLinuxMetrics('memoryFree', 'memoryUsed', 'memoryFSCache'),
            uuids: [agent.agent_id],
            aggregated: false,
            graphLabel: 'Memory',
          });
        }

        syncGraphBox.graphs.push({
          metrics: [
            new LinuxMetrics.Metric('server', 'pgs2').getGraph(CHART_TYPE.line, false, 1, Color.linux.metric.pages.pgs2),
            new LinuxMetrics.Metric('server', 'pgs1').getGraph(CHART_TYPE.line, false, -1, Color.linux.metric.pages.pgs1),
          ],
          uuids: [agent.agent_id],
          aggregated: false,
          graphLabel: 'Paging',
        });

        let lanAndSan = await getDataSource()
          .getRepository(ObjectItem)
          .find({
            where: {
              hw_type: 'linux',
              subsystem: In(['san', 'lan']),
              parents: {
                parent: agent.agent_id,
              },
            },
            relations: {
              parents: true,
            },
          });
        let sanIds = lanAndSan.filter((i) => i.subsystem === 'san').map((san) => san.item_id);

        if (sanIds.length > 0) {
          syncGraphBox.graphs.push({
            metrics: [
              new LinuxMetrics.Metric('san', 'recv_bytes').getAggrGraph(CHART_TYPE.area, true, -1),
              new LinuxMetrics.Metric('san', 'trans_bytes').getAggrGraph(CHART_TYPE.area, true, 1),
            ],
            uuids: sanIds,
            aggregated: true,
            graphLabel: 'SAN',
          });

          syncGraphBox.graphs.push({
            metrics: [
              new LinuxMetrics.Metric('san', 'resp_t_r').getAggrGraph(CHART_TYPE.line, false, -1),
              new LinuxMetrics.Metric('san', 'resp_t_w').getAggrGraph(CHART_TYPE.line, false, 1),
            ],
            uuids: sanIds,
            aggregated: true,
            graphLabel: 'SAN Latency',
          });
        }

        let lanIds = lanAndSan.filter((i) => i.subsystem === 'lan').map((san) => san.item_id);

        if (lanIds.length > 0) {
          syncGraphBox.graphs.push({
            metrics: [
              new LinuxMetrics.Metric('lan', 'recv_bytes').getAggrGraph(CHART_TYPE.area, true, -1),
              new LinuxMetrics.Metric('lan', 'trans_bytes').getAggrGraph(CHART_TYPE.area, true, 1),
            ],
            uuids: lanIds,
            aggregated: true,
            graphLabel: 'LAN',
          });
        }
      }

      const itemProperties = await this.addAgentSection(agent._agent, true);
      if (!itemProperties) {
        return;
      }
      if (itemProperties.find((p) => p.property_name == 'volgroup_list')) {
        let volumeTable = this.table()
          .addHeader({ value: 'Volume group' })
          .addHeader({ value: 'Filesystem', newLines: true })
          .addHeader({ value: 'LUN ID', newLines: true })
          .addHeader({ value: 'Disk', newLines: true });

        let volumeData: {
          [volume_group: string]: {
            filesystems?: string[];
            lun_id?: string[];
            disks?: string[];
          };
        } = JSON.parse(itemProperties.find((p) => p.property_name == 'volgroup_list').property_value);

        for (const vg of Object.keys(volumeData).sort()) {
          const volume = volumeData[vg];

          const fsCell = (volume.filesystems || []).map(fs => `${fs}`).join('\n');
          const lunCell = (volume.lun_id || []).map(lun => `${lun}`).join('\n');
          const diskCell = (volume.disks || []).map(disk => `${disk}`).join('\n');

          volumeTable.addRow([
            { order: 0, value: vg },
            { order: 1, value: fsCell },
            { order: 2, value: lunCell },
            { order: 3, value: diskCell }
          ]);
        }

        volumeTable.setStretch();
        this.summary.content.push(volumeTable.generateBox());
      }

      if (itemProperties.find((p) => p.property_name == 'FS')) {
        // let fsTable = this.table()
        //   .addHeader({ value: 'Filesystem' })
        //   .addHeader({ value: 'Total[GB]', number: true })
        //   .addHeader({ value: 'Used[GB]', number: true })
        //   .addHeader({ value: 'Available[GB]', number: true })
        //   .addHeader({ value: 'Usage[%]', number: true })
        //   .addHeader({ value: 'Mounted on' });

        // let fsLines: {
        //   [item_id: string]: { total: string; used: string; label: string; available: string; usage: string; mounted_on: string };
        // } = JSON.parse(itemProperties.find((p) => p.property_name == 'FS').property_value);
        // for (const itemId in fsLines) {
        //   const line = fsLines[itemId];
        //   fsTable.addRow([
        //     { order: 0, value: line.label },
        //     { order: 1, value: line.total ? +line.total.replace(/^(\d+\.\d).*$/, '$1') : '' },
        //     { order: 2, value: line.used ? +line.used.replace(/^(\d+\.\d).*$/, '$1') : '' },
        //     { order: 3, value: line.available ? +line.available.replace(/^(\d+\.\d).*$/, '$1') : '' },
        //     { order: 4, value: line.usage ? +line.usage : '' },
        //     { order: 5, value: line.mounted_on },
        //   ]);
        // }

        // fsTable.sortByIndex(4);
        // fsTable.setStretch();

        // this.summary.content.push(fsTable.generateBox());

        let fs = await getDataSource()
          .getRepository(ObjectItem)
          .find({
            where: {
              hw_type: 'linux',
              subsystem: 'fs',
              parents: {
                parent: agent.agent_id,
              },
            },
            relations: {
              parents: true,
            },
          });
        let fsIds = fs.map((i) => i.item_id);

        const filesystem_label = await ItemPropertiesWrapper.getProperty(fsIds, 'filesystem');
        this.summary.content.push({
          type: BOX_TYPE.SingleGraphBox,
          metrics: [new LinuxMetrics.Metric('fs', 'fs_usage').getAggrGraph(CHART_TYPE.line, false, 1)],
          uuids: fsIds,
          aggregated: true,
          interval: GRAPH_INTERVAL.day,
          graphLabel: 'Filesystems',
          label: 'Mounted on',
          properties: [
            {
              label: 'Filesystem',
              values: filesystem_label,
            },
          ],
        } as SingleGraphBox);
      }

      await this.addServices(agent.agent_id, itemProperties);

    } else {
      if (this.item.hw_type === "ibmcloud") {
        this.summary.content.push({
          type: BOX_TYPE.HtmlTextBox,
          html: `<p>There is no performance data available for this page.<br>To see performance data for this Power VM, install our OS Agent from: <a href="https://xormon.com/install-agent.php">https://xormon.com/</a>.</p>`,
        } as Box);
      }
    }
  }

  async addServices(agentId: string, itemProperties: ItemProperty[]) {
    const ipAdress = itemProperties.find((p) => p.property_name === 'ip_address')?.property_value;
    const hostname = itemProperties.find((p) => p.property_name === 'hostname')?.property_value;

    const dbInstance = await getDataSource().getRepository(ObjectItem).findOne({
      relations: {
        properties: true,
        hw_type_entity: true
      }, where: {
        hw_type_entity: {
          class: 'database',
        },
        subsystem: 'dbfolders',
        properties: [{
          property_name: 'ip_address',
          property_value: ipAdress
        }, {
          property_name: 'hostname',
          property_value: hostname
        }]
      }
    });

    if (dbInstance) {
      const dbs = await getDataSource().getRepository(ObjectItem).find({
        relations: {
          parents: true,
        }, where: {
          subsystem: 'db',
          parents: {
            parent: dbInstance.item_id,
          }
        }
      });

      if (dbs.length > 0) {
        await this.addPerformanceTable({
          label: '[Service] Databases',
          hwType: 'postgres',
          subsystem: 'db',
          metrics: ['active', 'deadlocks', 'blksread', 'xactcommit', 'xactrollback']
        }, dbs);
      }
    }
  }

  async addConfigurationCategories(): Promise<void> {
    const configurations = await MetricsWrapper.getConfigurationFindClass(this.item.hw_type, this.item.subsystem);

    const sections = this.definition.sections.configuration;
    let keys: string[] = [];
    for (const section in sections) {
      keys.push(...sections[section].keys);
    }

    const props = await getDataSource()
      .getRepository(ItemProperty)
      .findBy({
        item_id: this.itemId,
        property_name: In(keys),
      });

    let prosMapping: { [key: string]: string; } = {};
    props.forEach((prop) => {
      prosMapping[prop.property_name] = prop.property_value;
    });

    const categories: { [category: string]: {}; } = {};
    for (const section in sections) {
      if (!categories[section]) {
        categories[section] = {};
      }
      for (const key of sections[section].keys) {
        if (configurations[key]) {
          categories[section][key] = configurations[key];
        } else if (key === '<vendor>') {
          categories[section][key] = '<vendor>';
        }
      }
    }

    // configuration
    for (const category in categories) {
      const section = {
        section: category,
        data: [],
        collapse: this.definition.sections.configuration[category].collapse ?? false,
      };

      for (const key in categories[category]) {
        if (configurations[key] && prosMapping[key] && String(prosMapping[key]).trim() !== '') {
          let isNumber = false;
          if (configurations[key] && configurations[key].type) {
            isNumber = configurations[key].type === 'number';
          } else {
            isNumber = !isNaN(Number(prosMapping[key]));
          }

          // gitlab issue #4186
          if (configurations[key].metricType === 'memory' && configurations[key].decimal === 0) {
            configurations[key].decimal = 1;
          }

          section.data.push({
            label: configurations[key].label ?? key,
            value: isNumber ? [+prosMapping[key]] : [prosMapping[key]],
            unit: configurations[key].unit ? configurations[key].unit : undefined,
            prefix: configurations[key].defaultPrefix ? configurations[key].defaultPrefix : undefined,
            decimal: configurations[key].decimal !== undefined ? configurations[key].decimal : undefined,
            shortcut: configurations[key].unit && SHORTCUT[configurations[key].unit] ? SHORTCUT[configurations[key].unit] : undefined,
            inline: ['Ports', 'Processor'].includes(category)
          });
        } else if (key === '<vendor>') {
          const hostcfg = await getDataSource().getRepository(HostCfg).findOne({
            where: {
              hostcfg_id: this.itemId,
            }, relations: {
              _vendor_model: {
                _vendor: true
              }
            }
          });

          if (hostcfg?._vendor_model && hostcfg._vendor_model._vendor) {
            section.data.push({
              label: 'Vendor',
              value: [
                `${hostcfg._vendor_model._vendor.label} ${hostcfg._vendor_model.label}`,
              ],
            });
          }
        }
      }

      // os agent workaround
      if (["OS Agent", "Agent"].includes(category) && this.item.hw_type === "linux") {
        section.data.push({
          label: 'Last update',
          value: [this.item.updatedAt.toLocaleString(undefined, { timeZone: this.user.timezone })],
        });
      }

      this.summary.sections.push(section);
    }
  }

  async addHealthStatus(): Promise<void> {
    let healthStatus = await new HealthStatus().getStatusByIds([this.itemId]);
    if (healthStatus.rows.length > 0) {
      const hs = healthStatus.rows[0]?.[0]?.value[0];
      const bgStatus = healthStatus.rows[0]?.[0]?.bgStatus;
      const hsSection = {
        section: 'Health Status',
        data: [
          {
            label: 'Health Status',
            value: hs ? [hs] : [],
            bgStatus: bgStatus ?? undefined,
            inline: true,
          },
        ],
      };
      this.summary.sections.push(hsSection);
    }
  }

  async addAgentHealthStatus(): Promise<void> {
    this.summary.sections.push({
      section: 'Health Status',
      data: await this.getAgentHealthData(this.itemId),
    });
  }

  async getAgentHealthData(agentId: string): Promise<SummaryBoxConfigurationSectionData[]> {
    const hs = await getDataSource().getRepository(HealthStatusEntity).findOne({
      where: { item_id: agentId, type: StatusType.HEALTH },
    });
    const health = LinuxStatusPage.getAgentHealthFromRow(hs);
    const data: SummaryBoxConfigurationSectionData[] = [{
      label: 'Health Status',
      value: [health.status],
      bgStatus: health.status,
      inline: true,
    }];
    if (health.status !== STATUS.OK && health.tooltip) {
      data.push({
        label: 'Status reason',
        value: [health.tooltip],
      });
    }
    return data;
  }

  async addCapacity(): Promise<void> {
    const capacity = await new MetricsWrapper(['capacity_total', 'capacity_used', 'capacity_free'], [this.itemId]).getLastValuesFromTable();
    const capacityType = {
      unit: metricTypes.capacity.unit,
      prefix: metricTypes.capacity.defaultPrefix,
      decimal: metricTypes.capacity.defaultPrecision,
      shortcut: metricTypes.capacity.shortcut,
    };

    // Determine which capacity metrics to show based on configuration
    const capacityConfig = this.definition.sections?.capacity;
    let showTotal = true;
    let showUsed = true;
    let showFree = true;

    // If capacity is configured as object with specific flags
    if (typeof capacityConfig === 'object' && capacityConfig !== null) {
      showTotal = capacityConfig.showTotal ?? true;
      showUsed = capacityConfig.showUsed ?? true;
      showFree = capacityConfig.showFree ?? true;
    }

    const capacityData = [];

    if (showTotal) {
      capacityData.push({
        ...capacityType,
        label: 'Total',
        value: [+capacity[this.itemId]?.['capacity_total']],
        inline: true,
      });
    }

    if (showFree) {
      capacityData.push({
        ...capacityType,
        label: 'Free',
        value: [+capacity[this.itemId]?.['capacity_free']],
        inline: true,
      });
    }

    if (showUsed) {
      capacityData.push({
        ...capacityType,
        label: 'Used',
        value: [+capacity[this.itemId]?.['capacity_used']],
        inline: true,
      });
    }

    const capacitySection = {
      section: 'Capacity',
      data: capacityData,
    };
    this.summary.sections.push(capacitySection);
  }

  async addTags(): Promise<void> {
    const tags = await getDataSource().getRepository(TagValue).find({
      relations: {
        tagLabel: true,
        tag_items: true
      }, where: {
        tag_items: {
          item_id: this.itemId,
        }
      }
    });

    let tagLabels: { [tag: string]: string[]; } = {};
    for (const tag of tags) {
      if (tag.tagLabel.include_self) {
        tagLabels[tag.tagLabel.label] = [];
      } else {
        if (!tagLabels[tag.tagLabel.label]) {
          tagLabels[tag.tagLabel.label] = [];
        }
        tagLabels[tag.tagLabel.label].push(tag.value);
      }
    }

    let data = [];
    for (const tag in tagLabels) {
      tagLabels[tag].sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
      data.push({
        label: tag,
        value: tagLabels[tag].length > 0 ? tagLabels[tag].join(', ') : "",
      });
      // if (tagLabels[tag].length === 0) {
      //   data.push({
      //     label: tag,
      //     value: ''
      //   });
      // }
      // for (const label of tagLabels[tag]) {
      //   data.push({
      //     label: `${label} [${tag}]`,
      //     value: ''
      //   });
      // }
    }

    data.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));

    const tagSection = {
      section: 'Tags',
      data: data,
    };

    if (data.length >= 1) {
      this.summary.sections.push(tagSection);
    }
  }

  async addEnvironment(subsystems: string[]): Promise<void> {
    const subsysDefinitions = await getDataSource()
      .getRepository(Subsystem)
      .findBy({
        hw_type: this.item.hw_type,
        subsystem: In(subsystems),
      });
    const items = await getDataSource()
      .getRepository(ObjectItem)
      .find({
        relations: {
          parents: true,
        },
        where: {
          parents: {
            parent: this.itemId,
          },
          subsystem: In(subsystems),
        },
      });
    const environmentSection = {
      section: 'Environment',
      data: [],
    };
    for (const subsystem of subsystems) {
      const def = subsysDefinitions.find((s) => s.subsystem === subsystem);
      environmentSection.data.push({
        label: def ? def.label : subsystem,
        value: [items.filter((i) => i.subsystem === subsystem).length],
        inline: true,
      });
    }
    this.summary.sections.push(environmentSection);
  }

  async addTriggeredAlerts() {
    const alertItemIds = [this.itemId];
    if (this.itemId.endsWith('_osagent')) {
      alertItemIds.push(this.itemId.slice(0, -'_osagent'.length));
    }
    const alerts: Array<{ alerting_group_id: string; metric: string; limit: number; label: string; alert_type: string; triggered_at: string; }> =
      await getDataSource().query(
        `SELECT DISTINCT ON (ah.alerting_group_id) ag.label, ag.alert_type, ah.alerting_group_id, ah.metric, ah."limit", ah.triggered_at  FROM alerting_history ah INNER JOIN alerting_history_items ahi ON ah.alerting_history_id = ahi.alerting_history_id INNER JOIN alerting_groups ag  ON ag.alerting_group_id = ah.alerting_group_id WHERE ahi.item_id = ANY($1) AND ((ag.user_id = $2 AND ag.group_id IS NULL) OR (ag.group_id = ANY($3))) ORDER BY ah.alerting_group_id, triggered_at DESC;`
        , [alertItemIds, this.user.user_id, this.user.groups.map(g => g.group_id)]);
    if (alerts.length >= 1) {
      DateUtil.setOffset(this.user.timezone);
      if (!this.metrics) {
        this.metrics = await MetricsWrapper.getMetrics(this.item.hw_type, this.item.subsystem);
      }
      const alertSection = {
        section: 'Triggered Alerts',
        data: [],
      };

      for (const alert of alerts) {
        const metric = this.metrics.find((m) => m.metric === alert.metric);
        if (alert.alert_type === 'ping') {
          alertSection.data.push({
            label: `[${DateUtil.getDateISO(new Date(alert.triggered_at).getTime())}] PING`,
            value: [`IP unreachable`],
          });
        } else if (alert.alert_type === 'anomaly') {
          alertSection.data.push({
            label: `[${DateUtil.getDateISO(new Date(alert.triggered_at).getTime())}] Anomaly`,
            value: [`Metric: ${metric ? metric.longLabel ?? metric.label : alert.metric}`],
          });
        } else {
          alertSection.data.push({
            label: `[${DateUtil.getDateISO(new Date(alert.triggered_at).getTime())}] ${alert.label}`,
            value: [`Metric: ${metric ? metric.longLabel ?? metric.label : alert.metric}, Limit: ${alert.limit}`],
          });
        }
      }

      this.summary.sections.push(alertSection);
    }
  }

  async addCapacityPrediction() {
    if (this.item.subsystem === 'device' && this.item.hw_type_entity.class === 'storage') {
      if (!this.metrics) {
        this.metrics = await MetricsWrapper.getMetrics(this.item.hw_type, this.item.subsystem);
      }

      const lastMetrics = await new MetricsWrapper(['capacity_total'], [this.itemId]).getLastValuesFromTable();

      this.summary.content.push(
        await Prediction.generatePredictionBox({
          graphLabel: `Capacity Prediction`,
          item_id: this.itemId,
          metric: {
            ...this.metrics.find((m) => m.metric === 'capacity_used'),
            order: 0,
            type: CHART_TYPE.line,
            stacked: false,
          },
          other_metrics: [],
          frequency: '1d',
          command: 'predict_capacity',
          interval: 'year',
          max: lastMetrics[this.itemId]['capacity_total'],
        })
      );
    }
  }

  async addPerformanceTable(performanceTable?: IOverviewPerformanceTable, items?: ObjectItem[]): Promise<void> {

    const definition = performanceTable ?? this.definition.performanceTable;

    if (definition) {
      const subsysDefinitions = await getDataSource().getRepository(Subsystem).findOneBy({
        hw_type: definition.hwType ?? this.item.hw_type,
        subsystem: definition.subsystem,
      });

      const metrics = (await MetricsWrapper.getMetrics(definition.hwType ?? this.item.hw_type, definition.subsystem))
        .filter((metric) => definition.metrics.includes(metric.metric))
        .map((metric) => {
          return {
            label: definition.displayShortMetricLabel ? metric.label : metric.longLabel ?? metric.label,
            metric: metric.metric,
            metricType: metricTypes[metric.metricType] ?? null,
          };
        });

      let groups: PTGroup[] = [];
      for (const metric of definition.metrics) {
        const metricDefinition = metrics.find((m) => m.metric === metric);
        if (metricDefinition) {
          groups.push({
            group: metricDefinition.label,
            id: metricDefinition.metric,
            metric: metricDefinition.metric,
            metricType: metricDefinition.metricType,
          });
        }
      }

      const now = new Date();
      const yesterday = new Date();
      yesterday.setDate(now.getDate() - 1);

      items = items ?? await getDataSource()
        .getRepository(ObjectItem)
        .find({
          relations: {
            parents: true,
          },
          where: {
            parents: {
              parent: this.itemId,
            },
            subsystem: definition.subsystem,
          },
        });

      let table = new PerformanceTable(
        groups,
        {
          start: yesterday.getTime() / 1000,
          end: now.getTime() / 1000,
        },
        subsysDefinitions.label
      );
      table.addItemIds(items.map((i) => i.item_id));
      table.setStretch();

      if (definition.label) {
        table.setLabel(definition.label);
      } else {
        table.setLabel(`${subsysDefinitions.label}s`);
      }

      table.setVisibleRows(this.DEFAULT_VISIBLE_ROWS);

      this.summary.content.push(await table.genLazyTable());
    }
  }

  async addConfigurationTable() {
    if (this.definition.configurationTable) {
      const subsysDefinitions = await getDataSource().getRepository(Subsystem).findOneBy({
        hw_type: this.item.hw_type,
        subsystem: this.definition.configurationTable.subsystem,
      });

      const items = await getDataSource()
        .getRepository(ObjectItem)
        .find({
          relations: {
            parents: true,
          },
          where: {
            parents: {
              parent: this.itemId,
            },
            subsystem: this.definition.configurationTable.subsystem,
          },
        });

      const configurationTable = this.configTable(
        items.map((vm) => vm.item_id),
        this.definition.configurationTable.properties
      );
      configurationTable.setItemLabel(subsysDefinitions.label);
      configurationTable.setAcl(this.request);
      configurationTable.sortByColumn(0, 'asc', true);
      configurationTable.setStretch();
      configurationTable.disableExport();
      configurationTable.setVisibleRows(this.DEFAULT_VISIBLE_ROWS);

      if (this.definition.configurationTable.label) {
        configurationTable.setLabel(this.definition.configurationTable.label);
      } else {
        configurationTable.setLabel(`${subsysDefinitions.label}s`);
      }

      this.summary.content.push(await configurationTable.generate());
    }
  }

  static async genWithoutDefinition(itemId: string, request: Request): Promise<Tab> {
    const item = await getDataSource().getRepository(ObjectItem).findOneBy({ item_id: itemId });
    const metrics = await MetricsWrapper.getMetrics(item.hw_type, item.subsystem, 'customGroup');

    const syncGraphBox: SyncGraphBox = {
      type: BOX_TYPE.SyncGraphBox,
      graphs: [],
    };

    for (const metric of metrics) {
      syncGraphBox.graphs.push({
        metrics: [
          {
            ...metric,
            metric: metric.metric,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
            label: metric.label,
            color: Color.metric.primary,
          },
        ],
        uuids: [itemId],
        aggregated: false,
        graphLabel: metric.label,
      } as GraphBase);
    }

    const summaryBox: SummaryBox = {
      sections: [],
      content: [
        syncGraphBox
      ],
      type: BOX_TYPE.SummaryBox,
      item_id: itemId,
    };

    return {
      title: 'Summary',
      content: [
        summaryBox
      ],
    };
  }
}
