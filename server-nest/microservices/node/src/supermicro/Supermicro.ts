import { HwTypeKey } from "@xormon/common/constants/hwTypeKey.constants";
import { RedfishHandler, RedfishDataType } from "../redfishapi/RedfishHandler";
import { RedfishError } from "../redfishapi/RedfishClient";
import { Schema } from "../redfishapi/Schema";
import * as utils from "../redfishapi/utils";
import { trim } from "lodash";

export interface SupermicroItem {
  item_id: string;
  label: string;
}

interface ServiceLogger {
  [key: string]: any;
}

interface ServiceClient {
  [key: string]: any;
}

interface PowerSupplySchema {
  get(key: string): any;
  internalId?: string[][];
  arch: { add(fn: (data: any) => any): void; };
  conf: { add(fn: (data: any) => any): void; };
}

interface TemperatureSchema {
  get(key: string): any;
  filter?: (item: any) => boolean;
  arch: { add(fn: (data: any) => any): void; };
}

interface ChassisSchema {
  get(key: string): any;
  status: { data: { add(fn: (data: any) => string): void; }; };
  arch: { add(fn: (data: any) => any): void; };
  conf: { add(fn: (data: any) => any): void; };
  statusData: { add(fns: Record<string, (data: any) => any>): void; };
}

interface SystemSchema {
  get(key: string): any;
  arch: { add(fn: (data: any) => any): void; };
  conf: { add(fn: (data: any) => any): void; };
  statusData: { add(fns: Record<string, (data: any) => any>): void; };
  extensions: Array<{ key: string; url: string | string[]; }>;
}

export class Supermicro extends RedfishHandler<RedfishDataType, SupermicroItem> {

  constructor(config: RedfishDataType, serviceLogger: ServiceLogger, serviceClient: ServiceClient) {
    super(
      config,
      HwTypeKey.SUPERMICRO,
      serviceLogger,
      serviceClient
    );
  }

  async login() {
    try {
      return await super.login();
    } catch (err) {
      if (err instanceof RedfishError && /OemLicenseNotPassed/i.test(err.message)) {
        throw new RedfishError(
          "The BMC rejected the login with OemLicenseNotPassed: a license (e.g. Supermicro SUM, DCMS or OOB) must be activated on the BMC before it can be monitored."
        );
      }
      throw err;
    }
  }

  protected customizeSchema(schema: Schema): Schema {
    const powersupply: PowerSupplySchema = schema.get("powersupply");
    powersupply.internalId = [["SerialNumber", "Name", "MemberId"]];
    // serial can be an empty string on Supermicro BMCs
    const psLabel = (ps: any): string => ps.SerialNumber?.trim() || ps.Name || `Power Supply ${ps.MemberId ?? ""}`.trim();
    powersupply.arch.add((data: any) => ({
      label: psLabel(data),
    }));
    powersupply.conf.add((data: any) => utils.extractLowercaseRecord(
      data,
      ["Name", "MemberId"],
    ));

    const temperature: TemperatureSchema = schema.get("temperature");
    const cpuInletMb: string[] = ["CPU1 Temp", "CPU2 Temp", "PCH Temp", "System Temp"];

    temperature.filter = (t: any): boolean => cpuInletMb.includes(t.Name);
    temperature.arch.add((data: any) => ({
      label: data.Name?.replace(/ Temp$/, ""),
    }));

    const chassis: ChassisSchema = schema.get("chassis");
    chassis.arch.add((data: any) => ({
      label: data.SerialNumber?.trim() || data.SKU || data.Name || data.uuid,
    }));
    chassis.conf.add((data: any) => utils.tryExtract(
      data,
      {
        board_serial_number: [["Oem", "Supermicro", "BoardSerialNumber"]],
      },
    ));
    chassis.status.data.add((data: any) => {
      const supplies = data.power?.PowerSupplies;
      if (!Array.isArray(supplies)) {
        return "";
      }
      return supplies.flatMap((ps: any) => {
        const health = ps.Status?.HealthRollup ?? ps.Status?.Health;
        const severity = utils.mapHealthStatus(health);
        if (severity !== utils.Status.WARNING && severity !== utils.Status.ERROR) {
          return [];
        }
        const voltage = (typeof ps.LineInputVoltage === "number" && Number.isFinite(ps.LineInputVoltage))
          ? ` (input ${ps.LineInputVoltage} V)`
          : "";
        return [`${psLabel(ps)}: ${health}${voltage}`];
      }).join("; ");
    });
    chassis.statusData.add({
      redundancy: (data: any) => (data.power.Redundancy ?? []).map((r: any) => ({
        nghs: utils.mapHealthStatus(r.Status.Health),
        ...utils.pick(r, ["Name", "Mode", "MinNumNeeded", "MaxNumSupported", "Status"]),
      })),
    });

    const system: SystemSchema = schema.get("system");

    system.arch.add((data: any) => ({
      label: data.SerialNumber?.trim() || data.SKU || data.Name || data.uuid,
    }));
    const firminvExt = system.extensions.find((ext: any) => ext.key === "firmwareinventory");
    firminvExt.url = utils.arrayify(firminvExt.url);
    firminvExt.url = [...firminvExt.url, "/redfish/v1/UpdateService/SmcFirmwareInventory/"];

    return schema;
  }

}
