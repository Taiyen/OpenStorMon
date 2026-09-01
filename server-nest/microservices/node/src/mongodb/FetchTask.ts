import { Task } from "../ts-modules/MicroServiceCore/tasks/Task";
import { ServiceClient } from "../ts-modules/ServiceClient";
import { ServiceLogger } from "../ts-modules/ServiceLogger";
import { MicroserviceTaskDataDTO } from "@dto/microserviceTaskData.dto";
import { Mongodb, MongodbDataType } from "./Mongodb";
import { HwTypeKey } from "@xormon/common/constants/hwTypeKey.constants";
import { TaskData } from "../ts-modules/MicroServiceCore/services/coreRequestHandler/CoreRequestHandler";
import { JOB_STATUS } from "@dto/constants/microserviceJob.constants";
import { MongodbProps } from "@xormon/common/hostcfgs/mongodb.data";

export class FetchTask extends Task {
  private serviceClient: ServiceClient;

  constructor(data: any, client: any) {
    super(data, client);
  }

  public async execute(): Promise<void> {

    const mongodbProps = {
      ...this.data,
      ...this.data.data
    } as MongodbProps & MicroserviceTaskDataDTO;
    // Check if we are have all props
    if (!mongodbProps.data.hostcfg_id) {
      console.error("Missing host configuration ID");
      throw new Error("Missing host configuration ID");
    }
    if (!mongodbProps.data.hostalias) {
      console.error("Missing host alias");
      throw new Error("Missing host alias");
    }
    const logger = new ServiceLogger("mongodb", mongodbProps.data.hostcfg_id, mongodbProps.data.hostalias, true);

    this.serviceClient = new ServiceClient(this.client.getClientAddress(), this.data, logger)

    this.log(`Task '${mongodbProps.task}' for ${mongodbProps.data.hostalias} successfully started.`);

    const fetchtaskHandler = new Mongodb((this.data as unknown) as TaskData<MongodbDataType>, HwTypeKey.MONGODB, logger, this.serviceClient);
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

    this.log(`Task '${mongodbProps.task}' for ${mongodbProps.data.hostalias} is done.`);
  }
}