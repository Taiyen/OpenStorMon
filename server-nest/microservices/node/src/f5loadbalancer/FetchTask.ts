import { MicroserviceTaskDataDTO } from '@dto/microserviceTaskData.dto';
import { JOB_STATUS } from '@dto/constants/microserviceJob.constants';
import { Task } from '../ts-modules/MicroServiceCore/tasks/Task';
import { Client } from '../ts-modules/MicroServiceCore/factories/ClientFactory';
import { ServiceClient, DataAvailability, FileType } from '../ts-modules/ServiceClient';
import { ServiceLogger } from '../ts-modules/ServiceLogger';
import { UtilityFunctions } from '../ts-modules/UtilityFunctions';
import { ConnectionTester } from './helpers/ConnectionTester';
import { F5ApiHandler } from './F5ApiHandler';
import { F5Collector } from './F5Collector';
import { MetricsAggregatorFactory } from './factories/MetricsAggregatorFactory';
import { F5_FETCH_INTERVAL_SECONDS, F5_SLOW_FETCH_RATIO } from './F5Constants';
import { DEBUG_BODIES, DEBUG_REQUESTS, elapsed, formatBytes, formatDuration } from './helpers/DebugLog';
import { runF5Probes } from './F5Probes';
import { availabilityRows, failureRows, isCounterSource, type F5SavedSubItem } from './helpers/Availability';
import { f5BaseUrl, type AuthHeaders, type F5Props, type F5SavedData, type TaskInfo } from './Types';

/**
 * Fetch pipeline:
 *   Phase 0  ConnectionTester (TCP + login probe)
 *   Phase 1  F5Collector.collectAll() (device, LTM virtual servers / pools /
 *            pool members / nodes, interfaces, trunks, VLANs)
 *   Phase 2  MetricsAggregator.collectAll() (architecture + health + config + perf)
 *   Save     saveArchitecture -> saveStatus -> saveConfJSON(HS) ->
 *            saveConfJSON(CONF) -> saveJSON2(perf) -> saveData(state) - same
 *            order FortiGate uses; any failed save fails the job
 *   Cleanup  DELETE the auth token in finally block
 *
 * Availability: every object gets `connection` and `data` health rows. A failed
 * request turns `data` of the affected objects into a warning (objects missing
 * from the run into unknown); a failed login / run marks all objects known from
 * the previous run (saved `subItems`). Bad credentials end the job as unauthorized.
 *
 * Run log (always): start, connection, collect / aggregate summary, every save
 * with its HTTP code and time, finish with the total time. debug=1 adds every
 * request, debug=2 the raw response bodies and the F5Probes requests (see
 * helpers/DebugLog.ts, F5Probes.ts).
 */
export class FetchTask extends Task {
  private serviceClient!: ServiceClient;
  private logger?: ServiceLogger;

  constructor(data: MicroserviceTaskDataDTO, client: Client) {
    super(data, client);
  }

