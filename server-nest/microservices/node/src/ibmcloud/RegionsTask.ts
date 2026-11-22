import { IBMCloudProps } from "@xormon/common/hostcfgs/ibmcloud.data";
import { Task } from "../ts-modules/MicroServiceCore/tasks/Task";
import { MicroserviceTaskDataDTO } from "@dto/microserviceTaskData.dto";
import { ServiceLogger } from "../ts-modules/ServiceLogger";
import { HwTypeKey } from "@xormon/common/constants/hwTypeKey.constants";
import { TaskData } from "../ts-modules/MicroServiceCore/services/coreRequestHandler/CoreRequestHandler";
import { IBMCloud, IBMCloudDataType } from "./IBMCloud";

export class RegionsTask extends Task {
  constructor(data: any, client: any) {
    super(data, client);
  }

  public async execute(): Promise<void> {
    const ibmcloudProps = {
      ...this.data,
      ...this.data.data
    } as IBMCloudProps & MicroserviceTaskDataDTO;

    this.log(`Task '${ibmcloudProps.task}' for ${ibmcloudProps.data.hostalias} successfully started.`);

    const logger = new ServiceLogger("ibmcloud", ibmcloudProps.data.hostcfg_id, ibmcloudProps.data.hostalias, true);

    const taskHandler = new IBMCloud((this.data as unknown) as TaskData<IBMCloudDataType>, HwTypeKey.IBMCLOUD, logger, null);

    try {
      const regions = await taskHandler.regions();
      this.client.sendResponse(regions);
    } catch (error) {
      logger.error(error);
      this.client.sendResponse([]);
    }

    this.client.shutdown();

    this.log(`Task '${ibmcloudProps.task}' for ${ibmcloudProps.data.hostalias} is done.`);
  }
}
