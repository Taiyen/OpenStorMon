import { Task } from "../ts-modules/MicroServiceCore/tasks/Task";
import { DataAvailability, FileType, ServiceClient } from "../ts-modules/ServiceClient";
import { ServiceLogger } from "../ts-modules/ServiceLogger";
import { MicroserviceTaskDataDTO } from "@dto/microserviceTaskData.dto";
import { RestApiCollectionStrategy } from "./RestApiCollectionStrategy";
import { HealthStatusItem } from "@xormon/common/healthStatus.dto";
import { ItemPropertyObject } from "@xormon/metrics-server/configuration.service";
import { JobStatus } from "@xormon/common/microserviceJob.dto";
import { JOB_STATUS } from "@xormon/common/constants/microserviceJob.constants";
import { MetricManager } from './MetricManager';
import * as fs from 'fs';
import { UtilityFunctions } from "../ts-modules/UtilityFunctions";

/**
 * Interface representing a Ceph instance with host configuration.
 */
interface Ceph {
  host: string;
  alias: string;
}

/**
 * Interface for Ceph properties, including port and an array of Ceph instances.
 */
interface CephProps {
  port: number;
  debugOptions: {};
  cephs: Ceph[];
}

/**
 * Represents a task to fetch and process data from Ceph servers.
 * This task initializes logging, service client, and collects data.
 */
export class FetchTask extends Task {
  private serviceClient: ServiceClient;

  /**
   * Initializes a new instance of FetchTask.
   * @param data - The task-specific data, including Ceph configuration.
   * @param client - The service client instance for network communication.
   */
  constructor(data: any, client: any) {
    super(data, client);
  }

