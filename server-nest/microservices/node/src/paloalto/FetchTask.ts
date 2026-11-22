import { MicroserviceTaskDataDTO } from "@dto/microserviceTaskData.dto";
import { JOB_STATUS } from "@dto/constants/microserviceJob.constants";
import { Task } from "../ts-modules/MicroServiceCore/tasks/Task";
import { Client } from "../ts-modules/MicroServiceCore/factories/ClientFactory";
import { DataAvailability, FileType, ServiceClient } from "../ts-modules/ServiceClient";
import { ServiceLogger } from "../ts-modules/ServiceLogger";
import { UtilityFunctions } from "../ts-modules/UtilityFunctions";
import { limitConcurrency } from "./helpers/ConcurrencyLimiter";
import { ConnectionTester } from "./helpers/ConnectionTester";
import { counterSnapshotForSave } from "./helpers/CounterStateManager";
import { PaloAltoAggregator } from "./PaloAltoAggregator";
import { PaloAltoCollector } from "./PaloAltoCollector";
import { PALO_ALTO_API_CONCURRENCY, PALO_ALTO_FETCH_INTERVAL_SECONDS, PALO_ALTO_SLOW_FETCH_RATIO } from "./PaloAltoConstants";
import { DEBUG_BODIES, DEBUG_REQUESTS, elapsed, formatBytes, formatDuration } from "./helpers/DebugLog";
import { runPanOsProbes } from "./api/PanOsProbes";
import { withPanOsApiKey, withoutPanOsSecrets } from "./api/PanOsAuthentication";
import { PanOsRestApi } from "./api/PanOsRestApi";
import { PanOsXmlApi } from "./api/PanOsXmlApi";
import type { PaloAltoProps, PaloAltoSavedData, PaloAltoSavedSubItem, PanOsCompatibilityState, TaskInfo } from "./Types";

export class FetchTask extends Task {
  private logger?: ServiceLogger;

  constructor(data: MicroserviceTaskDataDTO, client: Client) {
    super(data, client);
  }

