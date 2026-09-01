import { Task } from "../ts-modules/MicroServiceCore/tasks/Task";
import { ServiceClient } from "../ts-modules/ServiceClient";
import { ServiceLogger } from "../ts-modules/ServiceLogger";
import { MicroserviceTaskDataDTO } from "@dto/microserviceTaskData.dto";
import { Skytap, SkytapDataType } from "./Skytap";
import { HwTypeKey } from "@xormon/common/constants/hwTypeKey.constants";
import { TaskData } from "../ts-modules/MicroServiceCore/services/coreRequestHandler/CoreRequestHandler";
import { SkytapProps } from "@xormon/common/hostcfgs/skytap.data";
import { JOB_STATUS } from "@dto/constants/microserviceJob.constants";

export class FetchTask extends Task {
  private serviceClient: ServiceClient;

  constructor(data: any, client: any) {
    super(data, client);
  }

  public async execute(): Promise<void> {

    const skytapProps = {
      ...this.data,
      ...this.data.data
    } as SkytapProps & MicroserviceTaskDataDTO;

    // Check if we are have all props
    if (!skytapProps.data.hostcfg_id) {
      console.error("Missing host configuration ID");
      throw new Error("Missing host configuration ID");
    }

    if (!skytapProps.data.hostalias) {
      console.error("Missing host alias");
      throw new Error("Missing host alias");
    }

    const logger = new ServiceLogger("skytap", skytapProps.data.hostcfg_id, skytapProps.data.hostalias, true);
    this.serviceClient = new ServiceClient(this.client.getClientAddress(), this.data, logger)

    this.log(`Task '${skytapProps.task}' for ${skytapProps.data.hostalias} successfully started.`);
    const fetchtaskHandler = new Skytap((this.data as unknown) as TaskData<SkytapDataType>, HwTypeKey.SKYTAP, logger, this.serviceClient);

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

    this.log(`Task '${skytapProps.task}' for ${skytapProps.data.hostalias} is done.`);
  }
}