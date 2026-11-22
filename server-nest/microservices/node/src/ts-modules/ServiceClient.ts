import { ConfigurationService } from "./MicroServiceCore/services/ConfigurationService";
import { DataProcessingService } from "./MicroServiceCore/services/DataProcessingService";
import { JobService } from "./MicroServiceCore/services/JobService";
import { FileService } from './MicroServiceCore/services/FileService';
import { BatchMiddleware } from './MicroServiceCore/middlewares/BatchMiddleware';
import { DestinationService } from './MicroServiceCore/services/DestinationService';

import { JobStatus, MicroserviceJobDTO, MicroserviceJobsResponseDTO } from '@xormon/common/microserviceJob.dto';

import { ServiceLogger } from "./ServiceLogger";
import { Architecture as ArchitectureDTO } from '@dto/architecture.dto';
import { ConfigurationSaveResponseDTO } from '@dto/configurationSaveResponse.dto';
import { HealthStatusService } from "./MicroServiceCore/services/HealthService";
import { BasicResponseDTO } from "@dto/basicResponse.dto";
import { MetricsBodyDTO } from "@xormon/dto/metricsBody.dto";
import { MicroserviceTaskDataDTO } from "@dto/microserviceTaskData.dto";
import { HealthStatusItem, HealthStatusItemDTO } from '@xormon/common/healthStatus.dto';
import { ItemPropertyObject } from "@xormon/metrics-server/configuration.service";
import { JOB_STATUS } from "@xormon/common/constants/microserviceJob.constants";
import { NetworkTestingService } from "./MicroServiceCore/services/NetworkTestingService";
import { UtilityFunctions } from "./UtilityFunctions";

/**
 * Enum representing possible data availability states.
 */
export enum DataAvailability {
  Unknown = -1,
  No = 0,
  Yes = 1
}

export enum FileType {
  HS = 'hs',
  CONF = 'conf',
  ARCH = 'arch',
  PERF = 'perf',
  EVENT = 'event',
  LOG = 'log'
}

/**
 * ServiceClient is responsible for interacting with the ConfigurationService, NetworkTestingService, HealthStatusService, and other services.
 * It provides methods to save architecture, test network connections, and manage health status.
 */
export class ServiceClient {
  private configurationService: ConfigurationService;
  private healthStatusService: HealthStatusService;
  private batchMiddleware: BatchMiddleware;
  private dataProcessing: DataProcessingService;
  private fileService: FileService;
  private jobService: JobService;
  private networkTestingService: NetworkTestingService;
  private msDataProcessing: DataProcessingService;
  private destinationService: DestinationService;
  private jobUniquePid: number;
  /** item_id -> hw_type and subsystem, filled by `saveArchitecture` */
  private itemMapping = new Map<string, { hwType: string; subsystem: string }>();

  /**
   * Creates an instance of ServiceClient.
   * @param clientAddress - The address of the client (IPv4 or IPv6).
   * @param props - Definition of microservice task data.
   */
  constructor(
    private clientAddress: string,
    private props: MicroserviceTaskDataDTO,
    private logger: ServiceLogger
  ) {
    // Accept destinations/mode from either top-level task payload or nested task data.
    const nestedTaskData = this.props.data as any;
    if (!this.props.destinations && nestedTaskData?.destinations) {
      this.props.destinations = nestedTaskData.destinations;
    }
    if (!this.props.mode && nestedTaskData?.mode) {
      this.props.mode = nestedTaskData.mode;
    }

    // Generate a unique job PID that will be consistent during the entire lifecycle of this instance
    // This ensures startJob and endJob operations work with the same PID value
    this.jobUniquePid = process.pid + Math.floor(Date.now() / 1000) % 100000;

    if (!this.logger) {
      this.logger = new ServiceLogger(
        props.data.microservice,
        props.data.hostcfg_id,
        props.data.hostalias,
        true, // colored output
        ''
      );
    }

    // Assign ports from environment variables or default values
    const metricsPort = process.env['METRICS_SERVER_PORT'] ? +process.env['METRICS_SERVER_PORT'] : 3030;
    const backendPort = process.env['APP_PORT'] ? +process.env['APP_PORT'] : 8443;

    const normalizedAddress = clientAddress.startsWith('::ffff:') ? clientAddress.replace('::ffff:', '') : clientAddress;
    const baseUrl = `https://${normalizedAddress}`;

    // Initialize services
    this.batchMiddleware = new BatchMiddleware(100);
    this.configurationService = new ConfigurationService(`${baseUrl}:${metricsPort}`, props, this.logger);
    this.healthStatusService = new HealthStatusService(`${baseUrl}:${metricsPort}`, props, this.logger);
    this.dataProcessing = new DataProcessingService(`${baseUrl}:${metricsPort}`, props, this.logger);
    this.msDataProcessing = new DataProcessingService(`${baseUrl}:${backendPort}`, props, this.logger);
    this.jobService = new JobService(`${baseUrl}:${backendPort}`, props, this.logger);
    this.fileService = new FileService(this.logger);
    this.networkTestingService = new NetworkTestingService(`${baseUrl}:${backendPort}`, props, this.logger);
    this.destinationService = new DestinationService(this.logger);
  }