  async execute(): Promise<void> {
    const taskInfo: TaskInfo = {
      jwt: this.data.jwt,
      task: this.data.task,
      data: this.data.data as unknown as PaloAltoProps,
    };
    const logger = new ServiceLogger(
      taskInfo.data.microservice,
      taskInfo.data.hostcfg_id,
      taskInfo.data.hostalias,
      true,
      taskInfo.data.debug
    );
    this.logger = logger;
    // Never pass PAN-OS credentials to ServiceClient destinations.
    const serviceClient = new ServiceClient(
      this.client.getClientAddress(),
      withoutPanOsSecrets(taskInfo) as never,
      logger
    );
    let jobStatus: (typeof JOB_STATUS)[keyof typeof JOB_STATUS] = JOB_STATUS.error;
    let previous: PaloAltoSavedData | null = null;
    let apiConnected = false;
    let failureAvailabilitySaved = false;
    const apiLimit = limitConcurrency(PALO_ALTO_API_CONCURRENCY);

    const fetchStarted = Date.now();
    await serviceClient.startJob();
    this.log(`Palo Alto fetch task started for ${taskInfo.data.hostalias}`);
    logger.info(`Fetch started (debug=${taskInfo.data.debug || 0})`);
    try {
      previous = (await serviceClient.getData()) as PaloAltoSavedData | null;
      logger.debug(previous
        ? `Collector state loaded (${previous.subItems?.length ?? 0} objects, PAN-OS ${previous.compatibility?.panOsVersion || "unknown"})`
        : "No collector state saved yet; counter rates start with the next run", DEBUG_REQUESTS);
      let apiTaskInfo: TaskInfo | undefined;
      const connectionStarted = Date.now();
      const connection = await ConnectionTester.performConnectionTests(
        serviceClient,
        taskInfo,
        logger,
        apiLimit,
        apiKey => { apiTaskInfo = withPanOsApiKey(taskInfo, apiKey); }
      );
      apiConnected = connection.connectionStatus === "ok";
      logger.info(connection.apiSuccess && connection.systemInfo
        ? `Connection: ok, PAN-OS ${connection.systemInfo.swVersion}, ${connection.systemInfo.model}, `
          + `auth ${taskInfo.data.authType || "api_key"} (${formatDuration(elapsed(connectionStarted))})`
        : `Connection: ${connection.connectionStatus} – ${connection.connectionMessage} (${formatDuration(elapsed(connectionStarted))})`);
      await serviceClient.isConnected(connection.connectionStatus === "ok", connection.connectionMessage);
      if (!connection.apiSuccess || !connection.systemInfo) {
        await serviceClient.hasData(DataAvailability.Unknown, connection.connectionMessage);
        await this.saveKnownItemAvailability(serviceClient, previous?.subItems, connection.connectionMessage, false);
        failureAvailabilitySaved = true;
        jobStatus = ["authentication", "permissions"].includes(connection.errorCategory || "")
          ? JOB_STATUS.unauthorized
          : JOB_STATUS.error;
        return;
      }

      const previousCompatibility = previous?.compatibility;
      const versionChanged = Boolean(
        previousCompatibility?.panOsVersion &&
        previousCompatibility.panOsVersion !== connection.systemInfo.swVersion
      );
      const compatibility: PanOsCompatibilityState = versionChanged
        ? { restResources: {}, xmlOperations: {} }
        : {
            panOsVersion: previousCompatibility?.panOsVersion,
            restVersion: previousCompatibility?.restVersion,
            restResources: { ...(previousCompatibility?.restResources || {}) },
            xmlOperations: { ...(previousCompatibility?.xmlOperations || {}) },
          };
      if (versionChanged) {
        logger.debug(
          `PAN-OS changed from ${previousCompatibility?.panOsVersion} to ${connection.systemInfo.swVersion}; rediscovering API capabilities`,
          DEBUG_REQUESTS
        );
      }
      compatibility.panOsVersion = connection.systemInfo.swVersion;
      if (!apiTaskInfo) throw new Error("PAN-OS connection succeeded without an authentication context");
      const api = new PanOsXmlApi(apiTaskInfo, serviceClient, logger, compatibility, apiLimit);
      const restApi = new PanOsRestApi(apiTaskInfo, serviceClient, logger, compatibility, apiLimit);
      const collector = new PaloAltoCollector(api, restApi, logger, taskInfo.data.disabledDomains, taskInfo.data.debug);
      const fetched = await collector.collect(connection.systemInfo, previous?.inventory, previous?.runtime);
      logger.info(collector.summary);
      if (Number(taskInfo.data.debug) >= DEBUG_BODIES) {
        const vsysNames = (fetched.inventory?.vsys || []).map(item => item.name).filter(Boolean);
        logger.info(await runPanOsProbes(api, restApi, connection.systemInfo.swVersion, vsysNames, logger));
      }
      const aggregator = new PaloAltoAggregator(
        taskInfo.data.hostcfg_id,
        taskInfo.data.hostalias || connection.systemInfo.hostname,
        logger,
        previous?.counters,
        previous?.haTracking,
        previous?.configurationTracking
      );
      const aggregated = aggregator.aggregate(fetched);
      const perfItems = Object.values(aggregated.performance).reduce((sum, items) => sum + Object.keys(items).length, 0);
      logger.info(`Aggregate: ${aggregated.architecture.length} objects (${this.subsystemCounts(aggregated.architecture)}), `
        + `${perfItems} perf items, ${aggregated.healthRows.length} health rows`);

      await this.requireSuccessfulSave("architecture", serviceClient.saveArchitecture(aggregated.architecture),
        `${aggregated.architecture.length} nodes`);
      await this.requireSuccessfulSave("configuration", serviceClient.saveConfJSON(aggregated.configuration),
        `${Object.keys(aggregated.configuration).length} items`);

      const extendedHealth = [...aggregated.healthRows];
      for (const node of aggregated.architecture) {
        extendedHealth.push({ item_id: node.item_id, label: node.label, type: "connection", status: "ok", data: "" });
      }
      extendedHealth.push(...aggregated.availabilityRows);
      await this.requireSuccessfulSave("health status", serviceClient.saveStatus(extendedHealth as never),
        `${extendedHealth.length} rows`);
      await this.requireSuccessfulSave(
        "health configuration",
        serviceClient.saveConfJSON(aggregated.healthConfiguration, FileType.HS),
        `${Object.keys(aggregated.healthConfiguration).length} items`
      );
      await this.requireSuccessfulSave("performance", serviceClient.saveJSON2({ paloalto: aggregated.performance }),
        `${perfItems} items`);
      const subItems: PaloAltoSavedSubItem[] = aggregated.architecture.map(node => ({
        item_id: node.item_id,
        label: node.label,
        subsystem: String(node.subsystem),
      }));
      const collectorState = {
        subItems,
        // A partial counter snapshot would distort rates after recovery.
        counters: counterSnapshotForSave(aggregated.counters, previous?.counters, fetched.issues),
        haTracking: aggregated.haTracking,
        configurationTracking: aggregated.configurationTracking,
        inventory: fetched.inventory,
        runtime: {
          interfaces: fetched.interfaces,
          ha: fetched.ha,
          haPerformance: fetched.haPerformance,
          haTransitions: fetched.haTransitions,
          haFlaps: fetched.haFlaps,
          haControlLink: fetched.haControlLink,
          vpnTunnels: fetched.vpnTunnels,
          licenses: fetched.licenses,
          certificates: fetched.certificates,
          hardware: fetched.hardware,
          routing: fetched.routing,
          routingPeers: fetched.routingPeers,
          trafficHealth: fetched.trafficHealth,
          natPools: fetched.natPools,
          logging: fetched.logging,
          haLinks: fetched.haLinks,
          haReadiness: fetched.haReadiness,
          globalProtect: fetched.globalProtect,
          policyStatistics: fetched.policyStatistics,
          collectedAt: fetched.runtimeCollectedAt,
        },
        compatibility,
      } as PaloAltoSavedData;
      await this.requireSuccessfulSave("collector state", serviceClient.saveData(collectorState),
        formatBytes(Buffer.byteLength(JSON.stringify(collectorState))));

      await serviceClient.hasData(DataAvailability.Yes, `PAN-OS data collected (${aggregated.architecture.length} objects)`);
      jobStatus = JOB_STATUS.successful;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logger.error(`Palo Alto fetch failed: ${message}`);
      // A local save failure does not change the verified firewall connection.
      if (!apiConnected) await serviceClient.isConnected(false, message);
      await serviceClient.hasData(DataAvailability.Unknown, message);
      if (!failureAvailabilitySaved) {
        try {
          await this.saveKnownItemAvailability(serviceClient, previous?.subItems, message, apiConnected);
        } catch (availabilityError) {
          logger.error(`Unable to save Palo Alto failure availability: ${
            availabilityError instanceof Error ? availabilityError.message : String(availabilityError)
          }`);
        }
      }
      jobStatus = JOB_STATUS.error;
    } finally {
      // Before endJob(): it closes the logger streams.
      const durationMs = elapsed(fetchStarted);
      logger.info(`Fetch finished: ${jobStatus} in ${formatDuration(durationMs)}`);
      if (durationMs > PALO_ALTO_FETCH_INTERVAL_SECONDS * 1000 * PALO_ALTO_SLOW_FETCH_RATIO) {
        logger.info(`WARNING: the fetch took ${formatDuration(durationMs)}, more than `
          + `${Math.round(PALO_ALTO_SLOW_FETCH_RATIO * 100)} % of the ${PALO_ALTO_FETCH_INTERVAL_SECONDS / 60} min fetch interval`);
      }
      await serviceClient.endJob(jobStatus);
      this.client.shutdown();
      logger.close?.();
      this.log(`Palo Alto fetch task for ${taskInfo.data.hostalias} finished with ${jobStatus}`);
    }
  }

