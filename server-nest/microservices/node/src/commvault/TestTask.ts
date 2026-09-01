import { Task } from "../ts-modules/MicroServiceCore/tasks/Task";
import { TestManager } from '../ts-modules/TestManager';
import { ServiceClient } from "../ts-modules/ServiceClient";
import { TestSectionDTO } from "@xormon/common/testSection.dto";
import { UtilityFunctions } from "../ts-modules/UtilityFunctions";
import { ServiceLogger } from "../ts-modules/ServiceLogger";
import { TaskInfo, CommvaultProps, CustomerManagedLoginResponse } from './Types';
import { ConnectionTester } from "./helpers/ConnectionTester";

/**
 * Helper function to pause execution for a specified time
 * @param ms - Number of milliseconds to wait
 */
function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Class representing a test task that performs connection tests on Commvault.
 * Extends the abstract Task class and implements the execute method.
 */
export class TestTask extends Task {
  constructor(data: any, client: any) {
    super(data, client);
  }

  /**
   * Executes the test task by performing connection tests.
   * Sends results to the client after each test section is added.
   *
   * @returns A promise that resolves when the task execution is complete.
   */
  public async execute(): Promise<void> {
    const taskInfo: TaskInfo = {
      jwt: this.data.jwt,
      task: this.data.task,
      data: this.data.data as CommvaultProps,
    };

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
    const authHeaders = connectionTestResult.authHeaders;
    const loginDetails = connectionTestResult.loginDetails;
    const deploymentType = taskInfo.data.deploymentType || 'on_premises';
    const authType = taskInfo.data.authType || 'username_password';

    await sleep(200);

    // Display authentication type information
    testManager.addSection(
      'Authentication configuration',
      true,
      `Deployment: ${deploymentType === 'saas' ? 'SaaS (Cloud)' : 'Customer Managed (On-Premises)'}, Auth Method: ${authType === 'token' ? 'Long-life Token' : 'Username/Password'}`
    );

    if (authHeaders) {
      await sleep(200);

      testManager.addSection(
        'Authentication headers',
        true,
        `Header: ${authHeaders.headerName}, Value format: ${authHeaders.headerValue.substring(0, 30)}...`
      );
    }

    if (token) {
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
    }

    // For Customer Managed with username/password, show detailed login information
    if (deploymentType === 'on_premises' && authType === 'username_password' && loginDetails) {
      const cmDetails = loginDetails as CustomerManagedLoginResponse;

      if (cmDetails.userName) {
        await sleep(200);

        let detailsMessage = `User: ${cmDetails.userName}`;
        if (cmDetails.smtpAddress) {
          detailsMessage += `, Email: ${cmDetails.smtpAddress}`;
        }
        if (cmDetails.userGUID) {
          detailsMessage += `, GUID: ${cmDetails.userGUID}`;
        }

        testManager.addSection(
          'User information',
          true,
          detailsMessage
        );
      }

      // Account security status
      await sleep(200);

      const securityItems = [];
      securityItems.push(`Account locked: ${cmDetails.isAccountLocked ? 'YES' : 'No'}`);

      if (cmDetails.isAccountLocked && cmDetails.remainingLockTime) {
        securityItems.push(`Remaining lock time: ${cmDetails.remainingLockTime} seconds`);
      }

      securityItems.push(`Login attempts: ${cmDetails.loginAttempts || 0}`);
      securityItems.push(`Force password change: ${cmDetails.forcePasswordChange ? 'YES' : 'No'}`);

      testManager.addSection(
        'Account security status',
        !cmDetails.isAccountLocked && !cmDetails.forcePasswordChange,
        securityItems.join(', ')
      );

      // Organization information
      if (cmDetails.company || cmDetails.ownerOrganization) {
        await sleep(200);

        let orgMessage = '';
        if (cmDetails.company) {
          orgMessage += `Company: ${cmDetails.company.providerDomainName || 'N/A'}`;
        }
        if (cmDetails.ownerOrganization && cmDetails.ownerOrganization.providerDomainName !== cmDetails.company?.providerDomainName) {
          orgMessage += `, Owner Org: ${cmDetails.ownerOrganization.providerDomainName}`;
        }

        if (orgMessage) {
          testManager.addSection(
            'Organization information',
            true,
            orgMessage
          );
        }
      }

      // Check for errors in response
      if (cmDetails.errList && cmDetails.errList.length > 0) {
        await sleep(200);

        const errors = cmDetails.errList.map(err => err.errLogMessage).join('; ');
        testManager.addSection(
          'Login warnings/errors',
          false,
          errors
        );
      }
    }

    this.client.shutdown();

    if (logger) {
      logger.close();
    }
    this.log(`Task '${taskInfo.task}' for ${taskInfo.data.hostalias} is done.`);
  }
}