  /**
   * Processes and saves data in batches with error handling.
   * @param data - Data to be batched and saved.
   * @param saveFunction - Function to call for saving each batch.
   * @param logPrefix - Prefix for logging each batch processing step.
   * @param type - Type of file (ARCH, CONF, PERF, HS, EVENT, LOG)
   * @returns Response indicating success or failure.
   */
  private async processAndSaveBatches(
    data: any[] | Record<string, any>,
    saveFunction: (batchData: any) => Promise<BasicResponseDTO>,
    logPrefix: string,
    type: FileType
  ): Promise<BasicResponseDTO> {
    let statusCode = 200;
    let errorMessage: string | undefined = undefined;

    await this.batchMiddleware.process(data, async (batchedData, batchIndex) => {
      try {
        const saveFunctionResult = await saveFunction(batchedData);

        if (!UtilityFunctions.isSuccessStatusCode(saveFunctionResult.statusCode)) {
          // Extract error message from various possible sources
          const errorMsg = saveFunctionResult.error ||
            saveFunctionResult.message ||
            (saveFunctionResult.data && saveFunctionResult.data.error) ||
            (saveFunctionResult.data && saveFunctionResult.data.message) ||
            'Unknown error';

          this.logger.error(
            `[${logPrefix}] Error in batch ${batchIndex + 1}: ${errorMsg}`
          );

          // Save error data when API call fails
          await this.saveErrorFileOnFailure(
            data,
            type,
            saveFunctionResult.statusCode
          );

          statusCode = saveFunctionResult.statusCode;
          errorMessage = errorMsg;
        } else {
          //this.logger.info(`[${logPrefix}] Batch ${batchIndex + 1} processed successfully.`);
        }
      } catch (error) {
        this.logger.error(`[${logPrefix}] Error in batch ${batchIndex + 1}: ${error.message}`);

        // Save error data when exception occurs
        await this.saveErrorFileOnFailure(
          data,
          type,
          500
        );

        statusCode = 500;
        errorMessage = 'Some batches failed to process successfully.';
      }
    });

    return { statusCode, error: errorMessage };
  }

  /**
   * Helper method to save error data when API calls fail
   * @param data - Data that failed to save
   * @param type - Type of file (ARCH, CONF, PERF, HS, EVENT, LOG)
   * @param statusCode - HTTP status code of the error
   */
  private async saveErrorFileOnFailure(
    data: any[] | Record<string, any> | HealthStatusItem[],
    type: FileType,
    statusCode: number
  ): Promise<void> {
    try {
      await this.fileService.keepErrorFile(
        type,
        'json',
        data,
        this.props.data.microservice ?? '',
        this.props.data.hostcfg_id ?? '',
        statusCode
      );
    } catch (error) {
      this.logger.error(`Error saving failure data: ${error.message}`);
    }
  }

  /**
   * Saves data and keeps a backup of the latest file.
   * @param type - Type of data (e.g., ARCH, CONF, PERF).
   * @param data - Data to be saved.
   */
  private async saveFileWithBackup(type: FileType, data: any[] | Record<string, any>): Promise<void> {
    await this.fileService.keepLastFile(
      type,
      'json',
      data,
      this.props.data.microservice ?? '',
      this.props.data.hostcfg_id ?? ''
    );
  }

