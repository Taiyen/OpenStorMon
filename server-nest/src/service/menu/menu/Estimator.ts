import { ObjectItem } from "@entity/objectItem.entity";
import { BOX_TYPE } from "@const/pageResponse.constants";
import { escapeHtml } from "@common/util/util";
import { getDataSource } from "@xormon/config/dataSource";
import { PowerMetrics } from "./Power";
import { Table } from "./Table";
import { Request } from "express";
import { License } from '@xormon/config/License';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import {
  EstimatorFormBox,
  Tab,
  HtmlTextBox,
  Metric,
  EstimatorGraph,
  ExtraGraphProperty,
  EstimatorGraphGroup,
  EstimatorMultipliedMetric,
  EstimatorGraphBox
} from "@dto/pageResponse.dto";
import {
  EstimatorData,
  EstimatorBaseRequest,
  ChildItem,
  EstimatorDestinationNewMachine,
  EstimatorSourceServer,
  EstimatorDestinationExistingServer,
  EstimatorDestinationNewMachineGroup
} from "@dto/estimator.dto";
import { MIGRATION_MODE, TargetMetric } from "@const/estimator.constants";
import { PerformanceBuilder } from '@xormon/service/metrics/PerformanceBuilder';
import { App } from '@xormon/service/configuration/App';


/**
 *
 * TODOs:
 * dataline array -> class
 * external server definitions
 *
 * Rule: agent data do not match rPerf -> retry without agent
 *
 */


/**
 * Information used to identify server in rPerf table
 */
interface rPerfIdentifier {
  serverPlatformModel: string;
  serverType: string;
  processorType: string;
  processorFreq: string;
  versionFix?: string;
  //SMT: string; // TODO: allowed SMTs
  //versionFix: string, // act bool? keep as is..
}

type Dataline = string[]; // -> JSON / descibe as JSON

const average = array => array.reduce((a, b) => a + b) / array.length;

// --> make it part of dataline..
enum DatalineProps {
  Model = 0,
  Type = 1,
  CPU = 2,
  GHz = 3,
  rPerf = 4,
  rPerfST = 5,
  rPerfSMT2 = 6,
  rPerfSMT4 = 7,
  rPerfSMT8 = 8,
  CPW = 9,
  FIX = 10,
}

// import existing ?
type dateRange = {
  start: number,
  end: number,
}

type ServerID = string;
type LPARID = string;
type PoolID = string;

type ServerProperty = {
  label: string;
  Model: string;
  MachineType: string;
  CPUFrequency: string;
  installedCores: number;
  CPW: number;
  dataline: Dataline;
  SMT: number;
  rPerf: number;
  fix: string;
  hasAgent?: boolean;
}

type serverProperties = Record<ServerID, ServerProperty>

type LPARProperties = Record<LPARID,{
  label: string,
  multiplier: number, // target / core
  parentId: ServerID,
  parentLabel: string,
  fix: string,
  SMT: string,
  preferredMetric: string,
}>

type PoolProperties = Record<PoolID,{
  label: string,
  multiplier: number,
  parentId: ServerID,
  parentLabel: string,
  fix: string,
  SMT: string,
  configuredCores: number;
}>


/**
 * Compute and report IBM Power CPU load estimation for migration purposes.
 * CPU -> rPerf / CPW
 */
export class Estimator {
  request: Request;

  constructor(request?: Request) {
    this.request = request;
  }

  objectItemsRepository = getDataSource().getRepository(ObjectItem);

  async form(): Promise<EstimatorFormBox> {
    //console.log(await this.loadFormData());
    return {
      type: BOX_TYPE.EstimatorBox,
      data: await this.loadFormData()
    }
  }

