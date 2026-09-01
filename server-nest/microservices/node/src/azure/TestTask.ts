import { Task } from "../ts-modules/MicroServiceCore/tasks/Task";
import { TestManager } from '../ts-modules/TestManager';
import { MicroserviceTaskDataDTO } from "@dto/microserviceTaskData.dto";
import { ServiceClient } from "../ts-modules/ServiceClient";
import { AzureProps } from "@xormon/common/hostcfgs/azure.data";
import { Azure, AzureDataType } from "./Azure";
import { TaskData } from "../ts-modules/MicroServiceCore/services/coreRequestHandler/CoreRequestHandler";
import { HwTypeKey } from "@xormon/common/constants/hwTypeKey.constants";
import { ServiceLogger } from "../ts-modules/ServiceLogger";
import { TestSectionDTO } from "@xormon/common/testSection.dto";
export class TestTask extends Task {
  constructor(data: any, client: any) {
    super(data, client);
  }

  /**
   * Executes the test task, iterating over Ceph data and performing connection tests.
   * Sends results as a response after all tests are completed.
   */
  public async execute(): Promise<void> {
    const testManager = new TestManager((section: TestSectionDTO) => {
      this.client.sendResponse(section);
    });
    const azureProps = {
      ...this.data,
      ...this.data.data
    } as AzureProps & MicroserviceTaskDataDTO;
    //console.log('azureProps', cephData)
    this.log(`Task '${azureProps.task}' for ${azureProps.data.hostalias} successfully started.`);

    const logger = new ServiceLogger("azure", azureProps.data.hostcfg_id, azureProps.data.hostalias, true);

    const serviceClient = new ServiceClient(this.client.getClientAddress(), azureProps, logger);

    const fetchtaskHandler = new Azure((this.data as unknown) as TaskData<AzureDataType>, HwTypeKey.AZURE, logger, serviceClient);

    try {
      await fetchtaskHandler.test(testManager);
    } catch (error) {
      testManager.createErrorResponse(error);
    }
    // Close communication with the client
    this.client.shutdown();

    this.log(`Task '${azureProps.task}' for ${azureProps.data.hostalias} is done.`);
  }

}
