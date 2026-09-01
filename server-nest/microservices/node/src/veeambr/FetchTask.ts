/**
 * FetchTask - Orchestrates VeeamBR data collection
 */

import { ServiceLogger } from "../ts-modules/ServiceLogger";
import { ServiceClient, DataAvailability } from "../ts-modules/ServiceClient";
import { TaskInfo, VeeamBRProps } from './Types';
import { Task } from "../ts-modules/MicroServiceCore/tasks/Task";
import { VeeamBRCollector } from './VeeamBRCollector';
import { ConnectionTester } from "./helpers/ConnectionTester";
import { JOB_STATUS } from "@dto/constants/microserviceJob.constants";
import { UtilityFunctions } from "../ts-modules/UtilityFunctions";

export class FetchTask extends Task {
  private serviceClient!: ServiceClient;

  constructor(data: any, client: any) {
    super(data, client);
  }

  async execute(): Promise<void> {
    const taskInfo: TaskInfo = {
      jwt: this.data.jwt,
      task: this.data.task,
      data: this.data.data as VeeamBRProps,
    };

    let status: keyof typeof JOB_STATUS = JOB_STATUS.error;
    let collector: VeeamBRCollector | null = null;

    // Temporary diagnostic: force debug level 3 (revert to taskInfo.data.debug when done)
    const logger = new ServiceLogger(
      taskInfo.data.microservice,
      taskInfo.data.hostcfg_id,
      taskInfo.data.hostalias,
      true,
      '3', // taskInfo.data.debug

    );

    this.serviceClient = new ServiceClient(this.client.getClientAddress(), taskInfo, logger);
    this.serviceClient.startJob();
    this.log(`Task '${taskInfo.task}' for ${taskInfo.data.hostalias} successfully started.`);

    try {
      let connectionStatus: string = 'error';
      let connectionMessage = '';

      // Step 1: Connection Testing
      logger.debug('Phase 0: Connection Testing...', 1);
      const connectionTestResult = await ConnectionTester.performConnectionTests(
        this.serviceClient,
        taskInfo,
        logger
      );

      connectionStatus = connectionTestResult.connectionStatus;
      connectionMessage = connectionTestResult.connectionMessage;

      this.serviceClient.isConnected(connectionStatus === 'ok', connectionMessage);

      if (connectionStatus !== 'ok') {
        logger.error('Connection tests failed, skipping data collection');
        this.serviceClient.hasData(DataAvailability.No, connectionMessage);
        status = JOB_STATUS.error;
        return;
      }

      logger.debug('Connection tests passed, ready for data collection', 1);

      // Initialize collector
      collector = new VeeamBRCollector(taskInfo, this.serviceClient, logger);

      // Step 2: Authenticate
      try {
        logger.debug('Authenticating with Veeam B&R API...', 1);
        await collector.authenticate();
        logger.debug('Authentication successful', 1);
      } catch (authError: any) {
        logger.error(`Authentication failed: ${authError.message}`);
        this.serviceClient.hasData(DataAvailability.No, `Authentication failed: ${authError.message}`);
        status = JOB_STATUS.error;
        return;
      }

      // Step 3: Collect all data
      let collectedData: any = null;
      try {
        logger.debug('Collecting data from Veeam B&R API...', 1);
        collectedData = await collector.collectData();
        logger.debug('Data collection completed', 1);
      } catch (dataError: any) {
        logger.error(`Data collection failed: ${dataError.message}`);
        this.serviceClient.hasData(DataAvailability.No, `Data collection failed: ${dataError.message}`);
        status = JOB_STATUS.error;
        return;
      }

      // Phase 1: Architecture
      let archSaveResult: any = null;
      try {
        logger.debug('Phase 1: Generating architecture...', 1);
        if (collectedData) {
          const architectureResult = collector.generateArchitecture(collectedData);

          if (architectureResult && architectureResult.length > 0) {
            archSaveResult = await collector.saveArchitecture(architectureResult);
            logger.debug(`Architecture saved with status: ${archSaveResult.statusCode}`, 1);
          } else {
            logger.debug('No architecture data to save', 1);
          }
        }
      } catch (architectureError: any) {
        logger.error(`Architecture generation failed: ${architectureError.message}`);
      }

      // Phase 2: Health Status
      try {
        logger.debug('Phase 2: Generating health status...', 1);
        if (collectedData) {
          const healthResult = collector.generateHealthStatus(collectedData);

          if (healthResult) {
            await collector.saveHealthStatus(healthResult);
            logger.debug('Health status saved successfully', 1);
          } else {
            logger.debug('No health status data to save', 1);
          }
        }
      } catch (healthError: any) {
        logger.error(`Health status generation failed: ${healthError.message}`);
      }

      // Phase 3: Configuration
      try {
        logger.debug('Phase 3: Generating configuration...', 1);
        if (collectedData) {
          const configurationResult = collector.generateConfiguration(collectedData);

          if (configurationResult && Object.keys(configurationResult).length > 0) {
            const confSaveResult = await collector.saveConfiguration(configurationResult);
            if (UtilityFunctions.isSuccessStatusCode(confSaveResult.statusCode)) {
              logger.debug(`Configuration saved successfully: ${Object.keys(configurationResult).length} items`, 1);
            } else {
              logger.error(`Configuration save failed with status ${confSaveResult.statusCode}: ${confSaveResult.error || confSaveResult.message || 'Unknown error'}`);
            }
          } else {
            logger.debug('No configuration data to save', 1);
          }
        }
      } catch (configurationError: any) {
        logger.error(`Configuration generation failed: ${configurationError.message}`);
      }

      // Phase 4: Performance
      try {
        logger.debug('Phase 4: Generating performance metrics...', 1);
        if (collectedData) {
          const performanceResult = collector.generatePerformance(collectedData);

          if (performanceResult && Object.keys(performanceResult).length > 0) {
            const perfSaveResult = await collector.savePerformance(performanceResult);
            if (UtilityFunctions.isSuccessStatusCode(perfSaveResult.statusCode)) {
              logger.debug(`Performance saved successfully: ${Object.keys(performanceResult).length} items`, 1);
            } else {
              logger.error(`Performance save failed with status ${perfSaveResult.statusCode}: ${perfSaveResult.error || perfSaveResult.message || 'Unknown error'}`);
            }
          } else {
            logger.debug('No performance data to save', 1);
          }
        }
      } catch (performanceError: any) {
        logger.error(`Performance generation failed: ${performanceError.message}`);
      }

      logger.debug('VeeamBR Fetch Task completed successfully', 1);
      this.serviceClient.hasData(DataAvailability.Yes);

      // Set final status based on architecture save result
      if (archSaveResult) {
        if (UtilityFunctions.isSuccessStatusCode(archSaveResult.statusCode)) {
          status = JOB_STATUS.successful;
        } else if (archSaveResult.statusCode === 401) {
          status = JOB_STATUS.unauthorized;
        } else {
          status = JOB_STATUS.error;
        }
      } else {
        status = JOB_STATUS.successful;
      }

    } catch (error: any) {
      logger.error(`VeeamBR Fetch Task failed: ${error.message}`);
      this.serviceClient.hasData(DataAvailability.No, error.message);
      status = JOB_STATUS.error;
    } finally {
      try {
        // Logout from API
        if (collector) {
          await collector.logout();
        }

        this.serviceClient.endJob(status);
        this.client.shutdown();
        this.log(`Task '${taskInfo.task}' for ${taskInfo.data.hostalias} completed with status: ${status}`);
      } catch (err: any) {
        console.error(`Error during cleanup: ${err.message}`);
      }
    }
  }
}