  /**
   * Saves health status data with backup and error handling.
   * @param data - Health status data to be saved.
   * @param type - Type of data for backup.
   * @param saveFunction - Function to call for saving the data.
   * @param logPrefix - Prefix for logging each processing step.
   * @returns Response indicating success or failure.
   */
  private async saveDataWithBackup(
    data: Record<string, any> | HealthStatusItem[],
    type: FileType,
    saveFunction: (data: HealthStatusItem[] | Record<string, any>) => Promise<BasicResponseDTO>,
    logPrefix: string
  ): Promise<BasicResponseDTO> {
    const format = 'json';
    let statusCode = 200;
    let errorMessage: string | null = null;

    try {
      await this.fileService.keepLastFile(
        type,
        format,
        data,
        this.props.data.microservice ?? '',
        this.props.data.hostcfg_id ?? ''
      );
    } catch (error) {
      this.logger.error(`[${logPrefix}] Error in keepLastFile: ${error.message}`);
      statusCode = 500;
      errorMessage = 'Failed to save the last file backup.';
    }

    try {
      const ret = await saveFunction(data);
      statusCode = ret.statusCode;
      // NestJS POST handlers without @HttpCode return 201 Created on success.
      if (!UtilityFunctions.isSuccessStatusCode(statusCode)) {
        throw ret;
      }
    } catch (error) {
      this.logger.error(`[${logPrefix}] Error in save function: ${error.error ?? error.message}`);

      // Save error data when exception occurs
      await this.saveErrorFileOnFailure(
        data,
        type,
        500
      );

      statusCode = 500;
      errorMessage = `Failed to save data for ${logPrefix}.`;
    }

    return { statusCode, error: errorMessage };
  }

  /**
   * Saves the architecture configuration to the server.
   * @param data - The architecture data to be saved.
   * @returns The response from the server indicating success or failure.
   */
  public async saveArchitecture(data: any[] | Record<string, any>): Promise<BasicResponseDTO> {
    this.updateItemMapping(data);
    await this.saveFileWithBackup(FileType.ARCH, data);
    return await this.processAndSaveBatches(data, this.configurationService.saveArchitecture.bind(this.configurationService), 'saveArchitecture', FileType.ARCH);
  }

  /**
   * Remembers hw_type and subsystem of every architecture item, so `saveConfJSON` can send them
   * (same as `mapping` in Perl `Xormon.pm`).
   */
  private updateItemMapping(data: any[] | Record<string, any>): void {
    const visit = (entry: any) => {
      if (Array.isArray(entry)) {
        entry.forEach(visit);
      } else if (entry && typeof entry === 'object' && entry.item_id && entry.subsystem) {
        this.itemMapping.set(entry.item_id, {
          hwType: entry.hw_type || this.props.data.microservice,
          subsystem: entry.subsystem,
        });
      }
    };
    visit(Array.isArray(data) ? data : Object.values(data ?? {}));
  }

  /**
   * Saves data in JSON format and keeps track of the latest file.
   * Items known from `saveArchitecture` are sent grouped by hw_type and subsystem (needed for configuration change detection),
   * the rest without them.
   * @param type - The type of data (e.g., 'conf', 'perf').
   * @param data - The configuration data to be saved.
   * @returns Indicates success or failure of saving the file.
   */
  public async saveConfJSON(data: Record<string, any>, type: FileType = FileType.CONF): Promise<BasicResponseDTO> {
    await this.saveFileWithBackup(type, data);

    const groups = new Map<string, { hwType?: string; subsystem?: string; data: Record<string, any> }>();
    for (const itemId of Object.keys(data ?? {})) {
      const mapping = this.itemMapping.get(itemId);
      const key = mapping ? `${mapping.hwType}\u0000${mapping.subsystem}` : '';
      let group = groups.get(key);
      if (!group) {
        group = { hwType: mapping?.hwType, subsystem: mapping?.subsystem, data: {} };
        groups.set(key, group);
      }
      group.data[itemId] = data[itemId];
    }

    let result: BasicResponseDTO = { statusCode: 200 };
    for (const group of groups.values()) {
      const response = await this.processAndSaveBatches(
        group.data,
        (batch) => this.configurationService.saveConfJSON(batch, group.hwType, group.subsystem),
        'saveConfJSON',
        type
      );
      if (!UtilityFunctions.isSuccessStatusCode(response.statusCode)) {
        result = response;
      }
    }
    return result;
  }