  /**
   * - source server properties
   * - source LPAR stats
   * - target stats
   *    - existing:
   *      - target pool stat
   */
  static async getPage(estimatorRequest: EstimatorBaseRequest, req: Request): Promise<Tab> {
    const rPerfTable = new RPerfTable();
    const serverInventoryIdentifiers: Record<ServerID, ServerProperty> = await this.loadAllServersProperties();

    //console.log("serverInventoryIdentifiers:");
    //console.dir(serverInventoryIdentifiers, {depth: null});
    //console.log("estimatorRequest:");
    //console.dir(estimatorRequest, {depth: null});
    let tab: Tab = {
      title: "Estimator",
      content: []
    };

    if (req) {
      const ids = await ACLCheck.filterItemsWithRequest(req, estimatorRequest.source.items.map(item => item.item_id));
      estimatorRequest.source.items = estimatorRequest.source.items.filter(item => ids.includes(item.item_id));

      if (estimatorRequest.destination.type === MIGRATION_MODE.existing) {
        const allowedIds = await ACLCheck.filterItemsWithRequest(req, [estimatorRequest.destination.source.item_id]);
        if (!(allowedIds.length === 1 && allowedIds[0] === estimatorRequest.destination.source.item_id)) {
          console.log("INVALID destination server!");
          console.log("estimatorRequest:");
          console.dir(estimatorRequest, { depth: null });
          return tab;
        }
      }
    }

    let userInfo = "";
    let CPWMessage = "";
    for (const sourceServer of estimatorRequest.source.items) {
      if (!Object.keys(serverInventoryIdentifiers).includes(sourceServer.item_id)) {
        console.log(`Missing source server [${sourceServer.item_id}] ${sourceServer.label} in serverInventoryIdentifiers`);
        continue;
      }
      if (! serverInventoryIdentifiers[sourceServer.item_id].hasAgent) {
        console.log(`MISSING agent metrics for ${sourceServer.item_id}`);
        userInfo = `${userInfo}<br>${escapeHtml(sourceServer.label)}`;
      }
      if (estimatorRequest.sizingMetric==="CPW") {
        if (!serverInventoryIdentifiers[sourceServer.item_id].dataline[DatalineProps.CPW]) {
          CPWMessage = `${CPWMessage}<br>${escapeHtml(sourceServer.label)}`;
        }
      }
    }

    // source lpars
    let lparProperties: LPARProperties = {};
    let sourceServerProps: Record<ServerID, ServerProperty>= {};

    for (const sourceServer of estimatorRequest.source.items) {
      const serverId = sourceServer.item_id;
      sourceServerProps[serverId] = serverInventoryIdentifiers[serverId];

      let multiplier = 1;
      if (estimatorRequest.sizingMetric === "rPerf") {
        multiplier = serverInventoryIdentifiers[serverId].rPerf / serverInventoryIdentifiers[serverId].installedCores;
      } else {
        multiplier = serverInventoryIdentifiers[serverId].CPW / serverInventoryIdentifiers[serverId].installedCores;
      }

      for (const LPARChild of sourceServer.children) {
        lparProperties[LPARChild.item_id] = {
          label: LPARChild.label,
          multiplier: multiplier,
          parentId: serverId,
          parentLabel: serverInventoryIdentifiers[serverId].label,
          fix: serverInventoryIdentifiers[serverId].fix,
          SMT: String(serverInventoryIdentifiers[serverId].SMT),
          preferredMetric: "cpu_physical_cores"
        }
      }
    }


    let targetServerProps: Record<ServerID, ServerProperty>= {};
    let targetPoolProperties: PoolProperties = {};

    if (estimatorRequest.destination.type === MIGRATION_MODE.newModel) {
      const targetServerSpecification = rPerfTable.absoluteSearch(estimatorRequest.destination.source as rPerfIdentifier)
      targetServerProps = this.loadDestinationNewStats(targetServerSpecification);
      if (estimatorRequest.sizingMetric==="CPW" ) {
        for (const tServerPseudoID in targetServerProps) {
          if (!targetServerProps[tServerPseudoID].dataline[DatalineProps.CPW]) {
            return {
              title: "Estimator",
              content: [{
                type: BOX_TYPE.HtmlTextBox,
                html: `Estimation cannot be done. Target server model does not have defined CPW by IBM, use other one.`
              } as HtmlTextBox
            ]} as Tab;
          }
          break;
        }
      }
    }
    else if (estimatorRequest.destination.type === MIGRATION_MODE.existing) {
      const targetServerId = estimatorRequest.destination.source.item_id;
      targetServerProps[targetServerId] = serverInventoryIdentifiers[targetServerId];

      if (estimatorRequest.sizingMetric==="CPW" ) {
        if (!serverInventoryIdentifiers[targetServerId].dataline[DatalineProps.CPW]) {
          return {
            title: "Estimator",
            content: [{
              type: BOX_TYPE.HtmlTextBox,
              html: `Estimation cannot be done. Target server does not have defined CPW by IBM, use other one.`
            } as HtmlTextBox
          ]} as Tab;
        }
      }

      let multiplier = 1;
      if (estimatorRequest.sizingMetric === "rPerf") {
        multiplier = serverInventoryIdentifiers[targetServerId].rPerf / serverInventoryIdentifiers[targetServerId].installedCores;
      } else {
        multiplier = serverInventoryIdentifiers[targetServerId].CPW / serverInventoryIdentifiers[targetServerId].installedCores;
      }

      targetPoolProperties[estimatorRequest.destination.source.children.item_id] = {
        label: estimatorRequest.destination.source.children.label,
        multiplier: multiplier,
        parentId: targetServerId,
        parentLabel: serverInventoryIdentifiers[targetServerId].label,
        fix: serverInventoryIdentifiers[targetServerId].fix,
        SMT: String(serverInventoryIdentifiers[targetServerId].SMT),
        configuredCores: 0 // not visible
      }
    }
    else {
      console.log("No destination type specified.")
    }

    let table = await this.generateServerDetailTables(
      {
        ...targetServerProps,
        ...sourceServerProps
      },
      estimatorRequest.sizingMetric);

    if (userInfo!="") {
      tab.content.push({
        type: BOX_TYPE.HtmlTextBox,
        html: `Following servers in selection do not have necessary agent data: ${userInfo}<br> Highest available CPU frequency/SMT for server model are used to determine rPerf/CPW.`
      } as HtmlTextBox)
    }

    if (CPWMessage != "") {
      tab.content.push({
        type: BOX_TYPE.HtmlTextBox,
        html: `Following selected servers do not have defined CPW by IBM: ${CPWMessage}<br> Computation cannot be done.`
      } as HtmlTextBox)
    }

    if (estimatorRequest.sizingMetric != "CPU") {
      tab.content.push(table.generateBox())
    }

    tab.content.push(
      {
        type: BOX_TYPE.EstimatorGraphBox,
        graph: await Estimator.generateGraph(
          lparProperties,
          {
            start: estimatorRequest.dateRange.start,
            end: estimatorRequest.dateRange.end,
          },
          estimatorRequest.sizingMetric,
          targetServerProps,
          targetPoolProperties
          //serverInventoryIdentifiers
        )
      } as EstimatorGraphBox,
    )
    return tab;
  }

