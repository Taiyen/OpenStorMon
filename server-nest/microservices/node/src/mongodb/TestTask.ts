import { Task } from "../ts-modules/MicroServiceCore/tasks/Task";
import { TestManager } from '../ts-modules/TestManager';
import { MicroserviceTaskDataDTO } from "@dto/microserviceTaskData.dto";
import { ServiceClient } from "../ts-modules/ServiceClient";
import { MongodbProps } from "@xormon/common/hostcfgs/mongodb.data";
import { Mongodb, MongodbDataType } from "./Mongodb";
import { TaskData } from "../ts-modules/MicroServiceCore/services/coreRequestHandler/CoreRequestHandler";
import { HwTypeKey } from "@xormon/common/constants/hwTypeKey.constants";
import { ServiceLogger } from "../ts-modules/ServiceLogger";
import { TestSectionDTO } from "@xormon/common/testSection.dto";
import { UtilityFunctions } from "../ts-modules/UtilityFunctions";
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
    const mongodbProps = {
      ...this.data,
      ...this.data.data
    } as MongodbProps & MicroserviceTaskDataDTO;
    //console.log('mongodbProps', cephData)
    this.log(`Task '${mongodbProps.task}' for ${mongodbProps.data.hostalias} successfully started.`);

    const logger = new ServiceLogger("mongodb", mongodbProps.data.hostcfg_id, mongodbProps.data.hostalias, true);

    const serviceClient = new ServiceClient(this.client.getClientAddress(), mongodbProps, logger);

    const fetchtaskHandler = new Mongodb((this.data as unknown) as TaskData<MongodbDataType>, HwTypeKey.AZURE, logger, serviceClient);

    try {
      await fetchtaskHandler.test(testManager);
    } catch (error) {
      testManager.createErrorResponse(error);
    }
    // Close communication with the client
    this.client.shutdown();

    this.log(`Task '${mongodbProps.task}' for ${mongodbProps.data.hostalias} is done.`);
  }

}
