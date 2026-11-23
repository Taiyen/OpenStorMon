import { Task } from "../ts-modules/MicroServiceCore/tasks/Task";
import { FileType, ServiceClient } from "../ts-modules/ServiceClient";
import { ServiceLogger } from "../ts-modules/ServiceLogger";
import { MicroserviceTaskDataDTO } from "@dto/microserviceTaskData.dto";
import { XenServer } from "./XenServer";
import { XenserverProps } from "@xormon/common/hostcfgs/xenserver.data";
import { JOB_STATUS } from "@dto/constants/microserviceJob.constants";

/**
 * Persisted pool topology – saved after every successful fetch so that
 * subsequent runs can locate the new pool master after a failover.
 */
interface XenPoolData {
  // IP address of the host that was the pool master during the last successful fetch
  masterHost: string;
  // IP addresses of ALL hosts in the pool (including the master)
  allHosts: string[];
  // The host IP originally configured by the user
  configuredHost: string;
  // ISO-8601 timestamp of the last successful save
  updatedAt: string;
}

export class FetchTask extends Task {
  private serviceClient: ServiceClient;

  constructor(data: any, client: any) {
    super(data, client);
  }

  public async execute(): Promise<void> {
    let status: keyof typeof JOB_STATUS = JOB_STATUS.successful;

    const xenserverProps = {
      ...this.data,
      ...this.data.data
    } as XenserverProps & MicroserviceTaskDataDTO;

    const logger = new ServiceLogger(
      "xenserver",
      xenserverProps.data.hostcfg_id,
      xenserverProps.data.hostalias,
      true
    );

    this.serviceClient = new ServiceClient(this.client.getClientAddress(), this.data, logger);
    this.serviceClient.startJob();
    this.log(`Task '${xenserverProps.task}' for ${xenserverProps.data.hostalias} successfully started.`);

    try {
      // Load previously saved pool topology (null on first run) ────
      const savedPoolData = await this.loadPoolData(logger);

      // Resolve the current pool master ────────────────────────────
      const configuredHost = +xenserverProps.port && +xenserverProps.port !== 443 ? `${xenserverProps.host}:${xenserverProps.port}` : xenserverProps.host;
      const resolvedMaster = await this.resolveCurrentMaster(
        configuredHost,
        savedPoolData,
        xenserverProps,
        logger
      );

      if (!resolvedMaster) {
        throw new Error(
          `Unable to reach any XenServer pool member. ` +
          `Configured host: ${configuredHost}, ` +
          `saved hosts: ${savedPoolData?.allHosts?.join(', ') ?? 'none'}`
        );
      }

      if (resolvedMaster !== configuredHost) {
        logger.info(`Pool master resolved to ${resolvedMaster} (configured: ${configuredHost})`);
      }

      // Create XenServer instance pointed at the real master ───────
      const xenserverWrapper = new XenServer(
        xenserverProps.username,
        xenserverProps.password,
        resolvedMaster,
        xenserverProps.protocol,
        xenserverProps.jwt,
        xenserverProps.data.hostcfg_id,
        logger,
      );

      // Fetch all XAPI + RRD data ─────────────────────────────────
      await xenserverWrapper.fetchAllData();

      // Persist updated pool topology for future failover ──────────
      const allHostAddresses = xenserverWrapper.getAllHostAddresses();
      await this.savePoolData(resolvedMaster, allHostAddresses, configuredHost, logger);

      // PERFORMANCE ────────────────────────────────────────────────
      const perf = await xenserverWrapper.getPerformance();
      const perfSaveResult = await this.serviceClient.saveJSON2(perf);
      logger.info(`Performance for ${xenserverProps.data.hostalias} saved (status ${perfSaveResult.statusCode})`);

      // Extract SR UUIDs that have RRD performance data
      const activeSrUuids = xenserverWrapper.getActiveSrUuids(perf);
      logger.info(`Active SR UUIDs from RRD: ${[...activeSrUuids].join(', ')}`);

      // ARCHITECTURE ───────────────────────────────────────────────
      const arch = await xenserverWrapper.getArchitecture(activeSrUuids);
      const archResponse = await this.serviceClient.saveArchitecture(arch);
      if (archResponse.statusCode >= 400) {
        throw new Error(`Architecture save failed (status ${archResponse.statusCode})`);
      }
      logger.info(`Architecture for ${xenserverProps.data.hostalias} saved (status ${archResponse.statusCode})`);

      // CONFIGURATION ──────────────────────────────────────────────
      const confData = await xenserverWrapper.getConfiguration(activeSrUuids);
      const confResponse = await this.serviceClient.saveConfJSON(confData, FileType.CONF);
      if (confResponse.statusCode >= 400) {
        throw new Error(`Configuration save failed (status ${confResponse.statusCode})`);
      }
      logger.info(`Configuration for ${xenserverProps.data.hostalias} saved (status ${confResponse.statusCode})`);

    } catch (error) {
      status = JOB_STATUS.error;
      logger.error(`[XEN IMPORT FAILED]: ${error.message ?? error}`);
      console.error('[XEN IMPORT FAILED]: ', error);
    } finally {
      this.serviceClient.endJob(status);
      this.log(`Task '${xenserverProps.task}' for ${xenserverProps.data.hostalias} is done. Status: ${status}`);
    }
  }

