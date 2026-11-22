import { HttpStatus } from "@nestjs/common";
import { HwTypeKey } from "@xormon/common/constants/hwTypeKey.constants";
import { RedfishHandler, RedfishDataType } from "../redfishapi/RedfishHandler";
import { RedfishError } from "../redfishapi/RedfishClient";
import { Extractable } from "../redfishapi/Extractable";
import { UtilityFunctions } from "../ts-modules/UtilityFunctions";
import { OMEClient } from "./OMEClient";
import { Schema } from "../redfishapi/Schema";
import * as utils from "../redfishapi/utils";

export interface DELLOMEItem {
  item_id: string;
  label: string;
}

const DEVICE_TYPE_SERVER = 1000;
const DEVICES_URL = "/api/DeviceService/Devices";
const PREFETCH_CONCURRENCY = 12;
const REQUEST_TIMEOUT_MS = 90 * 1000;
const REQUEST_ATTEMPTS = 2;
const RETRY_PAUSE_MS = 2 * 1000;
const RETRY_DEADLINE_MS = 2 * 60 * 1000;
const SLOW_REQUEST_MS = 10 * 1000;
const HEALTH_FALLBACK_MAX_AGE_MS = 30 * 60 * 1000;
const STATE_REFRESH_MS = HEALTH_FALLBACK_MAX_AGE_MS / 2;
const INVENTORY_TYPES = new Set([
  "deviceLicense",
  "deviceSoftware",
  "serverArrayDisks",
  "serverFcCards",
  "serverMemoryDevices",
  "serverNetworkInterfaces",
  "serverOperatingSystems",
  "serverPowerSupplies",
  "serverProcessors",
  "serverRaidControllers",
]);
const OME_STATUS: Record<number, string> = {
  1000: "OK",
  2000: "Unknown",
  3000: "Warning",
  4000: "Critical",
  5000: "Unknown", // NOSTATUS
};

const PSU_REDUNDANCY: Record<string, string> = {
  "0": "Unknown",
  "2": "Fully Redundant",
  "3": "Degraded Redundancy",
  "4": "Redundancy Lost",
  "5": "Overall Failure",
};

interface OmeDevice {
  device: any;
  power: any;
  temperature: any;
  inventory: Record<string, any>;
  health: Record<string, number>;
  inventoryFresh: boolean;
}

interface LastGood {
  inventory?: Record<string, any>;
  health?: Record<string, number>;
  healthAt?: number;
}

interface SavedState {
  devices: Record<string, LastGood>;
  savedAt: number;
}

export class DELLOME extends RedfishHandler<RedfishDataType, DELLOMEItem> {
  private devices: OmeDevice[] = [];
  private byId: Record<number, OmeDevice> = {};
  private prefetchError: string | undefined = undefined;
  private persistState = true;

  constructor(config, serviceLogger, serviceClient) {
    super(
      config,
      HwTypeKey.DELLOME,
      serviceLogger,
      serviceClient
    );
    this.client = new OMEClient(
      this.client.protocol,
      this.client.host,
      this.client.port,
      this.client.username,
      this.client.password,
      this.client.logger,
      this.client.auth,
      this.client.token,
      this.client.location,
      this.client.tls
    );
  }

  private static confDone = new Set<string>();

  async start(taskKeys?: string[]) {
    const needsConf = (taskKeys !== undefined)
        && !taskKeys.includes("conf")
        && !DELLOME.confDone.has(this.hostcfg_id);

    if (needsConf) {
      this.serviceLogger.info(
        "Configuration not saved yet in this service run, including it in this cycle"
      );
    }

    const keys = needsConf ? [...taskKeys, "conf", "hwinv"] : taskKeys;

    await super.start(keys);

    if ((keys === undefined) || keys.includes("conf")) {
      const complete = (this.devices.length > 0) && this.devices.every((d) => d.inventoryFresh);
      if (complete) {
        DELLOME.confDone.add(this.hostcfg_id);
      } else {
        this.serviceLogger.info("Configuration incomplete, it will be sent again in the next cycle");
      }
    }
  }

