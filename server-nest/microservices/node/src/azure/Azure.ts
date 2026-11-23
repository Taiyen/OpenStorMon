import { CoreRequestHandler, DataPropsType, KeyTypeGeneric, PerfData, SubsystemHierarchy } from "../ts-modules/MicroServiceCore/services/coreRequestHandler/CoreRequestHandler";
import { RequestMethod } from "@xormon/request/request.builder";
import { IBMCloudProps, IBMCloudVPCRegion } from "@xormon/common/hostcfgs/ibmcloud.data";
import { createHash } from "@xormon/util/crypto";
import { AzureProps } from "@xormon/common/hostcfgs/azure.data";
import { FormulaType } from "exceljs";
import { TestManager } from "../ts-modules/TestManager";

//implements the DataPropsType that every ms data needs to implement
export class AzureDataType extends AzureProps implements DataPropsType {
  hostcfg_id: string;
  hostalias: string;
  //here you should define your advanced settings:
  //CLOUD_DEBUG?: string;
  //SOME_OTHER_VAR?: string;
}

export interface AzureMgroup {
  item_id: string,
  label: string,
  subscription: KeyTypeGeneric<AzureSubscription>;
}

export interface AzureSubscription {
  item_id: string,
  label: string,
  rgroup: KeyTypeGeneric<AzureResourceGroup>;
}

export interface AzureResourceGroup {
  item_id: string,
  label: string,
  account: KeyTypeGeneric<AzureStorageAccount>,
  vm: KeyTypeGeneric<AzureVM>
}

export interface AzureVM {
  id: string;
  item_id: string,
  label: string,
  //ip_adress: string,
  location: string,
  instance_size: string,
  disk_size: string,
  os: string,
  state: string,
  ip_address: string,
  powerStateCode: string,
  powerStateLevel: string,
  powerStateMessage: string,
  provisioningStateCode: string,
  provisioningStateLevel: string,
  provisioningStateMessage: string,

}

export interface AzureStorageAccount {
  item_id: string,
  label: string,
}

export class Azure extends CoreRequestHandler<AzureDataType, AzureMgroup> {

  protected rootObject: KeyTypeGeneric<AzureMgroup>;
  private azureHierarchy: SubsystemHierarchy = {
    subsystem: "mgroup",
    access_key: "mgroup",
    skipConf: true,
    rootItem: true,
    children: [
      {
        subsystem: "subscription",
        access_key: "subscription",
        confExclude: [],
        children: [
          {
            subsystem: "rgroup",
            access_key: "rgroup",
            confExclude: [],
            children: [
              {
                subsystem: "vm",
                access_key: "vm",
                confExclude: [],
              },
              {
                subsystem: "database",
                access_key: "database",
                confExclude: [],
              },
              {
                subsystem: "account",
                access_key: "account",
                confExclude: [],
              }
            ]
          },
        ]
      }
    ]
  }
  private vmIdMap: Record<string, string> = {};
  protected perfData: PerfData = {
    vm: {},
    account: {}
  }

