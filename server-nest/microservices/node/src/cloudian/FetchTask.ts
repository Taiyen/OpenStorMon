/**
 * FetchTask – orchestrates Cloudian data collection.
 *
 * SKELETON: the four phases (Architecture / Health / Configuration / Performance)
 * are wired end-to-end but run empty until real queries are added in Cloudian.ts.
 */

import { Task } from "../ts-modules/MicroServiceCore/tasks/Task";
import { ServiceClient, DataAvailability, FileType } from "../ts-modules/ServiceClient";
import { ServiceLogger } from "../ts-modules/ServiceLogger";
import { JOB_STATUS } from "@dto/constants/microserviceJob.constants";
import { TaskInfo, CloudianProps } from "./Types";
import { Cloudian } from "./Cloudian";

export class FetchTask extends Task {
  private serviceClient!: ServiceClient;

  constructor(data: any, client: any) {
    super(data, client);
  }

  async execute(): Promise<void> {
    const taskInfo: TaskInfo = {
      jwt: this.data.jwt,
      task: this.data.task,
      data: this.data.data as CloudianProps,
    };

    let status: keyof typeof JOB_STATUS = JOB_STATUS.error;

    const logger = new ServiceLogger(
      taskInfo.data.microservice,
      taskInfo.data.hostcfg_id,
      taskInfo.data.hostalias,
      true,
      taskInfo.data.debug
    );

    this.serviceClient = new ServiceClient(this.client.getClientAddress(), taskInfo, logger);
    this.serviceClient.startJob();
    this.log(`Task '${taskInfo.task}' for ${taskInfo.data.hostalias} successfully started.`);

    const cloudian = new Cloudian(taskInfo.data, logger);

    try {
      // Connection / authorization check
      const connResult = await cloudian.testConnection();
      this.serviceClient.isConnected(connResult.ok, connResult.message);
      if (!connResult.ok) {
        logger.error(connResult.message);
        this.serviceClient.hasData(DataAvailability.No, connResult.message);
        status = JOB_STATUS.error;
        return;
      }

      // Collect all data
      const collectedData = await cloudian.collectData();

      // Phase 1: Architecture
      try {
        const architecture = cloudian.generateArchitecture(collectedData);
        if (architecture && architecture.length > 0) {
          const res = await this.serviceClient.saveArchitecture(architecture);
          logger.info(`Architecture saved with status: ${res.statusCode}`);
        } else {
          logger.info('No architecture data to save');
        }
      } catch (e: any) {
        logger.error(`Architecture phase failed: ${e.message}`);
      }

      // Phase 2: Health status
      try {
        const health = cloudian.generateHealthStatus(collectedData);
        if (health && health.length > 0) {
          const res = await this.serviceClient.saveStatus(health);
          logger.info(`Health status saved with status: ${res.statusCode} (${health.length} items)`);
        } else {
          logger.info('No health status data to save');
        }

        // Detail behind the status: the per-service table, stored as the
        // `health_status_data` item property because health_status itself holds
        // one row per tree item and services are not items. Same channel pureblade
        // and ibmcoss use for their hardware/alert tables.
        const healthData = cloudian.generateHealthStatusData(collectedData);
        const services = healthData[taskInfo.data.hostcfg_id]?.health_status_data?.services ?? [];
        if (services.length > 0) {
          const res = await this.serviceClient.saveConfJSON(healthData, FileType.HS);
          logger.info(`Health status detail saved with status: ${res.statusCode} (${services.length} services)`);
        }
      } catch (e: any) {
        logger.error(`Health phase failed: ${e.message}`);
      }

      // Phase 3: Configuration
      try {
        const configuration = cloudian.generateConfiguration(collectedData);
        if (configuration && Object.keys(configuration).length > 0) {
          const res = await this.serviceClient.saveConfJSON(configuration, FileType.CONF);
          logger.info(`Configuration saved with status: ${res.statusCode}`);
        } else {
          logger.info('No configuration data to save');
        }
      } catch (e: any) {
        logger.error(`Configuration phase failed: ${e.message}`);
      }

      // Phase 4: Performance
      try {
        const performance = cloudian.generatePerformance(collectedData);
        if (performance && Object.keys(performance).length > 0) {
          const res = await this.serviceClient.saveJSON2(performance);
          logger.info(`Performance saved with status: ${res.statusCode}`);
        } else {
          logger.info('No performance data to save');
        }
      } catch (e: any) {
        logger.error(`Performance phase failed: ${e.message}`);
      }

      this.serviceClient.hasData(DataAvailability.Yes);
      status = JOB_STATUS.successful;
    } catch (error: any) {
      logger.error(`Cloudian Fetch Task failed: ${error.message}`);
      this.serviceClient.hasData(DataAvailability.No, error.message);
      status = JOB_STATUS.error;
    } finally {
      try {
        this.serviceClient.endJob(status);
        this.client.shutdown();
        this.log(`Task '${taskInfo.task}' for ${taskInfo.data.hostalias} completed with status: ${status}`);
      } catch (err: any) {
        console.error(`Error during cleanup: ${err.message}`);
      }
    }
  }
}
