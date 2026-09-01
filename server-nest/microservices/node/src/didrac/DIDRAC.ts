import assert from 'node:assert';
import { HwTypeKey } from "@xormon/common/constants/hwTypeKey.constants";
import { STATUS } from '@const/healthStatus.constants';
import { RedfishHandler, RedfishDataType } from "../redfishapi/RedfishHandler";
import * as utils from "../redfishapi/utils";

export interface DIDRACItem {
  item_id: string;
  label: string;
}

export class DIDRAC extends RedfishHandler<RedfishDataType, DIDRACItem> {

  constructor(config, serviceLogger, serviceClient) {
    super(
      config,
      HwTypeKey.DIDRAC,
      serviceLogger,
      serviceClient
    );
  }

  private async getLastFetch() {
    return JSON.parse((await this.serviceClient.getData()) ?? "{}").timestamp ?? null;
  }

  private async updateLastFetch() {
    await this.serviceClient.saveData(
      JSON.stringify({
        timestamp: Date.now(),
      })
    );
  }

  private static transformHwInv(hwinv) {
    const getDeviceType = (key) => {
      const prefix = "DCIM_";
      const suffix = "View";
      return (key.startsWith(prefix) && key.endsWith(suffix))
          ? key.substring(prefix.length, key.length - suffix.length)
          : key;
    };

    const ret: any = {};

    for (const key in hwinv) {
      const devices = hwinv[key];
      const deviceList = Object.keys(devices).map((deviceId) => devices[deviceId]);
      if (deviceList.length === 0) {
        continue;
      }
      const deviceType = getDeviceType(key);
      for (const device of deviceList) {
        device.Name = device.DeviceDescription;
        // device.DeviceDescription = undefined; // TODO why does this set both Name and DeviceDescription to undefined???
      }
      ret[deviceType] = utils.makeHWInvTable(deviceList);
    }

    return ret;
  }

  protected customizeSchema(schema) {
    const device = schema.get("device");
    device.extensions = [
      ...device.extensions,
      {
        key: "hwinv",
        fn: async (client, data) => {
          const lastFetch = await this.getLastFetch();
          if ((lastFetch !== null)
              && (new Date(lastFetch).getDay() === new Date().getDay())) {
            this.serviceLogger.info("HW inventory already fetched; skipping.");
            return null;
          }
          await this.updateLastFetch();

          try {
            const managers = await client.tryGetData("/redfish/v1/Managers/");
            const managerUrl = managers.Members[0].href ?? managers.Members[0]["@odata.id"];
            const exportHwInvUrl = utils.combineUrls(managerUrl, "/Oem/Dell/DellLCService/Actions/DellLCService.ExportHWInventory/");
            await client.post(
              exportHwInvUrl,
              {
                ShareType: "Local",
                XMLSchema: "JSON",
              }
            );
          } finally {
            return client.tryGetData("/redfish/v1/Dell/hwinv.xml");
          }
        },
      },
    ];
    device.conf.add((data) => (data.hwinv !== null)
        ? {
          hwinv: DIDRAC.transformHwInv(data.hwinv),
        } : {}
    );

    const hwinvSurpress = ["memory", "fan", "powersupply"];
    hwinvSurpress.forEach((subsystem) => schema.get(subsystem).conf.add((data) => ({hwinv: {}})));

    const temperature = schema.get("temperature");
    temperature.filter = (t) => ["CPU", "Intake", "SystemBoard"].includes(t.PhysicalContext ?? t.Context);

    const system = schema.get("system");
    system.extensions = [
      ...system.extensions,
      {
        url: "Oem/Dell/DellSensors/",
        key: "sensors",
      },
    ];
    system.statusData.add((data) => {
      const extracted: any = (data.sensors.Members ?? []).filter(
        (sensor) => ((sensor.SensorType === "Other") && sensor.Id.indexOf("Battery") > 0)
      );
      return {
        Battery: extracted.map(b => ({
          nghs: utils.mapHealthStatus(b.CurrentState),
          BatteryName: b.ElementName,
          ...b,
        })),
      };
    });

    // TODO note somewhere that we may need to migrate it if someone doesn't have 1:1 System:Chassis

    const chassis = schema.get("chassis");
    chassis.extensions = [
      ...chassis.extensions,
      {
        key: "sensors",
        link: "Sensors",
      },
    ];
    const getUtilization = (data) => {
      const sensors = {
        "SystemBoardIOUsage": "io",
        "SystemBoardMEMUsage": "mem",
        "SystemBoardSYSUsage": "sys",
        "SystemBoardCPUUsage": "cpu",
      };
      const ret = {}
      for (const sensor of data?.sensors?.Members ?? []) {
        if (Object.keys(ret).length === Object.keys(sensors).length) {
          break;
        }
        if (!Object.keys(sensors).includes(sensor.Id)) {
          continue;
        }
        ret[sensors[sensor.Id]] = sensor.Reading;
      }
      return ret;
    };
    chassis.perf.add(getUtilization);
    chassis.conf.add((data) => ({
      _utilization: (Object.keys(getUtilization(data)).length > 0),
    }));

    return schema;
  }

}