import { Task } from "../ts-modules/MicroServiceCore/tasks/Task";
import { TestManager } from '../ts-modules/TestManager';
import { MicroserviceTaskDataDTO } from "@dto/microserviceTaskData.dto";
import { ServiceClient } from "../ts-modules/ServiceClient";
import { ServiceLogger } from "../ts-modules/ServiceLogger";
import { TestSectionDTO } from "@xormon/common/testSection.dto";
import { UtilityFunctions } from "../ts-modules/UtilityFunctions";
import { XenServer } from "./XenServer";
import { XenserverProps } from '@xormon/common/hostcfgs/xenserver.data';
import { JOB_STATUS } from "@dto/constants/microserviceJob.constants";

export class TestTask extends Task {

  private serviceClient: ServiceClient;

  constructor(data: any, client: any) {
    super(data, client);
  }


  public async execute(): Promise<void> {
    let status: keyof typeof JOB_STATUS = JOB_STATUS.successful;

    const testManager = new TestManager((section: TestSectionDTO) => {
      this.client.sendResponse(section);
    });
    const xenserverProps = {
      ...this.data,
      ...this.data.data
    } as XenserverProps & MicroserviceTaskDataDTO;

    this.log(`Task '${xenserverProps.task}' for ${xenserverProps.data.hostalias} successfully started.`);


    const logger = new ServiceLogger("xenserver", xenserverProps.data.hostcfg_id, xenserverProps.data.hostalias, true);
    this.serviceClient = new ServiceClient(this.client.getClientAddress(), xenserverProps, logger);
    this.serviceClient.startJob();

    try {
      // Test TCP
      const tcpResult = await this.serviceClient.connTestTCP(xenserverProps.host, +xenserverProps.port);

      testManager.addSection(
        "TCP host network connection",
        UtilityFunctions.isSuccessStatusCode(tcpResult.statusCode),
        UtilityFunctions.isSuccessStatusCode(tcpResult.statusCode)
          ? `TCP connection to ${xenserverProps.host} is Ok`
          : `TCP connection to ${xenserverProps.host} failed. Error: ${tcpResult.error || tcpResult.message || "Unknown error"}`
      );

      // Data test
      const xenserverWrapper = new XenServer(
        xenserverProps.username,
        xenserverProps.password,
        +xenserverProps.port && +xenserverProps.port !== 443 ? `${xenserverProps.host}:${xenserverProps.port}` : xenserverProps.host,
        xenserverProps.protocol,
        xenserverProps.jwt,
        xenserverProps.data.hostcfg_id
      );

      try {
        // Login if this host is a slave, login() will throw with the pool master IP
        await xenserverWrapper.login();

        testManager.addSection(
          "Pool master validation",
          true,
          `Host ${xenserverProps.host} is a pool master. Connection successful.`
        );

        const hostsMetrics = await xenserverWrapper.getHostsMetrics();
        const data = JSON.parse(hostsMetrics);
        const numberOfHosts = Object.keys(data.result).length;
        if (data.error === null && numberOfHosts > 0) {
          testManager.addSection(
            "API authorization",
            true,
            `Successfully authorized to ${xenserverProps.protocol}://${xenserverProps.host}/`
          );
          testManager.addSection(
            "API Data",
            true,
            `Successfully fetched data for ${numberOfHosts} host(s) in the pool.`
          );
        } else {
          testManager.addSection("API Data", false, `No host data fetched from the API.`);
        }
      } catch (error) {
        // Check if the error is a HOST_IS_SLAVE error with master IP
        if (error.message && error.message.startsWith('HOST_IS_SLAVE:')) {
          const masterIp = error.message.split(':')[1]?.trim();
          testManager.addSection(
            "Pool master validation",
            false,
            `Host ${xenserverProps.host} is not a pool master (it is a slave). Please connect to the pool master at: ${masterIp}`
          );
        } else {
          testManager.addSection(
            "API Data",
            false,
            `Failed to fetch data from the API. Error: ${error.message}`,
          );
        }
      }

    } catch (error) {
      status = JOB_STATUS.error;
      testManager.createErrorResponse(error);
    } finally {
      this.serviceClient.endJob(status);
      this.log(`Task '${xenserverProps.task}' for ${xenserverProps.data.hostalias} is done.`);
      this.client.shutdown();
    }
  }
}

