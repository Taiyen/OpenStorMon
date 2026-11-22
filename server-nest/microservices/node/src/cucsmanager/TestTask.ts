import { Task } from "../ts-modules/MicroServiceCore/tasks/Task";
import { TestManager } from '../ts-modules/TestManager';
import { DataAvailability, ServiceClient } from "../ts-modules/ServiceClient";
import { ServiceLogger } from "../ts-modules/ServiceLogger";
import { JOB_STATUS } from "@xormon/common/constants/microserviceJob.constants";
import { TestSectionDTO } from "@xormon/common/testSection.dto";
import { UtilityFunctions } from "../ts-modules/UtilityFunctions";
import { CUCSMANAGER } from './CUCSMANAGER';

export class TestTask extends Task {

  constructor(data: any, client: any) {
    super(data, client);
  }

  public async execute(): Promise<void> {
    const testManager = new TestManager((section: TestSectionDTO) => {
      this.client.sendResponse(section);
    });

    const props = {
      ...this.data,
      ...this.data.data
    } as any;

    this.log(`Task '${props.task}' for ${props.data.hostalias} successfully started.`);
    this.log(JSON.stringify({...this.data.data, apiPassword: "[REDACTED}"}));

    const serviceLogger = new ServiceLogger(
      props.data.microservice,
      props.data.hostcfg_id,
      props.data.hostalias,
      true,
      props.data.debug
    );
    const serviceClient = new ServiceClient(this.client.getClientAddress(), props, serviceLogger);
    let status: keyof typeof JOB_STATUS = JOB_STATUS.error;
    try {
      const protocol = props.data.proto ?? "https";
      const port = Number(props.apiPort ?? ((protocol === "https") ? 443 : 80));

      let device = null;

      const runTests = async (tests) => {
        for (const {label, textFn, acceptable, successFn} of tests) {
          const success = await successFn();
          const text = textFn(success);
          testManager.addSections([{
            label,
            success,
            text,
            acceptable,
          }]);
          if (!success && !acceptable) {
            return false;
          }
        };
        return true;
      };

      const pretests = [
        {
          label: "TCP Connection",
          successFn: async () => {
            const tcpResult = await serviceClient.connTestTCP(props.data.apiHost, port);
            return UtilityFunctions.isSuccessStatusCode(tcpResult.statusCode);
          },
          textFn: (success) => `TCP connection to ${protocol}://${props.data.apiHost}:${port} (${props.data.hostalias}) ${
            success ? 'succeeded' : 'failed. Open it on the firewall'
          }.`,
          acceptable: false,
        },
        {
          label: "Login",
          successFn: async () => {
            device = new CUCSMANAGER(props, serviceLogger, serviceClient);
            try {
              await device.login();
            } catch (error) {
              this.log(error);
              return false;
            }
            return true;
          },
          textFn: (success) => `Login with ${props.data.apiUsername} ${success ? 'succeeded' : 'failed'}.`,
          acceptable: false,
        },
      ];

      serviceClient.startJob();
      if (!await runTests(pretests)) {
        return;
      }

      const tests = [
        {
          label: "Test query",
          successFn: async () => {
            try {
              await device.test();
            } catch (error) {
              this.log(error);
              return false;
            }
            return true;
          },
          textFn: (success) => `Test query ${success ? 'succeeded' : 'failed'}.`,
          acceptable: false,
        },
        {
          label: "Logout",
          successFn: async () => {
            try {
              await device.logout();
            } catch (error) {
              this.log(error);
              return false;
            }
            return true;
          },
          textFn: (success) => `Logout ${success ? 'succeeded' : 'failed'}.`,
          acceptable: false,
        },
      ];

      await runTests(tests);

      status = JOB_STATUS.successful;
    } finally {
      serviceClient.endJob(status);
      this.client.shutdown();
      this.log(`Task '${props.task}' for ${props.data.hostalias} is done.`);
    }
  }

}
