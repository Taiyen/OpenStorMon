import { IBMCloudProps } from "@xormon/common/hostcfgs/ibmcloud.data";
import { Task } from "../ts-modules/MicroServiceCore/tasks/Task";
import { TestManager } from '../ts-modules/TestManager';
import { MicroserviceTaskDataDTO } from "@dto/microserviceTaskData.dto";
import { ServiceClient } from "../ts-modules/ServiceClient";
import { ServiceLogger } from "../ts-modules/ServiceLogger";
import { HwTypeKey } from "@xormon/common/constants/hwTypeKey.constants";
import { TaskData } from "../ts-modules/MicroServiceCore/services/coreRequestHandler/CoreRequestHandler";
import { IBMCloud, IBMCloudDataType } from "./IBMCloud";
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

    const ibmcloudProps = {
      ...this.data,
      ...this.data.data
    } as IBMCloudProps & MicroserviceTaskDataDTO;
    //console.log('ibmcloudProps', cephData)
    this.log(`Task '${ibmcloudProps.task}' for ${ibmcloudProps.data.hostalias} successfully started.`);

    const logger = new ServiceLogger("ibmcloud", ibmcloudProps.data.hostcfg_id, ibmcloudProps.data.hostalias, true);

    const serviceClient = new ServiceClient(this.client.getClientAddress(), ibmcloudProps, logger);

    const fetchtaskHandler = new IBMCloud((this.data as unknown) as TaskData<IBMCloudDataType>, HwTypeKey.IBMCLOUD, logger, serviceClient);

    try {
      await fetchtaskHandler.test(testManager);
    } catch (error) {
      testManager.createErrorResponse(error);
    }

    // Close communication with the client
    this.client.shutdown();


    this.log(`Task '${ibmcloudProps.task}' for ${ibmcloudProps.data.hostalias} is done.`);
  }

}
