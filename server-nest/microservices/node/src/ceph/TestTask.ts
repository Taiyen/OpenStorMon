import { Task } from "../ts-modules/MicroServiceCore/tasks/Task";
import { TestManager } from '../ts-modules/TestManager';
import { MicroserviceTaskDataDTO } from "@dto/microserviceTaskData.dto";
import { RestApiCollectionStrategy } from "./RestApiCollectionStrategy";
import { ServiceClient } from "../ts-modules/ServiceClient";
import { TestSectionDTO } from "@xormon/common/testSection.dto";
import { UtilityFunctions } from "../ts-modules/UtilityFunctions";

// Interfaces for Ceph configurations
interface Ceph {
  host: string;
  alias: string;
}

interface CephProps {
  port: number;
  cephs: Ceph[];
}

/**
 * Class representing a test task that performs connection tests on Ceph nodes.
 * Extends the abstract Task class and implements the execute method.
 */
export class TestTask extends Task {
  constructor(data: any, client: any) {
    super(data, client);
  }

  /**
   * Executes the test task by iterating over Ceph data and performing connection tests.
   * Sends results to the client after each test section is added.
   *
   * @returns A promise that resolves when the task execution is complete.
   */
  public async execute(): Promise<void> {
    // Initialize TestManager with a callback to send data to the client on each added section
    const testManager = new TestManager((section: TestSectionDTO) => {
      this.client.sendResponse(section);
    });

    const cephProps = {
      ...this.data,
      ...this.data.data
    } as CephProps & MicroserviceTaskDataDTO;

    const cephData = cephProps.cephs || [];

    const serviceClient = new ServiceClient(this.client.getClientAddress(), cephProps, null);

    this.log(`Task '${cephProps.task}' for ${cephProps.data.hostalias} successfully started.`);

    // Arrays to store results for API and TCP tests
    const apiTestResults: string[] = [];
    const tcpTestResults: string[] = [];
    let allApiSuccess = [];
    let allTcpSuccess = [];

    // Iterate over each Ceph node and perform TCP tests
    for (const ceph of cephData) {
      const tcpResult = await serviceClient.connTestTCP(ceph.host, cephProps.port);

      tcpTestResults.push(
        UtilityFunctions.isSuccessStatusCode(tcpResult.statusCode)
          ? `TCP connection to ${ceph.host}:${cephProps.port} (${ceph.alias}) is Ok`
          : `TCP connection to ${ceph.host}:${cephProps.port} (${ceph.alias}) failed. Error: ${tcpResult.error || 'Unknown error'}`
      );
      allTcpSuccess.push(UtilityFunctions.isSuccessStatusCode(tcpResult.statusCode));
    }

    // Add TCP test results to the TestManager
    testManager.addSection(
      'TCP host network connection',
      allTcpSuccess.some(item => item === true),
      tcpTestResults.join('\n')
    );

    // Perform API data test and add results to the TestManager
    const checkDataLoaded = await this.checkDataLoaded(cephData.map((ceph) => ceph.host), cephProps.port);
    testManager.addSection(
      'API data test',
      checkDataLoaded.success,
      checkDataLoaded.text
    );

    // Close communication with the client
    this.client.shutdown();

    this.log(`Task '${cephProps.task}' for ${cephProps.data.hostalias} is done.`);
  }

  /**
   * Checks if data has been successfully loaded from the given IP addresses and port.
   *
   * @param ipAddresses - An array of IP addresses to check.
   * @param port - The port number to use for the connection.
   * @returns An object containing a success flag and a text message.
   */
  public async checkDataLoaded(ipAddresses: string[], port: number): Promise<{ success: boolean; text: string }> {
    const strategy = new RestApiCollectionStrategy(ipAddresses, port);
    try {
      const rawData = await strategy.collect();
      const success = rawData !== '';
      const text = success ? 'Data successfully loaded.' : 'Data not loaded.';;
      return { success, text };
    } catch (error) {
      const errorMessage = `Error loading data: ${error.message}`;
      return { success: false, text: errorMessage };
    }
  }

  /**
   * Delays the execution for a specified amount of milliseconds.
   *
   * @param ms - The number of milliseconds to delay.
   * @returns A promise that resolves after the specified delay.
   */
  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}
