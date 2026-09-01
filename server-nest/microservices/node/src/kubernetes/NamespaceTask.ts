import { ServiceLogger } from "../ts-modules/ServiceLogger";
import { Task } from "../ts-modules/MicroServiceCore/tasks/Task";
import { ServiceClient } from "../ts-modules/ServiceClient";
import { JOB_STATUS } from "@dto/constants/microserviceJob.constants";
import { KubernetesProps, TaskInfo } from "./types/Common";
import { Kubernetes } from "./Kubernetes";

export class NamespaceTask extends Task {
  private serviceClient: ServiceClient;

  constructor(data: any, client: any) {
    super(data, client);
  }

  public async execute(): Promise<void> {
    const taskInfo: TaskInfo = {
      jwt: this.data.jwt,
      task: this.data.task,
      data: this.data.data as KubernetesProps,
    };

    let status: keyof typeof JOB_STATUS = JOB_STATUS.error;

    const logger = new ServiceLogger(
      taskInfo.data.microservice,
      taskInfo.data.hostcfg_id,
      taskInfo.data.hostalias,
      true // colored output
    );

    this.serviceClient = new ServiceClient(this.client.getClientAddress(), taskInfo, logger);
    this.serviceClient.startJob();
    this.log(`Task '${taskInfo.task}' for ${taskInfo.data.hostalias} successfully started.`);

    try {
      const kubernetesWrapper = new Kubernetes(taskInfo.data.protocol, taskInfo.data.host, taskInfo.data.token);
      const namespaces = await kubernetesWrapper.getNamespaces();
      this.client.sendResponse(namespaces.items.map(ns => ns.metadata.name));
    } catch (error) {
      logger.error(`Error: ${error.message} `);
      this.serviceClient.endJob(status);
    } finally {
      this.serviceClient.endJob(status);
      this.log(`Task '${taskInfo.task}' for ${taskInfo.data.hostalias} is done.`);
      this.client.shutdown();
    }
  }
}