  /**
   * Saves performance data.
   * @param data - Performance data to be saved.
   * @returns The response from the server indicating success or failure.
   */
  public async saveJSON2(data: Record<string, any>): Promise<BasicResponseDTO> {
    await this.saveFileWithBackup(FileType.PERF, data);
    return await this.processAndSaveBatches(data, this.dataProcessing.storeData.bind(this.dataProcessing), 'saveJSON2', FileType.PERF);
  }

  /**
   * Saves health status data with backup and error handling.
   * @param data - Health status data to be saved.
   * @returns The response from the server indicating success or failure.
   */
  public async saveStatus(data: HealthStatusItem[]): Promise<BasicResponseDTO> {
    return await this.saveDataWithBackup(
      data,
      FileType.HS,
      this.healthStatusService.saveStatus.bind(this.healthStatusService),
      'saveStatus'
    );
  }

  /**
   * Saves events to the metrics-server (`POST /api/event/`).
   * @param data - Event records to persist.
   * @returns The response from the server indicating success or failure.
   */
  public async saveEvents(data: any[] | Record<string, any>): Promise<BasicResponseDTO> {
    await this.saveFileWithBackup(FileType.EVENT, data);
    return await this.processAndSaveBatches(data, this.configurationService.saveEvents.bind(this.configurationService), 'saveEvents', FileType.EVENT);
  }

  /**
   * Saves logs to the metrics-server (`POST /api/log/`). Same contract as Perl `$xormon->saveLog()`.
   * Each record: `{ item_id, time, message, severity, metadata? }`. `time` is unix epoch seconds.
   * Call after `saveArchitecture`. Empty input is a no-op.
   * @param logs - Log records to persist.
   * @returns The response from the server indicating success or failure.
   */
  public async saveLog(logs: any[]): Promise<BasicResponseDTO> {
    if (!logs?.length) {
      return new BasicResponseDTO(200);
    }
    await this.saveFileWithBackup(FileType.LOG, logs);
    return await this.processAndSaveBatches(logs, this.configurationService.saveLog.bind(this.configurationService), 'saveLog', FileType.LOG);
  }

  /**
   * Ends the current job and updates its status.
   * @param status - The final status of the job.
   * @returns Response from the job service.
   */
  public async endJob(status: JobStatus): Promise<MicroserviceJobsResponseDTO> {
    try {
      // Ensure end time is at least a second later than when job started
      // This helps avoid issues with the stuckJob task that checks for jobs with minimal duration
      const currentTime = Math.floor(Date.now() / 1000);
      const response = await this.jobService.saveJob(
        { end: currentTime + 1 },
        status,
        this.jobUniquePid
      );

      // Cleanup logger streams
      if (this.logger) {
        this.logger.close();
      }

      return response;
    } catch (error) {
      this.logger.error(`Error ending job: ${error.message}`);
      throw error;
    }
  }

  /**
   * Starts a job with a specified status.
   * @param status - The initial status of the job (default is running).
   * @returns The response from the job service.
   */
  public async startJob(status: JobStatus = JOB_STATUS.running): Promise<MicroserviceJobsResponseDTO> {
    // Pass the consistent jobUniquePid to saveJob to ensure we use the same job ID
    return await this.jobService.saveJob({ start: Math.floor(Date.now() / 1000) }, status, this.jobUniquePid);
  }

  /**
   * Tests a TCP connection to a specific host and port.
   * @param host - The IP address or hostname of the server.
   * @param port - The port number to connect to.
   * @returns The response from the network testing service.
   */
  public async connTestTCP(host: string, port: number): Promise<BasicResponseDTO> {
    return await this.networkTestingService.connTestTCP(host, port);
  }

  /**
   * Tests a UDP connection to a specific host and port.
   * @param host - The IP address or hostname of the server.
   * @param port - The port number to connect to.
   * @returns The response from the network testing service.
   */
  public async connTestUDP(host: string, port: number): Promise<BasicResponseDTO> {
    return await this.networkTestingService.connTestUDP(host, port);
  }

  /**
   * Authenticates and retrieves a token for API requests.
   * @param username - The username for authentication.
   * @param password - The password for authentication.
   * @returns The authentication token.
   */
  public async authenticate(username: string, password: string): Promise<string> {
    const url = `https://${this.clientAddress}/api/token?username=${username}&password=${password}&grant_type=password`;
    const response = await this.networkTestingService.apiTest(url, 'POST');
    if (response.statusCode === 200 && response.data?.token) {
      return response.data.token;
    }
    throw new Error('Authentication failed');
  }

