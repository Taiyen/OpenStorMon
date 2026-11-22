import { Extractable } from "./Extractable";
import { Item } from "./Item";
import { RedfishHandler } from "./RedfishHandler";
import * as utils from "./utils";

export class Schema {

  schema = [];

  private lookup: Record<string, any> = {};

  constructor (schema?) {
    if (schema) {
      this.schema = schema;
    }
    this.initLookup();
  }

  private initLookup() {
    const process = (subsystem) => {
      const key = subsystem.subsystem;
      if (this.lookup[key] !== undefined) {
        throw new TypeError(`Duplicate subsystem '${key}'`);
      }
      this.addSubsystem(subsystem);
      for (const s of subsystem.children ?? []) {
        process(s);
      }
    }

    this.lookup = {};
    for (const s of this.schema) {
      process(s);
    }
  }

  private addSubsystem(subsystem) {
    const key = subsystem.subsystem;
    this.lookup[key] = subsystem;

    const keys = ["arch", "conf", "status", "statusData", "perf"];
    for (const k of keys) {
      if (subsystem[k] === undefined) {
        subsystem[k] = (k === "status")
            ? { status: new Extractable(), data: new Extractable() }
            : new Extractable();
      } else {
        subsystem[k] = (k === "status")
            ? {
                status: Extractable.from(subsystem[k].status),
                data: Extractable.from(subsystem[k].data),
              }
            : Extractable.from(subsystem[k]);
      }
    }

    if (!subsystem.internalId) {
      subsystem.internalId = "@odata.id";
    }

    if (!subsystem.extensions) {
      subsystem.extensions = [];
    }
  }

  getSubsystems() {
    const ret = [];
    for (const key in this.lookup) {
      ret.push(this.lookup[key]);
    }
    return ret;
  }

  add(subsystem, parent?) {
    if (parent === undefined) {
      parent = "device";
    }

    const key = subsystem.subsystem;
    if (this.lookup[key] !== undefined) {
      throw new TypeError(`Duplicate subsystem '${key}'`);
    }

    const p = this.lookup[parent];
    if (p === undefined) {
      throw new TypeError(`Non-existing parent '${parent}'`);
    }

    this.addSubsystem(subsystem);

    if (p.children === undefined) {
      p.children = [];
    }
    p.children.push(subsystem);

    return this;
  }

  get(key) {
    const ret = this.lookup[key];
    if (ret === undefined) {
      throw new TypeError(`No such subsystem '${key}'`);
    }
    return ret;
  }

  getSchema() {
    return this.schema;
  }