  private static async generateSourceMetrics(
    LPARProps: LPARProperties,
    multiplicationCondition: boolean,
    metricDefinition: Metric,
    dateRange: dateRange
  ) {
    let sourceMetrics: EstimatorMultipliedMetric[] = [];

    const metrics: string[] = [
      "cpu_physical_cores",
      "cpu_utilization_cores",
    ]

    let lparUUIDs: string[] = Object.keys(LPARProps);
    const performanceBuilderLPAR = new PerformanceBuilder(metrics, lparUUIDs)
    let timeseriesLPAR = await performanceBuilderLPAR.getTimeseries(
      dateRange.start,
      dateRange.end,
      undefined,
      undefined,
      60
    );

    for (const LPARID in timeseriesLPAR) {
      const metric = LPARProps[LPARID].preferredMetric;
      let maxValue = 0;

      for (const item in timeseriesLPAR[LPARID][metric]) {
        if (multiplicationCondition) {
          timeseriesLPAR[LPARID][metric][item] = LPARProps[LPARID]?.multiplier ? (timeseriesLPAR[LPARID][metric][item] * LPARProps[LPARID].multiplier) : null;
        }
        if (timeseriesLPAR[LPARID][metric][item] > maxValue) {
          maxValue = timeseriesLPAR[LPARID][metric][item];
        }
      }

      const avgValue = Object.values(timeseriesLPAR[LPARID][metric]).filter(x => x === Number(x)).length > 0
        ? average(Object.values(timeseriesLPAR[LPARID][metric]).filter(x => x === Number(x)))
        : 0;

      sourceMetrics.push({
        metric: metricDefinition,
        item_id: LPARID,
        label: LPARProps[LPARID].label,
        parentLabel: LPARProps[LPARID].parentLabel,
        smt: Number(LPARProps[LPARID].SMT),
        fix: LPARProps[LPARID].fix,
        avg: avgValue,
        max: maxValue,
        timeseries: timeseriesLPAR[LPARID][metric]
      });
    }

    return sourceMetrics;
  }


  private static async generateTargetMetrics(
    targetPoolProps: PoolProperties,
    multiplicationCondition: boolean,
    metricDefinition: Metric,
    dateRange: dateRange
  ): Promise<EstimatorMultipliedMetric[]> {

    let targetMetrics: EstimatorMultipliedMetric[] = [];

    if (!Object.keys(targetPoolProps).length) {
      return targetMetrics;
    }

    const targetPoolID = Object.keys(targetPoolProps)[0];

    const PoolMetrics: string[] = ["utilizedProcUnits"];
    const performanceBuilderPool = new PerformanceBuilder(PoolMetrics, Object.keys(targetPoolProps));
    let timeseriesPool = await performanceBuilderPool.getTimeseries(
      dateRange.start,
      dateRange.end,
      undefined,
      undefined,
      60
    );

    let poolMax = 0;
    for (const PoolID in timeseriesPool) {
      for (const metric of PoolMetrics) {
        for (const item in timeseriesPool[PoolID][metric]) {
          if (multiplicationCondition) {
            timeseriesPool[PoolID][metric][item] = targetPoolProps[PoolID]?.multiplier ? (timeseriesPool[PoolID][metric][item] * targetPoolProps[PoolID].multiplier) : null;
          }
          if (timeseriesPool[PoolID][metric][item] > poolMax) {
            poolMax = timeseriesPool[PoolID][metric][item];
          }
        }
      }
    }

    targetMetrics.push({
      metric: metricDefinition,
      item_id: targetPoolID,
      label: targetPoolProps[targetPoolID].label,
      parentLabel: targetPoolProps[targetPoolID].parentLabel,
      smt: Number(targetPoolProps[targetPoolID].SMT),
      avg: average(Object.values(timeseriesPool[targetPoolID][PoolMetrics[0]]).filter(x => x === Number(x))),
      max: poolMax,
      fix: targetPoolProps[targetPoolID].fix,
      timeseries: timeseriesPool[targetPoolID][PoolMetrics[0]]
    } as EstimatorMultipliedMetric,
    );

    return targetMetrics;
  }

