import { MicroserviceTaskDataDTO } from '@dto/microserviceTaskData.dto';
import { JOB_STATUS } from '@dto/constants/microserviceJob.constants';
import { Task } from '../ts-modules/MicroServiceCore/tasks/Task';
import { Client } from '../ts-modules/MicroServiceCore/factories/ClientFactory';
import { ServiceClient, DataAvailability, FileType } from '../ts-modules/ServiceClient';
import { ServiceLogger } from '../ts-modules/ServiceLogger';
import { UtilityFunctions } from '../ts-modules/UtilityFunctions';
import { ConnectionTester } from './helpers/ConnectionTester';
import { FortigateApiHandler } from './FortigateApiHandler';
import { FortigateCollector } from './FortigateCollector';
import { MetricsAggregatorFactory } from './factories/MetricsAggregatorFactory';
import type { FortigateProps, FortigateSavedData, FortigateSavedSubItem, TaskInfo } from './Types';

/**
 * Fetch pipeline:
 *   Phase 0  ConnectionTester (TCP + auth probe)
 *   Phase 1  Collector.collectAll() (architecture + capability detection)
 *   Phase 2  MetricsAggregator.collectAll() (health + config + perf in memory)
 *   Save     saveArchitecture -> saveStatus -> saveConfJSON(HS) ->
 *            saveConfJSON(CONF) -> saveJSON2(perf)
 *   Cleanup  POST /logout in finally for session mode
 *
 * The save order is fixed by the microservice contract: ObjectItems must
 * exist before health rows reference them.
 */
export class FetchTask extends Task {
  private serviceClient!: ServiceClient;

  constructor(data: MicroserviceTaskDataDTO, client: Client) {
    super(data, client);
  }