  public async execute(): Promise<void> {
    const taskInfo: TaskInfo = {
      jwt: this.data.jwt,
      task: this.data.task,
      data: this.data.data as unknown as F5Props,
    };

    let status: keyof typeof JOB_STATUS = JOB_STATUS.error;
    const logger = new ServiceLogger(
      taskInfo.data.microservice,
      taskInfo.data.hostcfg_id,
      taskInfo.data.hostalias,
      true,
      taskInfo.data.debug,
    );
    this.logger = logger;
    this.serviceClient = new ServiceClient(this.client.getClientAddress(), taskInfo as never, logger);
    const fetchStarted = Date.now();
    await this.serviceClient.startJob();
    this.log(`F5 fetch task started for ${taskInfo.data.hostalias}`);
    logger.info(`Fetch started (debug=${taskInfo.data.debug || 0})`);

    const baseUrl = f5BaseUrl(taskInfo.data);
    let authHeadersForCleanup: AuthHeaders | undefined;
    let previous: F5SavedData | null = null;
    let connected = false;
    let failureRowsSaved = false;

    try {
      // Counter baseline + objects of the previous run (failure availability).
      previous = (await this.serviceClient.getData()) as F5SavedData | null;
      logger.debug(previous?.counters
        ? `Collector state loaded (${previous.subItems?.length ?? 0} objects, counter baseline for rates)`
        : 'No collector state saved yet; counter rates start with the next run', DEBUG_REQUESTS);

      // ------------- Phase 0: connection probe -------------
      const connectionStarted = Date.now();
      const conn = await ConnectionTester.performConnectionTests(this.serviceClient, taskInfo, logger);
      authHeadersForCleanup = conn.authHeaders;
      connected = conn.connectionStatus === 'ok';
      logger.info(connected
        ? `Connection: ok, logged in as ${taskInfo.data.username} (${formatDuration(elapsed(connectionStarted))})`
        : `Connection: ${conn.connectionStatus} – ${conn.connectionMessage} (${formatDuration(elapsed(connectionStarted))})`);
      await this.serviceClient.isConnected(connected, conn.connectionMessage);

      if (!connected) {
        await this.serviceClient.hasData(DataAvailability.Unknown, conn.connectionMessage);
        await this.saveFailureRows(previous?.subItems, conn.connectionMessage, false);
        failureRowsSaved = true;
        status = conn.errorCategory === 'authentication' ? JOB_STATUS.unauthorized : JOB_STATUS.error;
        return;
      }

      // ------------- Phase 1: collect -------------
      const apiHandler = new F5ApiHandler(taskInfo, this.serviceClient, logger, conn.authHeaders || {});
      const collector = new F5Collector(apiHandler, logger);
      const data = await collector.collectAll();
      logger.info(collector.summary);
      if (Number(taskInfo.data.debug) >= DEBUG_BODIES) {
        // Data for features not collected yet (sensors, HA members, licenses, ...) - log only.
        logger.info(await runF5Probes(apiHandler, logger));
      }
      const { failed, requests } = apiHandler.stats;
      if (requests > 0 && failed.length === requests) {
        // e.g. the token was revoked mid-run - saving would only produce an empty device.
        throw new Error(`All ${requests} iControl REST requests failed`);
      }

      // ------------- Phase 2: aggregate -------------
      const aggregator = MetricsAggregatorFactory.createAggregator(
        taskInfo.data.hostcfg_id,
        taskInfo.data.hostalias,
        logger,
      );
      const aggregated = aggregator.collectAll(data, previous?.counters);
      const availability = availabilityRows(aggregated.arch, previous?.subItems, failed);
      const statuses = [...aggregated.health.statuses, ...availability];
      const perfItems = Object.values(aggregated.perf.f5loadbalancer)
        .reduce((sum, items) => sum + Object.keys(items).length, 0);
      logger.info(`Aggregate: ${aggregated.arch.length} objects (${this.subsystemCounts(aggregated.arch)}), `
        + `${perfItems} perf items, ${statuses.length} health rows`);

      // ------------- Save phase (same order as FortiGate) -------------
      await this.requireSuccessfulSave('architecture', this.serviceClient.saveArchitecture(aggregated.arch),
        `${aggregated.arch.length} nodes`);
      await this.requireSuccessfulSave('health status', this.serviceClient.saveStatus(statuses as never),
        `${statuses.length} rows`);
      await this.requireSuccessfulSave('health configuration', this.serviceClient.saveConfJSON(aggregated.health.data, FileType.HS),
        `${Object.keys(aggregated.health.data).length} items`);
      await this.requireSuccessfulSave('configuration', this.serviceClient.saveConfJSON(aggregated.config),
        `${Object.keys(aggregated.config).length} items`);
      await this.requireSuccessfulSave('performance', this.serviceClient.saveJSON2({ f5loadbalancer: aggregated.perf.f5loadbalancer }),
        `${perfItems} items`);

      // Objects of this run + objects missing only because their request failed.
      const present = new Set(aggregated.arch.map(node => node.item_id));
      const subItems: F5SavedSubItem[] = [
        ...aggregated.arch.map(node => ({ item_id: node.item_id, label: node.label, subsystem: String(node.subsystem) })),
        ...(previous?.subItems || []).filter(item =>
          !present.has(item.item_id) && availability.some(row => row.item_id === item.item_id)),
      ];
      // A partial counter snapshot (one shared timestamp) would distort rates after recovery.
      const counterSourceFailed = failed.some(isCounterSource);
      if (counterSourceFailed && previous?.counters) {
        logger.debug('Counter source request failed; keeping the previous counter snapshot', DEBUG_REQUESTS);
      }
      const collectorState: F5SavedData = {
        counters: counterSourceFailed && previous?.counters ? previous.counters : aggregated.counters,
        subItems,
      };
      await this.requireSuccessfulSave('collector state', this.serviceClient.saveData(collectorState),
        formatBytes(Buffer.byteLength(JSON.stringify(collectorState))));

      await this.serviceClient.hasData(DataAvailability.Yes, failed.length
        ? `F5 data collected, ${failed.length} of ${requests} requests failed`
        : `F5 data collected (${aggregated.arch.length} objects)`);
      status = JOB_STATUS.successful;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      logger.error(`F5 fetch failed: ${message}`);
      // A local save failure does not change the verified device connection.
      if (!connected) await this.serviceClient.isConnected(false, message);
      await this.serviceClient.hasData(DataAvailability.Unknown, message);
      if (!failureRowsSaved) {
        try {
          await this.saveFailureRows(previous?.subItems, message, connected);
        } catch (availabilityError) {
          logger.error(`Unable to save F5 failure availability: ${
            availabilityError instanceof Error ? availabilityError.message : String(availabilityError)}`);
        }
      }
      status = JOB_STATUS.error;
    } finally {
      if (authHeadersForCleanup) {
        await ConnectionTester.logoutToken(this.serviceClient, logger, baseUrl, authHeadersForCleanup);
      }
      // Before endJob(): it closes the logger streams.
      const durationMs = elapsed(fetchStarted);
      logger.info(`Fetch finished: ${status} in ${formatDuration(durationMs)}`);
      if (durationMs > F5_FETCH_INTERVAL_SECONDS * 1000 * F5_SLOW_FETCH_RATIO) {
        logger.info(`WARNING: the fetch took ${formatDuration(durationMs)}, more than `
          + `${Math.round(F5_SLOW_FETCH_RATIO * 100)} % of the ${F5_FETCH_INTERVAL_SECONDS / 60} min fetch interval`);
      }
      await this.serviceClient.endJob(status);
      this.log(`F5 fetch task for ${taskInfo.data.hostalias} done with status: ${status}`);
      this.client.shutdown();
      logger.close?.();
    }
  }

