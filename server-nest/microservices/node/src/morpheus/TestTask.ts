import { MicroserviceTaskDataDTO } from '@dto/microserviceTaskData.dto';
import { Task } from '../ts-modules/MicroServiceCore/tasks/Task';
import { Client } from '../ts-modules/MicroServiceCore/factories/ClientFactory';
import { TestManager } from '../ts-modules/TestManager';
import { ServiceClient } from '../ts-modules/ServiceClient';
import { UtilityFunctions } from '../ts-modules/UtilityFunctions';
import { ServiceLogger } from '../ts-modules/ServiceLogger';
import { ConnectionTester } from './helpers/ConnectionTester';
import { morpheusSchemaMapping } from './SchemaMapping';
import type { MorpheusProps, TaskInfo } from './Types';

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export class TestTask extends Task {
  constructor(data: MicroserviceTaskDataDTO, client: Client) {
    super(data, client);
  }

  async execute(): Promise<void> {
    const taskInfo: TaskInfo = {
      jwt: this.data.jwt,
      task: this.data.task,
      data: this.data.data as unknown as MorpheusProps,
    };

    const testManager = new TestManager((section: unknown) => {
      this.client.sendResponse(section);
    });

    const logger = new ServiceLogger(
      taskInfo.data.microservice,
      taskInfo.data.hostcfg_id,
      taskInfo.data.hostalias,
      true,
      taskInfo.data.debug
    );
    const serviceClient = new ServiceClient(this.client.getClientAddress(), taskInfo as never, logger);
    this.log(`Task '${taskInfo.task}' for ${taskInfo.data.hostalias} successfully started.`);

    const connectionTestResult = await ConnectionTester.performConnectionTests(
      serviceClient,
      taskInfo,
      logger
    );
    testManager.addSection(
      'TCP host network connection',
      connectionTestResult.tcpSuccess,
      connectionTestResult.tcpMessage
    );
    await sleep(200);
    testManager.addSection(
      'API authorization status (OAuth 2.0)',
      connectionTestResult.authSuccess,
      connectionTestResult.authMessage
    );
    if (!connectionTestResult.authSuccess) {
      this.client.shutdown();
      return;
    }
    const token = connectionTestResult.token;
    if (!token) {
      // Delay before next section so TCP frames do not coalesce on the receiver side
      await sleep(200);
      testManager.addSection('Token info', false, 'Token not available despite successful authorization');
      this.client.shutdown();
      return;
    }
    const tokenPrefix = token.substring(0, 10);
    const tokenSuffix = token.substring(token.length - 10);
    // Delay before next section so TCP frames do not coalesce on the receiver side
    await sleep(200);
    testManager.addSection(
      'Token info',
      true,
      `Token received (${token.length} chars): ${tokenPrefix}...${tokenSuffix}`
    );
    await sleep(200);

    let successfulTests = 0;
    let failedTests = 0;
    const failedEndpoints: string[] = [];
    const endpoints = Object.entries(morpheusSchemaMapping).filter(([, ep]) => !ep.parentParam);
    for (const [key, endpoint] of endpoints) {
      const url = `https://${taskInfo.data.host}:${taskInfo.data.apiPort}${endpoint.url}`;
      try {
        const apiResult = await serviceClient.apiTest(url, 'GET', {
          Authorization: `Bearer ${token}`,
        });
        const success = UtilityFunctions.isSuccessStatusCode(apiResult.statusCode);
        if (success) {
          successfulTests++;
        } else {
          failedTests++;
          failedEndpoints.push(`${key}: ${url} (${apiResult.statusCode})`);
        }
      } catch (error) {
        failedTests++;
        failedEndpoints.push(`${key}: ${url} (${(error as Error).message})`);
      }
    }
    await sleep(200);
    const summaryMessage =
      `Endpoints tested: ${successfulTests + failedTests}\nSuccessful: ${successfulTests}\nFailed: ${failedTests}` +
      (failedEndpoints.length > 0 ? `\nFailed:\n${failedEndpoints.map(u => ` - ${u}`).join('\n')}` : '');
    testManager.addSection('Endpoint Test Summary', failedTests === 0, summaryMessage, true);
    this.client.shutdown();
    logger.close();
    this.log(`Task '${taskInfo.task}' for ${taskInfo.data.hostalias} is done.`);
  }
}
