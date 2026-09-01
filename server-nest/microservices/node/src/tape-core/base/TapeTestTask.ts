/**
 * Test task for tape library connection testing
 */

import { Task } from "../../ts-modules/MicroServiceCore/tasks/Task";
import { TestManager } from '../../ts-modules/TestManager';
import { ServiceClient } from "../../ts-modules/ServiceClient";
import { ServiceLogger } from "../../ts-modules/ServiceLogger";
import { TapeTaskInfo, TapeLibraryConfig, createTapeLibraryConfig } from "../interfaces/TapeTypes";
import { CollectorFactory } from "./CollectorFactory";
import { UtilityFunctions } from "../../ts-modules/UtilityFunctions";
import { TestSectionDTO } from "@xormon/common/testSection.dto";

/**
 * Helper function to pause execution
 */
function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export class TapeTestTask extends Task {
  constructor(data: any, client: any) {
    super(data, client);
  }

  public async execute(): Promise<void> {
    const taskInfo: TapeTaskInfo = {
      jwt: this.data.jwt,
      task: this.data.task,
      data: createTapeLibraryConfig(this.data.data as TapeLibraryConfig),
    };

    const testManager = new TestManager((section: TestSectionDTO) => {
      this.client.sendResponse(section);
    });

    const logger = new ServiceLogger(
      taskInfo.data.microservice,
      taskInfo.data.hostcfg_id,  // This is already string
      taskInfo.data.hostalias,
      true, // colored output
      taskInfo.data.debug ? taskInfo.data.debug.toString() : undefined // debug level as string
    );

    const serviceClient = new ServiceClient(this.client.getClientAddress(), taskInfo, logger);
    let collector: any = null; // Declare collector in outer scope for cleanup
    //logger.info('Test task for ' + JSON.stringify(taskInfo.data, null, 2));
    this.log(`Test task for ${taskInfo.data.hostalias} successfully started.`);

    try {
      // Determine if this is an SNMP-based device (has snmpPort) or REST API device (has apiPort)
      const isSnmpDevice = taskInfo.data.snmpPort !== undefined && taskInfo.data.snmpPort !== null;

      if (isSnmpDevice) {
        // Test UDP connection for SNMP devices
        const snmpHost = taskInfo.data.snmpHost || taskInfo.data.host;
        const snmpPort = taskInfo.data.snmpPort || 161; // Default SNMP port
        const udpResult = await serviceClient.connTestUDP(snmpHost, snmpPort);

        testManager.addSection(
          'UDP network connection',
          UtilityFunctions.isSuccessStatusCode(udpResult.statusCode),
          UtilityFunctions.isSuccessStatusCode(udpResult.statusCode)
            ? `UDP connection to ${snmpHost}:${snmpPort} is OK`
            : `UDP connection to ${snmpHost}:${snmpPort} failed. Error: ${udpResult.error || udpResult.message || 'Unknown error'}`
        );

        await sleep(200);

        // If UDP failed, no point continuing
        if (!UtilityFunctions.isSuccessStatusCode(udpResult.statusCode)) {
          this.client.shutdown();
          logger.error(`Test task for ${taskInfo.data.hostalias} failed due to UDP connection issues.`);
          return;
        }
      } else {
        // Test TCP connection for REST API devices
        const tcpResult = await serviceClient.connTestTCP(taskInfo.data.host, taskInfo.data.apiPort);

        testManager.addSection(
          'TCP host network connection',
          UtilityFunctions.isSuccessStatusCode(tcpResult.statusCode),
          UtilityFunctions.isSuccessStatusCode(tcpResult.statusCode)
            ? `TCP connection to ${taskInfo.data.host}:${taskInfo.data.apiPort} is OK`
            : `TCP connection to ${taskInfo.data.host}:${taskInfo.data.apiPort} failed. Error: ${tcpResult.error || tcpResult.message || 'Unknown error'}`
        );

        await sleep(200);

        // If TCP failed, no point continuing
        if (!UtilityFunctions.isSuccessStatusCode(tcpResult.statusCode)) {
          this.client.shutdown();
          logger.error(`Test task for ${taskInfo.data.hostalias} failed due to TCP connection issues.`);
          return;
        }
      }

      // Create collector and test authentication
      collector = await CollectorFactory.createCollector(taskInfo, serviceClient, logger);

      try {

        await collector.authenticate();

        // Use appropriate label based on device type
        const authLabel = isSnmpDevice ? 'SNMP connection test' : 'API authentication status';
        const authMessage = isSnmpDevice ? 'SNMP connection is successful' : 'Authentication to API is successful';

        testManager.addSection(
          authLabel,
          true,
          authMessage
        );

        await sleep(200);

        // For SNMP devices, only collect basic library info (fast, no walks)
        // For REST API devices, test full data collection
        if (isSnmpDevice) {
          // Quick test - only get basic library info without walking drives/slots
          try {
            const libraryInfo = await (collector as any).collectLibraryInfo();

            testManager.addSection(
              'Library information',
              true,
              `Successfully retrieved library info:\n` +
              `- Model: ${libraryInfo.model}\n` +
              `- Serial: ${libraryInfo.serialNumber}\n` +
              `- Firmware: ${libraryInfo.firmwareVersion}\n` +
              `${libraryInfo.status ? `- Status: ${libraryInfo.status}` : ''}`
            );
          } catch (error) {
            testManager.addSection(
              'Library information',
              false,
              `Failed to retrieve library information: ${error.message}`
            );
            throw error;
          }
        } else {
          // For REST API devices, test full data collection
          const data = await collector.collectData();

          if (data && data.library) {
            testManager.addSection(
              'Library information',
              true,
              `Successfully retrieved library info:\n` +
              `- Model: ${data.library.model}\n` +
              `- Serial: ${data.library.serialNumber}\n` +
              `- Firmware: ${data.library.firmwareVersion}\n` +
              `- Status: ${data.library.status}`
            );
          } else {
            testManager.addSection(
              'Library information',
              false,
              'Failed to retrieve library information - data collection unsuccessful'
            );
            throw new Error('Data collection failed - unable to retrieve basic library information');
          }
        }

      } catch (error) {
        // Use appropriate label based on device type
        const authLabel = isSnmpDevice ? 'SNMP connection test' : 'API authentication status';
        let authFailMessage = isSnmpDevice
          ? `SNMP connection or data collection failed: ${error.message}`
          : `Authentication failed: ${error.message}`;

        // For SNMP devices, add debug command
        if (isSnmpDevice && collector && typeof collector.getSNMPDebugCommand === 'function') {
          try {
            const snmpCommand = collector.getSNMPDebugCommand();
            authFailMessage += `\n\nTo test SNMP connection manually, run:\n${snmpCommand}`;
          } catch (cmdError) {
            // Silently ignore if command generation fails
            logger.debug(`Could not generate SNMP debug command: ${cmdError.message}`, 1);
          }
        }

        testManager.addSection(
          authLabel,
          false,
          authFailMessage
        );
      }

    } catch (error) {
      logger.error(`Test error: ${error.message}`);
      testManager.addSection(
        'Test Error',
        false,
        `Test failed with error: ${error.message}`
      );
    } finally {
      // Always cleanup collector session/resources with timeout protection
      if (collector) {
        try {
          // Add timeout protection for cleanup (max 5 seconds for tests)
          const cleanupPromise = collector.cleanup();
          const timeoutPromise = new Promise((_, reject) =>
            setTimeout(() => reject(new Error('Test cleanup timeout after 5 seconds')), 5000)
          );

          await Promise.race([cleanupPromise, timeoutPromise]);
          logger?.debug('Test collector cleanup completed successfully', 1);
        } catch (cleanupError) {
          logger?.debug(`Test collector cleanup failed: ${cleanupError.message}`, 1);
          // Don't fail the test due to cleanup errors
        }
      } else {
        // Collector was never created - log this for debugging
        logger?.debug('No test collector to cleanup - collector creation may have failed', 1);
      }

      this.client.shutdown();
      if (logger) {
        logger.close();
      }
      this.log(`Test task for ${taskInfo.data.hostalias} completed.`);
    }
  }
}