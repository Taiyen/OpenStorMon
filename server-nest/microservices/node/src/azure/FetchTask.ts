import { Task } from "../ts-modules/MicroServiceCore/tasks/Task";
import { ServiceClient } from "../ts-modules/ServiceClient";
import { ServiceLogger } from "../ts-modules/ServiceLogger";
import { MicroserviceTaskDataDTO } from "@dto/microserviceTaskData.dto";
import { Azure, AzureDataType } from "./Azure";
import { HwTypeKey } from "@xormon/common/constants/hwTypeKey.constants";
import { TaskData } from "../ts-modules/MicroServiceCore/services/coreRequestHandler/CoreRequestHandler";
import { AzureProps } from "@xormon/common/hostcfgs/azure.data";
import { JOB_STATUS } from "@dto/constants/microserviceJob.constants";

export class FetchTask extends Task {
  private serviceClient: ServiceClient;

  constructor(data: any, client: any) {
    super(data, client);
  }

  public async execute(): Promise<void> {

    const azureProps = {
      ...this.data,
      ...this.data.data
    } as AzureProps & MicroserviceTaskDataDTO;

    // Check if we are have all props
    if (!azureProps.data.hostcfg_id) {
      console.error("Missing host configuration ID");
      throw new Error("Missing host configuration ID");
    }

    if (!azureProps.data.hostalias) {
      console.error("Missing host alias");
      throw new Error("Missing host alias");
    }

    const logger = new ServiceLogger("azure", azureProps.data.hostcfg_id, azureProps.data.hostalias, true);
    this.serviceClient = new ServiceClient(this.client.getClientAddress(), this.data, logger)

    this.log(`Task '${azureProps.task}' for ${azureProps.data.hostalias} successfully started.`);

    const fetchtaskHandler = new Azure((this.data as unknown) as TaskData<AzureDataType>, HwTypeKey.AZURE, logger, this.serviceClient);
    try {
      await fetchtaskHandler.start();
      this.serviceClient.endJob(JOB_STATUS.successful);
    } catch (error) {
      logger.error(error);
      this.serviceClient.endJob(JOB_STATUS.error);
    } finally {

      this.log(`Task '${this.data.task}' for ${this.data.data.hostalias} is done.`);
      this.client.shutdown();
    }

    this.log(`Task '${azureProps.task}' for ${azureProps.data.hostalias} is done.`);
  }
}