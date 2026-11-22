/**
 * TestTask - Validates connectivity and authentication for VeeamBR
 */

import { Task } from "../ts-modules/MicroServiceCore/tasks/Task";
import { TestManager } from '../ts-modules/TestManager';
import { ServiceClient } from "../ts-modules/ServiceClient";
import { TestSectionDTO } from "@xormon/common/testSection.dto";
import { ServiceLogger } from "../ts-modules/ServiceLogger";
import { TaskInfo, VeeamBRProps } from './Types';
import { ConnectionTester } from "./helpers/ConnectionTester";
import { VeeamBREndpoints } from "./VeeamBREndpoints";

/**
 * Helper function to pause execution for a specified time
 */
function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * TestTask for VeeamBR
 * Performs connection tests and displays results
 */
export class TestTask extends Task {
  constructor(data: any, client: any) {
    super(data, client);
  }

  /**
   * Execute the test task
   */
  public async execute(): Promise<void> {
    const taskInfo: TaskInfo = {
      jwt: this.data.jwt,
      task: this.data.task,
      data: this.data.data as VeeamBRProps,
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

    this.log(`Task '${taskInfo.task}' for ${taskInfo.data.hostalias} successfully started.`);

    // Get connection parameters
    const hostname = taskInfo.data.host;
    const port = taskInfo.data.apiPort || VeeamBREndpoints.DEFAULT_PORT;

    // Perform connection tests
    const connectionTestResult = await ConnectionTester.performConnectionTests(
      serviceClient,
      taskInfo,
      logger
    );

    // Add TCP test results
    testManager.addSection(
      'TCP host network connection',
      connectionTestResult.tcpSuccess,
      connectionTestResult.tcpMessage
    );

    await sleep(200);

    // Add OAuth 2.0 authorization test results
    testManager.addSection(
      'OAuth 2.0 authorization status',
      connectionTestResult.authSuccess,
      connectionTestResult.authMessage
    );

    // If authorization failed, we can't continue
    if (!connectionTestResult.authSuccess) {
      this.client.shutdown();
      this.log(`Task '${taskInfo.task}' for ${taskInfo.data.hostalias} failed due to authorization issues.`);
      return;
    }

    await sleep(200);

    // Display connection configuration
    testManager.addSection(
      'Connection configuration',
      true,
      `Host: ${hostname}, Port: ${port}, Authentication: OAuth 2.0`
    );

    // Display token info if available
    if (connectionTestResult.accessToken) {
      const token = connectionTestResult.accessToken;
      const tokenPrefix = token.substring(0, 10);
      const tokenSuffix = token.substring(token.length - 10);
      const maskedToken = `${tokenPrefix}...${tokenSuffix}`;

      await sleep(200);

      testManager.addSection(
        'Access token info',
        true,
        `Token received (${token.length} characters): ${maskedToken}`
      );
    }

    // Verify monitoring API access using a Viewer-safe endpoint.
    // Only endpoints available to the Veeam Backup Viewer role are tested here;
    // Admin-only endpoints (e.g. serverInfo) are intentionally not used.
    if (connectionTestResult.authSuccess && connectionTestResult.accessToken) {
      await sleep(200);

      try {
        const jobsEndpoint = `https://${hostname}:${port}${VeeamBREndpoints.buildUrl(VeeamBREndpoints.jobs(), { limit: 1 })}`;
        const jobsResult = await serviceClient.apiTest(
          jobsEndpoint,
          'GET',
          {
            'Authorization': `Bearer ${connectionTestResult.accessToken}`,
            'Accept': 'application/json',
            'x-api-version': VeeamBREndpoints.REST_API_REVISION
          },
          undefined
        );

        if (jobsResult.statusCode && jobsResult.statusCode >= 200 && jobsResult.statusCode < 300) {
          let total: number | undefined;
          try {
            const parsed = JSON.parse(jobsResult.message || '{}');
            total = parsed?.pagination?.total;
          } catch (e) {
            // Ignore parse errors
          }

          testManager.addSection(
            'API monitoring access',
            true,
            total !== undefined
              ? `Monitoring API reachable (jobs available: ${total})`
              : 'Monitoring API reachable'
          );
        } else {
          testManager.addSection(
            'API monitoring access',
            false,
            `Monitoring API request failed: HTTP ${jobsResult.statusCode ?? 'N/A'}: ${jobsResult.error || jobsResult.message || 'Unknown error'}`
          );
        }

      } catch (error: any) {
        testManager.addSection(
          'API monitoring access',
          false,
          `Failed to reach monitoring API: ${error.message}`
        );
      }
    }

    await connectionTestResult.httpClient?.logout();

    this.client.shutdown();

    if (logger) {
      logger.close();
    }
    this.log(`Task '${taskInfo.task}' for ${taskInfo.data.hostalias} is done.`);
  }
}
