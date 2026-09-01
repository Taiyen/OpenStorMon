import { Task } from "../ts-modules/MicroServiceCore/tasks/Task";
import { ServiceClient } from "../ts-modules/ServiceClient";
import { ServiceLogger } from "../ts-modules/ServiceLogger";
import { MicroserviceTaskDataDTO } from "@dto/microserviceTaskData.dto";
import { IBMCloud, IBMCloudDataType } from "./IBMCloud";
import { HwTypeKey } from "@xormon/common/constants/hwTypeKey.constants";
import { TaskData } from "../ts-modules/MicroServiceCore/services/coreRequestHandler/CoreRequestHandler";
import { IBMCloudProps } from "@xormon/common/hostcfgs/ibmcloud.data";
import { TaskInfo } from "veeam/Types";
import { JOB_STATUS } from "@dto/constants/microserviceJob.constants";

export class FetchTask extends Task {
  private serviceClient: ServiceClient;

  constructor(data: any, client: any) {
    super(data, client);
  }

  public async execute(): Promise<void> {

    const ibmProps = {
      ...this.data,
      ...this.data.data
    } as IBMCloudProps & MicroserviceTaskDataDTO;

    const taskInfo: TaskInfo = {
      jwt: this.data.jwt,
      task: this.data.task,
      data: null
    };

    // Check if we are have all props
    if (!ibmProps.data.hostcfg_id) {
      console.error("Missing host configuration ID");
      throw new Error("Missing host configuration ID");
    }

    if (!ibmProps.data.hostalias) {
      console.error("Missing host alias");
      throw new Error("Missing host alias");
    }
    const logger = new ServiceLogger("ibmcloud", ibmProps.data.hostcfg_id, ibmProps.data.hostalias, true);
    this.serviceClient = new ServiceClient(this.client.getClientAddress(), this.data, logger);
    this.log(`Task '${ibmProps.task}' for ${ibmProps.data.hostalias} successfully started.`);

    const fetchtaskHandler = new IBMCloud((this.data as unknown) as TaskData<IBMCloudDataType>, HwTypeKey.IBMCLOUD, logger, this.serviceClient);
    try {
      await fetchtaskHandler.start();
      this.serviceClient.endJob(JOB_STATUS.successful);
    } catch (error) {
      logger.error(error);
      this.serviceClient.endJob(JOB_STATUS.error);
    } finally {

      this.log(`Task '${ibmProps.task}' for ${ibmProps.data.hostalias} is done.`);
      this.client.shutdown();
    }

  }
}