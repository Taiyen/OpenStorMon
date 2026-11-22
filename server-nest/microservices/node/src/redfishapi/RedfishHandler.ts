import assert from 'node:assert';
import { HwTypeKey } from "@xormon/common/constants/hwTypeKey.constants";
import { FileType } from "../ts-modules/ServiceClient";
import { STATUS } from '@const/healthStatus.constants';
import { Status } from '@dto/healthStatus.dto';
import { CoreRequestHandler, DataPropsType, TaskData } from "../ts-modules/MicroServiceCore/services/coreRequestHandler/CoreRequestHandler";
import { CachedRedfishClient, RedfishClient } from './RedfishClient';
import { RedfishScraper } from './RedfishScraper';
import { Schema } from './Schema';
import { Item } from './Item';

export class RedfishDataType implements DataPropsType {
  hostcfg_id: string;
  hostalias: string;
  apiHost: string;
  apiUsername: string;
  apiPassword: string;
  proto?: string;
  apiPort?: string;
}

export class RedfishHandler<DataType extends RedfishDataType, RootParent> extends CoreRequestHandler<DataType, RootParent> {

  config: any;
  serviceLogger: any;
  serviceClient: any;

  client: RedfishClient;

  constructor(config: DataType, hw_type: HwTypeKey, serviceLogger, serviceClient) {
    super((config as unknown) as TaskData<DataType>, hw_type, serviceLogger, serviceClient);
    this.config = config;
    this.serviceLogger = serviceLogger;
    this.serviceClient = serviceClient;

    const protocol = config.proto ?? "https";
    const port = Number((config as any).apiPort ?? ((protocol === "https") ? 443 : 80));
    const tls = (config as any).tlsVersion;

    this.client = new RedfishClient(
      protocol,
      config.apiHost,
      port,
      config.apiUsername,
      config.apiPassword,
      this.serviceLogger,
      undefined, // auth
      undefined, // token
      undefined, // location
      tls
    );
  }

  static keepLog(log) {
    const today = new Date();
    const conditions = [
      (log) => (log.Severity !== "OK"), // not ok
      (log) => (today.valueOf() - log.Created.valueOf()) <= (1000 * 60 * 60 * 24 * 30), // 30 days old max
    ];
    return conditions.every((cond) => cond(log));
  }

  async getTests(task) {
    return [
      {
        label: "Scraping",
        successFn: async () => {
          try {
            await this.testRedfish();
          } catch (error) {
            task.log(error);
            return false;
          }
          return true;
        },
        textFn: (success) => `Scraping ${success ? 'succeeded' : 'failed'}.`,
        acceptable: true,
      },
    ];
  }

  async testRedfish() {
    const tryFn = (fn) => {
      try {
        return fn();
      } catch (err) {
        return {error: err.message};
      }
    }
    const scraped = await this.getAllItems(true);
    // const scraped = await this.getAllItems(false);
    console.dir(
      scraped.map(item => ({
        // item,
        id: tryFn(() => item.getItemId()),
        internal: tryFn(() => item.getInternalItemId()),
        arch: tryFn(() => item.getArch()),
        conf: tryFn(() => item.getConf()),
        logs: tryFn(() => item.getLogs()),
        perf: tryFn(() => item.getPerf()),
        status: tryFn(() => item.getStatus()),
        statusData: tryFn(() => item.getStatusData()),
      })),
      {depth: null}
    );
    // scraped.forEach(item => console.dir({[tryFn(() => item.getInternalItemId())]: item.data}, {depth: null}));
  }

  protected customizeSchema(schema) { // overwrite in subclass
    return schema;
  }

  protected testSchema(schema) { // overwrite in subclass
    const simplify = (subsystem) => {
      subsystem.extensions = [];
      subsystem.perf = {};
      subsystem.conf = {};
      subsystem.status = {};
      subsystem.statusData = {};
      subsystem.children = [];
    }
    const subsystems = ["manager", "system", "chassis"];
    for (const subsystem of subsystems) {
      simplify(schema.get(subsystem));
    }
    return schema;
  }

  async getAllItems(test = false) {
    const baseSchema = Schema.getBaseSchema(this.hostcfg_id, this.hostalias);
    const schema = test
        ? this.testSchema(baseSchema)
        : this.customizeSchema(baseSchema);
    const scraper = new RedfishScraper(this.hostcfg_id, this.hw_type, new CachedRedfishClient(this.client));
    return await scraper.extractAll(schema.getSchema());
  }