  /**
   * For graph:
   *
   * - target metric
   * - date range
   * - {id, sourceMetric, multiplier}
   * - extra information: per item: SMT, Fix
   *
   */
  static async generateGraph(
    LPARProps: LPARProperties = {},
    dateRange: dateRange,
    targetMetric: TargetMetric,
    serverProps: serverProperties,
    targetPoolProps: PoolProperties
  ): Promise<EstimatorGraph> {

    const multiplicationCondition = (targetMetric === "CPW" || targetMetric === "rPerf");
    const poolMode = Object.keys(targetPoolProps).length > 0;

    const metricDefs: Record<TargetMetric, Metric> = {
      'CPU': new PowerMetrics.VmUtilizedProcUnitsMetric().init() as Metric,
      'CPW': new PowerMetrics.VmCPWMetric().init() as Metric,
      'rPerf': new PowerMetrics.VmRperfMetric().init() as Metric,
    };

    let metricDefinition = metricDefs[targetMetric];
    metricDefinition.stacked = true;
    metricDefinition.type = "area";
    delete metricDefinition.color;

    const sourceMetrics: EstimatorMultipliedMetric[] = await Estimator.generateSourceMetrics(
      LPARProps,
      multiplicationCondition,
      metricDefinition,
      dateRange,
    );

    const targetPoolID = Object.keys(targetPoolProps)[0];
    const targetMetrics: EstimatorMultipliedMetric[] = await Estimator.generateTargetMetrics(
      targetPoolProps,
      multiplicationCondition,
      metricDefinition,
      dateRange
    );


    let poolLimitProc = 1;
    if (poolMode) {
      const performanceBuilderSingle = new PerformanceBuilder(["assignedProcUnits"], [targetPoolID]);
      const metricsDataLastPool = await performanceBuilderSingle.getLastValues();
      poolLimitProc = metricsDataLastPool[targetPoolID]["assignedProcUnits"];
      poolLimitProc = Number(poolLimitProc.toFixed(1));
    }

    const targetLoad: EstimatorGraphGroup = targetMetrics.length ?
      {
        headerLabel: poolMode ? "Target Pool Load" : "Target Load",
        metrics: targetMetrics
      } as EstimatorGraphGroup
      :
      undefined;

    let extraServerProps: ExtraGraphProperty[] = [];

    for (let serverID in serverProps) {
      let targetLineValue = targetMetric == "CPW" ? serverProps[serverID].CPW : serverProps[serverID].rPerf;
      let metricLabel = serverProps[serverID].label;

      if (targetMetric === "CPU") {
        targetLineValue = serverProps[serverID].installedCores;
      }

      if (Object.keys(targetPoolProps).length) {
        // for pool = limit is pool CPU configuration
        targetLineValue = targetLineValue * poolLimitProc / serverProps[serverID].installedCores;
        metricLabel = `${metricLabel} / ${targetPoolProps[targetPoolID].label} / Assigned CPU (${poolLimitProc} core${poolLimitProc > 1 ? "s" : ""})`;
      }
      extraServerProps.push({
        label: metricLabel,
        value: Number(targetLineValue.toFixed(1)),
        smt: serverProps[serverID].SMT,
      })
      if (targetMetric == "CPW") {
        // only one CPW for all SMT
        break;
      }
    }

    const resGraph: EstimatorGraph = {
      targetMetricName: targetMetric,
      parent: {
        label: "Server",
        subsystem: "server"
      },
      sourceLoad: {
        headerLabel: "Source Load",
        metrics: sourceMetrics
      },
      //targetLoad: targetLoad ? targetLoad : undefined,
      extraProps: extraServerProps, // vs GraphTableProperty
      dateRange: {
        start: dateRange.start,
        end: dateRange.end,
      },
      targetLoad: targetLoad
    }

    return resGraph
  }

  static async generateServerDetailTables(
    serverProps: serverProperties,
    targetMetric: TargetMetric
  ) {

    let metricHeader = "";
    if (targetMetric === "CPW") {
      metricHeader = "CPW/core"
    } else if (targetMetric === "rPerf") {
      metricHeader = "rPerf/core"
    } else {
      metricHeader = ""
    }
    // custom table
    let table = new Table()
        .addHeader({ value: 'Server details', trim: false })
        .addHeader({ value: 'Number of Cores' })
        .addHeader({ value: 'GHz' })
        .addHeader({ value: 'SMT' })
        .addHeader({ value: metricHeader })

    for (const serverID in serverProps) {
      let valueRatio = "";
      if (targetMetric === "CPW") {
        valueRatio = (serverProps[serverID].CPW / serverProps[serverID].installedCores).toFixed(1)
      } else if (targetMetric === "rPerf") {
        valueRatio = (serverProps[serverID].rPerf / serverProps[serverID].installedCores).toFixed(1)
      }

      table.addRow([
          { order: 0, value: serverProps[serverID].label },
          { order: 1, value: serverProps[serverID].installedCores },
          { order: 2, value: serverProps[serverID].CPUFrequency },
          { order: 3, value: serverProps[serverID].SMT },
          { order: 4, value: valueRatio },
      ]);
    }


    return table;
  }

