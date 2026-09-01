import { MicroserviceTaskDataDTO } from "@dto/microserviceTaskData.dto";
import { Task } from "../ts-modules/MicroServiceCore/tasks/Task";
import { DataAvailability, FileType, ServiceClient } from "../ts-modules/ServiceClient";
import { ServiceLogger } from "../ts-modules/ServiceLogger";
import { JOB_STATUS } from "@dto/constants/microserviceJob.constants";
import { DataProcessor } from "./DataProcessor";
import { UtilityFunctions } from "../ts-modules/UtilityFunctions";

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
    // console.log(this.data)
    const bladeProps = { ...this.data, ...this.data.data } as MicroserviceTaskDataDTO & { debug?: any };

    if (!bladeProps.data.hostcfg_id || !bladeProps.data.hostalias) {
      throw new Error("Missing required configuration properties: hostcfg_id or hostalias");
    }

    const logger = new ServiceLogger(
      bladeProps.data.microservice,
      bladeProps.data.hostcfg_id,
      bladeProps.data.hostalias,
      true, // colored output
      bladeProps.debug // debug level
    );

    this.serviceClient = new ServiceClient(this.client.getClientAddress(), bladeProps, logger);
    this.serviceClient.startJob();

    this.log(`Task '${bladeProps.task}' for ${bladeProps.data.hostalias} successfully started.`);

    let status: keyof typeof JOB_STATUS = JOB_STATUS.error;
    const dataProcessor = new DataProcessor(bladeProps, logger);
    // const timestamp = Math.floor(Date.now() / 1000);

    try {
      // Nacteni api
      const apiVersion = await dataProcessor.fetchApiVersion();
      logger.info(`API Version: ${apiVersion}`);
      // Login
      try {
        await dataProcessor.login();
        this.serviceClient.isConnected(true, 'Successfully authenticated');
      } catch (loginError) {
        this.serviceClient.isConnected(false, `Failed to authenticate: ${loginError.message}`);
        this.serviceClient.hasData(DataAvailability.Unknown, 'No data available due to connection issues');
        throw loginError;
      }

      const perfsOutput = await dataProcessor.collectData();

      // ARCH GET and SAVE
      const archOutput = await dataProcessor.getArch();
      const archSaveResult = await this.serviceClient.saveArchitecture(archOutput);
      logger.info(`Architecture was saved with status: ${archSaveResult.statusCode}`);
      //

      // PERF SAVE
      if (UtilityFunctions.isSuccessStatusCode(archSaveResult.statusCode)) {
        const perfSaveResult = await this.serviceClient.saveJSON2(perfsOutput);
        if (UtilityFunctions.isSuccessStatusCode(perfSaveResult.statusCode)) {
          this.serviceClient.hasData(UtilityFunctions.isSuccessStatusCode(perfSaveResult.statusCode), '');
          status = JOB_STATUS.successful;
        }
      }

      // HEALTH STATUS
      const hsData = await dataProcessor.getHealthStatus();
      // CONF
      const confData = await dataProcessor.getConf();

      const hsSaveResult = await this.serviceClient.saveStatus([hsData.status]);
      const confHSSaveResult = await this.serviceClient.saveConfJSON(hsData.data, FileType.HS);
      const confSaveResult = await this.serviceClient.saveConfJSON(confData);

      logger.info(`Health status was saved with status: ${hsSaveResult.statusCode}`);
      logger.info(`Configuration (HS) was saved with status: ${confHSSaveResult.statusCode}`);
      logger.info(`Configuration was saved with status: ${confSaveResult.statusCode}`);

      try {
        await dataProcessor.logout();
      } catch (logoutError) {
        logger.error(`Logout failed: ${logoutError.message}`);
      }

    } catch (error) {
      console.error('Error:', error);
    } finally {
      this.serviceClient.endJob(status);
      this.log(`Task '${bladeProps.task}' for ${bladeProps.data.hostalias} is done. Status: ${status}`);
    }
  }
}