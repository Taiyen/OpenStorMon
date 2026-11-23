import { STATUS } from '@const/healthStatus.constants';
import { Status } from '@dto/healthStatus.dto';

import { CoreRequestHandler, DataPropsType, TaskData } from "../ts-modules/MicroServiceCore/services/coreRequestHandler/CoreRequestHandler";
import { FileType } from "../ts-modules/ServiceClient";

import { Client } from "./Client";
import { XMLNode } from './XMLNode';
import { Item } from './Item';

import { SCHEMA, SCHEMA_BY_CISCO_CLASS } from "./Schema";

import * as utils from './utils';

export class DataType implements DataPropsType {
  hostcfg_id: string;
  hostalias: string;
  apiHost: string;
  apiUsername: string;
  apiPassword: string;
  proto?: string;
  apiPort?: string;
}

export interface RootParent {
  item_id: string;
  label: string;
}

export class CUCSMANAGER extends CoreRequestHandler<DataType, RootParent> {

  private config;
  private serviceLogger;
  private client;

  constructor(config, serviceLogger, serviceClient) {
    super(config, "cucsmanager", serviceLogger, serviceClient);
    this.config = config;
    this.hw_type = "cucsmanager";
    this.serviceLogger = serviceLogger;
    this.serviceClient = serviceClient;

    const protocol = config.proto ?? "https";
    const port = Number((config as any).apiPort ?? ((protocol === "https") ? 443 : 80));
    const tls = (config as any).tlsVersion;

    this.client = new Client(
      protocol,
      config.apiHost,
      port,
      config.apiUsername,
      config.apiPassword,
      tls,
      this.serviceLogger
    );
  }

  async login() {
    return await this.client.login();
  }

  async test() {
    if (this.config.MOCK === "1") {
      console.log("Running in MOCK mode.");
    }
    const query = new XMLNode(
      "configResolveDns",
      {},
      [
        new XMLNode(
          "inDns",
          {},
          [
            new XMLNode("dn", { value: "sys" }),
          ]
        ),
      ]
    );
    const result = await this.fetchXml(query);
    console.dir({query: query.stringify(), result: result.stringify()});
  }

  async collect() {
    if (this.config.MOCK === "1") {
      console.log("Running in MOCK mode.");
    }

    const classes = SCHEMA.map(s => s.ciscoClass);
    const itemsQuery = new XMLNode(
      "configResolveClasses",
      {},
      [
        new XMLNode(
          "inIds",
          {},
          classes.map(
            c => new XMLNode(
              "Id",
              { value: c },
            )
          )
        ),
      ]
    );
    const itemsData = await this.fetchXml(itemsQuery);

    // items (dns with subsystem)
    const operationalJson = itemsData.json();
    const itemsByDn: Record<string, any> = {};
    const statDns = [];
    for (const [subsystem, entries] of Object.entries(operationalJson.configResolveClasses.outConfigs) as [string, any][]) {
      for (const entry of utils.arrayify(entries)) {
        const schema = SCHEMA_BY_CISCO_CLASS[subsystem];
        itemsByDn[entry.dn] = {
          dn: entry.dn,
          schema,
          data: entry,
        };
        if (schema.stats) {
          const stats = utils.arrayify(schema.stats);
          for (const stat of stats) {
            statDns.push(`${entry.dn}/${stat}`);
          }
        }
      }
    }

    const metricsQuery = new XMLNode(
      "configResolveDns",
      {},
      [
        new XMLNode(
          "inDns",
          {},
          statDns.map(
            s => new XMLNode(
              "dn",
              { value: s },
            )
          )
        ),
      ]
    );
    const metricsData = await this.fetchXml(metricsQuery);
    const metricsJson = metricsData.json();
    for (const [stats, entries] of Object.entries(metricsJson.configResolveDns.outConfigs) as [string, any][]) {
      for (const entry of utils.arrayify(entries)) {
        const dn = entry.dn.substring(0, entry.dn.lastIndexOf("/")); // remove "stats" suffix
        if (itemsByDn[dn].stats === undefined) {
          itemsByDn[dn].stats = {};
        }
        itemsByDn[dn].stats = {
          ...itemsByDn[dn].stats,
          ...entry
        };
      }
    }

    const items: Item[] = [
      new Item(
        this.config.hostcfg_id,
        {
          ciscoClass: null,
          subsystem: "device",
          label: (_) => this.config.hostalias,
        },
        this.config.hostcfg_id,
        {}
      ),
    ];
    for (const dn in itemsByDn) {
      const itemData = itemsByDn[dn];
      if (this.config.MOCK === "1") {
        const perfKeys = ((typeof itemData.schema.perf === "function")
            ? itemData.schema.perfKeys
            : itemData.schema.perf) ?? [];
        for (const key of perfKeys) {
          if (itemData.stats === undefined) {
            itemData.stats = {};
          }
          if (itemData.stats[key] !== undefined) {
            continue;
          }
          itemData.stats[key] = 40 + Math.random() * 20;
        }
      }
      items.push(
        new Item(
          this.config.hostcfg_id,
          itemData.schema,
          itemData.dn,
          {
            ...itemData.stats,
            ...itemData.data,
          }
        )
      );
    }

    this.resolveParents(items);

    await this.upload(items);
  }

  getArch(items) {
    const arch = items.map(item => item.getArch());
    return arch;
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
      statuses[item_id] = {
        label: "",
        item_id,
        ...status,
      };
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
        item_id: this.config.hostcfg_id,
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
    for (const item of items) {
      if (item.subsystem !== "device") {
        continue;
      }
      const itemId = item.getItemId();
      const topsystem = items.find((item) => (item.subsystem === "topsystem"));
      confData[itemId] = {
        ...(confData[itemId] ?? {}),
        host: this.config.apiHost,
        ...topsystem.getConf(),
      };
      break;
    }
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

  async upload(items) {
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
      const task = tasks[key];
      const output = task.get(items);
      const normalized = normalize(output);
      const saveResult = await task.save(normalized);
      this.serviceLogger.info(`${task.name} was saved with status: ${saveResult.statusCode}`);
    }

    await this.sendData();

    this.serviceLogger.info(`sent data`);
  }

  resolveParents(items) {
    for (const item of items) {
      item.addParent(this.config.hostcfg_id); // device
    }

    const dns = new Set<string>(items.map(item => item.getDn()));

    const getPotentialParents = (item) => {
      const path = item.getDn().split("/");
      const potentialParents = new Set<string>();
      for (let i = 1; i < path.length; ++i) {
        potentialParents.add(path.slice(0, i).join("/"));
      }
      return potentialParents;
    };

    for (const item of items) {
      const potentialParents = getPotentialParents(item);
      for (const potentialParent of potentialParents) {
        if (dns.has(potentialParent)) {
          item.addParent(potentialParent, false);
        }
      }
    }
  }

  async fetchXml(query) {
    return await this.client.postXml(query);
  }

  async logout() {
    return await this.client.logout();
  }

  async testxml() {
    return await this.client.testxml();
  }

}