  async loadFormData(): Promise<EstimatorData> {
    return await {
      licensed: await License.checkTechnology('power'),
      sources: await this.loadSourceServers(),
      destination: {
        existing: await this.loadExistingTargets(),
        newModel: this.loadDestinationMachines()
      }
    }
  }

  static async loadAgentBasedServerProperties(): Promise<Record<string, {proc:string, smt: string}>> {
    let agentBasedServerProps: Record<string, {proc:string, smt: string}> = {};
    let lparProps: Record<string, {proc:string, smt: string}> = {};

    const lpars: ObjectItem[] = await getDataSource().getRepository(ObjectItem).find({
      where: {
        hw_type: 'power',
        subsystem: 'vm',
      },
      relations: {
        parents: {
          _parent: true
        },
      },
      withDeleted: true,
    });

    const agentLpars: ObjectItem[] = await getDataSource().getRepository(ObjectItem).find({
      where: {
        hw_type: 'linux',
        subsystem: 'server',
        properties: [
          {
            property_name: "cpu_mhz",
          },
          {
            property_name: "smt",
          },
        ],
      },
      relations: {
        properties: true,
        //parents: true
      }
    });

    for (const agentLpar of agentLpars) {
      const cpuFreqMHz = agentLpar.properties.filter(property => property.property_name === "cpu_mhz")?.[0]?.property_value;
      const SMT = agentLpar.properties.filter(property => property.property_name === "smt")?.[0]?.property_value;

      if (!SMT || !cpuFreqMHz) {
        continue;
      }

      let powerLparUUID = agentLpar.item_id;
      powerLparUUID = powerLparUUID.replace(/.*_/g, ""); // agent style UUID -> UUID

      lparProps[powerLparUUID] = {
        proc: cpuFreqMHz,
        smt: SMT,
      }

    }

    for (const lpar of lpars) {
      if ( lpar.parents.length == 0 ) {
        console.log("LPAR without parent! ", lpar.item_id);
        continue;
      }
      const serverId = lpar.parents.filter(par => par._parent.subsystem == 'server')[0].parent;

      if (Object.keys(agentBasedServerProps).includes(serverId)) {
        continue;
      }

      if (!Object.keys(lparProps).includes(lpar.item_id)) {
        continue;
      }

      agentBasedServerProps[serverId] = lparProps[lpar.item_id]

    }

    //console.log("AGENT DATA:");
    //console.dir(agentBasedServerProps, {depth: null});
    return agentBasedServerProps
  }

  /**
   * Use available agent data and server data to search rPerf table
   * for matching properties compliant with additional selective rules.
   *
   * - agent based data: SMT, processor frequency
   * - HMC based data: MTMS
   */
  static async loadAllServersProperties(): Promise<Record<ServerID, ServerProperty>> {
    let serverParams: Record<ServerID, ServerProperty> = {};

    const rPerfTable = new RPerfTable();

    const agentBasedServerProps: Record<ServerID, {
      proc:string,
      smt: string
    }> = await this.loadAgentBasedServerProperties();

    const servers: ObjectItem[] = await getDataSource().getRepository(ObjectItem).find({
      where: {
        hw_type: 'power',
        subsystem: 'server',
        properties: [
          {
            property_name: "MachineType",
          },
          {
            property_name: "Model",
          },
          {
            property_name: "InstalledSystemProcessorUnits",
          },
        ],
      },
      relations: {
        properties: true
      }
    });

    let agentFound = false;
    for (const server of servers) {

      const MachineType = server.properties.filter(property => property.property_name === "MachineType")?.[0]?.property_value;
      const Model = server.properties.filter(property => property.property_name === "Model")?.[0]?.property_value;
      const InstalledSystemProcessorUnits = server.properties.filter(property => property.property_name === "InstalledSystemProcessorUnits")?.[0]?.property_value;

      let processorFrequency: Number = agentBasedServerProps[server.item_id]?.proc ? parseFloat(agentBasedServerProps[server.item_id].proc) / 1000 : 0;
      if (processorFrequency != 0) {
        agentFound = true;
        processorFrequency = Number(processorFrequency.toFixed(1))
      } else {
        agentFound = false;
        console.log("Processor frequency not found -", server.item_id);
      }

      let resultDataline = rPerfTable.searchWithRules(
        MachineType,
        Model,
        InstalledSystemProcessorUnits,
        processorFrequency
      )

      if (resultDataline.length === 0) {
        console.log("Estimator: no rPerf match!");
        console.log("Apply search without agent data.");
        processorFrequency = 0;
        resultDataline = rPerfTable.searchWithRules(
          MachineType,
          Model,
          InstalledSystemProcessorUnits,
          processorFrequency
        );
      }

      console.log("RESULT DATALINE: ");
      console.log("---------------------------------------------");
      console.log(resultDataline);

      let currentSMT = Number(agentBasedServerProps[server.item_id]?.smt);
      // rule: no agent data -> select highest available SMT
      if (processorFrequency == 0) {
        if (resultDataline[DatalineProps.rPerfSMT8]) {
          currentSMT = 8;
        } else if (resultDataline[DatalineProps.rPerfSMT4]) {
          currentSMT = 4;
        } else if (resultDataline[DatalineProps.rPerfSMT2]) {
          currentSMT = 2;
        } else {
          currentSMT = 1;
        }
      }

      if (resultDataline.length > 0) {
        serverParams[server.item_id] = {
          label: server.label,
          CPUFrequency: processorFrequency ? processorFrequency.toString() : resultDataline[DatalineProps.GHz],
          SMT: currentSMT,
          MachineType: MachineType,
          Model: Model,
          installedCores: Number(InstalledSystemProcessorUnits),
          rPerf: Number(RPerfTable.getRPerfBySMT(resultDataline, currentSMT)),
          CPW: Number(resultDataline[DatalineProps.CPW]),
          fix: resultDataline[DatalineProps.FIX],
          dataline: resultDataline,
          hasAgent: agentFound
        }
      }

    }

    return serverParams
  }