  async start() {
    await this.setData();
    this.rootObject[this.hostcfg_id] = {
      item_id: this.hostcfg_id,
      label: this.hostalias,
      subscription: {}
    }
    await this.setToken();
    let subCount = 1;

    const subscriptionArray = await this.processRequest<{ subscriptions: any }>({
      url: "https://management.azure.com/subscriptions?api-version=2022-12-01",
      dataPaths: [["body", "value"]],
      accessKeys: ["subscriptions"]
    },
      RequestMethod.GET
    );
    const subIdLabelMap: Record<string, string> = {};
    for (const subscription of subscriptionArray.subscriptions) {
      subIdLabelMap[subscription.subscriptionId] = subscription.displayName;
    }

    for (const subscription of this.taskInfo.data.subscriptions) {
      const rgroups = await this.fetchRgroups(subscription);
      this.rootObject[this.hostcfg_id].subscription[subscription] = {
        item_id: subscription,
        label: subIdLabelMap[subscription] ? subIdLabelMap[subscription] : `Subscription ${subCount}`,
        rgroup: this.mapObjectValuesToKeyGenericsByKey<AzureResourceGroup>(
          this.mapObjectValues<AzureResourceGroup>(
            rgroups,
            [["name"], ["name"]],
            ["item_id", "label"]
          ),
          "item_id",
          true,
          subscription
        )
      }

      subCount++;

      const vmsPerRgroup = await this.awaitArrayInstancesByItemId(
        Object.values(this.rootObject[this.hostcfg_id].subscription[subscription].rgroup),
        "https://management.azure.com/subscriptions/" + subscription + "/resourceGroups/:label:/providers/Microsoft.Compute/virtualMachines?api-version=2019-12-01",
        [["body", "value"]],
        "item_id",
        RequestMethod.GET,
        null,
        ["label"],
        undefined
      );
      let vmPromises: KeyTypeGeneric<Promise<any>[]> = {};
      for (const rGroupKey in vmsPerRgroup) {
        this.rootObject[this.hostcfg_id].subscription[subscription].rgroup[rGroupKey].vm = this.mapObjectValuesToKeyGenerics<AzureVM>(
          vmsPerRgroup[rGroupKey],
          [
            ["id"],
            ["name"],
            ["location"],
            ["properties", "vmId"],
            ["properties", "hardwareProfile", "vmSize"],
            ["properties", "storageProfile", "osDisk", "diskSizeGB"],
          ],
          ["id", "label", "location", "item_id", "instance_size", "disk_size"]
        );
        for (const vmKey in this.rootObject[this.hostcfg_id].subscription[subscription].rgroup[rGroupKey].vm) {
          this.vmIdMap[this.rootObject[this.hostcfg_id].subscription[subscription].rgroup[rGroupKey].vm[vmKey].id.toLowerCase()] = vmKey;
          vmPromises[vmKey] = [
            this.processRequest({
              url: `https://management.azure.com/subscriptions/${subscription}/resourceGroups/${this.rootObject[this.hostcfg_id].subscription[subscription].rgroup[rGroupKey].label}/providers/Microsoft.Network/publicIPAddresses/${this.rootObject[this.hostcfg_id].subscription[subscription].rgroup[rGroupKey].vm[vmKey].label}-ip/?api-version=2020-05-01`,
              dataPaths: [["body", "properties", "ipAddress"]],
              accessKeys: ["ip_address"]
            },
              RequestMethod.GET
            ).catch(() => {
              // VM doesn't have a public IP or uses a different naming convention
              return null;
            }),
            this.processRequest({
              url: `https://management.azure.com/subscriptions/${subscription}/resourceGroups/${this.rootObject[this.hostcfg_id].subscription[subscription].rgroup[rGroupKey].label}/providers/Microsoft.Compute/virtualMachines/${this.rootObject[this.hostcfg_id].subscription[subscription].rgroup[rGroupKey].vm[vmKey].label}/instanceView?api-version=2019-12-01`,
              dataPaths: [
                ["body"],
              ],
              accessKeys: ["status"]
            },
              RequestMethod.GET
            )
          ]
        }
        for (const vmKey in this.rootObject[this.hostcfg_id].subscription[subscription].rgroup[rGroupKey].vm) {
          try {
            const ipObject = await vmPromises[vmKey][0];
            let statusObject = (await vmPromises[vmKey][1]);
            if (ipObject) {
              this.rootObject[this.hostcfg_id].subscription[subscription].rgroup[rGroupKey].vm[vmKey].ip_address = ipObject.ip_address;
            }

            if (statusObject && statusObject.status) {
              statusObject = statusObject.status;
              this.rootObject[this.hostcfg_id].subscription[subscription].rgroup[rGroupKey].vm[vmKey].os = `${statusObject.osName} (${statusObject.osVersion})`;
              if (Array.isArray(statusObject.statuses)) {
                for (const status of statusObject.statuses) {
                  if (status.code === 'PowerState/running') {
                    this.rootObject[this.hostcfg_id].subscription[subscription].rgroup[rGroupKey].vm[vmKey].state = status.displayStatus;
                    this.rootObject[this.hostcfg_id].subscription[subscription].rgroup[rGroupKey].vm[vmKey].powerStateCode = status.code;
                    this.rootObject[this.hostcfg_id].subscription[subscription].rgroup[rGroupKey].vm[vmKey].powerStateLevel = status.level;
                    this.rootObject[this.hostcfg_id].subscription[subscription].rgroup[rGroupKey].vm[vmKey].powerStateMessage = status.displayStatus;
                  } else if (status.code === 'ProvisioningState/succeeded') {
                    this.rootObject[this.hostcfg_id].subscription[subscription].rgroup[rGroupKey].vm[vmKey].provisioningStateCode = status.code;
                    this.rootObject[this.hostcfg_id].subscription[subscription].rgroup[rGroupKey].vm[vmKey].provisioningStateLevel = status.level;
                    this.rootObject[this.hostcfg_id].subscription[subscription].rgroup[rGroupKey].vm[vmKey].provisioningStateMessage = status.displayStatus;
                  }
                }
              }
            }
          }
          catch (error) {
            console.error(error);
          }
          delete vmPromises[vmKey];
        }
      }

      const accountsPerRgroup = await this.awaitArrayInstancesByItemId(
        Object.values(this.rootObject[this.hostcfg_id].subscription[subscription].rgroup),
        "https://management.azure.com/subscriptions/" + subscription + "/resourceGroups/:label:/providers/Microsoft.Storage/storageAccounts?api-version=2022-09-01",
        [["body", "value"]],
        "item_id",
        RequestMethod.GET,
        null,
        ["label"]
      );

      for (const rGroupKey in accountsPerRgroup) {
        this.rootObject[this.hostcfg_id].subscription[subscription].rgroup[rGroupKey].account = this.mapObjectValuesToKeyGenericsByKey<AzureStorageAccount>(
          this.mapObjectValues(
            accountsPerRgroup[rGroupKey],
            [
              ["name"],
              ["location"],
              ["id"],
              ["properties", "publicNetworkAccess"],
              ["properties", "minimumTlsVersion"],
              ["properties", "provisioningState"],
              ["sku", "name"],
              ["kind"]
            ],
            ["label", "location", "item_id", "publicNetworkAccess", "minimumTlsVersion", "provisioningState", "performance", "kind"]
          ),
          "item_id",
          true
        );
      }
    }
    this.saveConfsByHierarchy(this.rootObject[this.hostcfg_id], this.azureHierarchy);
    this.addArchitecture(this.rootObject, this.azureHierarchy);
    await this.perf();
    await this.sendData();
    await this.saveLastTimestamp();
  }