  public async execute(): Promise<void> {
    const taskInfo: TaskInfo = {
      jwt: this.data.jwt,
      task: this.data.task,
      data: this.data.data as unknown as FortigateProps,
    };

    let status: keyof typeof JOB_STATUS = JOB_STATUS.error;
    const logger = new ServiceLogger(
      taskInfo.data.microservice,
      taskInfo.data.hostcfg_id,
      taskInfo.data.hostalias,
      true,
      taskInfo.data.debug,
    );
    this.serviceClient = new ServiceClient(this.client.getClientAddress(), taskInfo as never, logger);
    this.serviceClient.startJob();
    this.log(`FortiGate fetch task started for ${taskInfo.data.hostalias}`);

    const port = taskInfo.data.port || 443;
    const baseUrl = `https://${taskInfo.data.host}:${port}`;
    let sessionEstablished = false;
    let authHeadersForCleanup: { Cookie?: string; 'X-CSRFTOKEN'?: string } | undefined;

    try {
      // ------------- Phase 0: connection probe -------------
      const conn = await ConnectionTester.performConnectionTests(this.serviceClient, taskInfo, logger);
      sessionEstablished = conn.sessionEstablished;
      authHeadersForCleanup = conn.authHeaders;
      this.serviceClient.isConnected(conn.connectionStatus === 'ok', conn.connectionMessage);

      if (conn.connectionStatus !== 'ok') {
        await this.handleConnectionFailure(conn.connectionMessage, logger);
        status = JOB_STATUS.error;
        return;
      }

      // Restore saved blob (counter baseline + /select path cache) before collect.
      const previousSaved = (await this.serviceClient.getData()) as FortigateSavedData | null;

      // ------------- Phase 1+2: collect -------------
      const apiHandler = new FortigateApiHandler(
        taskInfo,
        this.serviceClient,
        logger,
        conn.authHeaders || {},
        previousSaved?.endpointVariants,
      );
      const collector = new FortigateCollector(apiHandler, logger);
      const hasCounterBaseline = Object.keys(previousSaved?.counters?.values ?? {}).length > 0;
      const data = await collector.collectAll(hasCounterBaseline);

      // ------------- Aggregate -------------
      const aggregator = MetricsAggregatorFactory.createAggregator(
        taskInfo.data.hostcfg_id,
        taskInfo.data.hostalias,
        logger,
      );
      const aggregated = aggregator.collectAll(data, previousSaved?.counters);

      // Drop conf entries for items that have no architecture row (orphans).
      const archIds = new Set(aggregated.arch.map(n => n.item_id));
      for (const id of Object.keys(aggregated.config)) {
        if (!archIds.has(id)) {
          logger.error(`Orphaned configuration item_id (no architecture row): ${id}`);
          delete aggregated.config[id];
        }
      }
      // Same defensive cleanup for HS data.
      for (const id of Object.keys(aggregated.health.data)) {
        if (!archIds.has(id)) {
          delete aggregated.health.data[id];
        }
      }

      // ------------- Save phase -------------
      const archResult = await this.serviceClient.saveArchitecture(aggregated.arch);
      logger.debug(`Architecture saved (${aggregated.arch.length} nodes, code ${archResult.statusCode})`, 1);

      // Persist subItems blob so future failures can issue per-item HS rows.
      // Also persist the counter snapshot so the next fetch can produce rates.
      const subItems: FortigateSavedSubItem[] = aggregated.arch
        .filter(n => n.subsystem !== 'device')
        .map(n => ({ item_id: n.item_id, label: n.label, subsystem: n.subsystem }));
      await this.serviceClient.saveData({
        subItems,
        counters: aggregated.counters,
        endpointVariants: apiHandler.getEndpointVariants(),
      } as FortigateSavedData);

      // Health: enrich with per-subItem connection + data rows so the FE
      // 3-column overview (Health / Connection / Data) renders cleanly.
      const extended = [...aggregated.health.statuses];
      for (const item of aggregated.health.statuses) {
        if (item.item_id === taskInfo.data.hostcfg_id) continue;
        extended.push(
          {
            item_id: item.item_id,
            label: item.label,
            type: 'connection',
            status: 'ok',
            data: '',
          },
          {
            item_id: item.item_id,
            label: item.label,
            type: 'data',
            status: 'ok',
            data: '',
          },
        );
      }
      const hsResult = await this.serviceClient.saveStatus(extended as never);
      logger.debug(`Health status saved (${extended.length} entries, code ${hsResult.statusCode})`, 1);

      const hsConfResult = await this.serviceClient.saveConfJSON(aggregated.health.data, FileType.HS);
      logger.debug(`HS conf saved (${Object.keys(aggregated.health.data).length} items, code ${hsConfResult.statusCode})`, 1);

      const confResult = await this.serviceClient.saveConfJSON(aggregated.config);
      logger.debug(`Configuration saved (${Object.keys(aggregated.config).length} items, code ${confResult.statusCode})`, 1);

      // Two-bucket performance payload: each top-level key is a hw_type that
      // the backend metrics controller fans out into `metrics_<hw>_<sub>`
      // tables. The fortiswitch bucket is omitted when no switches are
      // present to avoid noisy empty writes.
      const perfPayload: Record<string, unknown> = {
        fortigate: aggregated.perf.fortigate,
      };
      if (aggregated.perf.fortiswitch && Object.keys(aggregated.perf.fortiswitch).length > 0) {
        perfPayload.fortiswitch = aggregated.perf.fortiswitch;
      }
      const perfResult = await this.serviceClient.saveJSON2(perfPayload);
      const fortiPerfSubs = Object.keys(aggregated.perf.fortigate).length;
      const switchPerfSubs = Object.keys(aggregated.perf.fortiswitch || {}).length;
      logger.debug(
        `Performance saved (fortigate ${fortiPerfSubs} subs, fortiswitch ${switchPerfSubs} subs, code ${perfResult.statusCode})`,
        1,
      );

      this.serviceClient.hasData(DataAvailability.Yes, 'FortiGate data collected');

      if (UtilityFunctions.isSuccessStatusCode(archResult.statusCode)) {
        status = JOB_STATUS.successful;
      } else if (archResult.statusCode === 401) {
        status = JOB_STATUS.unauthorized;
      } else {
        status = JOB_STATUS.error;
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      logger.error(`FortiGate fetch failed: ${message}`);
      this.serviceClient.hasData(DataAvailability.Unknown, message);
      status = JOB_STATUS.error;
    } finally {
      // Session mode cleanup; idempotent if not session.
      if (sessionEstablished && authHeadersForCleanup) {
        await ConnectionTester.logoutSession(this.serviceClient, logger, baseUrl, authHeadersForCleanup);
      }
      this.serviceClient.endJob(status);
      this.log(`FortiGate fetch task for ${taskInfo.data.hostalias} done with status: ${status}`);
      this.client.shutdown();
      logger.close?.();
    }
  }

  /**
   * Connection failure protocol per generate-health-status SKILL: emit a
   * `connection`+`data` HS row pair for every previously-seen subItem so
   * the menu shows degraded state rather than empty cards.
   */
  private async handleConnectionFailure(reason: string, logger: ServiceLogger): Promise<void> {
    this.serviceClient.hasData(DataAvailability.Unknown, reason);
    const previous = (await this.serviceClient.getData()) as FortigateSavedData | null;
    const items = previous?.subItems || [];
    if (!items.length) {
      logger.debug('No previous subItems to mark as unknown after connection fail.', 1);
      return;
    }
    const rows: Array<Record<string, unknown>> = [];
    for (const item of items) {
      rows.push(
        {
          item_id: item.item_id,
          label: item.label,
          type: 'connection',
          status: 'error',
          data: reason,
        },
        {
          item_id: item.item_id,
          label: item.label,
          type: 'data',
          status: 'unknown',
          data: 'No data available',
        },
      );
    }
    await this.serviceClient.saveStatus(rows as never);
  }
}
