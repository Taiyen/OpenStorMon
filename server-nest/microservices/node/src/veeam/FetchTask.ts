import { ServiceLogger } from "../ts-modules/ServiceLogger";
import { Task } from "../ts-modules/MicroServiceCore/tasks/Task";
import { DataAvailability, FileType, ServiceClient } from "../ts-modules/ServiceClient";
import { ApiVersion, TaskInfo, VeeamProps } from './Types';
import { getSchemaMappingForVersion } from "./factories/schemaFactory";
import { MetricsAggregatorFactory } from "./factories/MetricsAggregatorFactory";
import { ApiServiceHandler } from "./ApiServiceHandler";
import { UtilityFunctions } from "../ts-modules/UtilityFunctions";
import { JOB_STATUS } from "@dto/constants/microserviceJob.constants";
import { HealthStatusItem } from "@dto/healthStatus.dto";
import { ConnectionTester } from "./helpers/ConnectionTester";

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
    const taskInfo: TaskInfo = {
      jwt: this.data.jwt,
      task: this.data.task,
      data: this.data.data as VeeamProps,
    };

    let status: keyof typeof JOB_STATUS = JOB_STATUS.error;

    // temporaly: TODO
    taskInfo.data.apiVersion = "v2.2";

    const logger = new ServiceLogger(
      taskInfo.data.microservice,
      taskInfo.data.hostcfg_id,
      taskInfo.data.hostalias,
      true, // colored output
      taskInfo.data.debug // debug level
    );

    this.serviceClient = new ServiceClient(this.client.getClientAddress(), taskInfo, logger);
    this.serviceClient.startJob();
    this.log(`Task '${taskInfo.task}' for ${taskInfo.data.hostalias} successfully started.`);

    try {

      const apiVersion = taskInfo.data.apiVersion;
      const schemaMapping = getSchemaMappingForVersion(apiVersion);
      const apiService = new ApiServiceHandler(taskInfo,
        `https://${taskInfo.data.host}:${taskInfo.data.apiPort}`,
        logger,
        schemaMapping);

      // Create MetricsAggregator with apiService and logger
      const metricsAggregator = MetricsAggregatorFactory.createAggregator(
        taskInfo.data.hostcfg_id,
        apiVersion,
        taskInfo.data.hostalias,
        schemaMapping,
        apiService,
        logger
      );

      // const previousSnapshot = await this.serviceClient.getData();
      // metricsAggregator.setPreviousJobHistory(
      //   previousSnapshot?.jobHistory?.timestamps ?? {},
      //   previousSnapshot?.jobHistory?.statuses ?? {}
      // );
      // logger.info(`Current snapshot: ${JSON.stringify(previousSnapshot, null, 2)}`);

      //metricsAggregator.setPreviousSnapshots(previousData);

      // Variables to track connection and data status for sub-items
      let connectionStatus: string = 'error';
      let connectionMessage = '';
      let dataStatus: string = 'unknown';
      let dataMessage = '';

      // Perform connection tests before fetching data
      const connectionTestResult = await ConnectionTester.performConnectionTests(
        this.serviceClient,
        taskInfo,
        logger
      );

      connectionStatus = connectionTestResult.connectionStatus;
      connectionMessage = connectionTestResult.connectionMessage;

      // Set connection status based on test results
      this.serviceClient.isConnected(connectionStatus === 'ok', connectionMessage);

      let conf, architecture, perf, hsOutput;

      try {
        // If connection test failed, skip everything and set error status
        if (connectionStatus !== 'ok') {
          // Set data status when connection test failed
          dataStatus = 'unknown';
          dataMessage = connectionTestResult.tcpSuccess
            ? 'No data available due to authorization failure'
            : 'No data available due to TCP connection failure';
          this.serviceClient.hasData(DataAvailability.Unknown, dataMessage);

          logger.debug('Connection test failed, skipping API data fetch and processing', 1);

          // Load existing sub-items from previous run (stored in getData)
          const previousData = await this.serviceClient.getData();
          const existingSubItems = previousData?.subItems || [];

          logger.debug(`Found ${existingSubItems.length} existing sub-items from previous run`, 1);

          // Set CONNECTION and DATA error status for all existing sub-items
          const statusesForSubItems: any[] = [];
          for (const subItem of existingSubItems) {
            // Add CONNECTION status
            statusesForSubItems.push({
              label: subItem.label,
              item_id: subItem.item_id,
              type: 'connection',
              status: connectionStatus,
              data: connectionMessage
            });

            // Add DATA status
            statusesForSubItems.push({
              label: subItem.label,
              item_id: subItem.item_id,
              type: 'data',
              status: dataStatus,
              data: dataMessage
            });
          }

          if (statusesForSubItems.length > 0) {
            const hsSaveResult = await this.serviceClient.saveStatus(statusesForSubItems);
            logger.debug(`Saved error status for ${existingSubItems.length} sub-items with status: ${hsSaveResult.statusCode}`, 1);
          } else {
            logger.debug('No existing sub-items found, skipping status save', 1);
          }

          status = JOB_STATUS.error;
          // Skip to endJob - status is already set to error
        } else {
          // Connection OK - proceed with data fetching
          const fetchPromises = Object.keys(schemaMapping).map(async operationId => {
            logger.debug(`Fetching data for ${operationId}...`, 1);
            try {
              const data = await apiService.fetchData(operationId);
              logger.debug(`${operationId} fetched successfully.`, 1);
              return { operationId, data, success: true };
            } catch (error) {
              logger.error(`Error fetching ${operationId}: ${error.message}`);
              return { operationId, data: [], success: false, error: error.message };
            }
          });

          // Collect all API results
          const results = await Promise.all(fetchPromises);

          // Update data status based on API fetch results
          const failedOperations = results.filter(result => !result.success);
          const successfulOperations = results.filter(result => result.success);
          const hasAnyData = successfulOperations.some(result => result.data && result.data.length > 0);

          if (hasAnyData) {
            dataStatus = 'ok';
            dataMessage = 'Successfully collected Veeam data';
            this.serviceClient.hasData(true, dataMessage);
          } else {
            dataStatus = 'error';
            dataMessage = successfulOperations.length > 0
              ? 'Connected to Veeam API but no data received'
              : 'Failed to fetch data from Veeam API endpoints';
            this.serviceClient.hasData(false, dataMessage);

            if (failedOperations.length > 0) {
              const errorSamples = failedOperations.slice(0, 3).map(op => `${op.operationId}: ${op.error}`).join(', ');
              logger.error(`Data fetch failed. Sample errors: ${errorSamples}`);
            } else {
              logger.error('Connected to API but no data was returned from any endpoint');
            }
          }

          // Process data through all processors
          conf = metricsAggregator.generateConf(results);
          architecture = metricsAggregator.generateArchitecture(results);
          perf = metricsAggregator.generatePerf(results);
          hsOutput = metricsAggregator.getHealthStatus(results);

          const archSaveResult = await this.serviceClient.saveArchitecture(architecture);
          logger.debug(`Architecture was saved with status: ${archSaveResult.statusCode}`, 1);
          const perfSaveResult = await this.serviceClient.saveJSON2(perf);
          logger.debug(`Performance was saved with status: ${perfSaveResult.statusCode}`, 1);

          // Save sub-items list for future use (in case of connection failure)
          const subItems = architecture
            .filter(item => item.subsystem === 'device')
            .map(item => ({ item_id: item.item_id, label: item.label, subsystem: item.subsystem }));
          await this.serviceClient.saveData({ subItems });
          logger.debug(`Saved ${subItems.length} sub-items for future reference`, 1);

          // Extend health status with CONNECTION and DATA for all sub-items (except main hostcfg_id)
          const extendedStatuses: any[] = [...hsOutput.statuses];

          // Add CONNECTION and DATA status for each sub-item
          hsOutput.statuses.forEach((item: HealthStatusItem) => {
            // Skip the main hostcfg item (the one without underscore suffix or with empty label)
            if (item.item_id !== taskInfo.data.hostcfg_id) {
              // Add CONNECTION status
              extendedStatuses.push({
                label: item.label,
                item_id: item.item_id,
                type: 'connection',
                status: connectionStatus,
                data: connectionMessage
              });

              // Add DATA status
              extendedStatuses.push({
                label: item.label,
                item_id: item.item_id,
                type: 'data',
                status: dataStatus,
                data: dataMessage
              });
            }
          });

          const hsSaveResult = await this.serviceClient.saveStatus(extendedStatuses);
          logger.debug(`HeathStatus Overall was saved with status: ${hsSaveResult.statusCode}`, 1);

          const confHSSaveResult = await this.serviceClient.saveConfJSON(hsOutput.data, FileType.HS);
          logger.debug(`HeathStatus was saved with status: ${confHSSaveResult.statusCode}`, 1);

          const confSaveResult = await this.serviceClient.saveConfJSON(conf);
          logger.debug(`Configuration was saved with status: ${confSaveResult.statusCode}`, 1);

          // const currentSnapshot = metricsAggregator.getAllCurrentSnapshots();
          // const changes = metricsAggregator.compareSnapshots(previousData, currentSnapshot);

          // if (Object.keys(changes).length > 0) {
          //   logger.info(`Changes detected: ${JSON.stringify(changes, null, 2)}`);
          //   await this.serviceClient.saveData(changes);
          // } else {
          //   logger.info(`No changes detected. Skipping save.`);
          // }
          // await this.serviceClient.saveData(currentSnapshot);

          //await this.serviceClient.saveData({ jobHistory: metricsAggregator.getPreviousJobHistory() });
          // logger.info(`Save Curr Data: ${JSON.stringify({ jobHistory: metricsAggregator.getPreviousJobHistory() }, null, 2)}`);

          if (UtilityFunctions.isSuccessStatusCode(archSaveResult.statusCode)) {
            // Set status
            status = JOB_STATUS.successful;
          } else if (archSaveResult.statusCode === 401) {
            status = JOB_STATUS.unauthorized;
          } else {
            status = JOB_STATUS.error;
          }

          logger.debug("All operations completed successfully.", 1);
        }

      } catch (error) {
        // Signal connection or data issues
        this.serviceClient.isConnected(false, `Failed to connect to Veeam API: ${error.message}`);
        this.serviceClient.hasData(DataAvailability.Unknown, 'No data available due to connection issues');
        logger.error(`Error processing API data: ${error.message}`);
        status = JOB_STATUS.error;
      }
    } catch (error) {
      logger.error(`Error: ${error.message} `);
      status = JOB_STATUS.error;
    } finally {
      this.serviceClient.endJob(status);
      this.log(`Task '${taskInfo.task}' for ${taskInfo.data.hostalias} is done.`);
      this.client.shutdown();
    }

  }
}