  /**
   * Executes the fetch task, collects metrics data, processes it, and stores results.
   */
  public async execute(): Promise<void> {

    const cephProps = { ...this.data, ...this.data.data } as CephProps & MicroserviceTaskDataDTO & { debug?: any };

    if (!cephProps.data.hostcfg_id || !cephProps.data.hostalias) {
      throw new Error("Missing required configuration properties: hostcfg_id or hostalias");
    }

    const logger = new ServiceLogger(
      cephProps.data.microservice,
      cephProps.data.hostcfg_id,
      cephProps.data.hostalias,
      true, // colored output
      cephProps.debug // debug level
    );

    this.serviceClient = new ServiceClient(this.client.getClientAddress(), cephProps, logger);
    this.serviceClient.startJob();

    this.log(`Task '${cephProps.task}' for ${cephProps.data.hostalias} successfully started.`);

    const restApiStrategy = new RestApiCollectionStrategy(
      cephProps.cephs.map((ceph) => ceph.host),
      cephProps.port
    );

    let status: keyof typeof JOB_STATUS = JOB_STATUS.error;

    try {
      const currentData = await restApiStrategy.collect();
      const previousData = await this.serviceClient.getData();


      const dataLoaded = currentData !== '';
      if (dataLoaded) {
        this.serviceClient.isConnected(true, 'We are connected');
      } else {
        this.serviceClient.isConnected(false, 'We are not connected');
        this.serviceClient.hasData(DataAvailability.Unknown, 'No data available due to connection issues');
      }

      const timestamp = Math.floor(Date.now() / 1000);
      if (dataLoaded) {
        const manager = new MetricManager(cephProps, logger);
        manager.loadCurrentMetrics(currentData);

        // Parse previous data with timestamp if available.
        // Note: serviceClient.getData() is typed Promise<any> and historically may return
        // a string (Prometheus text), a parsed JSON object (when the backend auto-parses),
        // or a BasicResponseDTO on error. We must end up with previousMetrics as a string
        // (or empty) before passing it to loadPreviousMetrics, otherwise parseMetrics
        // would crash on data.split.
        let previousMetrics = '';
        let previousTimestamp = 0;
        let previousResetKeys: string[] = [];
        let hasPreviousData = false;

        if (previousData) {
          if (typeof previousData === 'string') {
            try {
              const parsedData = JSON.parse(previousData);
              if (typeof parsedData?.metrics === 'string' && typeof parsedData?.timestamp === 'number') {
                hasPreviousData = true;
                previousMetrics = parsedData.metrics;
                previousTimestamp = parsedData.timestamp;
                previousResetKeys = Array.isArray(parsedData?.resetKeys) ? parsedData.resetKeys.filter((key: any) => typeof key === 'string') : [];
                logger.debug(`Previous data timestamp: ${new Date(previousTimestamp * 1000).toISOString()}`, 3);
              } else {
                // Legacy plaintext Prometheus format (no JSON wrapper).
                hasPreviousData = true;
                previousMetrics = previousData;
                logger.debug(`Previous data in legacy format (no timestamp)`, 3);
              }
            } catch (error) {
              // Not JSON - treat as legacy plaintext.
              hasPreviousData = true;
              previousMetrics = previousData;
              logger.debug(`Previous data is not JSON, using as-is: ${error.message}`, 2);
            }
          } else if (typeof previousData === 'object'
            && typeof (previousData as any).metrics === 'string'
            && typeof (previousData as any).timestamp === 'number') {
            // Backend already returned a parsed object with the expected shape.
            hasPreviousData = true;
            previousMetrics = (previousData as any).metrics;
            previousTimestamp = (previousData as any).timestamp;
            previousResetKeys = Array.isArray((previousData as any).resetKeys)
              ? (previousData as any).resetKeys.filter((key: any) => typeof key === 'string')
              : [];
            logger.debug(`Previous data already parsed by backend, timestamp: ${new Date(previousTimestamp * 1000).toISOString()}`, 3);
          } else {
            // Unexpected shape (e.g. BasicResponseDTO error from getData).
            // Treat as no previous data so we just save a fresh baseline this cycle.
            logger.debug(`Previous data has unexpected shape (${typeof previousData}), ignoring`, 2);
          }
        }

        // Load metrics and pass the timestamp difference to evaluate data consistency
        manager.loadPreviousMetrics(previousMetrics, previousTimestamp ? (timestamp - previousTimestamp) : null, previousResetKeys);

        const archOutput = manager.getArch([cephProps.data.hostcfg_id], timestamp, restApiStrategy.getAvailableIp());

        // Save the current raw scrape as the next baseline. Reset keys are known
        // only after MetricManager has compared current metrics with previous
        // metrics (getArch/getPerfs call generateMetricsOutput internally).
        // Storing them in the snapshot lets the next cycle suppress rates that
        // would otherwise be calculated against a reset baseline (for example
        // previous=0 -> current=large after an OSD/MGR exporter glitch).
        if (manager.hasCurrentData()) {
          const dataToSave = JSON.stringify({
            timestamp: timestamp,
            metrics: currentData,
            resetKeys: manager.getResetKeys()
          });
          await this.serviceClient.saveData(dataToSave);
        }

        const archSaveResult = await this.serviceClient.saveArchitecture(archOutput);
        logger.info(`Architecture was saved with status: ${archSaveResult.statusCode}`);
        logger.debug(`[ArchData]: ${JSON.stringify(archOutput)}`, 4);

        // We save data if only Arch was saved successfully
        if (UtilityFunctions.isSuccessStatusCode(archSaveResult.statusCode)) {
          // Set status
          status = JOB_STATUS.successful;

          // If this is first run (no previous data), skip saving performance data
          // to avoid saving extreme values from the first calculation
          if (!hasPreviousData) {
            logger.info(`First run detected (no previous data available) - skipping performance data saving to avoid extreme initial values`);
            this.serviceClient.hasData(true, 'First run - collecting baseline data');
            this.serviceClient.endJob(status);
            this.log(`Task '${cephProps.task}' for ${cephProps.data.hostalias} is done (initial data collection).`);
            return; // Exit early, we'll save performance data on next run
          }

          // Get perfs (only if we have previous data)
          const perfsOutput = manager.getPerfs(timestamp);
          logger.debug(`[PerfsData]: ${JSON.stringify(perfsOutput)}`, 4);
          // Trying to save perfs
          const perfSaveResult = await this.serviceClient.saveJSON2(perfsOutput);
          logger.info(`Performance was saved with status: ${perfSaveResult.statusCode}`);

          // Set we have got data
          this.serviceClient.hasData(UtilityFunctions.isSuccessStatusCode(perfSaveResult.statusCode), '');

          // HS and Conf
          const hsOutput = manager.getHealthStatus();
          const confOutput = manager.getConfiguration(timestamp, restApiStrategy.getAvailableIp());

          logger.debug(`[HSData]: ${JSON.stringify(hsOutput)}`, 4);
          logger.debug(`[ConfData]: ${JSON.stringify(confOutput)}`, 4);

          // Get results
          const hsSaveResult = await this.serviceClient.saveStatus([hsOutput.status]);
          const confHSSaveResult = await this.serviceClient.saveConfJSON(hsOutput.data, FileType.HS);
          const confSaveResult = await this.serviceClient.saveConfJSON(confOutput);

          logger.info(`Health status was saved with status: ${hsSaveResult.statusCode}`);
          logger.info(`Configuration (HS) was saved with status: ${confHSSaveResult.statusCode}`);
          logger.info(`Configuration was saved with status: ${confSaveResult.statusCode}`);


        } else if (archSaveResult.statusCode === 401) {
          status = JOB_STATUS.unauthorized;
        } else {
          status = JOB_STATUS.error;
        }

      }
    } catch (error) {
      console.error('Error collecting or processing metrics:', error);
    } finally {
      this.serviceClient.endJob(status);
      this.log(`Task '${cephProps.task}' for ${cephProps.data.hostalias} is done.`);
    }
  }
}
