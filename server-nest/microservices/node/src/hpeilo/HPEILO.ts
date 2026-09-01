import assert from 'node:assert';
import { HwTypeKey } from "@xormon/common/constants/hwTypeKey.constants";
import { STATUS } from '@const/healthStatus.constants';
import { RedfishHandler, RedfishDataType } from "../redfishapi/RedfishHandler";
import * as utils from "../redfishapi/utils";

export interface HPEILOItem {
  item_id: string;
  label: string;
}

export class HPEILO extends RedfishHandler<RedfishDataType, HPEILOItem> {

  constructor(config, serviceLogger, serviceClient) {
    super(
      config,
      HwTypeKey.HPEILO,
      serviceLogger,
      serviceClient
    );
  }

  protected customizeSchema(schema) {
    const iid = (item, id) => `${item.hostcfg_id}|${id}`;

    const manager = schema.get("manager");
    manager.internalId = (item) => iid(item, item.data["@odata.id"]);

    manager.conf.add((data) => {
      return {
        ...utils.tryExtract(
          data,
          {
            license: [
              ["Oem", ["Hp", "Hpe"], "License", "LicenseString"],
            ],
          }
        ),
      };
    });
    manager.status.status.add((data) => {
      let overallStatus: any = STATUS.OK;
      const oemhp = data.Oem.Hp ?? data.Oem.Hpe;
      for (const test of oemhp.iLOSelfTestResults) {
        const status = test.Status;
        if (["OK", "Informational"].includes(status)) {
          continue;
        }
        if (status === "Degraded") {
          overallStatus = STATUS.CRITICAL;
          break;
        }
      }
      return overallStatus;
    });
    manager.status.data.add((data) => {
      const tests = [];
      const oemhp = data.Oem.Hp ?? data.Oem.Hpe;
      for (const test of oemhp.iLOSelfTestResults) {
        const status = test.Status;
        if (["OK", "Informational"].includes(status)) {
          continue;
        }
        tests.push(test);
      }
      return tests.map(t => `${t.SelfTestName}: '${t.Notes}'`).join(', ');
    });
    manager.statusData.add((data) => {
      const oemhp = data.Oem.Hp ?? data.Oem.Hpe;
      const tests = oemhp.iLOSelfTestResults;
      for (const test of tests) {
        test.nghs = utils.mapHealthStatus(test.Status);
      }
      return { tests };
    });

    const temperature = schema.get("temperature");
    temperature.internalId = (item) => iid(item, `${item.parents[0]}|${item.data.Name}`);
    temperature.arch.add((data) => {
      /*
       * remove ##- prefix if present
       */
      const match = data.Name.match(/([\d.]+)-(?<name>.+)/);
      return {
        label: (match === null)
            ? data.Name
            : match.groups.name,
      };
    });

    const powersupply = schema.get("powersupply");
    powersupply.internalId = (item) => iid(item, `${item.parents[0]}|${item.data.SerialNumber}`);
    powersupply.conf.add((data) => utils.extractLowercaseRecord(
      data,
      [
        ["Oem", ["Hp", "Hpe"], "BayNumber"],
      ]
    ));

    const chassis = schema.get("chassis");
    chassis.internalId = (item) => iid(item, item.data["@odata.id"]);
    chassis.parent = (item) => {
      const managers = (item.data?.links ?? item.data?.Links)?.ManagedBy;
      if (!managers) {
        return undefined;
      }
      return iid(item, managers.map((n) => n.href ?? n["@odata.id"])[0]);
    };
    chassis.statusData.add({
      powersupplies: (data) => data.power.PowerSupplies && data.power.PowerSupplies.map(
        ps => ({
          nghs: utils.mapHealthStatus(ps.Status.Health),
          ...utils.pick(
            ps,
            [
              "SerialNumber",
              "Status",
              ["Oem", ["Hp", "Hpe"], "BayNumber"],
            ]
          ),
        })
      ),
    });
    const getUtilization = (data) => (Object.keys(data.system ?? {}).length === 0)
        ? {}
        : utils.tryExtract(
            utils.getByPath(data, ["system", "Oem", ["Hp", "Hpe"], "SystemUsage"]),
            {
              cpu: [["CPUUtil"]],
              // cpuic: [["CPUICUtil"]],
              io: [["IOBusUtil"]],
              // jitter: [["JitterCount"]],
              mem: [["MemoryBusUtil"]],
            }
          );
    chassis.perf.add(getUtilization);
    chassis.conf.add((data) => ({
      _utilization: (Object.keys(getUtilization(data)).length > 0),
    }));

    const memory = schema.get("memory");
    memory.link = [
      ...utils.arrayify(memory.link),
      ["Oem", ["Hp", "Hpe"], ["Links", "links"], "Memory"],
    ];
    memory.url = "Memory/"; // fallback for missing link

    const processor = schema.get("processor");
    processor.link = [
      ...utils.arrayify(processor.link),
      [["links", "Links"], "Processors"],
    ]

    const pcidevice = {
      subsystem: "pcidevice",
      link: [["Oem", ["Hp", "Hpe"], ["Links", "links"], "PCIDevices"]],
      url: "PCIDevices/",
      internalId: "Id",
      arch: {
        label: [["Name", "Id"]],
      },
      hwinv: {
        fn: utils.defaultHWInv("PCIDevices"),
      },
    };

    // TODO smartstorage

    const system = schema.get("system");
    system.internalId = (item) => iid(item, item.data["@odata.id"]);
    system.parent = (item) => {
      const chassis = (item.data?.links ?? item.data?.Links)?.Chassis;
      if (!chassis) {
        return undefined;
      }
      return iid(item, chassis.map((n) => n.href ?? n["@odata.id"])[0]);
    };
    const softinvExt = system.extensions.find((ext) => ext.key === "softwareinventory");
    softinvExt.url = utils.arrayify(softinvExt.url);
    softinvExt.url = [...softinvExt.url, "SoftwareInventory"];
    const firminvExt = system.extensions.find((ext) => ext.key === "firmwareinventory");
    firminvExt.url = utils.arrayify(firminvExt.url);
    firminvExt.url = [...firminvExt.url, "FirmwareInventory"];
    system.conf.add((data) => {
      const oemhp = data?.Oem?.Hp || data?.Oem?.Hpe;
      const bat = (oemhp?.Battery === undefined) ? {} : {battery: oemhp.Battery};
      return {
        ...bat,
      };
    });
    system.conf.add((data) => {
      const firmware = data.firmwareinventory;
      if (firmware.Members) {
        return {}; // make no changes for Redfish-conformant iLO
      }
      const ret = [];
      for (const val of Object.values(firmware.Current ?? {}).map(utils.arrayify)) {
        for (const entry of val) {
          ret.push({
            Name: entry.Name,
            Version: entry.VersionString,
          });
        }
      }
      return {
        firmwareinventory: {
          Members: ret,
        },
      };
    })
    system.status.data.add((data) => {
      const subsystems = [
        {
          label: "Battery",
          test: () => ((data?.Oem?.Hp?.Battery || data?.Oem?.Hpe?.Battery) ?? []).some(
            (b) => (b.Condition.toUpperCase() !== "OK")
          ),
        },
      ];
      return subsystems.filter(s => s.test()).map(s => s.label).join("; ");
    });
    system.statusData.add((data) => {
      const extracted: any = utils.tryExtract(
        data,
        {
          Battery: [
            ["Oem", ["Hp", "Hpe"], "Battery"],
          ],
        }
      );
      if (extracted.Battery) {
        extracted.Battery = extracted.Battery.map(b => ({
          nghs: utils.mapHealthStatus(b.Condition),
          BatteryName: b.SerialNumber,
          ...b,
        }));
      }
      return extracted;
    });
    system.children.push(pcidevice);
    // system.perf.add((data) => {
    //   return utils.tryExtract(
    //     data?.Oem?.Hpe?.SystemUsage,
    //     {
    //       cpu: [["CPUUtil"]],
    //       cpuic: [["CPUICUtil"]],
    //       iobus: [["IOBusUtil"]],
    //       jittercount: [["JitterCount"]],
    //       membus: [["MemoryBusUtil"]],
    //     }
    //   );
    // });

    return schema;
  }

}