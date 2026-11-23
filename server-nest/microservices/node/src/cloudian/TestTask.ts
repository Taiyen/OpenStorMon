/**
 * TestTask – validates connectivity and authorization for Cloudian (Prometheus).
 */

import { Task } from "../ts-modules/MicroServiceCore/tasks/Task";
import { TestManager } from "../ts-modules/TestManager";
import { ServiceClient } from "../ts-modules/ServiceClient";
import { ServiceLogger } from "../ts-modules/ServiceLogger";
import { UtilityFunctions } from "../ts-modules/UtilityFunctions";
import { TestSectionDTO } from "@xormon/common/testSection.dto";
import { TaskInfo, CloudianProps } from "./Types";
import { Cloudian } from "./Cloudian";

export class TestTask extends Task {
  constructor(data: any, client: any) {
    super(data, client);
  }

  public async execute(): Promise<void> {
    const taskInfo: TaskInfo = {
      jwt: this.data.jwt,
      task: this.data.task,
      data: this.data.data as CloudianProps,
    };

    const testManager = new TestManager((section: TestSectionDTO) => {
      this.client.sendResponse(section);
    });

    const logger = new ServiceLogger(
      taskInfo.data.microservice,
      taskInfo.data.hostcfg_id,
      taskInfo.data.hostalias,
      true,
      taskInfo.data.debug
    );

    const serviceClient = new ServiceClient(this.client.getClientAddress(), taskInfo, logger);
    const cloudian = new Cloudian(taskInfo.data, logger);

    this.log(`Task '${taskInfo.task}' for ${taskInfo.data.hostalias} successfully started.`);

    const host = taskInfo.data.prometheusHost;
    const port = cloudian.port;

    // 1) TCP connectivity to the Prometheus endpoint
    const tcpResult = await serviceClient.connTestTCP(host, port);
    if (UtilityFunctions.isSuccessStatusCode(tcpResult.statusCode)) {
      testManager.addSection(
        'TCP host network connection',
        true,
        `Connection to ${host}:${port} is successful.`
      );
    } else {
      testManager.addSection(
        'TCP host network connection',
        false,
        `Connection to ${host}:${port} failed. Error: ${tcpResult.error || tcpResult.message || 'Unknown error'}`
      );
      this.client.shutdown();
      logger.close();
      return;
    }

    // 2) Prometheus authorization / reachability (runs a sample query with auth headers)
    const connResult = await cloudian.testConnection();
    testManager.addSection(
      'Prometheus authorization / reachability',
      connResult.ok,
      connResult.message
    );

    if (!connResult.ok) {
      this.client.shutdown();
      logger.close();
      this.log(`Task '${taskInfo.task}' for ${taskInfo.data.hostalias} failed due to Prometheus authorization/reachability.`);
      return;
    }

    // 3) Sample query passed
    testManager.addSection(
      'Sample query',
      true,
      `Sample PromQL query succeeded (${connResult.series} series returned).`
    );

    this.client.shutdown();
    logger.close();
    this.log(`Task '${taskInfo.task}' for ${taskInfo.data.hostalias} is done.`);
  }
}