  async loadSourceServers(): Promise<EstimatorSourceServer[]> {
    let result: EstimatorSourceServer[] = []

    let lpars = await this.objectItemsRepository.find({
      where: {
        hw_type: 'power',
        subsystem: 'vm'
      },
      relations: {
        parents: true
      }
    });

    if (this.request) {
      lpars = await ACLCheck.filterObjectItemsWithRequest(this.request, lpars);
    }

    let servers = await this.objectItemsRepository.find({
      where: {
        hw_type: 'power',
        subsystem: 'server'
      },
    });

    if (this.request) {
      servers = await ACLCheck.filterObjectItemsWithRequest(this.request, servers);
    }

    for (const server of servers) {
      let estimatorLpars: ChildItem[] = [];

      for (const lpar of lpars.filter(par => par.parents.filter(p => p.parent == server.item_id).length > 0)) {
        estimatorLpars.push({
          item_id: lpar.item_id,
          label: lpar.alias ? lpar.alias : lpar.label
        } as ChildItem)
      }

      result.push({
        item_id: server.item_id,
        estimatorId: server.item_id,
        label: server.alias ? server.alias : server.label,
        children: estimatorLpars
      })
    }

    return result;
  }

  async loadExistingTargets(): Promise<EstimatorDestinationExistingServer[]> {
    let result: EstimatorDestinationExistingServer[] = []

    let pools = await this.objectItemsRepository.find({
      where: {
        hw_type: 'power',
        subsystem: 'pool'
      },
      relations: {
        parents: true
      }
    });

    if (this.request) {
      pools = await ACLCheck.filterObjectItemsWithRequest(this.request, pools);
    }

    let servers = await this.objectItemsRepository.find({
      where: {
        hw_type: 'power',
        subsystem: 'server'
      },
    });

    if (this.request) {
      servers = await ACLCheck.filterObjectItemsWithRequest(this.request, servers);
    }

    for (const server of servers) {
      let estimatorPools: ChildItem[] = [];

      for (const pool of pools.filter(par => par.parents.filter(p => p.parent == server.item_id).length > 0)) {
        estimatorPools.push({
          item_id: pool.item_id,
          label: pool.alias ? pool.alias : pool.label
        } as ChildItem);
      }

      result.push({
        item_id: server.item_id,
        estimatorId: server.item_id,
        label: server.alias ? server.alias : server.label,
        children: estimatorPools
      });
    }

    return result;
  }

