import { TestManager } from '../ts-modules/TestManager';
import { DataAvailability, ServiceClient } from "../ts-modules/ServiceClient";
import { ServiceLogger } from "../ts-modules/ServiceLogger";
import { JOB_STATUS } from "@xormon/common/constants/microserviceJob.constants";
import { TestSectionDTO } from "@xormon/common/testSection.dto";
import { UtilityFunctions } from "../ts-modules/UtilityFunctions";
import * as utils from "./utils";

function getUserFriendlyErrorMessage(message) {
  const jsonify = (arg) => (typeof arg === "string") ? JSON.parse(arg) : arg;
  try {
    const json = jsonify(message);
    const data = jsonify(json.data);
    const paths = [
      ["error", "@Message.ExtendedInfo", "0", ["Message", "MessageID"]],
      ["error", "message"],
      ["message"],
    ];
    const extracted = utils.tryExtract(data, { message: paths }).message;
    if (extracted) {
      return extracted;
    }
    return (typeof json?.status === "number") ? `HTTP ${json.status}` : message;
  } catch (err) {
    return message;
  }
}

export async function test(task, redfishClass) {
  const testManager = new TestManager((section: TestSectionDTO) => {
    task.client.sendResponse(section);
  });

  const props = {
    ...task.data,
    ...task.data.data
  } as any;

  task.log(`Task '${props.task}' for ${props.data.hostalias} successfully started.`);
  task.log(JSON.stringify({...task.data.data, apiPassword: "[REDACTED}"}));

  const serviceLogger = new ServiceLogger(
    props.data.microservice,
    props.data.hostcfg_id,
    props.data.hostalias,
    true, // colored output
    props.data.debug // debug level
  );
  const serviceClient = new ServiceClient(task.client.getClientAddress(), props, serviceLogger);
  let status: keyof typeof JOB_STATUS = JOB_STATUS.error;
  try {
    const protocol = props.data.proto ?? "https";
    const port = Number(props.apiPort ?? ((protocol === "https") ? 443 : 80));

    let redfishDevice = null;
    let loginError: Error | undefined;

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
          redfishDevice = new redfishClass(props, serviceLogger, serviceClient);
          loginError = undefined;
          try {
            await redfishDevice.login();
          } catch (error) {
            task.log(error);
            loginError = error;
            return false;
          }
          return true;
        },
        textFn: (success) => `Login with ${props.data.apiUsername} ${success ? 'succeeded' : 'failed'}.${
          (!success && loginError?.message) ? ` ${getUserFriendlyErrorMessage(loginError.message)}` : ""
        }`,
        acceptable: false,
      },
    ];

    serviceClient.startJob();
    if (!await runTests(pretests)) {
      return;
    }

    const tests = [
      ...(await redfishDevice.getTests(task)),
      {
        label: "Logout",
        successFn: async () => {
          try {
            await redfishDevice.logout();
          } catch (error) {
            task.log(error);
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
  } catch (err) {
    serviceLogger.error(err.message);
    status = JOB_STATUS.error;
  } finally {
    serviceClient.endJob(status);
    task.client.shutdown();
    task.log(`Task '${props.task}' for ${props.data.hostalias} is done.`);
  }
}

export async function fetch(task, redfishClass, taskKeys?: string[]) {
  const props = {
    ...task.data,
    ...task.data.data
  } as any;

  task.log(`Task '${props.task}' for ${props.data.hostalias} successfully started.`);

  const serviceLogger = new ServiceLogger(
    props.data.microservice,
    props.data.hostcfg_id,
    props.data.hostalias,
    true, // colored output
    props.data.debug // debug level
  );
  const serviceClient = new ServiceClient(task.client.getClientAddress(), props, serviceLogger);
  serviceClient.startJob();
  let status: keyof typeof JOB_STATUS = JOB_STATUS.error;

  const redfishDevice = new redfishClass(props, serviceLogger, serviceClient);
  let loggedIn = false;
  try {
    try {
      await redfishDevice.login();
      loggedIn = true;
      serviceClient.isConnected(true, 'Login successful');
    } catch (err) {
      serviceClient.isConnected(false, `Login failed: ${getUserFriendlyErrorMessage(err.message)}`);
      serviceClient.hasData(DataAvailability.Unknown, 'No data available due to connection issues');
      throw err;
    }
    if (loggedIn) {
      try {
        await redfishDevice.start(taskKeys);
        serviceClient.hasData(DataAvailability.Yes);
        status = JOB_STATUS.successful;
      } catch (err) {
        serviceClient.hasData(DataAvailability.No, getUserFriendlyErrorMessage(err.message));
        throw err;
      }
    }
  } catch (err) {
    serviceLogger.error(err.message);
    status = JOB_STATUS.error;
  } finally {
    try {
      if (loggedIn) {
        await redfishDevice.logout();
      }
    } catch (err) {
      status = JOB_STATUS.error;
      serviceLogger.error("Couldn't log out.");
      serviceLogger.debug(err.message);
    } finally {
      serviceClient.endJob(status);
      task.client.shutdown();
      task.log(`Task '${props.task}' for ${props.data.hostalias} is done.`);
    }
  }
}