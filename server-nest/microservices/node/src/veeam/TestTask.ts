import { Task } from "../ts-modules/MicroServiceCore/tasks/Task";
import { TestManager } from '../ts-modules/TestManager';
import { MicroserviceTaskDataDTO } from "@dto/microserviceTaskData.dto";
import { ServiceClient } from "../ts-modules/ServiceClient";
import { TestSectionDTO } from "@xormon/common/testSection.dto";
import { UtilityFunctions } from "../ts-modules/UtilityFunctions";
import { ApiServiceHandler } from "./ApiServiceHandler";
import { ServiceLogger } from "../ts-modules/ServiceLogger";
import { ApiVersion, TaskInfo, VeeamProps } from './Types';
import { RequestMethod } from "@xormon/request/request.builder";
import { VmBackupJob, VmReplicationJob } from "./api/v2.2"
import { getSchemaMappingForVersion } from "./factories/schemaFactory";
import { ApiServiceConfig } from "./ApiServiceConfig";
import { MetricsAggregatorFactory } from "./factories/MetricsAggregatorFactory";
import { schemaMappingV22 } from './api/v2.2/schemaMapping';
import { ConnectionTester } from "./helpers/ConnectionTester";

/**
 * Helper function to pause execution for a specified time
 * @param ms - Number of milliseconds to wait
 */
function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Interface for detailed error information from API calls
 */
interface EndpointTestError {
  url: string;
  method: string;
  statusCode?: number;
  errorMessage: string;
  errorDetails?: any;
}

/**
 * Class representing a test task that performs connection tests on Veeam nodes.
 * Extends the abstract Task class and implements the execute method.
 */
export class TestTask extends Task {
  constructor(data: any, client: any) {
    super(data, client);
  }