  /**
   * @param taskKeys  which save tasks to run; undefined = all of them.
   *                  Lets a collector split its work into several jobs with
   *                  different intervals ( dellome: fetch / conf).
   */
  async start(taskKeys?: string[]) {
    this.client.checkLoggedIn();

    this.serviceLogger.info("Fetching items");
    const items = await this.getAllItems();

    const tasks = {
      arch: {
        name: "Architecture",
        get: (items) => this.getArch(items),
        save: async (output) => await this.serviceClient.saveArchitecture(output),
      },
      perf: {
        name: "Performance",
        get: (items) => this.getPerf(items),
        save: async (output) => await this.serviceClient.saveJSON2(output),
      },
      hs: {
        name: "Health status",
        get: (items) => this.getHealthStatus(items),
        save: async (output) => await this.serviceClient.saveStatus(output),
      },
      hsData: {
        name: "Health status data",
        get: (items) => this.getHealthStatusData(items),
        save: async (output) => await this.serviceClient.saveConfJSON(output, FileType.HS),
      },
      hwinv: {
        name: "Hardware inventory",
        get: (items) => this.getHWInv(items),
        save: async (output) => await this.serviceClient.saveConfJSON(output),
      },
      conf: {
        name: "Configuration",
        get: (items) => this.getConf(items),
        save: async (output) => await this.serviceClient.saveConfJSON(output),
      },
      logs: {
        name: "Logs",
        get: (items) => this.getLogs(items),
        save: async (output) => {
          const entries = [];
          for (const item_id in output) {
            const logData = output[item_id];
            for (const logType in logData) {
              const messages = logData[logType].Members ?? [];
              const logTypeString = logData[logType]?.info?.Name ?? logType;
              for (const messageData of messages) {
                const time = Math.floor(new Date(messageData.Created).valueOf() / 1000);
                const message = `[${logTypeString}] ${messageData.Message}`;
                const severity = messageData.Severity;
                entries.push({
                  item_id,
                  time,
                  message,
                  severity,
                });
              }
            }
          }
          return await this.serviceClient.saveLog(entries);
        },
      },
    };

    const normalize = (o) => {
      if (typeof o === "string") {
        return o.trim();
      }
      if (Array.isArray(o)) {
        return o.map(normalize);
      }
      for (const i in o) {
        o[i] = normalize(o[i]);
      }
      return o;
    };

    for (const key in tasks) {
      if ((taskKeys !== undefined) && !taskKeys.includes(key)) {
        continue;
      }
      const task = tasks[key];
      const output = task.get(items);
      const normalized = normalize(output);
      const saveResult = await task.save(normalized);
      this.serviceLogger.info(`${task.name} was saved with status: ${saveResult.statusCode}`);
    }

    await this.sendData();

    this.serviceLogger.info(`sent data`);
  }

  private getGraph(items) {
    const itemIdToItem: Record<string, Item> = {};
    const itemChildren: Record<string, Set<string>> = {};
    for (const item of items) {
      const itemId = item.getItemId();
      itemIdToItem[itemId] = item;
      if (itemChildren[itemId] === undefined) {
        itemChildren[itemId] = new Set<string>();
      }
      for (const parent of item.parents) {
        if (itemChildren[parent] === undefined) {
          itemChildren[parent] = new Set<string>();
        }
        itemChildren[parent].add(itemId);
      }
    }
    return {
      itemIdToItem,
      itemChildren,
    };
  }

  private addWWNs(items, arch) {
    const { itemIdToItem, itemChildren } = this.getGraph(items);

    for (const item of items) {
      if (item.subsystem !== "device") {
        continue;
      }
      const itemId = item.getItemId();
      const children = [...itemChildren[itemId]];
      const fibrechannels = children.map((item) => itemIdToItem[item]).filter((item) => (item.subsystem === "fibrechannel"));
      arch.find((a) => (a.item_id === itemId)).wwns = fibrechannels.map(fc => fc.getArch().wwn);
    }
  }

  getArch(items) {
    const arch = items.map(item => item.getArch());
    this.addWWNs(items, arch);
    return arch;
  }

