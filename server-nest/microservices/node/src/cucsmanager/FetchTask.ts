import { Task } from "../ts-modules/MicroServiceCore/tasks/Task";
import { DataAvailability, ServiceClient } from "../ts-modules/ServiceClient";
import { ServiceLogger } from "../ts-modules/ServiceLogger";
import { JOB_STATUS } from "@xormon/common/constants/microserviceJob.constants";
import { CUCSMANAGER } from './CUCSMANAGER';

export class FetchTask extends Task {

  constructor(data: any, client: any) {
    super(data, client);
  }

  public async execute(): Promise<void> {
    const props = {
      ...this.data,
      ...this.data.data
    } as any;

    this.log(`Task '${props.task}' for ${props.data.hostalias} successfully started.`);

    const serviceLogger = new ServiceLogger(
      props.data.microservice,
      props.data.hostcfg_id,
      props.data.hostalias,
      true,
      props.data.debug
    );
    const serviceClient = new ServiceClient(this.client.getClientAddress(), props, serviceLogger);
    serviceClient.startJob();
    let status: keyof typeof JOB_STATUS = JOB_STATUS.error;

    const device = new CUCSMANAGER(props, serviceLogger, serviceClient);
    let loggedIn = false;
    try {
      try {
        await device.login();
        loggedIn = true;
        serviceClient.isConnected(true, 'Login successful');
      } catch (err) {
        serviceClient.isConnected(false, `Login failed: ${err.message}`);
        serviceClient.hasData(DataAvailability.Unknown, 'No data available due to connection issues');
        throw err;
      }
      if (loggedIn) {
        try {
          await device.collect();
          serviceClient.hasData(DataAvailability.Yes);
          status = JOB_STATUS.successful;
        } catch (err) {
          serviceClient.hasData(DataAvailability.No, err.message);
          throw err;
        }
      }
    } finally {
      try {
        if (loggedIn) {
          await device.logout();
        }
      } catch (err) {
        status = JOB_STATUS.error;
        serviceLogger.error("Couldn't log out.");
        serviceLogger.debug(err.message);
      } finally {
        serviceClient.endJob(status);
        this.client.shutdown();
        this.log(`Task '${props.task}' for ${props.data.hostalias} is done.`);
      }
    }
  }

}