  async test(testManager: TestManager): Promise<boolean> {
    try {
      await this.setToken();
      testManager.addSection("API Test token", true, "Token test successful.");
    } catch (error) {
      testManager.addSection("API Test token", false, "Token test failed.");
      return false;
    }
    let subSections: string[] = [];
    let failedOnce = false;
    for (const subscription of this.taskInfo.data.subscriptions) {
      try {
        const rgroups = await this.fetchRgroups(subscription);
        subSections.push(`Number of Resource Groups for Subscription ${subscription}: ${rgroups.length}`);
      } catch (error) {
        subSections.push(`Failed while getting resources for Subscription ${subscription}.`);
        failedOnce = true;
      }
    }
    testManager.addSection("Resources", !failedOnce, subSections.join("\n"))
    return true;
  }

  async setToken() {
    const { host, apiPort } = this.taskInfo.data;
    if (host && host !== 'management.azure.com') {
      // Custom endpoint (private endpoint, simulator): it serves the management, login and
      // Log Analytics APIs, usually with a self-signed certificate the pool's agent accepts.
      const pool = this.requestPool as any;
      const simpleRequest = pool.simpleRequest.bind(pool);
      const base = `https://${host}${apiPort ? ':' + apiPort : ''}`;
      pool.simpleRequest = (options: any, _useAgent: boolean, parse: boolean) => simpleRequest(
        { ...options, url: options.url.replace(/^https:\/\/(management\.azure\.com|login\.microsoftonline\.com|api\.loganalytics\.azure\.com)/, base) },
        true, parse);
    }
    await this.setAccesTokenHeader({
      url: "https://login.microsoftonline.com/" + this.taskInfo.data.tenant + "/oauth2/token",
      dataPaths: [["body", "access_token"]]
    },
      `grant_type=client_credentials&client_id=${this.taskInfo.data.client}&client_secret=${this.taskInfo.data.secret}&resource=${"https://management.azure.com/"}`,
      {
        'Content-Type': 'application/x-www-form-urlencoded'
      }
    )
  }

  async getTokenLogAnal() {
    const resp = await this.processRequest<{ access_token: string }>({
      url: "https://login.microsoftonline.com/" + this.taskInfo.data.tenant + "/oauth2/token",
      dataPaths: [["body", "access_token"]],
      accessKeys: ["access_token"]
    },
      RequestMethod.POST,
      `grant_type=client_credentials&client_id=${this.taskInfo.data.client}&client_secret=${this.taskInfo.data.secret}&resource=${"https://api.loganalytics.io/"}`,
      {
        'Content-Type': 'application/x-www-form-urlencoded',
        authorization: this.accessToken
      }
    )
    return resp.access_token;
  }