  /** `connection` / `data` rows for all objects known from the previous run. */
  private async saveFailureRows(items: F5SavedSubItem[] | undefined, reason: string, connectionOk: boolean): Promise<void> {
    const rows = failureRows(items, reason, connectionOk);
    if (!rows.length) return;
    await this.requireSuccessfulSave('failure availability', this.serviceClient.saveStatus(rows as never), `${rows.length} rows`);
  }

  /** Awaits a save and logs it as `save <label>: HTTP <code> (<summary>, <time>)`; throws when it failed. */
  private async requireSuccessfulSave(
    label: string,
    operation: Promise<{ statusCode?: number; error?: unknown; message?: unknown }>,
    summary?: string,
  ): Promise<void> {
    const started = Date.now();
    const result = await operation;
    const details = [summary, formatDuration(elapsed(started))].filter(Boolean).join(', ');
    this.logger?.info(`save ${label}: HTTP ${result?.statusCode ?? 'unknown'} (${details})`);
    if (typeof result?.statusCode === 'number' && UtilityFunctions.isSuccessStatusCode(result.statusCode)) return;
    const detail = result?.error || result?.message || 'missing response status';
    throw new Error(`Failed to save F5 ${label}: ${String(detail)} (HTTP ${result?.statusCode ?? 'unknown'})`);
  }

  /** `physical 8, vlan 52, …`, largest first. */
  private subsystemCounts(nodes: Array<{ subsystem?: unknown }>): string {
    const counts = new Map<string, number>();
    for (const node of nodes) counts.set(String(node.subsystem), (counts.get(String(node.subsystem)) || 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([name, count]) => `${name} ${count}`).join(', ');
  }
}
