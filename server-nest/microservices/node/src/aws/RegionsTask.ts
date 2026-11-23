import { ServiceLogger } from "../ts-modules/ServiceLogger";
import { Task } from "../ts-modules/MicroServiceCore/tasks/Task";
import { ServiceClient } from "../ts-modules/ServiceClient";
import { JOB_STATUS } from "@dto/constants/microserviceJob.constants";
import { AwsBaseProps, TaskInfo } from "./types/Common";
import { Aws } from "./Aws";

export class RegionsTask extends Task {
  private serviceClient: ServiceClient;

  constructor(data: any, client: any) {
    super(data, client);
  }

  public async execute(): Promise<void> {
    const taskInfo: TaskInfo = {
      jwt: this.data.jwt,
      task: this.data.task,
      data: this.data.data as AwsBaseProps,
    };

    const logger = new ServiceLogger(
      taskInfo.data.microservice,
      taskInfo.data.hostcfg_id,
      taskInfo.data.hostalias,
      true // colored output
    );

    this.serviceClient = new ServiceClient(this.client.getClientAddress(), taskInfo, logger);
    this.serviceClient.startJob();
    this.log(`Task '${taskInfo.task}' for ${taskInfo.data.hostalias} successfully started.`);

    let status: keyof typeof JOB_STATUS = JOB_STATUS.successful;

    try {
      const regions = await Aws.getAllRegions({
        accessKeyId: taskInfo.data.aws_access_key_id,
        secretAccessKey: taskInfo.data.aws_secret_access_key,
      });
      this.client.sendResponse(regions);
    } catch (error) {
      status = JOB_STATUS.error;
      logger.error(`Error: ${error.message}`);
      this.client.sendResponse([]);
    } finally {
      this.serviceClient.endJob(status);
      this.log(`Task '${taskInfo.task}' for ${taskInfo.data.hostalias} is done.`);
      this.client.shutdown();
    }
  }
}
