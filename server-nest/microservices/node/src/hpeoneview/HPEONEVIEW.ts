import assert from 'node:assert';
import { HwTypeKey } from "@xormon/common/constants/hwTypeKey.constants";
import { STATUS } from '@const/healthStatus.constants';
import { RedfishHandler, RedfishDataType } from "../redfishapi/RedfishHandler";
import { OneViewClient } from "./OneViewClient";
import { Schema } from "../redfishapi/Schema";
import * as utils from "../redfishapi/utils";

export interface HPEONEVIEWItem {
  item_id: string;
  label: string;
}

export class HPEONEVIEW extends RedfishHandler<RedfishDataType, HPEONEVIEWItem> {

  constructor(config, serviceLogger, serviceClient) {
    super(
      config,
      HwTypeKey.HPEONEVIEW,
      serviceLogger,
      serviceClient
    );
    this.client = new OneViewClient(this.client, config.apiDomain);
  }

  getServersWithRestriction(servers, licenseLimit) {
    const members = servers.members;
    const mapped = members.map((v, i) => ({ i, value: v.uuid }));
    mapped.sort((a, b) => (a.value < b.value)
                              ? -1
                              : ((a.value > b.value)
                                  ? 1
                                  : 0)
    );

    const sortedServers = mapped.map((v) => ({...members[v.i], Created: v.value}));
    const ret = [];
    const limit = Number(licenseLimit);
    let i = 0;
    for (const server of sortedServers) {
      ret.push({
        server,
        restricted: ((limit !== -1) && (i >= limit)),
      });
      ++i;
    }
    return ret;
  }

  async getServers(licenseLimit) {
    const servers = await this.client.getData("/rest/server-hardware");
    return this.getServersWithRestriction(servers, licenseLimit);
  }


  async getTests(task) {
    const ret = [];

    const licenseLimit = this.config.limit ?? 30;

    const servers = await this.getServers(licenseLimit);
    let i = 0;
    for (const { server, restricted } of servers) {
      // trim output, do not list other servers
      if (restricted) {
        ret.push({
          label: `License restriction`,
          successFn: async () => false,
          textFn: (success) => `More servers available. Please upgrade your license.`,
          acceptable: true,
        });
        break;
      }

      ret.push({
        label: `${server.name}`,
        successFn: async () => {
          return ((server.state === "Monitored") && !restricted);
        },
        textFn: (success) => `${server.name} ${
          success ? "available" : "unavailable"
        }${restricted ? " due to XorMon license restriction. Please upgrade your license" : ""}.`,
        acceptable: true,
      });
      ++i;
    }
    return [
      ...ret,
      ...(await super.getTests(task)),
    ];
  }