  async getAllItems(test = false) {
    this.prefetchError = undefined;
    this.persistState = !test;
    const items = await super.getAllItems(test);
    if (this.prefetchError !== undefined) {
      throw new RedfishError(this.prefetchError);
    }
    return items;
  }

  // fetch
  private static async pooled<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
    const ret: R[] = new Array(items.length);
    let next = 0;
    const worker = async () => {
      while (true) {
        const i = next++;
        if (i >= items.length) {
          return;
        }
        ret[i] = await fn(items[i]);
      }
    };
    await Promise.all(
      Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, worker)
    );
    return ret;
  }

  private async getAll(client, url: string): Promise<any[]> {
    const ret = [];
    let next = url;
    for (let page = 0; (next !== undefined) && (page < 1000); ++page) {
      const data = await client.getData(next);
      ret.push(...(data.value ?? []));
      next = data["@odata.nextLink"];
    }
    return ret;
  }

  private restrict(devices: any[]) {
    const sorted = [...devices].sort(
      (a, b) => String(a.DeviceServiceTag).localeCompare(String(b.DeviceServiceTag))
    );
    const limit = Number(this.config.limit ?? 30);
    return sorted.map((device, i) => ({
      device,
      restricted: ((limit !== -1) && (i >= limit)),
    }));
  }

  private async getServers(client) {
    const devices = await this.getAll(client, DEVICES_URL);
    return this.restrict(devices.filter((d) => (d.Type === DEVICE_TYPE_SERVER)));
  }

  private static errorText(err: any): string {
    if (typeof err === "string") {
      return err;
    }
    const inner = err?.error;
    const text = err?.message
        ?? ((typeof inner === "string") ? inner : (inner?.message ?? inner?.code));
    if (text !== undefined) {
      return String(text);
    }
    try {
      return JSON.stringify(err);
    } catch (ignore) {
      return String(err);
    }
  }

  private static seedCache(client: any, path: string, data: any) {
    if ((client.cache !== undefined) && (client.cache[path] === undefined)) {
      client.cache[path] = { data, headers: {}, status: HttpStatus.OK };
    }
  }

  private async fetchJson(client: any, path: string, prefetchStart: number): Promise<any | undefined> {
    for (let attempt = 1; attempt <= REQUEST_ATTEMPTS; ++attempt) {
      const started = Date.now();
      try {
        const response = await UtilityFunctions.makeRequestWithRedirects(
          client.protocol,
          client.port,
          "GET",
          {
            host: client.host,
            path,
          },
          {
            headers: client.getHeaders(),
            tlsVersion: client.tls,
            timeout: REQUEST_TIMEOUT_MS,
          }
        );
        if (response.status !== HttpStatus.OK) {
          throw new RedfishError(`HTTP ${response.status}`);
        }
        const data = JSON.parse(response.data);
        const took = Date.now() - started;
        if (took >= SLOW_REQUEST_MS) {
          this.serviceLogger.info(`Slow GET '${path}' took ${(took / 1000).toFixed(1)} s (attempt ${attempt})`);
        }
        return data;
      } catch (err) {
        const took = ((Date.now() - started) / 1000).toFixed(1);
        const canRetry = (attempt < REQUEST_ATTEMPTS) && ((Date.now() - prefetchStart) < RETRY_DEADLINE_MS);
        const message = `GET '${path}' failed after ${took} s (attempt ${attempt}): ${DELLOME.errorText(err)}`;
        if (!canRetry) {
          this.serviceLogger.error(message);
          return undefined;
        }
        this.serviceLogger.info(`${message}, retrying`);
        await new Promise((resolve) => setTimeout(resolve, RETRY_PAUSE_MS));
      }
    }
    return undefined;
  }

  private async loadState(): Promise<SavedState | undefined> {
    try {
      const raw = await this.serviceClient.getData();

      if ((raw?.devices !== null) && (typeof raw?.devices === "object") && Number.isFinite(raw?.savedAt)) {
        this.serviceLogger.info(
          `Loaded last known OME data of ${Object.keys(raw.devices).length} server(s), saved ${new Date(raw.savedAt).toISOString()}`
        );
        return raw as SavedState;
      }
      this.serviceLogger.info("No last known OME data saved yet");
    } catch (err) {
      this.serviceLogger.error(`Cannot load last known OME data: ${DELLOME.errorText(err)}`);
    }
    return undefined;
  }

  private static stateContent(value: any): string {
    if (Array.isArray(value)) {
      return `[${value.map((v) => DELLOME.stateContent(v)).sort().join(",")}]`;
    }
    if ((value !== null) && (typeof value === "object")) {
      const entries = Object.keys(value).sort()
        .filter((k) => (k !== "healthAt") && (value[k] !== undefined))
        .map((k) => `${JSON.stringify(k)}:${DELLOME.stateContent(value[k])}`);
      return `{${entries.join(",")}}`;
    }
    return JSON.stringify(value) ?? "null";
  }

  private async saveState(devices: Record<string, LastGood>, saved: SavedState | undefined) {
    if ((saved !== undefined)
        && ((Date.now() - saved.savedAt) < STATE_REFRESH_MS)
        && (DELLOME.stateContent(devices) === DELLOME.stateContent(saved.devices))) {
      return;
    }

    const state: SavedState = { devices, savedAt: Date.now() };
    try {
      const res = await this.serviceClient.saveData(state);
      if (!UtilityFunctions.isSuccessStatusCode(res.statusCode)) {
        throw new RedfishError(`HTTP ${res.statusCode}${res.message ? ` ${res.message}` : ""}`);
      }
      const kb = (Buffer.byteLength(JSON.stringify(state)) / 1024).toFixed(1);
      this.serviceLogger.info(`Last known OME data of ${Object.keys(devices).length} server(s) saved (${kb} kB)`);
    } catch (err) {
      this.serviceLogger.error(`Cannot save last known OME data: ${DELLOME.errorText(err)}`);
    }
  }

  private async prefetch(client, light = false): Promise<{ count: number, restricted: number }> {
    const prefetchStart = Date.now();
    let servers: { device: any, restricted: boolean }[];
    try {
      servers = await this.getServers(client);
    } catch (err) {
      this.prefetchError = `Cannot list OME devices: ${DELLOME.errorText(err)}`;
      DELLOME.seedCache(client, DEVICES_URL, { value: [] });
      throw new RedfishError(this.prefetchError);
    }
    const wanted = servers.filter((s) => !s.restricted).map((s) => s.device);

    const saved = this.persistState ? await this.loadState() : undefined;
    const lastGood: Record<string, LastGood> = {};
    let anyFresh = false;

    this.devices = await DELLOME.pooled(wanted, PREFETCH_CONCURRENCY, async (device: any): Promise<OmeDevice> => {
      const base = device["@odata.id"] ?? `/api/DeviceService/Devices(${device.Id})`;
      DELLOME.seedCache(client, base, device);
      if (light) {
        return { device, power: {}, temperature: {}, inventory: {}, health: {}, inventoryFresh: false };
      }

      const [power, temperature, inventoryRaw, healthRaw] = await Promise.all([
        this.fetchJson(client, `${base}/Power`, prefetchStart),
        this.fetchJson(client, `${base}/Temperature`, prefetchStart),
        this.fetchJson(client, `${base}/InventoryDetails`, prefetchStart),
        this.fetchJson(client, `${base}/SubSystemHealth`, prefetchStart),
      ]);

      const last: LastGood = { ...(saved?.devices[device.Id] ?? {}) };

      let inventory: Record<string, any> = {};
      const inventoryFresh = Array.isArray(inventoryRaw?.value);
      if (inventoryFresh) {
        for (const section of inventoryRaw.value) {
          if (INVENTORY_TYPES.has(section.InventoryType)) {
            inventory[section.InventoryType] = section.InventoryInfo;
          }
        }
        last.inventory = inventory;
        anyFresh = true;
      } else if (last.inventory !== undefined) {
        this.serviceLogger.info(`Using last known inventory of ${device.DeviceName} (${device.DeviceServiceTag})`);
        inventory = last.inventory;
      }

      let health: Record<string, number> = {};
      if (Array.isArray(healthRaw?.value)) {
        for (const entry of healthRaw.value) {
          health[entry.SubSystem] = Number(entry.RollupStatus);
        }
        last.health = health;
        last.healthAt = Date.now();
        anyFresh = true;
      } else if ((last.health !== undefined) && ((Date.now() - (last.healthAt ?? 0)) <= HEALTH_FALLBACK_MAX_AGE_MS)) {
        this.serviceLogger.info(`Using last known subsystem health of ${device.DeviceName} (${device.DeviceServiceTag})`);
        health = last.health;
      }

      if ((last.inventory !== undefined) || (last.health !== undefined)) {
        lastGood[device.Id] = last;
      }

      return {
        device,
        power: power ?? {},
        temperature: temperature ?? {},
        inventory,
        health,
        inventoryFresh,
      };
    });

    this.byId = {};
    for (const d of this.devices) {
      this.byId[d.device.Id] = d;
    }

    if (this.persistState && anyFresh) {
      await this.saveState(lastGood, saved);
    }

    const restricted = servers.filter((s) => s.restricted).length;
    this.serviceLogger.info(
      `Prefetched ${this.devices.length} OME server(s) in ${((Date.now() - prefetchStart) / 1000).toFixed(1)} s`
      + `${restricted > 0 ? `, ${restricted} skipped by licence` : ""}`
    );
    return { count: this.devices.length, restricted };
  }

  private resolve(data: any): OmeDevice {
    const id = data?.Id ?? data?.device?.Id;
    const found = this.byId[id];
    if (found === undefined) {
      throw new TypeError(`No prefetched OME data for device Id '${id}'`);
    }
    return found;
  }

  private static health(code: number): string {
    return OME_STATUS[code] ?? "Unknown";
  }

  private static redundancy(code: any): string | undefined {
    const key = String(code ?? "");
    if (key === "") {
      return undefined;
    }
    return PSU_REDUNDANCY[key] ?? key;
  }

  private static totalMemoryMb(inventory: Record<string, any>): number {
    return (inventory.serverMemoryDevices ?? [])
      .reduce((acc, dimm) => acc + Number(dimm.Size ?? 0), 0);
  }

  private buildManager(raw: any) {
    const ome = this.resolve(raw);
    const { device } = ome;
    const management = (device.DeviceManagement ?? [])[0] ?? {};
    const profile = (management.ManagementProfile ?? [])[0] ?? {};
    const license = (ome.inventory.deviceLicense ?? [])[0] ?? {};

    return {
      ...raw,
      UUID: `${device.DeviceServiceTag}:${profile.AgentName ?? "SP"}`,
      FirmwareVersion: profile.Version,
      IPAddress: management.NetworkAddress,
      MacAddress: management.MacAddress,
      _dnsName: management.DnsName,
      SerialNumber: device.DeviceServiceTag,
      Status: {
        Health: DELLOME.health(profile.Status ?? device.Status),
      },
      Oem: {
        Dell: {
          License: {
            LicenseString: license.LicenseDescription ?? "Unknown",
          },
        },
      },
      logs: {},
    };
  }

  private buildChassis(raw: any) {
    const ome = this.resolve(raw);
    const { device, power, temperature } = ome;
    const psus = ome.inventory.serverPowerSupplies ?? [];
    const capacity = psus.reduce((acc, psu) => acc + Number(psu.OutputWatts ?? 0), 0);

    return {
      ...raw,
      SerialNumber: device.DeviceServiceTag,
      ChassisType: "RackMount",
      Manufacturer: "Dell Inc.",
      Model: device.Model,
      SKU: device.DeviceServiceTag,
      PowerCapacityWatts: (capacity > 0) ? capacity : undefined,
      Status: {
        Health: DELLOME.health(device.Status),
      },
      _power: power,
      _temperature: temperature,
      _health: ome.health,
      _powersupplies: psus,
    };
  }

  private buildSystem(raw: any) {
    const ome = this.resolve(raw);
    const { device } = ome;
    const inv = ome.inventory;
    const os = (inv.serverOperatingSystems ?? [])[0] ?? {};
    const processors = inv.serverProcessors ?? [];
    const software = inv.deviceSoftware ?? [];

    const firmware = software
      .filter((s) => (s.SoftwareType !== "APPL"))
      .map((s) => ({
        Name: s.DeviceDescription,
        Version: s.Version,
        Oem: { Dell: { DeviceContext: s.InstanceId } },
      }));

    return {
      ...raw,
      SerialNumber: device.DeviceServiceTag,
      UUID: device.DeviceServiceTag,
      Model: device.Model,
      SKU: device.DeviceServiceTag,
      HostName: os.Hostname ?? device.DeviceName,
      BiosVersion: (software.find((s) => (s.DeviceDescription === "BIOS")) ?? {}).Version,
      MemorySummary: {
        TotalSystemMemoryGiB: DELLOME.totalMemoryMb(inv) / 1024,
        Status: { Health: DELLOME.health(ome.health.Memory ?? device.Status) },
      },
      ProcessorSummary: {
        Count: processors.length,
        Model: (processors[0] ?? {}).ModelName ?? (processors[0] ?? {}).Family,
        Status: { Health: DELLOME.health(ome.health.Processor ?? device.Status) },
      },
      Status: {
        Health: DELLOME.health(device.Status),
      },
      firmwareinventory: { Members: firmware },
      softwareinventory: { Members: [] },
      logs: {},
      _os: os,
      _inventory: inv,
    };
  }

  // schema
  getSchema(schema: Schema, light = false) {
    const OME = this;
    const temperature = schema.get("temperature");
    temperature.url = undefined;
    temperature.link = "@odata.id";
    temperature.filter = undefined;
    temperature.data = (data) => {
      const reading = Number(OME.resolve(data).temperature?.instantaneousTemperature);
      if (!Number.isFinite(reading)) {
        return [];
      }
      return {
        Name: "Inlet Ambient",
        PhysicalContext: "Intake",
        ReadingCelsius: reading,
      };
    };

    const powersupply = schema.get("powersupply");
    powersupply.url = undefined;
    powersupply.link = "@odata.id";
    powersupply.perf = new Extractable();
    powersupply.hwinv = undefined;
    powersupply.data = (data) => {
      return (OME.resolve(data).inventory.serverPowerSupplies ?? []).map((psu: any) => ({
        SerialNumber: psu.SerialNumber,
        Location: psu.Location,
        Model: psu.Model,
        PowerCapacityWatts: psu.OutputWatts,
        LineInputVoltage: psu.InputVoltage,
        RedundancyState: DELLOME.redundancy(psu.RedundancyState),
        FirmwareVersion: psu.FirmwareVersion,
        Status: { Health: DELLOME.health(psu.Status) },
      }));
    };
    powersupply.arch = {
      label: (data) => {
        const location = String(data.Location ?? "").trim();
        return (location !== "") ? location : data.SerialNumber;
      },
    };
    powersupply.conf = new Extractable((data) => ({
      ...utils.extractLowercaseRecord(
        data,
        [
          "SerialNumber",
          "Model",
          "PowerCapacityWatts",
          "LineInputVoltage",
          "RedundancyState",
        ]
      ),
      firmware: data.FirmwareVersion,
    }));

    const fibrechannel = schema.get("fibrechannel");
    fibrechannel.url = undefined;
    fibrechannel.link = "@odata.id";
    fibrechannel.internalId = "wwn";
    fibrechannel.filter = undefined;
    fibrechannel.arch = {
      label: (data) => (data.Fqdd || data.DeviceDescription || data.wwn),
      wwn: "wwn",
    };
    fibrechannel.data = (data) => {
      return (OME.resolve(data).inventory.serverFcCards ?? [])
        .map((card) => {
          const raw = String(card.Wwpn || card.Wwn || card.VirtualWwpn || "").replaceAll(":", "");
          return {
            ...card,
            wwn: ((raw === "") || /^0+$/.test(raw)) ? undefined : raw,
          };
        })
        .filter((card) => (card.wwn !== undefined));
    };

    const chassis = schema.get("chassis");
    chassis.url = undefined;
    chassis.link = "@odata.id";
    chassis.parent = undefined;
    chassis.extensions = [];
    chassis.data = (data) => OME.buildChassis(data);
    chassis.perf = new Extractable((data) => {
      const num = (v) => {
        const n = Number(v);
        return Number.isFinite(n) ? n : undefined;
      };
      const power = num((data._power ?? {}).power);

      return (power === undefined) ? {} : {
        average_consumed_watts: power,
      };
    });
    chassis.conf = new Extractable((data) => ({
      ...utils.extractLowercaseRecord(
        data,
        [
          "ChassisType",
          "Manufacturer",
          "Model",
          "SKU",
          "PowerCapacityWatts",
          "SerialNumber",
        ]
      ),
    }));
    chassis.statusData = new Extractable((data) => {
      const ret: Record<string, any> = {
        chassis: {
          nghs: utils.mapHealthStatus(data.Status?.Health),
          Status: data.Status,
        },
        powersupplies: (data._powersupplies ?? []).map((psu) => ({
          nghs: utils.mapHealthStatus(DELLOME.health(psu.Status)),
          SerialNumber: psu.SerialNumber,
          Status: { Health: DELLOME.health(psu.Status) },
        })),
      };
      for (const subsystem in data._health ?? {}) {
        ret[subsystem.toLowerCase()] = {
          info: { Name: subsystem },
          nghs: utils.mapHealthStatus(DELLOME.health(data._health[subsystem])),
          Status: { Health: DELLOME.health(data._health[subsystem]) },
        };
      }
      return ret;
    });
    chassis.status = {
      data: (data) => {
        const failing = Object.keys(data._health ?? {})
          .filter((s) => (DELLOME.health(data._health[s]) !== "OK"));
        return failing.join("; ");
      },
    };
    chassis.children = [
      temperature,
      powersupply,
      fibrechannel,
    ];

    // system: OS, CPU, memory, BIOS, firmware
    const system = schema.get("system");
    system.url = undefined;
    system.link = "@odata.id";
    system.parent = undefined;
    system.extensions = [];
    system.children = [];
    system.data = (data) => OME.buildSystem(data);
    system.hwinv = {
      fn: (data) => {
        const inv = data._inventory ?? {};
        const tables: Record<string, any> = {};
        const add = (tab: string, rows: any[], ...nameKeys: string[]) => {
          const list = (rows ?? []).map((row) => {
            for (const key of ["Name", ...nameKeys]) {
              const value = row[key];
              if ((value !== undefined) && (value !== null) && (String(value) !== "")) {
                return (key === "Name") ? row : { ...row, Name: String(value) };
              }
            }
            return { ...row, Name: "-" };
          });
          if (list.length > 0) {
            tables[tab] = utils.makeHWInvTable(list);
          }
        };
        add("Processors", inv.serverProcessors ?? [], "SlotNumber", "ModelName");
        add("Memory", inv.serverMemoryDevices ?? [], "DeviceDescription");
        add("Power Supplies", (inv.serverPowerSupplies ?? []).map(
          (psu) => ({ ...psu, RedundancyState: DELLOME.redundancy(psu.RedundancyState) })
        ), "Location");
        add("Physical Disks", inv.serverArrayDisks ?? [], "DiskNumber", "EnclosureId");
        add("RAID Controllers", (inv.serverRaidControllers ?? []).map(
          ({ ServerVirtualDisks, ...rest }) => rest
        ), "Fqdd", "DeviceDescription");
        add("Virtual Disks", (inv.serverRaidControllers ?? []).flatMap(
          (c) => (c.ServerVirtualDisks ?? [])
        ), "Fqdd");
        add("Network Interfaces", (inv.serverNetworkInterfaces ?? []).flatMap(
          (nic) => (nic.Ports ?? []).map((port) => ({
            NicId: nic.NicId,
            VendorName: nic.VendorName,
            PortId: port.PortId,
            ProductName: port.ProductName,
            LinkStatus: port.LinkStatus,
            LinkSpeed: port.LinkSpeed,
            MacAddress: port.Partitions?.[0]?.CurrentMacAddress,
          }))
        ), "PortId", "NicId");
        add("FC Cards", inv.serverFcCards ?? [], "Fqdd", "DeviceDescription");
        add("Firmware", inv.deviceSoftware ?? [], "DeviceDescription", "InstanceId");
        add("Operating System", inv.serverOperatingSystems ?? [], "OsName");
        return tables;
      },
    };

    const manager = schema.get("manager");
    manager.url = undefined;
    manager.link = "@odata.id";
    manager.extensions = [];
    manager.data = (data) => OME.buildManager(data);
    manager.arch = {
      label: (data) => (data._dnsName || data.IPAddress || data.UUID),
    };
    manager.conf.add((data) => ({
      ...utils.tryExtract(
        data,
        {
          license: [
            ["Oem", "Dell", "License", "LicenseString"],
          ],
          ip_address: [
            ["IPAddress"],
          ],
          mac_address: [
            ["MacAddress"],
          ],
        }
      ),
    }));
    manager.children = [
      chassis,
      system,
    ];

    const device = {
      subsystem: "device",
      url: DEVICES_URL,
      data: () => OME.devices.map((d) => ({
        ...d.device,
        Status: { Health: DELLOME.health(d.device.Status) },
      })),
      internalId: "DeviceServiceTag",
      children: [
        manager,
      ],
      arch: {
        label: "DeviceName",
      },
    };

    const mgmt = {
      subsystem: "mgmt",
      id: (item) => item.hostcfg_id,
      extensions: [
        {
          key: "omedata",
          fn: async (client) => {
            try {
              return await OME.prefetch(client, light);
            } catch (err) {
              OME.prefetchError ??= `OME prefetch failed: ${DELLOME.errorText(err)}`;
              throw err;
            }
          },
        },
      ],
      children: [
        device,
      ],
      arch: () => ({
        label: OME.hostalias,
      }),
    };

    return [mgmt];
  }

  protected customizeSchema(schema) {
    return new Schema(this.getSchema(schema));
  }

  getConf(items) {
    if (!items.some((item) => (item.subsystem === "chassis"))) {
      this.serviceLogger.info("No OME server devices found, skipping summary data");
      const confData: Record<string, any> = {};
      for (const item of items) {
        const conf = item.getConf();
        if (Object.keys(conf).length > 0) {
          confData[item.getItemId()] = conf;
        }
      }
      return confData;
    }
    return super.getConf(items);
  }

  protected testSchema(schema) {
    const simplified = super.testSchema(new Schema(this.getSchema(schema, true)));
    const manager = simplified.get("manager");
    manager.children = [
      simplified.get("chassis"),
      simplified.get("system"),
    ];

    return simplified;
  }

  async getTests(task) {
    const ret = [];

    const servers = await this.getServers(this.client);
    for (const { device, restricted } of servers) {
      if (restricted) {
        ret.push({
          label: "License restriction",
          successFn: async () => false,
          textFn: () => "More servers available. Please upgrade your license.",
          acceptable: true,
        });
        break;
      }
      ret.push({
        label: `${device.DeviceName}`,
        successFn: async () => (device.ConnectionState === true),
        textFn: (success) => `${device.DeviceName} (${device.DeviceServiceTag}) ${
          success ? "available" : "unreachable from OME"
        }.`,
        acceptable: true,
      });
    }

    if (servers.length === 0) {
      ret.push({
        label: "Devices",
        successFn: async () => false,
        textFn: () => "OME manages no server-type devices.",
        acceptable: true,
      });
    }

    return [
      ...ret,
      ...(await super.getTests(task)),
    ];
  }

}
