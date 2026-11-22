import { Task } from "../ts-modules/MicroServiceCore/tasks/Task";
import { FileType, ServiceClient } from "../ts-modules/ServiceClient";
import { ServiceLogger } from "../ts-modules/ServiceLogger";
import { MicroserviceTaskDataDTO } from "@dto/microserviceTaskData.dto";
import { FusionCompute, FUSIONCOMPUTE_API_VERSION, FUSIONCOMPUTE_USER_TYPE } from "./FusionCompute";
import { FusioncomputeProps } from "@xormon/common/hostcfgs/fusioncompute.data";
import { JOB_STATUS } from "@dto/constants/microserviceJob.constants";

/**
 * Persisted VRM address – saved after every successful fetch so that
 * subsequent runs can prefer the last known-good VRM node (e.g. after an
 * active/standby HA failover) before falling back to the configured host.
 */
interface FusionComputeVrmData {
  lastGoodHost: string;
  configuredHost: string;
  updatedAt: string;
}

export class FetchTask extends Task {
  private serviceClient: ServiceClient;

  constructor(data: any, client: any) {
    super(data, client);
  }

  public async execute(): Promise<void> {
    let status: keyof typeof JOB_STATUS = JOB_STATUS.successful;

    const fusioncomputeProps = {
      ...this.data,
      ...this.data.data
    } as FusioncomputeProps & MicroserviceTaskDataDTO;

    const logger = new ServiceLogger(
      "fusioncompute",
      fusioncomputeProps.data.hostcfg_id,
      fusioncomputeProps.data.hostalias,
      true
    );

    this.serviceClient = new ServiceClient(this.client.getClientAddress(), this.data, logger);
    this.serviceClient.startJob();
    this.log(`Task '${fusioncomputeProps.task}' for ${fusioncomputeProps.data.hostalias} successfully started.`);

    try {
      const savedVrmData = await this.loadVrmData(logger);
      const configuredHost = fusioncomputeProps.host;

      const candidates = [savedVrmData?.lastGoodHost, configuredHost].filter(Boolean) as string[];
      const resolvedHost = await FusionCompute.resolveVrm(
        candidates,
        fusioncomputeProps.username,
        fusioncomputeProps.password,
        fusioncomputeProps.protocol,
        fusioncomputeProps.data.hostcfg_id,
        +fusioncomputeProps.port,
        FUSIONCOMPUTE_USER_TYPE,
        logger,
      );

      if (!resolvedHost) {
        throw new Error(
          `Unable to authenticate against any FusionCompute VRM address. ` +
          `Configured host: ${configuredHost}, saved host: ${savedVrmData?.lastGoodHost ?? 'none'}`
        );
      }

      if (resolvedHost !== configuredHost) {
        logger.info(`VRM resolved to ${resolvedHost} (configured: ${configuredHost})`);
      }

      const fusioncompute = new FusionCompute(
        fusioncomputeProps.username,
        fusioncomputeProps.password,
        resolvedHost,
        fusioncomputeProps.protocol,
        fusioncomputeProps.data.hostcfg_id,
        +fusioncomputeProps.port,
        FUSIONCOMPUTE_USER_TYPE,
        FUSIONCOMPUTE_API_VERSION,
        logger,
      );
      await fusioncompute.auth();
      await fusioncompute.fetchAllData();

      await this.saveVrmData(resolvedHost, configuredHost, logger);

      // PERFORMANCE
      const perf = await fusioncompute.getPerformance();
      const perfSaveResult = await this.serviceClient.saveJSON2(perf);
      if (perfSaveResult.statusCode >= 400) {
        throw new Error(`Performance save failed (status ${perfSaveResult.statusCode})`);
      }
      logger.info(`Performance for ${fusioncomputeProps.data.hostalias} saved (status ${perfSaveResult.statusCode})`);

      // ARCHITECTURE
      const arch = fusioncompute.getArchitecture();
      const archResponse = await this.serviceClient.saveArchitecture(arch);
      if (archResponse.statusCode >= 400) {
        throw new Error(`Architecture save failed (status ${archResponse.statusCode})`);
      }
      logger.info(`Architecture for ${fusioncomputeProps.data.hostalias} saved (status ${archResponse.statusCode})`);

      // CONFIGURATION
      const confData = fusioncompute.getConfiguration();
      const confResponse = await this.serviceClient.saveConfJSON(confData, FileType.CONF);
      if (confResponse.statusCode >= 400) {
        throw new Error(`Configuration save failed (status ${confResponse.statusCode})`);
      }
      logger.info(`Configuration for ${fusioncomputeProps.data.hostalias} saved (status ${confResponse.statusCode})`);

      // HEALTH STATUS
      const hsResponse = await this.serviceClient.saveStatus(fusioncompute.getHealthStatus() as any);
      if (hsResponse.statusCode >= 400) {
        throw new Error(`Health status save failed (status ${hsResponse.statusCode})`);
      }
      logger.info(`Health status for ${fusioncomputeProps.data.hostalias} saved (status ${hsResponse.statusCode})`);

      // ALARMS
      const events = fusioncompute.getEvents();
      const eventsResponse = await this.serviceClient.saveEvents(events);
      if (eventsResponse.statusCode >= 400) {
        throw new Error(`Alarms save failed (status ${eventsResponse.statusCode})`);
      }
      logger.info(`${events.length} alarm(s) for ${fusioncomputeProps.data.hostalias} saved (status ${eventsResponse.statusCode})`);

    } catch (error) {
      status = JOB_STATUS.error;
      logger.error(`[FUSIONCOMPUTE IMPORT FAILED]: ${error.message ?? error}`);
      console.error('[FUSIONCOMPUTE IMPORT FAILED]: ', error);
    } finally {
      this.serviceClient.endJob(status);
      this.log(`Task '${fusioncomputeProps.task}' for ${fusioncomputeProps.data.hostalias} is done. Status: ${status}`);
    }
  }

  private async loadVrmData(logger: ServiceLogger): Promise<FusionComputeVrmData | null> {
    try {
      const raw = await this.serviceClient.getData();
      if (raw && typeof raw === 'object' && raw.lastGoodHost) {
        logger.info(`Loaded saved VRM data - last good host: ${raw.lastGoodHost}, updated: ${raw.updatedAt ?? 'unknown'}`);
        return raw as FusionComputeVrmData;
      }
      logger.info('No saved VRM data found (first run or empty data).');
    } catch (err) {
      logger.error(`Could not load saved VRM data: ${err.message}`);
    }
    return null;
  }

  private async saveVrmData(lastGoodHost: string, configuredHost: string, logger: ServiceLogger): Promise<void> {
    const vrmData: FusionComputeVrmData = {
      lastGoodHost,
      configuredHost,
      updatedAt: new Date().toISOString(),
    };

    const res = await this.serviceClient.saveData(vrmData);
    if (res.statusCode >= 400) {
      logger.error(`Failed to save VRM data (status ${res.statusCode})`);
    } else {
      logger.info(`VRM data saved - last good host: ${lastGoodHost}`);
    }
  }
}
