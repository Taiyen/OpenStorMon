import { WebsocketGrafanaData, WebsocketLicenseData, WebsocketSessionTimeoutData } from "@xormon/common/websocketMessage.dto";
import { Microservice } from "../microservices/Microservice";
import { App } from "./App";

export interface PM2ServiceDefinition {
  name: string;
  script: string;
  cwd?: string;
  error_file: string;
  out_file: string;
  interpreter?: string;
  log_date_format?: string;
  interpreter_args?: string;
  restart_delay?: number;
  env?: {};
}

export interface PM2ServiceInfo {
  active: boolean;
  pid: number;
  version: string;
  monitor: {
    memory_byte: number;
    cpu_percent: number;
  }
}

export interface PM2Raw {
  name: string;
  pid: number;
  pm_id: number;
  monit: {
    memory: number;
    cpu: number;
  }
  pm2_env: {
    status: string;
    instances: number;
    pm_uptime: number;
    version: string;
  }
}

export interface PM2Message {
  id: string;
  type: string;
  data: PM2MessageData | PM2TaskMessageData;
  topic: string;
}

export interface PM2MessageData {
  action: string;
  data?: WebsocketLicenseData | WebsocketGrafanaData | WebsocketSessionTimeoutData;
  userId?: number;
  excludeWsToken?: string;
}

export interface PM2TaskMessageData extends PM2MessageData {
  taskPayload: any;
  taskType: string;
  number_of_items?: number;
}

export class PM2 {

  private static pm2 = require('pm2');
  private static jwt = require('jsonwebtoken');

  static async describeService(name: string): Promise<PM2ServiceInfo> {
    const service = await this.describeServiceCall(name);
    if (service && service[0]) {
      return {
        active: service[0].pm2_env.status === 'online' ? true : false,
        pid: service[0].pid,
        version: service[0].pm2_env.version,
        monitor: {
          memory_byte: service[0].monit.memory,
          cpu_percent: service[0].monit.cpu,
        }
      }
    } else {
      return {
        active: false,
        pid: null,
        version: null,
        monitor: {
          memory_byte: null,
          cpu_percent: null,
        }
      }
    }
  }

  static async startService(service: string) {
    return new Promise((resolve, reject) => {
      this.pm2.start(service, (err, proc) => {
        if (err) {
          reject(err);
        }
        resolve(proc);
      });
    });
  }

  static async stopService(service: string) {
    return new Promise((resolve, reject) => {
      this.pm2.stop(service, (err, proc) => {
        if (err) {
          reject(err);
        }
        resolve(proc);
      });
    });
  }

  static async restartService(service: string) {
    return new Promise((resolve, reject) => {
      this.pm2.restart(service, (err, proc) => {
        if (err) {
          reject(err);
        }
        resolve(proc);
      });
    });
  }

  static async deleteService(service: string) {
    return new Promise((resolve, reject) => {
      this.pm2.delete(service, (err, proc) => {
        if (err) {
          reject(err);
        }
        resolve(proc);
      });
    });
  }

  static async listServices(): Promise<PM2Raw[]> {
    return new Promise((resolve, reject) => {
      this.pm2.list((err, res) => {
        if (err) {
          reject(err);
        }
        resolve(res);
      });
    });
  }

  static async describeServiceCall(name: string): Promise<PM2Raw[]> {
    return new Promise((resolve, reject) => {
      this.pm2.describe(name, (err, proc) => {
        if (err) {
          reject(err);
        }
        resolve(proc);
      });
    });
  }

  static async subscribeRestartListener() {
    return new Promise((resolve, reject) => {
      resolve(true); // TEMP DISABLE TODO: dunno what my Gs
      this.pm2.launchBus((err, bus) => {
        if (err) {
          reject(err);
        }
        console.log('[PM2 Subscriber] Restart listener subscribed');
        bus.on('process:event', async (data: any) => {
          if (data.event === 'online') {
            const service = Microservice.list().find(s => s.microservice === data.process.name);
            if (service && service.needConf) {
              console.log(`[PM2 Subscriber] Conf process started: ${data.process.name} (ID: ${data.process.pm_id})`);
              //send data to the service
              const ms = new Microservice();
              await ms.init(service.microservice);
              setTimeout(async () => {
                let token = await this.jwt.sign({ microservice: ms.microservice }, App.getSecret());
                let message = {
                  jwt: token,
                  microservice: ms.microservice
                };
                console.log(`[PM2 Subscriber] Sending configuration to ${ms.microservice}`);
                try {
                  await ms.sendData(JSON.stringify(message));
                } catch (error) {
                  console.error('[' + ms.microservice + '] unable to send configuration');
                  console.error(error);
                }
              }, 3000);
            }
          }
        });
        resolve(bus);
      });
    });
  }

  static async registerService(data: JSON | PM2ServiceDefinition) {
    return new Promise((resolve, reject) => {
      this.pm2.start({
        restart_delay: 3000, // add delay to avoid infinite restart loops in case of immediate crashes
        ...data
      }, (err, proc) => {
        if (err) {
          reject(err);
        }
        resolve(proc);
      });
    });
  }

  static async getProcessId(name: string): Promise<number[]> {
    const services = await this.describeServiceCall(name);
    return services.map(service => service.pm_id);
  }

  static isRunning(): boolean {
    return process.env.pm_id !== undefined;
  }

  static isMasterBackend(): boolean {
    return process.env.pm_id === '0';
  }

  static async shouldILive(name: string = 'backend'): Promise<boolean> {
    const proc = require('process');
    const pmId = parseInt(proc.env.pm_id);
    const services = await this.describeServiceCall(name);
    if (!services || !services.length) {
      return true; // cannot verify, assume OK
    }
    const self = services.find(s => s.pm_id === pmId);
    if (!self) {
      return false; // instance not found in pm2 list, should not be running
    }
    return self.pid === proc.pid;
  }

  static async commitSuicide(): Promise<void> {
    const process = require('process');
    process.kill(process.pid, 15);
  }

  static async sendMessage(processName: string, data: PM2MessageData | PM2TaskMessageData): Promise<void> {
    if (!PM2.isRunning()) {
      return;
    }
    const processIds = await this.getProcessId(processName);
    for (const processId of processIds) {
      this.pm2.sendDataToProcessId(processId, {
        id: processId,
        type: 'process:msg',
        data: data,
        topic: 'message'
      }, (err: any) => {
        if (err) {
          console.error(`[PM2 sendMessage] Error: ${err}`)
        }
      });
    }
  }

  static parseMessage(message: PM2Message): PM2MessageData {
    return message.data;
  }

  static parseMessageTask(message: PM2Message): PM2TaskMessageData {
    return message.data as PM2TaskMessageData;
  }

  // 2 = to total 2, +2 up by 2
  static async scale(service: 'backend' | 'metrics-server' | 'tasks-server', count: number | string): Promise<void> {
    const cp = require('child_process');
    const output = await cp.spawnSync('npx', ['pm2', 'scale', service, `${count}`], { encoding: 'utf8' });
  }
}