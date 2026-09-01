import { ServiceLogger } from "../ts-modules/ServiceLogger";
import { Task } from "../ts-modules/MicroServiceCore/tasks/Task";
import { ServiceClient } from "../ts-modules/ServiceClient";
import { JOB_STATUS } from "@dto/constants/microserviceJob.constants";
import { KubernetesProps, TaskInfo } from "./types/Common";
import { Kubernetes } from "./Kubernetes";
import { DataProcessor } from "./DataProcessor";
import { handleStatus, Technology } from "./FetchTask";
import { OpenshiftProps } from "../openshift/types/Common";

export class PerformanceTask extends Task {
  private serviceClient: ServiceClient;
  private duration: number;

  constructor(data: any, client: any, private testDurationOnly: boolean = false) {
    super(data, client);
  }

  public getTestDuration(): number {
    return this.duration;
  }

  public async execute(): Promise<void> {
    let startTime: number = Date.now();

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
      let prometheusEndpoint: string = undefined;
      if (technology === "openshift") {
        const openshiftProps = taskInfo.data as OpenshiftProps;
        if (openshiftProps.prometheusHost && openshiftProps.prometheusHost.length > 0 && openshiftProps.prometheusProtocol) {
          prometheusEndpoint = `${openshiftProps.prometheusProtocol}://${openshiftProps.prometheusHost}`;
        }
      }

      const kubernetesWrapper = new Kubernetes(
        taskInfo.data.protocol,
        taskInfo.data.host,
        taskInfo.data.token,
        prometheusEndpoint
      );

      let promises = [];
      const dataProcessor = new DataProcessor(
        technology,
        taskInfo.data.hostcfg_id,
        taskInfo.data.hostalias,
        true,
        technology === "openshift"
          ? (taskInfo.data as OpenshiftProps).projectsSelected?.length > 0
            ? (taskInfo.data as OpenshiftProps).projectsSelected
            : undefined
          : (taskInfo.data as KubernetesProps).namespacesSelected?.length > 0
            ? (taskInfo.data as KubernetesProps).namespacesSelected
            : undefined,
        taskInfo.data.skipContainer,
        taskInfo.data.monitorAll
      );
      const endpoints = [
        { type: "namespace", data: () => kubernetesWrapper.getNamespaces() },
        { type: "deployment", data: () => kubernetesWrapper.getDeployments() },
        { type: "replicaset", data: () => kubernetesWrapper.getReplicaSets() },
        { type: "statefulset", data: () => kubernetesWrapper.getStatefulSets() },
        { type: "cronjob", data: () => kubernetesWrapper.getCronJobs() },
        { type: "job", data: () => kubernetesWrapper.getJobs() },
        { type: "daemonset", data: () => kubernetesWrapper.getDaemonSets() },
        { type: "node", data: () => kubernetesWrapper.getNodes() },
        { type: "pod", data: () => kubernetesWrapper.getPods() },
        { type: 'event', data: () => kubernetesWrapper.getEvents() },
      ];

      for (const endpoint of endpoints) {
        //promises.push(dataProcessor[endpoint.type](endpoint.data));
        try {
          await dataProcessor[endpoint.type](endpoint.data());
        } catch (e) {
          logger.error(`Failed to fetch ${endpoint.type} data: ${e.message} `);
        } // i need to wait
      }
      await Promise.all(promises);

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

      const counterData = await this.serviceClient.getData();

      const mapping = dataProcessor.getMapping();
      for (const NodeLabel in mapping.node) {
        promises.push(
          dataProcessor.cadvisor(kubernetesWrapper.getNodeCAdvisorData(NodeLabel), NodeLabel, counterData).catch((e) => {
            logger.error(`Failed to get cAdvisor data for node ${NodeLabel}: ${e.message} `);
          })
        );
      }

      await Promise.all(promises);

      if (technology === "openshift" && prometheusEndpoint) {
        // i need it last
        try {
          await dataProcessor.prometheus(
            kubernetesWrapper.getPrometheusMetrics(), counterData
          );
        } catch (e) {
          logger.error(`Failed to get prometheus metrics data: ${e.message} `);
        }
      }

      if (!this.testDurationOnly) {
        await this.serviceClient.saveData(dataProcessor.getCounterData());

        // Calculate deployments and replicasets performance
        await dataProcessor.calculateData();
      }

      const performanceData = dataProcessor.getPerformanceData();
      if (Object.keys(performanceData.node).length > 0 && !this.testDurationOnly) {
        const perfSaveResult = await this.serviceClient.saveJSON2({ [technology]: performanceData });
        logger.debug(`Performance was saved with status: ${perfSaveResult.statusCode}`, 1);
        handleStatus(perfSaveResult.statusCode, status);
      }

      if (this.testDurationOnly) {
        this.duration = (Date.now() - startTime) / 1000;
      }
    } catch (error) {
      logger.error(`Error: ${error.message ? error.message : error} `);
      this.serviceClient.endJob(status);
    } finally {
      this.serviceClient.endJob(status);
      this.log(`Task '${taskInfo.task}' for ${taskInfo.data.hostalias} is done.`);
      if (!this.testDurationOnly) {
        this.client.shutdown();
      }
    }
  }
}