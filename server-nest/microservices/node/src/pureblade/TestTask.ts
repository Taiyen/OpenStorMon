import { Task } from "../ts-modules/MicroServiceCore/tasks/Task";
import { TestManager } from '../ts-modules/TestManager';
import { MicroserviceTaskDataDTO } from "@dto/microserviceTaskData.dto";
import { TestSectionDTO } from "@xormon/common/testSection.dto";
import { DataProcessor } from "./DataProcessor";
import { ServiceClient } from "../ts-modules/ServiceClient";
import { ServiceLogger } from "../ts-modules/ServiceLogger";
import { UtilityFunctions } from "../ts-modules/UtilityFunctions";

/**
 * Class representing a test task that performs connection tests on Pure nodes.
 * Extends the abstract Task class and implements the execute method.
 */
export class TestTask extends Task {
  constructor(data: any, client: any) {
    super(data, client);
  }

  /**
   * Executes the test task by iterating over Pure data and performing connection tests.
   * Sends results to the client after each test section is added.
   *
   * @returns A promise that resolves when the task execution is complete.
   */
  public async execute(): Promise<void> {
    // Initialize TestManager with a callback to send data to the client on each added section
    const testManager = new TestManager((section: TestSectionDTO) => {
      this.client.sendResponse(section);
    });

    const pureBladeProps = {
      ...this.data,
      ...this.data.data
    } as MicroserviceTaskDataDTO;

    const serviceClient = new ServiceClient(this.client.getClientAddress(), pureBladeProps, null);

    this.log(`Task '${pureBladeProps.task}' for ${pureBladeProps.data.hostalias} successfully started.`);
    const dataProcessor = new DataProcessor(pureBladeProps, null);

    // tcp test
    const apiPort = (pureBladeProps.data as any).apiPort || 443;
    const tcpResult = await serviceClient.connTestTCP(pureBladeProps.data.apiHost, apiPort);
    if ( UtilityFunctions.isSuccessStatusCode(tcpResult.statusCode )) {
      testManager.addSection('TCP host network connection', true, `Connection to ${pureBladeProps.data.apiHost} on port ${apiPort} is successful.`);
    } else {
      testManager.addSection('TCP host network connection', false, `Connection to ${pureBladeProps.data.apiHost} on port ${apiPort} failed.`);
      this.terminateTask();
    }
    // api version test
    try {
      const apiVersion = await dataProcessor.fetchApiVersion();
      testManager.addSection("API Test version", true, `Version of API is ${apiVersion}.`);
    } catch (error) {
      console.log(error)
      testManager.addSection("API Test version", false, "Version of API is unknown.");
      this.terminateTask();
    }
    // token login test
    try {
      await dataProcessor.login();
      testManager.addSection("API Token", true, "Token OK");
    } catch (error) {
      console.log(error);
      testManager.addSection("API Token", false, error instanceof Error ? error.message : "Token ERROR");
      this.terminateTask();
    }
    // array response test
    const arrays = await dataProcessor.setArrays();

    if (arrays && Object.keys(arrays).length > 0) {
      const arrayInfo = Object.values(arrays).map((array: any) => {
        return `
        Name: ${array.name}
        ID: ${array.id}
        Serial: ${array.serial}
        Version: ${array.version}
        `;
      }).join("\n");

      testManager.addSection(
        'Array Information',
        true,
        arrayInfo
      );
      const hasPerfData = Object.values(arrays).some((array: any) => array.perf);
      if (hasPerfData) {
        testManager.addSection('Performance data', true, `Performance data OK`);
      } else {
        testManager.addSection('Performance data', false, `Performance data ERROR`);
        this.terminateTask();
      }
    } else {
      testManager.addSection(
        'Array Information',
        false,
        'No array data found or failed to fetch arrays.'
      );
      this.terminateTask();
    }
    // logout
    try {
      await dataProcessor.logout();
    } catch (error) {
      console.log(error);
    }

    // Close communication with the client
    this.terminateTask();
    this.log(`Task '${pureBladeProps.task}' for ${pureBladeProps.data.hostalias} is done.`);
  }

  private terminateTask(): void {
    this.client.shutdown();
  }
}