  getHWInv(items) {
    const hwInvData: Record<string, any> = {};

    for (const item of items) {
      const hwInv = item.getHWInv();
      if (Object.keys(hwInv).length > 0) {
        hwInvData[item.getItemId()] = {
          hwinv: hwInv
        };
      }
    }

    return hwInvData;
  };

  private addSummaryData(items, confData) {
    const { itemIdToItem, itemChildren } = this.getGraph(items);

    for (const item of items) {
      if (item.subsystem !== "device") {
        continue;
      }
      const itemId = item.getItemId();
      const children = [...itemChildren[itemId]];
      const manager = children.map((item) => itemIdToItem[item]).find((item) => (item.subsystem === "manager"));
      const system = children.map((item) => itemIdToItem[item]).find((item) => (item.subsystem === "system"));
      confData[itemId] = {
        ...(confData[itemId] ?? {}),
        host: this.config.apiHost,
        ...manager.getConf(),
        ...system.getConf(),
      };
    }

    const chassis = items.find((item) => (item.subsystem === "chassis"));
    confData[chassis.getItemId()].host = this.config.apiHost;
  }

  getConf(items) {
    const confData: Record<string, any> = {};

    for (const item of items) {
      const conf = item.getConf();
      if (Object.keys(conf).length > 0) {
        confData[item.getItemId()] = conf;
      }
    }

    this.addSummaryData(items, confData);

    return confData;
  };

  getHealthStatus(items) {
    let calculatedStatus: Status = STATUS.OK;
    let messages: string[] = [];

    const statusSeverity: Status[] = [
      STATUS.OK,
      STATUS.WARNING,
      STATUS.CRITICAL,
    ];

    const statuses: any = {};

    for (const item of items) {
      const item_id = item.getItemId();
      if (statuses[item_id] !== undefined) {
        continue;
      }
      const status = item.getStatus();
      if (status === null) {
        continue;
      }
      statuses[item_id] = status;
      /*
       * Only consider Chassis and System for global HS.
       */
      if (!["chassis", "system"].includes(item.subsystem)) {
        continue;
      }
      if (status.status !== calculatedStatus) {
        const index = statusSeverity.indexOf(status.status);
        if ((index !== -1)
            && (statusSeverity.indexOf(calculatedStatus) < index)) {
          calculatedStatus = status.status;
        }
      }
      if (status.data) {
        messages.push(status.data);
      }
    }

    const ret: Record<string, any> = [
      {
        label: '',
        item_id: this.config.data.hostcfg_id,
        status: calculatedStatus,
        ...(messages.length > 0 && { data: messages.join(', ') })
      },
    ];

    for (const item_id in statuses) {
      ret.push(statuses[item_id]);
    }

    ret.forEach(entry => entry.status = entry.status.toLowerCase());

    return ret;
  }

  getHealthStatusData(items) {
    const statuses: any = {};

    for (const item of items) {
      const item_id = item.getItemId();
      if (statuses[item_id] !== undefined) {
        continue;
      }
      const statusData = item.getStatusData();
      if (statusData === null) {
        continue;
      }
      statuses[item_id] = { health_status_data: statusData };
    }

    return statuses;
  }

  getPerf(items) {
    const ret: any = {
      [this.hw_type]: {},
    };

    const timestamp = Math.floor(Date.now() / 1000);

    for (const item of items) {
      const perfs = item.getPerf();
      for (const subsystem in perfs) {
        const p = perfs[subsystem];
        if (Object.keys(p ?? {}).length === 0) {
          continue;
        }
        if (ret[this.hw_type][subsystem] === undefined) {
          ret[this.hw_type][subsystem] = {};
        }
        const item_id = item.getItemId();
        if (ret[this.hw_type][subsystem][item_id] === undefined) {
          ret[this.hw_type][subsystem][item_id] = {};
        }
        if (p.timestamps) {
          for (const timestamp in p.timestamps) {
            ret[this.hw_type][subsystem][item_id][timestamp] = p.timestamps[timestamp];
          }
          continue;
        }
        ret[this.hw_type][subsystem][item_id][timestamp] = p;
      }
    }

    return ret;
  }

  getLogs(items) {
    const logsData: Record<string, any> = {};

    for (const item of items) {
      const logs = item.getLogs();
      if (logs !== null) {
        logsData[item.getItemId()] = logs;
      }
    }

    return logsData;
  }

  async login() {
    return await this.client.login();
  }

  async logout() {
    return await this.client.logout();
  }

}