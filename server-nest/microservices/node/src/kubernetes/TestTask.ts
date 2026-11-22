import { ServiceLogger } from "../ts-modules/ServiceLogger";
import { Task } from "../ts-modules/MicroServiceCore/tasks/Task";
import { ServiceClient } from "../ts-modules/ServiceClient";
import { JOB_STATUS } from "@dto/constants/microserviceJob.constants";
import { KubernetesProps, TaskInfo } from "./types/Common";
import { Kubernetes } from "./Kubernetes";
import { TestManager } from "../ts-modules/TestManager";
import { TestSectionDTO } from "@xormon/common/testSection.dto";
import { UtilityFunctions } from "../ts-modules/UtilityFunctions";
import { parsePrometheusText } from "./PrometheusParser";
import { Technology } from "./FetchTask";
import { OpenshiftProps } from "../openshift/types/Common";
import { PerformanceTask } from "./PerformanceTask";
import { VirtualMachinesResponse } from "../openshift/types/Api";

export class TestTask extends Task {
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
      const testManager = new TestManager((section: TestSectionDTO) => {
        this.client.sendResponse(section);
      });

      // Test TCP
      let failed: boolean = false;
      try {
        const tcpResult = await this.serviceClient.connTestTCP(taskInfo.data.host.split(":")[0], +taskInfo.data.host.split(":")[1]);

        // Add TCP test results to the TestManager
        testManager.addSection(
          "TCP host network connection",
          UtilityFunctions.isSuccessStatusCode(tcpResult.statusCode),
          UtilityFunctions.isSuccessStatusCode(tcpResult.statusCode)
            ? `TCP connection to ${taskInfo.data.host} is Ok`
            : `TCP connection to ${taskInfo.data.host} failed. Error: ${tcpResult.error || tcpResult.message || "Unknown error"}`
        );
        failed = !UtilityFunctions.isSuccessStatusCode(tcpResult.statusCode);
      } catch (err) {
        testManager.addSection(
          "TCP host network connection",
          false,
          `TCP connection to ${taskInfo.data.host} failed. Error: ${err.message || 'Unknown error'}`
        );
        failed = true;
      }

      if (failed) {
        status = JOB_STATUS.error;
        this.log(`Task '${taskInfo.task}' for ${taskInfo.data.hostalias} failed during TCP test.`);
        this.serviceClient.endJob(status);
        this.client.shutdown();
        return;
      }

      // Data Test
      let prometheusEndpoint: string = undefined;
      if (technology === "openshift") {
        const openshiftProps = taskInfo.data as OpenshiftProps;
        if (openshiftProps.prometheusHost && openshiftProps.prometheusHost.length > 0 && openshiftProps.prometheusProtocol) {
          prometheusEndpoint = `${openshiftProps.prometheusProtocol}://${openshiftProps.prometheusHost}`;
        }
      }
      const kubernetesWrapper = new Kubernetes(taskInfo.data.protocol, taskInfo.data.host, taskInfo.data.token, prometheusEndpoint);

      // Permission Test
      const permissionTests = [
        { data: () => kubernetesWrapper.getNodes(), acceptable: false },
        { data: () => kubernetesWrapper.getNamespaces(), acceptable: false },
        { data: () => kubernetesWrapper.getPods(), acceptable: false },
        { data: () => kubernetesWrapper.getDeployments(), acceptable: true },
        { data: () => kubernetesWrapper.getStatefulSets(), acceptable: true },
        { data: () => kubernetesWrapper.getCronJobs(), acceptable: true },
        { data: () => kubernetesWrapper.getEvents(), acceptable: true },
      ];
      let permissionErrors: string[] = [];
      let anyNotAcceptable = false;
      for (const testPromise of permissionTests) {
        try {
          await testPromise.data();
        } catch (permError) {
          if (permError.message.includes("403")) {
            permissionErrors.push(permError.message);
            if (!testPromise.acceptable) {
              anyNotAcceptable = true;
            }
          }
        }
      }
      if (permissionErrors.length > 0) {
        testManager.addSection(
          "API Permissions",
          false,
          `Permission test failed with 403 Forbidden. Check ClusterRole and ClusterRoleBinding configurations for the service account. Errors: \n${permissionErrors.join("\n")}`,
          !anyNotAcceptable
        );
      }


