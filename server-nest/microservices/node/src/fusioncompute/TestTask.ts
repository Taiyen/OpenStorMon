import { Task } from "../ts-modules/MicroServiceCore/tasks/Task";
import { TestManager } from '../ts-modules/TestManager';
import { MicroserviceTaskDataDTO } from "@dto/microserviceTaskData.dto";
import { ServiceClient } from "../ts-modules/ServiceClient";
import { ServiceLogger } from "../ts-modules/ServiceLogger";
import { TestSectionDTO } from "@xormon/common/testSection.dto";
import { UtilityFunctions } from "../ts-modules/UtilityFunctions";
import { FusionCompute, FUSIONCOMPUTE_API_VERSION, FUSIONCOMPUTE_USER_TYPE } from "./FusionCompute";
import { FusioncomputeProps } from '@xormon/common/hostcfgs/fusioncompute.data';
import { JOB_STATUS } from "@dto/constants/microserviceJob.constants";

export class TestTask extends Task {

  private serviceClient: ServiceClient;

  constructor(data: any, client: any) {
    super(data, client);
  }

  public async execute(): Promise<void> {
    let status: keyof typeof JOB_STATUS = JOB_STATUS.successful;

    const testManager = new TestManager((section: TestSectionDTO) => {
      this.client.sendResponse(section);
    });
    const fusioncomputeProps = {
      ...this.data,
      ...this.data.data
    } as FusioncomputeProps & MicroserviceTaskDataDTO;

    this.log(`Task '${fusioncomputeProps.task}' for ${fusioncomputeProps.data.hostalias} successfully started.`);

    const logger = new ServiceLogger("fusioncompute", fusioncomputeProps.data.hostcfg_id, fusioncomputeProps.data.hostalias, true);
    this.serviceClient = new ServiceClient(this.client.getClientAddress(), fusioncomputeProps, logger);
    this.serviceClient.startJob();

    try {
      // Test TCP
      const tcpResult = await this.serviceClient.connTestTCP(fusioncomputeProps.host, +fusioncomputeProps.port);

      testManager.addSection(
        "TCP host network connection",
        UtilityFunctions.isSuccessStatusCode(tcpResult.statusCode),
        UtilityFunctions.isSuccessStatusCode(tcpResult.statusCode)
          ? `TCP connection to ${fusioncomputeProps.host} is Ok`
          : `TCP connection to ${fusioncomputeProps.host} failed. Error: ${tcpResult.error || tcpResult.message || "Unknown error"}`
      );

      // Data test
      const fusioncompute = new FusionCompute(
        fusioncomputeProps.username,
        fusioncomputeProps.password,
        fusioncomputeProps.host,
        fusioncomputeProps.protocol,
        fusioncomputeProps.data.hostcfg_id,
        +fusioncomputeProps.port,
        FUSIONCOMPUTE_USER_TYPE,
        FUSIONCOMPUTE_API_VERSION,
      );

      try {
        await fusioncompute.auth();
        testManager.addSection(
          "API authorization",
          true,
          `Successfully authorized to ${fusioncomputeProps.protocol}://${fusioncomputeProps.host}/`
        );

        const sites = await fusioncompute.listSites();
        if (sites.length > 0) {
          testManager.addSection(
            "API Data",
            true,
            `Successfully fetched data for ${sites.length} site(s).`
          );
        } else {
          testManager.addSection("API Data", false, `No sites returned from the API.`);
        }
      } catch (error) {
        testManager.addSection(
          "API authorization",
          false,
          `Failed to authorize/fetch data from the API. Error: ${error.message}`,
        );
      }

    } catch (error) {
      status = JOB_STATUS.error;
      testManager.createErrorResponse(error);
    } finally {
      this.serviceClient.endJob(status);
      this.log(`Task '${fusioncomputeProps.task}' for ${fusioncomputeProps.data.hostalias} is done.`);
      this.client.shutdown();
    }
  }
}