  private async saveKnownItemAvailability(
    serviceClient: ServiceClient,
    items: PaloAltoSavedSubItem[] | undefined,
    reason: string,
    connectionOk: boolean
  ): Promise<void> {
    if (!items?.length) return;
    const rows = items.flatMap(item => [
      {
        item_id: item.item_id,
        label: item.label,
        type: "connection",
        status: connectionOk ? "ok" : "error",
        data: connectionOk ? "" : reason,
      },
      {
        item_id: item.item_id,
        label: item.label,
        type: "data",
        status: "unknown",
        data: reason,
      },
    ]);
    await this.requireSuccessfulSave("failure availability", serviceClient.saveStatus(rows as never));
  }

  /** Awaits a save and logs it as `save <label>: HTTP <code> (<summary>, <time>)`; throws when it failed. */
  private async requireSuccessfulSave(
    label: string,
    operation: Promise<{ statusCode?: number; error?: unknown; message?: unknown }>,
    summary?: string
  ): Promise<void> {
    const started = Date.now();
    const result = await operation;
    const details = [summary, formatDuration(elapsed(started))].filter(Boolean).join(", ");
    this.logger?.info(`save ${label}: HTTP ${result?.statusCode ?? "unknown"} (${details})`);
    if (typeof result?.statusCode === "number" && UtilityFunctions.isSuccessStatusCode(result.statusCode)) return;
    const detail = result?.error || result?.message || "missing response status";
    throw new Error(`Failed to save Palo Alto ${label}: ${String(detail)} (HTTP ${result?.statusCode ?? "unknown"})`);
  }

  /** `physical 8, vlan 52, …`, largest first. */
  private subsystemCounts(nodes: Array<{ subsystem?: unknown }>): string {
    const counts = new Map<string, number>();
    for (const node of nodes) counts.set(String(node.subsystem), (counts.get(String(node.subsystem)) || 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([name, count]) => `${name} ${count}`).join(", ");
  }
}