      let nodeName: string;
      try {
        const nodes = await kubernetesWrapper.getNodes();
        if (nodes && nodes.items?.length > 0) {
          testManager.addSection(
            "API Data",
            true,
            `Successfully fetched ${nodes.items.length} nodes from the API.`
          );
          nodeName = nodes.items[0].metadata.name;
        } else {
          testManager.addSection("API Data", false, `No nodes fetched from the API.`);
        }
      } catch (dataError) {
        testManager.addSection(
          "API Data",
          false,
          `Failed to fetch data from the API. Error: ${dataError.message}`,
        );
      }

      try {
        const cadvisor = await kubernetesWrapper.getNodeCAdvisorData(nodeName);
        if (cadvisor) {
          const metrics = parsePrometheusText(cadvisor);
          let memory = metrics.find(m => m.name === "machine_memory_bytes")?.value;
          let cpuCores = metrics.find(m => m.name === "machine_cpu_cores")?.value;

          if (memory && cpuCores) {
            testManager.addSection("cAdvisor Data", true, `Successfully fetched cAdvisor data.`);
          } else {
            testManager.addSection("cAdvisor Data", false, `cAdvisor data is missing expected metrics.`);
          }
        }
      } catch (cadvisorError) {
        testManager.addSection("cAdvisor Data", false, `Failed to fetch cAdvisor data. Error: ${cadvisorError.message}`);
        status = JOB_STATUS.error;
      }

      if (technology === 'openshift' && prometheusEndpoint) {
        let vms: VirtualMachinesResponse;
        let skip = false;
        try {
          vms = await kubernetesWrapper.getVirtualMachines();
        } catch (vmError) {
          testManager.addSection("Prometheus Metrics", false, `Failed to fetch virtual machines. Error: ${vmError.message}`, true);
          skip = true;
        }
        if (!skip && (!vms || vms.items?.length === 0)) {
          testManager.addSection("Prometheus Metrics", false, `No virtual machines found, skipped Prometheus metrics collection.`, true);
          skip = true;
        }
        if (!skip) {
          try {
            const prometheusMetrics = await kubernetesWrapper.getPrometheusMetrics();
            if (prometheusMetrics && prometheusMetrics.data.result.length > 0) {
              testManager.addSection(
                "Prometheus Metrics",
                true,
                `Successfully fetched ${prometheusMetrics.data.result.length} metrics from Prometheus.`
              );
            } else {
              testManager.addSection("Prometheus Metrics", false, `No metrics fetched from Prometheus.`, true);
            }
          } catch (e) {
            testManager.addSection("Prometheus Metrics", false, `Failed to fetch metrics from Prometheus. Error: ${e.message}`, true);
          }
        }
      }

      // performance duration test
      try {
        const task = new PerformanceTask(this.data, this.client, true);
        await task.execute();
        const duration = task.getTestDuration();
        const maxDuration = (+taskInfo.data.performance * 60) - (((+taskInfo.data.performance * 60) / 100) * 15); // 15% tolerance
        if (duration && duration < maxDuration) {
          testManager.addSection(
            "Performance Test Duration",
            true,
            `Performance test executed successfully in ${duration.toFixed(2)} seconds. Current performance data reading interval: ${taskInfo.data.performance} minutes.`,
          );
        } else {
          testManager.addSection(
            "Performance Test Duration",
            false,
            `Performance test lasted longer than ${maxDuration} seconds. Actual duration: ${duration ? duration.toFixed(2) : "unknown"} seconds. Current performance data reading interval: ${taskInfo.data.performance} minutes. Consider changing the "performance" variable (performance data reading interval) to a higher number. Contact support for more information.`,
            true
          );
        }
      } catch (e) {
        testManager.addSection(
          "Performance Test Duration",
          false,
          `Failed to execute performance test. Error: ${e.message}`
        );
        status = JOB_STATUS.error;
      }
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