  getSchema(schema) {
    const ONEVIEW = this;

    const findLatest = (metricValues) => {
      return metricValues[0]; // OneView API guarantee
      // const first = metricValues[0]
      // const last = metricValues[metricValues.length - 1];
      // const firstTimestamp = new Date(first[0]);
      // const lastTimestamp = new Date(last[0]);
      // return (firstTimestamp > lastTimestamp)
      //     ? first
      //     : last;
    };

    const chassis = schema.get("chassis");
    chassis.url = undefined;
    chassis.link = "treeurl";
    chassis.parent = undefined;
    chassis.data = (data) => {
      data.SerialNumber = data.resource.attributes.serialNumber;
      data.ChassisType = data.resource.attributes.platform;
      data.Model = data.resource.attributes.model;
      data.SKU = data.resource.attributes.partNumber;
      data.Status = {
        Health: data.resource.status,
      };
      return data;
    };
    chassis.extensions = [
      ...chassis.extensions,
      {
        key: "utilization",
        fn: async (client, data) => {
          const { uuid } = data.resource.attributes;
          const startDate = new Date(Date.now() - (10 * 60 * 1000)).toISOString(); // 10 minutes in the past

          /** maps OneView metrics to Item.data paths */
          const metrics = {
            AveragePower: ["power", "PowerMetrics", "AverageConsumedWatts"],
            PeakPower: ["power", "PowerMetrics", "MaxConsumedWatts"],
            CpuUtilization: ["cpu"],
            AmbientTemperature: ["ambientTemperature"],
          };
          const metricsQueryString = Object.keys(metrics).map(metric => `fields=${metric}`).join("&");

          const url = `/rest/server-hardware/${uuid}/utilization?filter=startDate=${startDate}&refresh=true&${metricsQueryString}`;
          data.utilizationurl = url;
          const ret = await client.tryGetData(url);

          let metricCount = 0;
          for (const metric of ret.metricList ?? []) {
            const { metricName } = metric;
            const metricPath = metrics[metricName];
            if (!metricPath) {
              continue;
            }
            const lastValue = findLatest(metric.metricSamples)[1];
            utils.setByPath(data, metricPath, lastValue);
            ++metricCount;
          }

          data.utilizationMetricCount = metricCount;

          return ret;
        },
      },
      {
        key: "powercapacity",
        fn: async (client, data) => {
          const { uuid } = data.resource.attributes;
          const url = `/rest/server-hardware/${uuid}/environmentalConfiguration`;
          const ret = await client.tryGetData(url);
          return (ret.psuList ?? []).reduce((acc, psu) => acc + Number(psu.capacity), 0);
        },
      },
      {
        key: "uriData",
        fn: async (client, data) => {
          const url = data.resource.uri;
          const ret = await client.tryGetData(url);
          return ret;
        },
      },
    ];
    chassis.perf.add({
      "cpu": "cpu",
    });
    chassis.conf.add((data) => ({
      _utilization: (data.utilizationMetricCount ?? 0) > 0,
      powercapacitywatts: data.powercapacity,
      ip_address: data.uriData?.mpIpAddress,
    }));

    const temperature = schema.get("temperature");
    temperature.link = "utilizationurl";
    temperature.filter = undefined;
    temperature.data = (data) => {
      const metrics = {
        AmbientTemperature: "ReadingCelsius",
      };
      let found = 0;
      for (const metric of data.metricList ?? []) {
        const { metricName } = metric;
        const metricPath = metrics[metricName];
        if (!metricPath) {
          continue;
        }
        const latestEntry = findLatest(metric.metricSamples);
        const lastValue = latestEntry[1];
        if (lastValue !== undefined) {
          ++found;
        }
        utils.setByPath(data, metricPath, lastValue);
      }
      if (found < 1) {
        return [];
      }
      const entry = {
        Name: "Inlet Ambient",
        ReadingCelsius: data.ReadingCelsius,
        PhysicalContext: "Intake",
      };
      return entry;
    };

    chassis.children = [
      temperature,
    ];

    const system = schema.get("system");
    system.url = undefined;
    system.link = "treeurl";
    system.parent = undefined;
    system.data = (data) => {
      data.UUID = data.resource.attributes.uuid;
      data.SerialNumber = data.resource.attributes.serialNumber;
      data.ChassisType = data.resource.attributes.platform;
      data.Model = data.resource.attributes.model;
      data.SKU = data.resource.attributes.partNumber;
      data.Status = {
        Health: data.resource.status,
      };
      return data;
    };
    /*
     * The actual subresource data collected from the Management Processor. The data is in JSON format based on RedFish schema. See the individual GET /rest/server-hardware/{id}/(subresource name) API documentation for the specific field names and descriptions that might appear in the data section.
     * When performing a GET of the full server-hardware object, the subresource metadata fields will be populated, but the data field will be empty to avoid sending large amounts of unwanted data. If you want the data field fully populated, use the 'expand=all' parameter when performing the GET of the server-hardware object.
     * When performing a GET of the subresource directly, the data field will always be populated.
     */
    const summaryExtension = (key, query) => ({
      key,
      fn: async (client, data) => {
        const attributes = data.resource.attributes
        const { uuid } = attributes;
        const url = `/rest/server-hardware/${uuid}/${query}`;
        const ret = await client.tryGetData(url);

        if (ret.data === undefined) {
          return {
            Status: {
              Health: "Unknown",
            },
          };
        }

        for (const entry of ret.data) {
          if (entry.Status.Health !== "OK") {
            // TODO go through the entries and pick the worst one for summary
            return {
              Status: entry.Status,
            };
          }
        }
        return {
          Status: {
            Health: "OK",
          },
        };
      },
    });
    system.extensions = [
      ...system.extensions.filter((ext) => !(["softwareinventory", "firmwareinventory"].includes(ext.key))),
      summaryExtension("MemorySummary", "memory"),
      summaryExtension("ProcessorSummary", "processors"),
      {
        key: "lol",
        fn: async (client, data) => {
          const attributes = data.resource.attributes
          const { uuid } = attributes;
          const url = `/rest/server-hardware/${uuid}`;
          const ret = await client.tryGetData(url);

          data.HostName = attributes.serverName;
          data.BiosVersion = attributes.romVersion;

          data.MemorySummary = {
            ...(data.MemorySummary ?? {}),
            TotalSystemMemoryGiB: Math.floor(ret.memoryMb / 1024),
          };
          data.ProcessorSummary = {
            ...(data.ProcessorSummary ?? {}),
            Model: ret.processorType,
            Count: ret.processorCount,
          };

          const multi = data.resource.multiAttributes;

          const firmware = [];
          const software = [];

          const entries = multi.componentTypes.map((val, i) => ({
            type: val, // Software/Firmware
            Name: multi.componentNames[i], // the name of the thing
            Version: multi.componentVersions[i], // version of the component
            Location: multi.componentLocations[i], // locations if applicable, or " "
            Description: multi.componentsDescriptions[i], // component description
          }));
          entries.forEach(entry => {
            const targets = {
              firmware,
              software,
            };
            const target = targets[entry.type.toLowerCase()];
            if (target === undefined) {
              return;
            }
            target.push({
              ...utils.pick(entry, [ "Name", "Version" ]),
              Oem: {
                Hpe: {
                  DeviceContext: entry.Description,
                },
              },
            });
          });
          data.softwareinventory = { Members: software };
          data.firmwareinventory = { Members: firmware };

          return ret;
        },
      },
    ];

    const manager = schema.get("manager");
    manager.url = undefined;
    manager.link = "uri";
    manager.extensions = [
      {
        key: "logs",
        fn: async (client, data) => {
          const url = `/rest/index/resources?category=alerts&sort=created%3Adesc&query=severity:Critical%20AND%20state:active`;
          const ret = await client.tryGetData(url);

          const uri = data.uri;
          const alerts = (ret.members ?? [])
              .filter((alert) => (alert.attributes.associatedResourceUri === uri))
              .map((alert) => ({
                Created: alert.created,
                Severity: alert.attributes.severity,
                Service: alert.attributes.healthCategory,
                Message: `${alert.description} \n${alert.attributes.correctiveAction}`,
              }));

          const alertRet = {};
          for (const alert of alerts) {
            if (alertRet[alert.Service] === undefined) {
              alertRet[alert.Service] = {
                Members: [],
                info: {
                  Name: alert.Service
                }
              };
            }
            alertRet[alert.Service].Members.push(alert);
          }

          return alertRet;
        }
      },
      {
        key: "treedata",
        fn: async (client, data) => {
          const { uuid } = data;
          const url = `/rest/index/trees/rest/server-hardware/${uuid}?childDepth=0&parentDepth=0`;
          data.treeurl = url;
          const ret = await client.tryGetData(url);

          data.Oem = {
            Hpe: {
              License: {
                LicenseString: ret.resource.attributes.mpLicenseType || "HPE OneView Standard",
              },
            },
          };

          return ret;
        },
      },
      {
        key: "utilization",
        fn: async (client, data) => {
          const { uuid } = data;
          const url = `/rest/server-hardware/${uuid}/utilization`;
          data.utilizationurl = url;
          const ret = await client.tryGetData(url);
          return ret;
        },
      },
    ];
    manager.data = (data) => {
      data.UUID = data.uuid;
      data.FirmwareVersion = data.mpFirmwareVersion;
      data.IPAddress = data.mpIpAddress;
      data.SerialNumber = data.serialNumber;
      data.Status = {
        Health: data.status,
      };
      return data;
    };
    manager.conf.add((data) => {
      return {
        ...utils.tryExtract(
          data,
          {
            license: [
              ["Oem", ["Hp", "Hpe"], "License", "LicenseString"],
            ],
            ip_address: [
              "IPAddress",
            ],
          }
        ),
      };
    });
    manager.children = [
      chassis,
      system,
    ];

    const device = {
      subsystem: "device",
      url: "/rest/server-hardware",
      data: (data) => {
        const licenseLimit = ONEVIEW.config.limit ?? 30;
        const filtered = this.getServersWithRestriction(data, licenseLimit)
                  .filter(entry => !entry.restricted)
                  .map(entry => entry.server);
        return filtered;
      },
      internalId: "name",
      children: [
        manager,
      ],
      arch: {
        label: "name",
      },
    };

    const mgmt = {
      subsystem: "mgmt",
      id: (item) => item.hostcfg_id,
      children: [
        device,
      ],
      arch: () => ({
        label: this.hostalias,
      }),
    };

    return [ mgmt ];
  }

  protected customizeSchema(schema) {
    return new Schema(this.getSchema(schema));
  }

  protected testSchema(schema) {
    const s = new Schema(this.getSchema(schema));
    const managerOriginal = s.get("manager");
    const treedata = managerOriginal.extensions.find((x) => (x.key === "treedata"));

    const simplified = super.testSchema(s);

    const manager = simplified.get("manager");
    const chassis = simplified.get("chassis");
    const system = simplified.get("system");
    manager.children = [
      chassis,
      system,
    ];
    manager.extensions = [treedata];

    return simplified;
  }

}