  async fetchRgroups(subscription: string) {
    const { rgroups } = await this.processRequest<{ rgroups: any[] }>({
      url: "https://management.azure.com/subscriptions/" + subscription + "/resourcegroups?api-version=2020-06-01",
      dataPaths: [["body", "value"]],
      accessKeys: ["rgroups"]
    },
      RequestMethod.GET
    );
    return rgroups;
  }

  async perf() {
    const metricMap = {
      "Percentage CPU": "cpu_util",
      "Disk Read Bytes": "read_bytes",
      "Disk Write Bytes": "write_bytes",
      "Disk Read Operations/Sec": "read_ops",
      "Disk Write Operations/Sec": "write_ops",
      "Network In": "received_bytes",
      "Network Out": "sent_bytes",
    }
    const stroageMetricMap = {
      "Transactions": "_transactions",
      "Ingress": "_ingress",
      "Egress": "_egress",
      "SuccessServerLatency": "_suc_server_lat",
      "SuccessE2ELatency": "_suc_e2e_lat",
      "Availability": "_availibility"
    }
    const namespace = {
      blob: "blobServices/default/",
      file: "fileServices/default/",
      queue: "queueServices/default/",
      table: "tableServices/default/",
      account: ""
    }
    const storageHourGrainMetrics = {
      blob: "BlobCapacity,BlobCount,ContainerCount",
      file: "FileCapacity,FileCount,FileShareCount,FileShareSnapshotCount,FileShareSnapshotSize,FileShareCapacityQuota",
      table: "TableCapacity,TableCount,TableEntityCount",
      queue: "QueueCapacity,QueueCount,QueueMessageCount",
      account: "UsedCapacity"
    }
    const storMetricMap = {
      "BlobCapacity": "blob_capacity",
      "BlobCount": "blob_count",
      "ContainerCount": "container_count",
      "FileCapacity": "file_capacity",
      "FileCount": "file_count",
      "FileShareCount": "file_share_count",
      "FileShareSnapshotCount": "file_share_snapshot_count",
      "FileShareSnapshotSize": "file_share_snapshot_size",
      "FileShareCapacityQuota": "file_share_capacity_quota",
      "TableCapacity": "table_capacity",
      "TableCount": "table_count",
      "TableEntityCount": "table_entity_count",
      "QueueCapacity": "queue_capacity",
      "QueueCount": "queue_count",
      "QueueMessageCount": "queue_message_count",
      "UsedCapacity": "used_capacity",
    }
    const storageServices = ["account", "blob", "file", "queue", "table"];
    const metrics = "Percentage CPU,Disk Read Bytes,Disk Write Bytes,Disk Read Operations/Sec,Disk Write Operations/Sec,Network In,Network Out";
    const storageMetrics = "Transactions,Ingress,Egress,SuccessServerLatency,SuccessE2ELatency,Availability";

    const endDate = new Date(Date.now() - 5 * 60 * 1000);
    const startDate = new Date(this.hostcfgData?.timestamp ? this.hostcfgData.timestamp - 5 * 60 * 1000 : endDate.getTime() - 20 * 60 * 1000);
    const hourGrainsStartDate = new Date(startDate.getTime() - 40 * 90 * 1000);
    for (const subscription in this.rootObject[this.hostcfg_id].subscription) {
      for (const rgroup in this.rootObject[this.hostcfg_id].subscription[subscription].rgroup) {
        const promisedVms: { [id: string]: Promise<{ values: { name: { value: string }, timeseries: any[] }[] } | null> } = {};
        const agnetVms: { [id: string]: Promise<any> } = {};
        const promisedAccounts: {
          [id: string]: {
            account?: Promise<any>,
            blob?: Promise<any>,
            file?: Promise<any>,
            queue?: Promise<any>,
            table?: Promise<any>
          }
        } = {};
        for (const vm in this.rootObject[this.hostcfg_id].subscription[subscription].rgroup[rgroup].vm) {
          const url = `https://management.azure.com/subscriptions/${subscription}/resourceGroups/${this.rootObject[this.hostcfg_id].subscription[subscription].rgroup[rgroup].label}/providers/Microsoft.Compute/virtualMachines/${this.rootObject[this.hostcfg_id].subscription[subscription].rgroup[rgroup].vm[vm].label}/providers/microsoft.insights/metrics?metricnames=${metrics}&timespan=${startDate.toISOString()}/${endDate.toISOString()}&api-version=2018-01-01`;
          promisedVms[vm] = this.processRequest({
            url: url,
            dataPaths: [["body", "value"]],
            accessKeys: ["values"]
          },
            RequestMethod.GET
          ).catch((error) => {
            return null;
          }) as Promise<{ values: { name: { value: string }, timeseries: any[] }[] } | null>
        }
        for (const account in this.rootObject[this.hostcfg_id].subscription[subscription].rgroup[rgroup].account) {
          promisedAccounts[account] = {};
          for (const service of storageServices) {
            const url = `https://management.azure.com/subscriptions/${subscription}/resourceGroups/${this.rootObject[this.hostcfg_id].subscription[subscription].rgroup[rgroup].label}/providers/Microsoft.Storage/storageAccounts/${this.rootObject[this.hostcfg_id].subscription[subscription].rgroup[rgroup].account[account].label}/${namespace[service]}providers/microsoft.insights/metrics?timespan=${startDate.toISOString()}/${endDate.toISOString()}&interval=PT1M&metricnames=${storageMetrics}&api-version=2018-01-01`;
            promisedAccounts[account][service] = this.processRequest({
              url: url,
              dataPaths: [["body", "value"]],
              accessKeys: ["values"]
            },
              RequestMethod.GET
            ).catch((error) => {
              return null;
            })
            const urlHour = `https://management.azure.com/subscriptions/${subscription}/resourceGroups/${this.rootObject[this.hostcfg_id].subscription[subscription].rgroup[rgroup].label}/providers/Microsoft.Storage/storageAccounts/${this.rootObject[this.hostcfg_id].subscription[subscription].rgroup[rgroup].account[account].label}/${namespace[service]}providers/microsoft.insights/metrics?timespan=${hourGrainsStartDate.toISOString()}/${endDate.toISOString()}&interval=PT1H&metricnames=${storageHourGrainMetrics[service]}&api-version=2018-01-01`;
            promisedAccounts[account][service + "hour"] = this.processRequest({
              url: urlHour,
              dataPaths: [["body", "value"]],
              accessKeys: ["values"]
            },
              RequestMethod.GET
            ).catch((error) => {
              return null;
            })
          }
        }
        for (const vm in promisedVms) {
          this.perfData.vm[vm] = {};
          const result = await promisedVms[vm];
          // Validate metrics data exists
          if (!result?.values || !Array.isArray(result.values)) {
            delete promisedVms[vm];
            continue;
          }
          for (const metric of result.values) {
            if ("name" in metric && "timeseries" in metric) {
              const type = metricMap[metric.name.value];
              if (!type) continue;
              for (const ts of metric.timeseries) {
                for (const data of ts.data) {
                  const timeStamp = new Date(data.timeStamp).getTime() / 1000;
                  if (!this.perfData.vm[vm][timeStamp]) {
                    this.perfData.vm[vm][timeStamp] = {};
                  }
                  if ("average" in data) {
                    this.perfData.vm[vm][timeStamp][type] = data.average;
                  } else if ("total" in data) {
                    this.perfData.vm[vm][timeStamp][type] = data.total;
                  }
                }
              }

            }
          }
          delete promisedVms[vm];
        }
        for (const account in promisedAccounts) {
          this.perfData.account[account] = {};
          for (const service of storageServices) {
            const result = await promisedAccounts[account][service];
            const resultHourly = await promisedAccounts[account][service + "hour"];
            // Validate storage account metrics data exists
            if (result?.values && Array.isArray(result.values)) {
              for (const metric of result.values) {
                if ("name" in metric && "timeseries" in metric) {
                  const type = service + stroageMetricMap[metric.name.value];
                  if (!type) continue;
                  for (const ts of metric.timeseries) {
                    for (const data of ts.data) {
                      const timeStamp = new Date(data.timeStamp).getTime() / 1000;
                      if (!this.perfData.account[account][timeStamp]) {
                        this.perfData.account[account][timeStamp] = {};
                      }
                      if ("average" in data) {
                        this.perfData.account[account][timeStamp][type] = data.average;
                      } else if ("total" in data) {
                        this.perfData.account[account][timeStamp][type] = data.total;
                      }
                    }
                  }
                }
              }
            } else {
            }
            // Validate hourly storage account metrics data exists
            if (resultHourly?.values && Array.isArray(resultHourly.values)) {
              for (const metric of resultHourly.values) {
                if ("name" in metric && "timeseries" in metric) {
                  const type = storMetricMap[metric.name.value]
                  if (!type) continue;
                  for (const ts of metric.timeseries) {
                    for (const data of ts.data) {
                      const timeStamp = new Date(data.timeStamp).getTime() / 1000;
                      const tsNow = endDate.getTime() / 1000;
                      if ("average" in data) {
                        this.fillTimestamps(timeStamp, tsNow, data.average, account, type);
                      } else if ("total" in data) {
                        this.fillTimestamps(timeStamp, tsNow, data.total, account, type);
                      }
                    }
                  }
                }
              }
            } else {
            }
            delete promisedAccounts[account][service];
            delete promisedAccounts[account][service + "hour"];
          }
        }
      }
    }
    await this.agentMetrics();
  }