  // helpers

  /**
   * Loads the previously persisted pool topology.
   * Returns `null` when no data has been saved yet (first run) or on error.
   */
  private async loadPoolData(logger: ServiceLogger): Promise<XenPoolData | null> {
    try {
      const raw = await this.serviceClient.getData();
      if (raw && typeof raw === 'object' && raw.masterHost && Array.isArray(raw.allHosts)) {
        logger.info(
          `Loaded saved pool data - master: ${raw.masterHost}, hosts: [${raw.allHosts.join(', ')}], ` +
          `updated: ${raw.updatedAt ?? 'unknown'}`
        );
        return raw as XenPoolData;
      }
      logger.info('No saved pool topology found (first run or empty data).');
    } catch (err) {
      logger.error(`Could not load saved pool data: ${err.message}`);
    }
    return null;
  }

  /**
   * Persists the current pool topology so that the next run can recover
   * from a master failover without probing every host again.
   */
  private async savePoolData(
    masterHost: string,
    allHosts: string[],
    configuredHost: string,
    logger: ServiceLogger
  ): Promise<void> {
    const poolData: XenPoolData = {
      masterHost,
      allHosts,
      configuredHost,
      updatedAt: new Date().toISOString(),
    };

    const res = await this.serviceClient.saveData(poolData);
    if (res.statusCode >= 400) {
      logger.error(`Failed to save pool topology (status ${res.statusCode})`);
    } else {
      logger.info(`Pool topology saved - master: ${masterHost}, members: [${allHosts.join(', ')}]`);
    }
  }

  /**
   * Builds a prioritized candidate list and resolves the current pool master.
   *
   * Priority order (first reachable master wins):
   *  1. Last known master (from persisted pool data) – most likely still valid
   *  2. Originally configured host
   *  3. All remaining saved pool members
   *
   * The resolution is done via {@link XenServer.resolveMaster} which performs
   * lightweight XAPI login probes. A HOST_IS_SLAVE response automatically
   * redirects to the real master and verifies it in one step.
   */
  private async resolveCurrentMaster(
    configuredHost: string,
    savedPoolData: XenPoolData | null,
    props: XenserverProps & MicroserviceTaskDataDTO,
    logger: ServiceLogger
  ): Promise<string | null> {
    const candidates: string[] = [];
    const seen = new Set<string>();

    const add = (ip: string) => {
      if (ip && !seen.has(ip)) {
        seen.add(ip);
        candidates.push(ip);
      }
    };

    // Last known master – highest probability of still being the master
    if (savedPoolData?.masterHost) add(savedPoolData.masterHost);
    // Configured host – user's original setting
    add(configuredHost);
    // All other saved pool members – fallback if both above are down
    if (savedPoolData?.allHosts) {
      for (const h of savedPoolData.allHosts) add(h);
    }

    logger.info(`Master resolution candidates: [${candidates.join(', ')}]`);

    return XenServer.resolveMaster(
      candidates,
      props.username,
      props.password,
      props.protocol,
      props.jwt,
      props.data.hostcfg_id,
      logger,
      {
        // Faster failover discovery in larger pools.
        probeTimeoutMs: 3500,
        concurrency: 8,
        verifyDiscoveredMaster: true,
      }
    );
  }
}