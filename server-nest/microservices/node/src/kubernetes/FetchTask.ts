import { ServiceLogger } from "../ts-modules/ServiceLogger";
import { Task } from "../ts-modules/MicroServiceCore/tasks/Task";
import { ServiceClient } from "../ts-modules/ServiceClient";
import { JOB_STATUS } from "@dto/constants/microserviceJob.constants";
import { KubernetesProps, TaskInfo } from "./types/Common";
import { Kubernetes } from "./Kubernetes";
import { DataProcessor } from "./DataProcessor";
import { UtilityFunctions } from "../ts-modules/UtilityFunctions";
import { OpenshiftProps } from "../openshift/types/Common";

export type Technology = `kubernetes` | `openshift` | `tanzu`;

export const handleStatus = (rc: number, status: keyof typeof JOB_STATUS) => {
  if (UtilityFunctions.isSuccessStatusCode(rc) && status !== JOB_STATUS.unauthorized && status !== JOB_STATUS.error) {
    status = JOB_STATUS.successful;
  } else if (rc === 401 && status !== JOB_STATUS.error) {
    status = JOB_STATUS.unauthorized;
  } else {
    status = JOB_STATUS.error;
  }
}

export class FetchTask extends Task {
  private serviceClient: ServiceClient;

  constructor(data: any, client: any) {
    super(data, client);
  }

  public async execute(): Promise<void> {
    let technology: Technology = `kubernetes`;

    if (this.data.data.microservice) {
      technology = this.data.data.microservice as Technology;
    }

    const taskInfo: TaskInfo = {
      jwt: this.data.jwt,
      task: this.data.task,
      data: technology === "openshift" ? (this.data.data as OpenshiftProps) : (this.data.data as KubernetesProps),
    };

    let status: keyof typeof JOB_STATUS = JOB_STATUS.successful;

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

      const tcpResult = await this.serviceClient.connTestTCP(taskInfo.data.host.split(":")[0], +taskInfo.data.host.split(":")[1]);
      if (!UtilityFunctions.isSuccessStatusCode(tcpResult.statusCode)) {
        this.serviceClient.isConnected(false, `TCP connection to ${taskInfo.data.host} failed`);
        this.serviceClient.hasData(false);
        throw new Error(
          `TCP connection to ${taskInfo.data.host} failed. Error: ${tcpResult.error || tcpResult.message || "Unknown error"}`
        );
      } else {
        this.serviceClient.isConnected(true, "Successfully connected to API");
      }

      let promises = [];
      const dataProcessor = new DataProcessor(
        technology,
        taskInfo.data.hostcfg_id,
        taskInfo.data.hostalias,
        false,
        technology === "openshift"
          ? (taskInfo.data as OpenshiftProps).projectsSelected.length > 0
            ? (taskInfo.data as OpenshiftProps).projectsSelected
            : undefined
          : (taskInfo.data as KubernetesProps).namespacesSelected.length > 0
            ? (taskInfo.data as KubernetesProps).namespacesSelected
            : undefined,
        taskInfo.data.skipContainer,
        taskInfo.data.monitorAll
      );
      const endpoints: { type: string; data: () => Promise<any>; async?: boolean; }[] = [
        { type: "namespace", data: () => kubernetesWrapper.getNamespaces() },
        { type: "deployment", data: () => kubernetesWrapper.getDeployments() },
        { type: "replicaset", data: () => kubernetesWrapper.getReplicaSets() },
        { type: "statefulset", data: () => kubernetesWrapper.getStatefulSets() },
        { type: "cronjob", data: () => kubernetesWrapper.getCronJobs() },
        { type: "job", data: () => kubernetesWrapper.getJobs() },
        { type: "daemonset", data: () => kubernetesWrapper.getDaemonSets() },
        { type: "node", data: () => kubernetesWrapper.getNodes() },
        { type: "pod", data: () => kubernetesWrapper.getPods() },
        { type: "storageclass", data: () => kubernetesWrapper.getStorageClasses() },
        { type: "persistentvolumeclaim", data: () => kubernetesWrapper.getPersistentVolumeClaims() },
        { type: "persistentvolume", data: () => kubernetesWrapper.getPersistentVolumes() }
      ];

      // start with cluster
      dataProcessor.cluster();

      try {
        // data test
        const nodes = await kubernetesWrapper.getNodes();
        if (nodes && nodes.items?.length > 0) {
          this.serviceClient.hasData(true, "Successfully fetched nodes data");
        } else {
          this.serviceClient.hasData(false, "No nodes data found");
        }
      } catch (e) {
        this.serviceClient.hasData(false, `Failed to get nodes data: ${e.message}`);
        status = JOB_STATUS.error;
      }

      for (const endpoint of endpoints) {
        console.log(`Processing ${endpoint.type} data...`);

        if (endpoint.async) {
          promises.push(dataProcessor[endpoint.type](endpoint.data()));
        } else {
          // need to wait :(
          try {
            await dataProcessor[endpoint.type](endpoint.data());
          } catch (e) {
            logger.error(`Failed to fetch ${endpoint.type} data: ${e.message} `);
          }
        }

        //promises.push(dataProcessor[endpoint.type](endpoint.data));
      }

      await Promise.all(promises).catch((e) => {
        logger.error(`Error processing data: ${e.message} `);
      });

      if (technology === "openshift") {
        try {
          const vms = await kubernetesWrapper.getVirtualMachines();
          if (vms !== null) {
            // Openshift with KubeVirt
            await dataProcessor.virtualMachine(vms);
          }
        } catch (e) {
          logger.error(`Failed to get virtual machines data: ${e.message} `);
        }
      }

      // events
      try {
        await dataProcessor.event(kubernetesWrapper.getEvents());
      } catch (e) {
        logger.error(`Failed to fetch events data: ${e.message} `);
      }
      const eventsSaveResult = await this.serviceClient.saveEvents(dataProcessor.getEvents());
      logger.debug(`Events were saved with status: ${eventsSaveResult.statusCode}`, 1);

      const archSaveResult = await this.serviceClient.saveArchitecture(dataProcessor.getArchitecture());
      logger.debug(`Architecture was saved with status: ${archSaveResult.statusCode}`, 1);
      handleStatus(archSaveResult.statusCode, status);

      const confSaveResult = await this.serviceClient.saveConfJSON(dataProcessor.getConfiguration());
      logger.debug(`Configuration was saved with status: ${confSaveResult.statusCode}`, 1);
      handleStatus(confSaveResult.statusCode, status);

      const healthStatus = await this.serviceClient.saveStatus(dataProcessor.getHealthStatus());
      logger.debug(`Health status was saved with status: ${healthStatus.statusCode}`, 1);
      handleStatus(healthStatus.statusCode, status);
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