  async agentMetrics() {
    const endDate = new Date(Date.now() - 5 * 60 * 1000);
    const startDate = new Date(this.hostcfgData?.timestamp ? this.hostcfgData.timestamp - 5 * 60 * 1000 : endDate.getTime() - 20 * 60 * 1000);
    const token = await this.getTokenLogAnal();
    let promisedWorkspace: any[] = [];

    for (const subscription in this.rootObject[this.hostcfg_id].subscription) {
      for (const rgroup in this.rootObject[this.hostcfg_id].subscription[subscription].rgroup) {
        const url = `https://management.azure.com/subscriptions/${subscription}/resourceGroups/${this.rootObject[this.hostcfg_id].subscription[subscription].rgroup[rgroup].label}/providers/Microsoft.OperationalInsights/workspaces?api-version=2020-08-01`;
        const response = await this.processRequest<{ values: any }>({
          url: url,
          dataPaths: [["body", "value"]],
          accessKeys: ["values"]
        },
          RequestMethod.GET
        )
        for (const workspace of response.values) {
          const id = workspace?.properties?.customerId;
          if (!id) continue;
          const resp = this.processRequest<{ tables: any[] }>({
            url: `https://api.loganalytics.azure.com/v1/workspaces/${id}/query?timespan=P3D`,
            dataPaths: [["body", "tables"]],
            accessKeys: ["tables"]
          },
            RequestMethod.POST,
            JSON.stringify({ query: `Perf | where (CounterName == 'Available MBytes Memory' or CounterName == 'Available Bytes' or CounterName == 'Used Memory MBytes') and TimeGenerated > unixtime_seconds_todatetime(${startDate.getTime() / 1000})` }),
            {
              'Content-Type': 'application/json',
              authorization: `Bearer ${token}`
            },
          );
          promisedWorkspace.push(resp);
        }
      }
    }
    for (const prom of promisedWorkspace) {
      const response = await prom;
      if (!response || !response.tables) continue;
      for (const table of response.tables) {
        for (const row of table.rows) {
          const dataRow = row;
          const metric = dataRow[3];
          let value = dataRow[8];
          const dateTime = dataRow[9];
          const vm_id = this.vmIdMap[dataRow[17].toLowerCase()];
          if (!vm_id) {
            console.log(this.vmIdMap);
            console.log("Unknown vm_id");
            console.log(dataRow[17]);
            continue;
          }
          let formatted_metric = "";
          if (metric === 'Used Memory MBytes') {
            formatted_metric = "usedMemory";
            value = value * 1024 * 1024;
          } else if (metric === 'Available MBytes Memory') {
            formatted_metric = "freeMemory";
            value = value * 1024 * 1024;
          }
          else if (metric === 'Available Bytes') {
            formatted_metric = "freeMemory";
          } else {
            console.log("Unknown metric");
            console.log(metric);
            continue;
          }
          if (!this.perfData.vm[vm_id]) {
            this.perfData.vm[vm_id] = {};
          }
          const timeStamp = new Date(dateTime).getTime() / 1000;
          if (!this.perfData.vm[vm_id][timeStamp]) {
            this.perfData.vm[vm_id][timeStamp] = {};
          }
          this.perfData.vm[vm_id][timeStamp][formatted_metric] = value;
        }
      }
    }
  }

  fillTimestamps(startTime: number, endTime: number, data: any, account: string, type: string) {
    let currentTs = startTime;
    do {
      if (!this.perfData.account[account][currentTs]) {
        this.perfData.account[account][currentTs] = {};
      }
      this.perfData.account[account][currentTs][type] = data.average;
      currentTs += 60;
    } while (currentTs < endTime);
  }
}