  static getBaseSchema(hostcfg_id, hostalias) {
    const extractHealth = (data) => utils.tryExtract(
      data?.Status ?? {},
      {
        status: [
          ["HealthRollUp"],
          ["HealthRollup"],
          ["Health"],
        ]
      }
    ).status;
    // unknown health (e.g. an Absent summary without Health) is not a fault
    const isUnhealthy = (data) => {
      const health = extractHealth(data);
      return (typeof health === "string") && (health.toUpperCase() !== "OK");
    };
    const fetchLogs = async (client, url) => {
      if (typeof url !== "string") {
        return {};
      }
      const members = await utils.getMembers(client, url);
      const ret = {};
      for (const m of members) {
        const link = (m.Entries ?? {})["@odata.id"] ?? m?.Entries?.href;
        if (link === undefined) {
          console.dir({missinglink: m}, {depth: null});
          continue;
        }
        ret[m.Id] = await client.getData(link);
        ret[m.Id].info = m;

        // fetch pages (iLO 4)
        if ((utils.getCaseInsensitive(ret[m.Id], ["links", "NextPage"]) !== undefined)
            || (ret[m.Id].Items !== undefined)) {
          let currentPage = ret[m.Id];
          const items = [];
          while (true) {
            items.push(...currentPage.Items);
            const nextPage = utils.getCaseInsensitive(currentPage, ["links", "NextPage"]);
            if (nextPage === undefined) {
              break;
            }
            const self = utils.getCaseInsensitive(currentPage, ["links", "self"]);
            if (self === undefined) {
              break;
            }
            const link = self?.href ?? self["@odata.id"];
            const page = nextPage.page;
            const newLink = link.replace(/page=\d+/, `page=${page}`);
            currentPage = await client.getData(newLink);
          }
          ret[m.Id].Members = items;
        }

        // fetch if data is missing
        for (const entry of ret[m.Id].Members) {
          const keys = ["Created", "Message", "Severity"];
          if (keys.some((key) => entry[key] === undefined)) {
            Object.assign(entry, await client.getData(entry["@odata.id"] ?? entry.href));
          }
          if (entry.Created === undefined) {
            // scan data for any viable Date
            const deepFindDate = (data) => {
              if (typeof data === "string") {
                if (data.match(/\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(\\.\d{3})?(Z.*)?/) !== null) {
                  return new Date(data);
                }
                return null;
              }
              if (Array.isArray(data)) {
                return data.map(deepFindDate).find(x => (x !== null)) ?? null;
              }
              for (const key in data) {
                const date = deepFindDate(data[key]);
                if (date !== null) {
                  return date;
                }
              }
              return null;
            };
            entry.Created = deepFindDate(entry);
            console.dir({deepFoundDate: entry}, {depth: null});
          }
        }
      }

      // latest first
      for (const i in ret) {
        const col = ret[i];
        const members = col.Members;
        const mapped = members.map((v, i) => ({ i, value: new Date(v.Created) }));
        mapped.sort((a, b) => (a.value > b.value)
                                  ? -1
                                  : ((a.value < b.value)
                                      ? 1
                                      : 0)
        );

        col.Members = mapped.map((v) => ({...members[v.i], Created: v.value}));
      }

      // limit saved logs
      for (const i in ret) {
        const filtered = [];
        for (const log of ret[i].Members) {
          if (filtered.length >= 30) {
            break;
          }
          try {
            if (RedfishHandler.keepLog(log)) {
              filtered.push(log);
            }
          } catch (ignore) {
            console.dir({keepLogError: log, err: ignore.message});
          }
        }
        ret[i].Members = filtered;
      }

      return ret;
    };
    // Manager
    const manager = {
      subsystem: "manager",
      url: "/redfish/v1/Managers/", // absolute URL starts with slash '/'
      internalId: "UUID", // path to unique ID (unhashed)
      // schema for Item.getArch
      arch: {
        label: "UUID", // path extracted from data
      },
      extensions: [{ // array of extensions to data fetched from URL
        // url: "LogServices", // relative URL does not begin with slash '/'
        link: "LogServices", // url found in data
        key: "logs", // data gets added under this key to the original data
        fn: fetchLogs,
      }],
      // schema for Item.getConf
      conf: (data) => {
        return {
          ...utils.tryExtract(
            data,
            {
              firmware: [
                ["FirmwareVersion"],
              ],
              serialnumber: [
                ["SerialNumber"],
              ],
            }
          ),
        };
      },
    };

    // Chassis
    const temperature = {
      subsystem: "temperature",
      // url: "Thermal", // no leading slash => relative to parent item
      link: "Thermal", // link found in parent item under key "Thermal"
      data: "Temperatures", // path in fetched data where to find members
      // data: (data) => data.Temperatures ?? [], // transform fetched data
      // data: (data) => (data.Temperatures ?? []).filter( // filter only selected physical contexts
      //   (t) => ["CPU", "Intake"].includes(t.PhysicalContext ?? t.Context)
      // ),
      filter: (t) => ["CPU", "Intake"].includes(t.PhysicalContext ?? t.Context), // filter only selected physical contexts
      internalId: (item) => Item.internalIdFromParams(
        item.hostcfg_id,
        item.schema.subsystem,
        `${item.parents[0]}:${item.data.Name}`
      ),
      arch: {
        label: "Name"
      },
      perf: (data) => {
        const temp = utils.tryExtract(
          data,
          {
            reading_celsius: [
              ["CurrentReading"],
              ["ReadingCelsius"],
            ],
          }
        ).reading_celsius;
        return {
          reading_celsius: (Number(temp) >= 0)
            ? temp
            : undefined,
        };
      },
      conf: (data) => {
        const context = data.Context ?? data.PhysicalContext;
        return {
          physicalcontext: context,
          ...utils.extractLowercaseRecord(
            data,
            [
              "Name",
              // "UpperThresholdCritical", // CFG / DATA ?
              // "UpperThresholdFatal", //CFG / DATA ?
              // "UpperThresholdUser", // CFG / DATA ?
            ]
          ),
          ...utils.tryExtract(
            data,
            {
              number: [
                [["Number", "SensorNumber"]],
              ],
            }
          ),
        }
      },
    };
    const fan = {
      subsystem: "fan",
      link: "Thermal",
      data: (data) => {
        const fans = data.Fans;
        for (const fan of fans) {
          if (fan.Name === undefined) {
            fan.Name = fan.FanName;
          }
        }
        return fans;
      },
      internalId: [["Name", "FanName"]],
      arch: {
        label: [["Name", "FanName"]],
      },
      hwinv: {
        fn: utils.defaultHWInv("Fan"),
        // tabName: "Fan",
        // columns: {
        //   Name: [["Name", "FanName"]],
        //   PhysicalContext: ["PhysicalContext"],
        //   HotPluggable: ["HotPluggable"],
        //   Reading: ["Reading"],
        //   Sensor: ["SensorNumber"],
        //   FanDiameterMm: ["FanDiameterMm"],
        //   Manufacturer: ["Manufacturer"],
        //   Model: ["Model"],
        //   PartNumber: ["PartNumber"],
        //   Replaceable: ["Replaceable"],
        // },
        // fn: (data) => ({
        //   Fan: utils.makeHWInvTable([{ Name: data.Name ?? data.FanName }]),
        // }),
      },
    };
    const powersupply = {
      subsystem: "powersupply",
      link: "Power",
      internalId: "SerialNumber",
      data: "PowerSupplies",
      arch: {
        label: "SerialNumber",
      },
      perf: {
        average_power_output_watts: [["LastPowerOutputWatts", "PowerOutputWatts"]],
      },
      conf: (data) => utils.extractLowercaseRecord(
        data,
        [
          "PowerSupplyType",
          "SerialNumber",
          "Model",
          "PowerCapacityWatts",
          "LineInputVoltage",
        ]
      ),
      hwinv: {
        fn: utils.defaultHWInv("PowerSupply"),
      },
    };
    const fibrechannel = {
      subsystem: "fibrechannel",
      link: "NetworkDeviceFunctions",
      internalId: "Id",
      filter: (data) => {
        const wwn = (utils.getByPath(data, ["FibreChannel", ["WWPN", "PermanentWWPN", "WWN"]], true) ?? "").replaceAll(":", "");
        data.wwn = (wwn === "") ? undefined : wwn;
        return (data.wwn !== undefined);
      },
      arch: {
        wwn: "wwn",
      },
      conf: {
        wwn: "wwn",
      },
    };
    const networkadapter = {
      subsystem: "networkadapter",
      link: "NetworkAdapters",
      internalId: "Id",
      children: [
        fibrechannel,
      ],
    };
    const chassis = {
      subsystem: "chassis",
      url: "/redfish/v1/Chassis/",
      internalId: "SerialNumber",
      extensions: [{
        key: "system",
        // link: ["Links", "ComputerSystems"],
        fn: async (client, data) => {
          const systems = utils.getByPath(data, [["Links", "links"], "ComputerSystems"], true);
          if (systems === undefined) {
            return {};
          }
          const system = await client.tryGetData(
            utils.getByPath(
              utils.arrayify(systems)[0],
              [["@odata.id", "href"]]
            )
          );
          return system;
        }
      },{
        key: "power",
        // no url means fn gets data (including preceding extensions)
        fn: async (client, data) => {
          const powerLink = (data.Power ?? data.PowerSubsystem);
          if (powerLink === undefined) {
            return {};
          }
          const powerUrl = powerLink.href ?? powerLink["@odata.id"];
          const d = await client.tryGetData(powerUrl);
          if (d.PowerSupplies) {
            for (const ps of d.PowerSupplies) {
              const link = ps.href ?? ps["@odata.id"];
              if (link !== undefined) {
                const d2 = await client.tryGetData(link);
                for (const key in d2) {
                  ps[key] = d2[key];
                }
              }
            }
          }
          return {
            ...d,
            ...((d.PowerControl ?? [{}])[0])
          };
        },
        // url: ["Power", "PowerSubsystem"], // 2 url candidates - Power and PowerSubsystem (newer)
        // fn: async (client, urls) => {
        //   for (const url of urls) {
        //     const data = await client.tryGetData(url);
        //     if (Object.keys(data).length === 0) {
        //       continue;
        //     }
        //     return {
        //       ...data,
        //       ...((data.PowerControl ?? [{}])[0])
        //     };
        //   }
        //   return {};
        // },
      },{
        key: "parents",
        fn: async (client, data) => {
          const links = (data?.links ?? data?.Links);
          const managers = links?.ManagedBy ?? links?.ManagerForChassis;
          if (!managers) {
            return undefined;
          }
          const urls = managers.map((n) => n["@odata.id"] ?? n.href);
          const ret = [];
          for (const url of urls) {
            const p = (await client.tryGetData(url))?.UUID;
            if (p !== undefined) {
              ret.push(
                Item.internalIdFromParams(
                  hostcfg_id,
                  "manager",
                  p
                )
              );
            }
          }
          return ret;
        },
      }],
      // additional parent internal ID if not infererrable from API hierarchy, undefined doesn't get added
      parent: (item) => {
        return item.data.parents;
      },
      arch: {
        label: "SerialNumber",
      },
      conf: (data) => utils.tryExtract(
        data,
        {
          chassistype: [
            ["ChassisType"],
          ],
          manufacturer: [
            ["Manufacturer"],
          ],
          model: [
            ["Model"],
          ],
          sku: [
            ["SKU"],
          ],
          serialnumber: [
            ["SerialNumber"],
          ],
          powercapacitywatts: [
            ["power", "PowerCapacityWatts"],
            ["power", "CapacityWatts"],
          ],
          limitinwatts: [
            ["power", "PowerLimit", "LimitInWatts"],
          ],
        }
      ),
      statusData: {
        chassis: (data) => utils.tryExtract(
          data,
          {
            nghs: [["Status", "Health"]],
            Status: [["Status"]],
          }
        ),
        powersupplies: (data) => data.power.PowerSupplies && data.power.PowerSupplies.map(
          ps => ({
            nghs: utils.mapHealthStatus(ps.Status?.Health),
            ...utils.pick(
              ps,
              [
                "SerialNumber",
                "Name",
                "MemberId",
                "Status",
              ]
            ),
          })
        ),
      },
      perf: (data) => utils.tryExtract(
        data,
        {
          average_consumed_watts: [
            ["power", "PowerMetrics", "AverageConsumedWatts"],
          ],
          max_consumed_watts: [
            ["power", "PowerMetrics", "MaxConsumedWatts"],
          ],
          min_consumed_watts: [
            ["power", "PowerMetrics", "MinConsumedWatts"],
          ],
        }
      ),
      children: [
        fan,
        temperature,
        powersupply,
        networkadapter,
      ],
    };

    // System
    const storage = {
      subsystem: "storage",
      link: "Storage",
      internalId: "Id",
      extensions: [
        {
          key: "drives",
          fn: async (client, data) => {
            const drives = data.Drives;
            for (const drive of drives) {
              const url = drive.href ?? drive["@odata.id"];
              Object.assign(drive, await client.tryGetData(url));
            }
            return drives;
          },
          // link: "Drives",
        },
      ],
      arch: (data) => ({
        label: data.Name ?? data.Id,
      }),
      conf: (data) => ({
        drives: data.drives,
        hwinv: utils.defaultHWInv("Drives")(data.drives ?? []),
      }),
    };
    const memory = {
      subsystem: "memory",
      link: "Memory",
      internalId: "Id",
      arch: (data) => ({
        label: data.SerialNumber ?? data.Name,
      }),
      // conf: (data) => ({
      //   hwinv: {
      //     // Memory: utils.makeHWInvTable([{
      //     //   Name: data.Name,
      //     //   ErrorCorrection: data.ErrorCorrection,
      //     //   DeviceLocator: data.Location?.ServiceLabel ?? data.DeviceLocator,
      //     //   Enabled: data.Enabled,
      //     //   Manufacturer: data.Manufacturer,
      //     //   Model: data.Model,
      //     //   Type: data.MemoryType,
      //     // }]),
      //     Memory: utils.makeHWInvTable([data]),
      //   },
      // }),
      hwinv: {
        fn: utils.defaultHWInv("Memory"),
      },
    };
    const processor = {
      subsystem: "processor",
      link: "Processors",
      internalId: "Id",
      arch: (data) => ({
        label: data.Name ?? data.Id,
      }),
      hwinv: {
        fn: utils.defaultHWInv("Processors"),
      },
    };
    const system = {
      subsystem: "system",
      url: "/redfish/v1/Systems/",
      internalId: "SerialNumber",
      extensions: [
        {
          link: "LogServices",
          key: "logs",
          fn: fetchLogs,
        },
        {
          url: "/redfish/v1/UpdateService/FirmwareInventory/",
          key: "firmwareinventory",
        },
        {
          link: "Processors",
          key: "processors",
        },
        {
          url: "/redfish/v1/UpdateService/SoftwareInventory/",
          key: "softwareinventory",
        },
        {
          key: "parents",
          fn: async (client, data) => {
            const links = (data?.links ?? data?.Links);
            const chassis = links?.Chassis;
            if (!chassis) {
              return undefined;
            }
            const urls = chassis.map((n) => n["@odata.id"] ?? n.href);
            const ret = [];
            for (const url of urls) {
              const p = (await client.tryGetData(url))?.SerialNumber;
              if (p !== undefined) {
                ret.push(
                  Item.internalIdFromParams(
                    hostcfg_id,
                    "chassis",
                    p
                  )
                );
              }
            }
            return ret;
          }
        },
      ],
      parent: (item) => {
        return item.data.parents;
      },
      arch: {
        label: "SerialNumber",
      },
      conf: (data) => {
        return {
          totalsystemmemory: data.MemorySummary.TotalSystemMemoryGiB * 1024 * 1024 * 1024,
          processorcount: data.ProcessorSummary.Count,
          processorfamily: data.ProcessorSummary.Model ?? (data.processors?.Members ?? []).find(x => true)?.Model,
          firmwareinventory: data.firmwareinventory,
          softwareinventory: data.softwareinventory,
          ...utils.extractLowercaseRecord(
            data,
            [
              "BiosVersion",
              "HostName",
              "Model",
              "SKU",
              "SerialNumber",
              "UUID",
            ]
          ),
        };
      },
      status: {
        data: (data) => {
          const subsystems = [
            {
              label: "Memory",
              test: () => isUnhealthy(data.MemorySummary),
            },
            {
              label: "Processor",
              test: () => isUnhealthy(data.ProcessorSummary),
            },
          ];
          return subsystems.filter(s => s.test()).map(s => s.label).join("; ");
        },
      },
      statusData: (data) => {
        const extracted: any = utils.pick(
          data,
          [
            "MemorySummary",
            "ProcessorSummary",
          ]
        );
        if (extracted?.MemorySummary) {
          extracted.MemorySummary.nghs = utils.mapHealthStatus(
            extractHealth(extracted.MemorySummary)
          );
        }
        if (extracted?.ProcessorSummary) {
          extracted.ProcessorSummary.Model = extracted.ProcessorSummary.Model ?? (data.processors?.Members ?? []).find(x => true)?.Model;
          extracted.ProcessorSummary.nghs = utils.mapHealthStatus(
            extractHealth(extracted.ProcessorSummary)
          );
        }
        return extracted;
      },
      children: [
        memory,
        storage,
        processor,
      ],
    };

    // Device
    const device = {
      subsystem: "device",
      id: (item) => item.hostcfg_id, // the actual item ID (does not get hashed)
      children: [
        manager,
        chassis,
        system,
      ],
      arch: () => ({
        label: hostalias,
      }),
    };
    return new Schema([ device ]);
  }

}