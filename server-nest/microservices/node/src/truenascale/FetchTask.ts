import { MicroserviceTaskDataDTO } from '@dto/microserviceTaskData.dto';
import { Task } from '../ts-modules/MicroServiceCore/tasks/Task';
import { Client } from '../ts-modules/MicroServiceCore/factories/ClientFactory';
import { ServiceClient, DataAvailability } from '../ts-modules/ServiceClient';
import { ServiceLogger } from '../ts-modules/ServiceLogger';
import { JOB_STATUS } from '@dto/constants/microserviceJob.constants';
import { ConnectionTester } from './helpers/ConnectionTester';
import { TruenasApiConnection } from './helpers/TruenasApiFactory';
import { TruenasCollector } from './TruenasCollector';
import type { TaskInfo, TruenasProps } from './Types';

/**
 * `fetch` task — collects configuration + performance from TrueNAS and pushes it
 * to the metrics-server. Talks REST v2.0 (old Core) or JSON-RPC over WebSocket
 * (25.04+/26) depending on the device's `apiType` (auto detects). Single hw_type
 * 'truenas' — data is shared with any historical REST-collected devices.
 */
export class FetchTask extends Task {
  constructor(data: MicroserviceTaskDataDTO, client: Client) {
    super(data, client);
  }

  public async execute(): Promise<void> {
    const taskInfo: TaskInfo = {
      jwt: this.data.jwt,
      task: this.data.task,
      data: this.data.data as unknown as TruenasProps,
    };
    let status: keyof typeof JOB_STATUS = JOB_STATUS.error;

    const logger = new ServiceLogger(
      taskInfo.data.microservice,
      taskInfo.data.hostcfg_id,
      taskInfo.data.hostalias,
      true,
      taskInfo.data.debug
    );

    const serviceClient = new ServiceClient(this.client.getClientAddress(), taskInfo as never, logger);
    await serviceClient.startJob();
    this.log(`Task '${taskInfo.task}' for ${taskInfo.data.hostalias} successfully started.`);

    let conn: TruenasApiConnection | undefined;
    try {
      // service_data from the previous fetch: perf window, ZFS I/O counters and the
      // API method that worked last time (spares auto-mode a doomed WS attempt).
      const prev = await serviceClient.getData();

      // 1) TCP + auth reachability. keepOpen hands the authenticated connection back,
      // so the whole fetch performs a single login (less TLS + TrueNAS audit noise).
      const test = await ConnectionTester.performConnectionTests(
        serviceClient,
        taskInfo,
        logger,
        true,
        prev?.api_method
      );
      await serviceClient.isConnected(test.connectionStatus === 'ok', test.connectionMessage);
      if (test.connectionStatus !== 'ok' || !test.conn) {
        await serviceClient.hasData(DataAvailability.Unknown, 'Connection failed');
        return;
      }

      // 2) Collect over the tested connection (REST / WebSocket / auto)
      conn = test.conn;
      logger.info(`Collecting via ${conn.method.toUpperCase()} API`);
      const api = conn.api;
      const collector = new TruenasCollector(
        taskInfo.data.hostcfg_id,
        taskInfo.data.hostalias,
        logger
      );

      // Collect configuration (order matters: disks before pools for UUID caching)
      const connected = await collector.collectSystem(api);
      if (!connected) {
        await serviceClient.hasData(DataAvailability.No, 'system.info returned no data');
        return;
      }
      logger.info(`Connected to TrueNAS v${collector.versionNumber}`);
      // Each collector is isolated: a failure in one (e.g. an optional iSCSI / alert / share query)
      // must not abort the whole fetch — the rest still gets collected and saved.
      const safe = async (label: string, fn: () => Promise<unknown>): Promise<void> => {
        try { await fn(); } catch (e) { logger.error(`${label} failed: ${(e as Error).message}`); }
      };
      await safe('collectDisks', () => collector.collectDisks(api));
      await safe('collectPools', () => collector.collectPools(api));
      await safe('collectInterfaces', () => collector.collectInterfaces(api));
      await safe('collectIscsi', () => collector.collectIscsi(api));
      // Alerts are stored on the device's `events` config property (read by the UI),
      // matching the Perl MS — not the separate /api/event table.
      await safe('collectAlerts', () => collector.collectAlerts(api));
      await safe('collectCerts', () => collector.collectCerts(api));
      await safe('collectShares', () => collector.collectShares(api));
      await safe('collectServices', () => collector.collectServices(api));

      // 3) Performance — reporting data (per-minute buckets) + aggregation.
      // Runs BEFORE buildArchitecture so CPU items (discovered via perf) appear in the topology.
      collector.setPerfWindow(prev?.last_perf_timestamp);
      collector.setPreviousIo(prev?.io_counters, prev?.io_counters_time);
      collector.setPreviousBlock(prev?.block_stats, prev?.block_stats_time);
      collector.setPreviousNet(prev?.net_counters, prev?.net_counters_time);
      collector.setPreviousCpu(prev?.cpu_counters, prev?.cpu_counters_time);
      collector.setPreviousArc(prev?.arc_counters, prev?.arc_counters_time);
      collector.setPreviousIscsi(prev?.iscsi_counters, prev?.iscsi_counters_time);
      await safe('collectPerf', () => collector.collectPerf(api));
      const perf = collector.buildPerf();

      // 4) Save — architecture → health status → configuration → PERF → events
      const arch = collector.buildArchitecture();
      await serviceClient.saveArchitecture(arch);
      logger.debug(`Architecture saved: ${arch.length} items`, 1);

      await serviceClient.saveStatus(collector.getHealthStatus());
      await serviceClient.saveConfJSON(collector.buildConfiguration());
      await serviceClient.saveJSON2({ truenascale: perf });

      await serviceClient.hasData(DataAvailability.Yes);
      await serviceClient.saveData({
        last_perf_timestamp: Math.floor(Date.now() / 1000),
        io_counters: collector.ioCounters,
        io_counters_time: collector.ioCountersTime,
        block_stats: collector.blockStats,
        block_stats_time: collector.blockStatsTime,
        net_counters: collector.netCounters,
        net_counters_time: collector.netCountersTime,
        cpu_counters: collector.cpuCounters,
        cpu_counters_time: collector.cpuCountersTime,
        arc_counters: collector.arcCounters,
        arc_counters_time: collector.arcCountersTime,
        iscsi_counters: collector.iscsiCounters,
        iscsi_counters_time: collector.iscsiCountersTime,
        api_method: conn.method,
      });
      status = JOB_STATUS.successful;
    } catch (err) {
      logger.error(`Fetch failed: ${(err as Error).message}`);
      await serviceClient.hasData(DataAvailability.No, (err as Error).message);
    } finally {
      conn?.close();
      await serviceClient.endJob(JOB_STATUS[status]);
      logger.close();
      this.log(`Task '${taskInfo.task}' for ${taskInfo.data.hostalias} is done.`);
    }
  }
}