  static loadDestinationNewStats(targetServerSpecification: Dataline): serverProperties {
    // BEWARE: ! make sure labels do not repeat - equality breaks graph lines - label acts as id !
    // TODO: graph id to get rid of this solution
    let targetServerProps: serverProperties = {};

    const targetServerPropBase = {
      Model: "",
      MachineType: "",
      CPUFrequency: targetServerSpecification[DatalineProps.GHz],
      installedCores: Number(targetServerSpecification[DatalineProps.CPU].replace(/.*\//g, "")),
      dataline: targetServerSpecification,
      CPW: Number(targetServerSpecification[DatalineProps.CPW]),
      fix: targetServerSpecification[DatalineProps.FIX],
    };

    if (targetServerSpecification[DatalineProps.rPerf] || targetServerSpecification[DatalineProps.rPerfST]) {
      targetServerProps["1"] = {
        ...targetServerPropBase,
        label: `IBM Power ${targetServerSpecification[DatalineProps.Type]}  (model ${targetServerSpecification[DatalineProps.Model]})`,
        SMT: 1,
        rPerf: targetServerSpecification[DatalineProps.rPerf] ? Number(targetServerSpecification[DatalineProps.rPerf]) : Number(targetServerSpecification[DatalineProps.rPerfST]),
      };
    }
    if (targetServerSpecification[DatalineProps.rPerfSMT2]) {
      targetServerProps["2"] = {
        ...targetServerPropBase,
        label: `IBM Power ${targetServerSpecification[DatalineProps.Type]}  (model ${targetServerSpecification[DatalineProps.Model]}) `,
        SMT: 2,
        rPerf: Number(targetServerSpecification[DatalineProps.rPerfSMT2]),
      };
    }
    if (targetServerSpecification[DatalineProps.rPerfSMT4]) {
      targetServerProps["4"] = {
        ...targetServerPropBase,
        label: `IBM Power ${targetServerSpecification[DatalineProps.Type]}  (model ${targetServerSpecification[DatalineProps.Model]})  `,
        SMT: 4,
        rPerf: Number(targetServerSpecification[DatalineProps.rPerfSMT4]),
      };
    }
    if (targetServerSpecification[DatalineProps.rPerfSMT8]) {
      targetServerProps["8"] = {
        ...targetServerPropBase,
        label: `IBM Power ${targetServerSpecification[DatalineProps.Type]}  (model ${targetServerSpecification[DatalineProps.Model]})   `,
        SMT: 8,
        rPerf: Number(targetServerSpecification[DatalineProps.rPerfSMT8]),
      };
    }

    return targetServerProps;
  }

  loadDestinationMachines(): EstimatorDestinationNewMachineGroup[] {
    // generates structure for form based on current rPerf table
    //console.log("loadDestinationMachines")
    let results: EstimatorDestinationNewMachineGroup[] = [];
    type versionIdentifier = string;
    let versionGroupHelper: Record<versionIdentifier, EstimatorDestinationNewMachine[]> = {};

    const rPerf = new RPerfTable();

    const versionTranslate: Record<versionIdentifier, string> = {
      'P5': "POWER5",
      'P5+': "POWER5+",
      'P6': "POWER6",
      'P6+': "POWER6+",
      'P7': "POWER7",
      'P7+': "POWER7+",
      'P8': "POWER8",
      'P9': "Power9",
      'P10': "Power10",
      'P11': "Power11",
    }

    const versions = Object.keys(versionTranslate).reverse();

    let duplicateChecker = {};

    for (let version of versions) {
      versionGroupHelper[version] = []
      duplicateChecker[version] = []
    }

    for (const rPerfLine of rPerf.data) {
      let versionId: versionIdentifier = rPerfLine[DatalineProps.CPU].replace(/\/\d+/g, "");

      const lineID = `${rPerfLine[DatalineProps.Model]}-${rPerfLine[DatalineProps.Type]}-${rPerfLine[DatalineProps.CPU]}}}`;
      if (!duplicateChecker[versionId].includes(lineID)) {
        duplicateChecker[versionId].push(lineID);
        versionGroupHelper[versionId].push({
          serverPlatformModel: rPerfLine[DatalineProps.Model],
          serverType: rPerfLine[DatalineProps.Type],
          processorType: rPerfLine[DatalineProps.CPU],
          processorFreq: rPerfLine[DatalineProps.GHz],
        } as EstimatorDestinationNewMachine)
      }
      else {
        // rPerf includes duplicates
        //console.log("rPerf DUPLICATE: ")
        //console.log(m)
        //console.log(lineID)
      }

    }

    for (const powerVersionId of versions) {
      results.push({
        powerVersion: versionTranslate[powerVersionId],
        serverGroup: versionGroupHelper[powerVersionId]
      } as EstimatorDestinationNewMachineGroup)
    }

    //console.dir(results, {depth: null});
    //results.sort((a, b) => {
    //  if (a.powerVersion < b.powerVersion) {
    //    return 1;
    //  } else if (a.powerVersion > b.powerVersion) {
    //    return -1;
    //  } else {
    //    return 0;
    //  }
    //});

    return results;
  }
}

class RPerfTable {
  data: Dataline[]

  constructor() {
    this.data = this.loadRPerf();
  }

  private readRPerfLegacyTable(): string {
    let fs = require('fs');
    let content = "";
    try {
      content = fs.readFileSync(`${App.ROOT_PATH}/server-nest/internal-files/rperf_table.txt`, 'utf8');
    }
    catch (e) {
      console.log("Problem during rPerf load.", e)
    }
    return content;
  }

  /**
   * Parse rPerf table to datalines
   */
  private loadRPerf(): Dataline[] {
    //const header = [
    // "Model",       "Type",
    // "CPU",         "GHz",
    // "rPerf",       "rPerf ST",
    // "rPerf SMT2",  "rPerf SMT4",
    // "rPerf SMT8",  "CPW",
    // "FIX"
    //];
    let results: Dataline[] = []

    let data = this.readRPerfLegacyTable();
    data = data.replace(/ /g, "");
    data = data.replace(/\t/g, "");
    const lines = data.split(/\n/);
    let header = [];

    for (let line of lines) {
      if (line.startsWith("#")) {
        if (line.startsWith("#Model")) {
          line = line.replace(/#/g, "");
          header = line.split(/:/);
        }
        continue;
      }

      const dataline: Dataline = line.split(/:/);
      if (dataline.length == header.length) {
        results.push(dataline);
      }

    }

    return results;
  }

  /**
   * Return dataline matching properties.
   * NOTE: rPerf might have duplicates, return the last found value.
   */
  absoluteSearch(serverIdentifier: rPerfIdentifier): Dataline {
    // migration to new machine == all parameters are known
    let result: Dataline[] = this.data.filter(dataline => (
      dataline[0] === serverIdentifier.serverPlatformModel
      && dataline[1] === serverIdentifier.serverType
      && dataline[2] === serverIdentifier.processorType
      && dataline[3] === serverIdentifier.processorFreq
    ))
      //&& dataline[10] === serverIdentifier.versionFix

    if (result.length === 1) {
      return result[0]
    }
    else if (result.length === 0) {
      console.log("rPerf search: no data found.")
      console.log(serverIdentifier)
      return []
    }
    else {
      console.log("Selection is not unique! Using first found element.")
      return result[result.length - 1]
    }
  }

  /**
   * Search rperf table, return all lines that fulfill value condition
   */
  partialSearch(
    serverPlatformModel: string,
    processorFreq: Number,
    InstalledSystemProcessorUnits: string
  ): Dataline[] {
    console.log("Estimator: partialSearch: ", serverPlatformModel, InstalledSystemProcessorUnits, processorFreq)
    let result: Dataline[] = this.data.filter(dataline =>
      dataline[0] === serverPlatformModel
    )

    // CPU range treatment
    if (processorFreq != 0) {
      result = result.filter(dataline => {
        if (dataline[DatalineProps.GHz].match("-")) {
          const freqMin: Number = Number(parseFloat(dataline[DatalineProps.GHz].split("-")[0]));
          const freqMax: Number = Number(parseFloat(dataline[DatalineProps.GHz].split("-")[1]));
          if (processorFreq >= freqMin && processorFreq <= freqMax) {
            return true
          } else {
            return false
          }
        }
        else {
          return Number(parseFloat(dataline[DatalineProps.GHz])) === processorFreq
        }
      })
    }

    if (InstalledSystemProcessorUnits != "") {
      result = result.filter(dataline => dataline[DatalineProps.CPU].endsWith(`\/${InstalledSystemProcessorUnits}`))
    }

    return result
  }

  /**
   * Search rPerf for matching datalines
   * Apply additional selective rules
   * note: 9043-MRX : E1050 :  P10/48
   */
  searchWithRules(
    MachineType: string,
    Model: string,
    InstalledSystemProcessorUnits: string,
    processorFrequency: Number,
  ): Dataline {

    let resultDataline: Dataline = [];

    console.log(`Estimator: searchWithRules: ${MachineType} ${Model} ${InstalledSystemProcessorUnits} ${processorFrequency}`);

    let data = this.partialSearch(
      `${MachineType}-${Model}`,
      processorFrequency,
      InstalledSystemProcessorUnits ? InstalledSystemProcessorUnits : ""
    );

    if (data.length == 0) {
      console.log("No data found!");
    } else if (data.length > 1) {
      console.log("Indeterminate search!");
      resultDataline = data[data.length - 1];

      // rule: version FIX priority
      if (data.filter(x => x[DatalineProps.FIX] === '1').length > 0) {
        console.log("CWE: Version fix rule applied");
        data = data.filter(x => x[DatalineProps.FIX] === '1');
        resultDataline = data[data.length - 1];
      }

      // rule: use highest CPU - apply in case of overlapping ranges
      if (data.length > 1) {
        let maxCpuLower = 0;
        let maxCpuHigher = 0;

        for (const dataline of data) {
          if (dataline[DatalineProps.GHz].match("-")) {
            const freqMin = Number(parseFloat(dataline[DatalineProps.GHz].split("-")[0]));
            const freqMax = Number(parseFloat(dataline[DatalineProps.GHz].split("-")[1]));

            if (maxCpuLower < freqMin || (maxCpuLower == freqMin && maxCpuHigher <= freqMax)) {
              maxCpuLower = freqMin;
              maxCpuHigher = freqMax;
              resultDataline = dataline;
            }

          } else if (Number(parseFloat(dataline[DatalineProps.GHz])) > maxCpuHigher) {
            maxCpuLower = Number(parseFloat(dataline[DatalineProps.GHz]));
            maxCpuHigher = Number(parseFloat(dataline[DatalineProps.GHz]));
            resultDataline = dataline;
          } else if (Number(parseFloat(dataline[DatalineProps.GHz])) == processorFrequency) {
            // absolute match == max priority
            return dataline;
          }
        }
      }

    } else {
      resultDataline = data[0];
    }

    return resultDataline;
  }

  static getRPerfBySMT(dataline: Dataline, smt): number {
    if (smt == 1) {
      return dataline[DatalineProps.rPerfST]
        ?
        Number(dataline[DatalineProps.rPerfST])
        :
        Number(dataline[DatalineProps.rPerf]);
    }
    else if (smt == 2) {
      return Number(dataline[DatalineProps.rPerfSMT2]);
    }
    else if (smt == 4) {
      return Number(dataline[DatalineProps.rPerfSMT4]);
    }
    else if (smt == 8) {
      return Number(dataline[DatalineProps.rPerfSMT8]);
    }
  }

}