  /**
   * Executes the test task by iterating over Veeam data and performing connection tests.
   * Sends results to the client after each test section is added.
   *
   * @returns A promise that resolves when the task execution is complete.
   */
  public async execute(): Promise<void> {
    const taskInfo: TaskInfo = {
      jwt: this.data.jwt,
      task: this.data.task,
      data: this.data.data as VeeamProps,
    };

    taskInfo.data.apiVersion = "v2.2";

    const testManager = new TestManager((section: TestSectionDTO) => {
      this.client.sendResponse(section);
    });

    const logger = new ServiceLogger(
      taskInfo.data.microservice,
      taskInfo.data.hostcfg_id,
      taskInfo.data.hostalias,
      true, // colored output
      taskInfo.data.debug // debug level
    );

    const serviceClient = new ServiceClient(this.client.getClientAddress(), taskInfo, logger);

    this.log(`Task '${taskInfo.task}' for ${taskInfo.data.hostalias} successfully started.`);

    // Perform connection tests using shared utility
    const connectionTestResult = await ConnectionTester.performConnectionTests(
      serviceClient,
      taskInfo,
      logger
    );

    // Add TCP test results to the TestManager
    testManager.addSection(
      'TCP host network connection',
      connectionTestResult.tcpSuccess,
      connectionTestResult.tcpMessage
    );

    await sleep(200);

    // Add API authorization test results to the TestManager
    testManager.addSection(
      'API authorization status',
      connectionTestResult.authSuccess,
      connectionTestResult.authMessage
    );

    // If authorization failed, we can't continue with the tests
    if (!connectionTestResult.authSuccess) {
      this.client.shutdown();
      this.log(`Task '${taskInfo.task}' for ${taskInfo.data.hostalias} failed due to authorization issues.`);
      return;
    }

    // Extract the token (already extracted in ConnectionTester if available)
    const token = connectionTestResult.token;

    if (!token) {
      logger.error('Token not available despite successful authorization');
      this.client.shutdown();
      this.log(`Task '${taskInfo.task}' for ${taskInfo.data.hostalias} failed - token not received.`);
      return;
    }

    // Show shortened version of the token for better overview
    const tokenPrefix = token.substring(0, 10);
    const tokenSuffix = token.substring(token.length - 10);
    const maskedToken = `${tokenPrefix}...${tokenSuffix}`;

    await sleep(200);

    testManager.addSection(
      'Token info',
      true,
      `Token received (${token.length} characters): ${maskedToken}`
    );

    // Test all endpoints defined in schemaMappingV22
    let successfulTests = 0;
    let failedTests = 0;
    const failedEndpoints: string[] = [];
    const endpointErrors: EndpointTestError[] = [];

    // Get the total number of endpoints
    const endpoints = Object.entries(schemaMappingV22);
    const totalEndpoints = endpoints.length;

    //this.log(`Starting tests for ${totalEndpoints} endpoints. Adding delay between requests to avoid overwhelming the server.`);

    for (const [key, endpoint] of endpoints) {
      const url = `https://${taskInfo.data.host}:${taskInfo.data.apiPort}/api/${taskInfo.data.apiVersion}${endpoint.url}`;
      const method = endpoint.method;

      try {
        //this.log(`Testing endpoint: ${url}`);
        const apiResult = await serviceClient.apiTest(url, method, {
          'Authorization': `Bearer ${token}`
        });
        const success = UtilityFunctions.isSuccessStatusCode(apiResult.statusCode);

        if (success) {
          successfulTests++;
        } else {
          failedTests++;
          failedEndpoints.push(url);

          //this.log(`Endpoint failed: ${url} with status ${apiResult.statusCode}`);

          // Parse and collect detailed error information
          let errorDetails: Record<string, any> = {
            message: apiResult.message || 'No error message',
            statusCode: apiResult.statusCode
          };

          try {
            if (apiResult.error) {
              //this.log(`Error from ${url}: ${apiResult.error}`);

              try {
                const parsedError = JSON.parse(apiResult.error);

                errorDetails = {
                  ...errorDetails,
                  code: parsedError.code,
                  message: parsedError.message || errorDetails.message,
                  statusMessage: parsedError.statusMessage
                };
              } catch (parseErr) {

                errorDetails.rawError = apiResult.error;
              }
            }
          } catch (err) {
            errorDetails.parseError = `Error while handling error: ${err.message}`;
          }

          endpointErrors.push({
            url,
            method,
            statusCode: apiResult.statusCode,
            errorMessage: errorDetails.message || apiResult.message || 'No error message',
            errorDetails
          });
        }
      } catch (error) {
        failedTests++;
        failedEndpoints.push(url);

        //this.log(`Exception for ${url}: ${error.message}`);

        // Collect error details for exceptions
        const errorDetails = {
          message: error.message || 'Unknown error',
          code: error.code || 'UNKNOWN_ERROR'
        };

        endpointErrors.push({
          url,
          method,
          errorMessage: error.message || 'Unknown error',
          errorDetails
        });
      }
    }

    // Create detailed error report for failed endpoints
    if (endpointErrors.length > 0) {
      // Log detailed errors instead of showing in UI section
      logger.info(`Failed endpoints (${endpointErrors.length}/${totalEndpoints}):`);

      // Process each error and log details
      for (const error of endpointErrors) {
        try {
          // Log basic error info
          logger.info(`\n- URL: ${error.url || 'N/A'}`);
          logger.info(`  Method: ${error.method || 'N/A'}`);
          logger.info(`  Status: ${error.statusCode || 'N/A'}`);
          logger.error(`  Error: ${error.errorMessage || 'Unknown error'}`);

          // Process error details safely
          if (error.errorDetails) {
            logger.info('  Details:');

            const details = error.errorDetails;

            // Handle string error details
            if (typeof details === 'string') {
              logger.error(`    Raw Error: ${details}`);
            }
            // Handle object error details
            else if (typeof details === 'object') {
              // Log specific fields if they exist
              if (details.code) logger.info(`    - Code: ${details.code}`);
              if (details.message) logger.error(`    - Message: ${details.message}`);
              if (details.statusCode) logger.info(`    - Status Code: ${details.statusCode}`);
              if (details.statusMessage) logger.info(`    - Status Message: ${details.statusMessage}`);
              if (details.parseError) logger.error(`    - Parse Error: ${details.parseError}`);

              // Try to stringify the object for complete logging
              try {
                const detailsStr = JSON.stringify(details, null, 2);
                if (detailsStr && detailsStr !== '{}') {
                  logger.debug(`    - Full details: ${detailsStr}`, 1);
                }
              } catch (err) {
                logger.error(`    - Error serializing details: ${err.message || 'Unknown error'}`);
              }
            }
          }
        } catch (err) {
          // Catch any unexpected errors during error processing
          logger.error(`Error while processing error entry: ${err.message || 'Unknown error'}`);
        }
      }

      // Just log the summary without creating a UI section
      logger.info(`\nEndpoint testing summary: ${successfulTests} successful, ${failedTests} failed out of ${totalEndpoints} total endpoints.`);
    }

    // Response on localhost is too fast, so we need to add a delay
    // We need to provide time for the backend to send all outputs
    await sleep(200);
    // Summary of endpoint tests
    const summaryMessage = `\nTotal endpoints tested: ${successfulTests + failedTests}\nSuccessful: ${successfulTests}\nFailed: ${failedTests}\n  ${failedEndpoints.length > 0 ? 'Failed Endpoints:\n' + failedEndpoints.map(url => ` - ${url}`).join('\n') : ''}`;

    testManager.addSection(
      'Endpoint Test Summary',
      true,
      summaryMessage,
      true
    );


    this.client.shutdown();

    if (logger) {
      logger.close();
    }
    this.log(`Task '${taskInfo.task}' for ${taskInfo.data.hostalias} is done.`);
  }
}