  /**
   * Tests an API connection with a specified method and token.
   * @param url - The full URL of the API endpoint.
   * @param method - The HTTP method to use (default is GET).
   * @param headers - Optional headers to include in the request.
   * @param data - Optional data to send with POST requests.
   * @returns The response from the network testing service.
   */
  public async apiTest(url: string, method: string = 'GET', headers: Record<string, string> = {}, data?: any): Promise<BasicResponseDTO> {
    return await this.networkTestingService.apiTest(url, method, headers, data);
  }

  /**
   * Tests if the client is connected to the network.
   * @param status - Indicates whether the client is connected (true) or disconnected (false).
   * @param message - An optional message describing the connection status.
   * @returns The response from the server.
   */
  public isConnected(status: boolean, message: string): Promise<BasicResponseDTO> {
    return this.healthStatusService.isConnected(status, message);
  }

  /**
   * Tests if the client has data available.
   * @param status - Indicates data availability state:
   *                - Boolean true/false for basic availability
   *                - DataAvailability enum for more detailed states (Unknown, No, Yes)
   * @param message - An optional message related to the data status.
   * @returns The response from the server.
   */
  public hasData(status: boolean | DataAvailability, message?: string): Promise<BasicResponseDTO> {
    let numericStatus: number;

    if (typeof status === 'boolean') {
      // Convert boolean to number (true->1, false->0)
      numericStatus = status ? DataAvailability.Yes : DataAvailability.No;
    } else {
      // Use the enum value directly
      numericStatus = status;
    }

    return this.healthStatusService.hasData(numericStatus, message);
  }

  /**
   * Retrieves data from the data processing service.
   * @returns The retrieved data.
   */
  public getData(): Promise<any> {
    return this.msDataProcessing.getData();
  }

  /**
   * Saves data using the data processing service.
   * @param value - The data to be saved.
   * @returns The response from the server.
   */
  public saveData(value: any): Promise<BasicResponseDTO> {
    return this.msDataProcessing.putData(value);
  }

  /**
   * Queues a continuous aggregate refresh for delayed data. Instead of exposing raw SQL, this posts a
   * predefined `aggregate_custom` task whose payload is consumed by AggregationTask.handleCustomAggregation
   * on the backend (which builds the actual refresh_continuous_aggregate calls from these fields).
   *
   * The same request is forwarded to configured destinations (e.g. central site) so refreshes triggered
   * by a remote collector run where the forwarded perf data actually lives.
   *
   * @param hwType - Hardware type (e.g., 'ibmts4500')
   * @param subsystem - Subsystem type ('device', 'drive', 'accessor', etc.)
   * @param reportTime - Time of the report (ISO string or Date)
   * @param views - Array of view intervals to refresh (e.g., ['5m', '1h'])
   * @param priority - Task priority (default: 5)
   * @returns The response from the local server (destination forwarding errors are logged only).
   */
  public async queueAggregateRefresh(
    hwType: string,
    subsystem: string,
    reportTime: string | Date,
    views: string[] = ['5m', '1h'],
    priority: number = 5
  ): Promise<BasicResponseDTO> {
    const taskPayload = {
      hwType,
      subsystem,
      reportTime,
      views,
      priority
    };

    let localStatusCode = 200;
    let localMessage: string | undefined;
    let localError: string | undefined;

    try {
      const response = await this.jobService['apiService'].post('/api/task-queue', taskPayload);
      localStatusCode = response.statusCode || 200;
      localMessage = response.message || 'Aggregate refresh queued successfully';
    } catch (error) {
      localStatusCode = error?.statusCode || 500;
      localError = error?.message || 'Failed to queue aggregate refresh';
    }

    // Forward to destinations (central site) regardless of local outcome, mirroring
    // DataProcessingService.storeData so refresh requests reach the same backend that
    // received the forwarded perf data.
    if (this.props.destinations && this.props.destinations.length > 0) {
      try {
        await this.destinationService.sendToDestinations(
          this.props.destinations,
          '/api/task-queue',
          taskPayload
        );
      } catch (error) {
        this.logger?.error(`[queueAggregateRefresh] Destination forwarding failed: ${error.message}`);
      }
    }

    if (localError) {
      return { statusCode: localStatusCode, error: localError };
    }
    return { statusCode: localStatusCode, message: localMessage };
  }
}
