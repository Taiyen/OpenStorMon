import { CoreRequestHandler, DataPropsType, KeyTypeGeneric, SubsystemHierarchy } from "../ts-modules/MicroServiceCore/services/coreRequestHandler/CoreRequestHandler";
import { RequestMethod } from "@xormon/request/request.builder";
import { IBMCloudProps, IBMCloudVPCRegion } from "@xormon/common/hostcfgs/ibmcloud.data";
import { createHash } from "@xormon/util/crypto";
import { TestManager } from "../ts-modules/TestManager";

interface IBMPCloudAccount {
  item_id: string;
  label: string;
  workspace: KeyTypeGeneric<IBMPCloudWorkspace>;
  regions: KeyTypeGeneric<IBMCloudRegion>;
  vpcimages: KeyTypeGeneric<IBMCloudVPCImage>;
}

interface IBMCloudRegion {
  item_id: string;
  label: string,
  vpcs: KeyTypeGeneric<IBMCloudVPC>
}

interface IBMPCloudWorkspace {
  item_id: string;
  regionUrl: string;
  crn: string;
  created_at: string;
  region: string;
  region_type: string;
  label: string;
  status: string;
  type: string;

  images: KeyTypeGeneric<IBMPCloudImage>;
  powervm: KeyTypeGeneric<IBMPCloudPVM>;
}

interface IBMPCloudImage {
  created_at: string;
  image_id: string;
  label: string;
  architecture: string;
  container_format: string;
  disk_format: string;
  endianness: string;
  hypervisor_type: string;
  image_type: string;
  os: string;
  state: string;
}

interface IBMPCloudPVM {
  created_at: string;
  disk_size: string;
  health_status: string;
  host_id: string;
  image_id: string;
  max_mem: string;
  max_proc: string;
  memory: string;
  migratable: string;
  min_mem: string;
  min_proc: string;
  networks: string;
  os: string;
  os_type: string;
  proc_type: string;
  proccessors: string;
  item_id: string;
  label: string;
  status: string;
  storage_pool: string;
  storage_pool_affinity: string;
  storage_type: string;
  virtual_cores_assigned: string;
  virtual_cores_max: string;
  virtual_cores_min: string;
  sys_type: string;
}

const VPCPropsArray = ["item_id", "label", "bandwith", "confidential", "created_at", "secure_boot", "health_reasons", "health_status", "image_id", "image_href",
  "lifecycle_reasons", "lifecycle_state", "memory", "profile_name", "startable", "status", "status_reason",
  "network_bandwith", "volume_bandwith", "vcpu_arch", "vcpus", "vcpu_manufacturer"] as const;

type IBMCloudVPCType = {
  [key in typeof VPCPropsArray[number]]: string
}
interface IBMCloudVPC extends IBMCloudVPCType { };

const VPCImagePropsArray = [
  "item_id",
  "label",
  "minimum_provisioned_size",
  "os_name",
  "os_arch",
  "os_display_name",
  "os_family",
  "os_vendor",
  "os_version",
  "status"
] as const;

type IBMCloudVPCImageType = {
  [key in typeof VPCImagePropsArray[number]]: string
}
interface IBMCloudVPCImage extends IBMCloudVPCImageType { };

//implements the DataPropsType that every ms data needs to implement
export class IBMCloudDataType extends IBMCloudProps implements DataPropsType {
  hostcfg_id: string;
  hostalias: string;
  //here you should define your advanced settings:
  //CLOUD_DEBUG?: string;
  //SOME_OTHER_VAR?: string;
}

const REGION_DISPLAY_NAMES: Record<string, string> = {
  "us-east": "Washington DC",
  "us-south": "Dallas",
  "ca-tor": "Toronto",
  "ca-mon": "Montreal",
  "br-sao": "Sao Paulo",
  "eu-de": "Frankfurt",
  "eu-es": "Madrid",
  "eu-gb": "London",
  "au-syd": "Sydney",
  "jp-osa": "Osaka",
  "jp-tok": "Tokyo",
  "in-che": "Chennai",
  "in-mum": "Mumbai",
};

export class IBMCloud extends CoreRequestHandler<IBMCloudDataType, IBMPCloudAccount> {

  private powerWorkspaceHierarchy: SubsystemHierarchy = {
    subsystem: "account",
    access_key: "account",
    skipConf: true,
    rootItem: true,
    children: [
      {
        subsystem: "workspace",
        access_key: "workspace",
        confExclude: ["images", "powervm", "crn", "regionUrl", "item_id"],
        children: [
          {
            subsystem: "powervm",
            access_key: "powervm",
            confExclude: ["item_id", "health_status", "label"]
          },
          {
            subsystem: "powerimage",
            access_key: "images",
          }
        ]
      },
      {
        subsystem: "region",
        access_key: "regions",
        skipConf: true,
        children: [
          {
            subsystem: "vpc",
            access_key: "vpcs",
            confExclude: ["item_id", "health_status", "health_reason", "label", "image_href"]
          }
        ]
      },
      {
        subsystem: "vpcimage",
        access_key: "vpcimages",
        confExclude: ["item_id", "label"]
      }
    ]
  }

  async start() {
    this.rootObject[this.hostcfg_id] = {
      item_id: this.hostcfg_id,
      label: this.hostalias,
      workspace: {},
      regions: {},
      vpcimages: {}
    }

    await this.setToken();
    await this.fetchVpcs();
    await this.fetchPowerWorkspaces();
    this.saveConfsByHierarchy(this.rootObject[this.hostcfg_id], this.powerWorkspaceHierarchy);
    this.addArchitecture(this.rootObject, this.powerWorkspaceHierarchy);
    await this.sendData();
  }

  createMd5Hash(str: string) {
    return createHash("md5").update(str).digest('base64');
  }

  async fetchVpcs() {
    if (this.taskInfo.data.regions && this.taskInfo.data.regions.length) {
      for (const region of this.taskInfo.data.regions) {
        const regionItem: IBMCloudRegion = {
          item_id: this.createMd5Hash(this.hostcfg_id + region.url),
          label: region.name,
          vpcs: {}
        }
        let nextInstances = { href: region.url + "/instances" };
        do {
          const { instances, next } = await this.processRequest<{ next: { href: string }, instances: any[] }>(
            {
              url: nextInstances.href + "?version=2024-10-01&generation=2&limit50",
              dataPaths: [
                ["body", "next"],
                ["body", "instances"]
              ],
              accessKeys: ["next", "instances"]
            },
            RequestMethod.GET,
          )
          console.log("Fetched vpcs: " + instances.length);
          if (instances.length) {
            if (!this.rootObject[this.hostcfg_id].regions[regionItem.item_id]) {
              this.rootObject[this.hostcfg_id].regions[regionItem.item_id] = regionItem;
            }
            this.rootObject[this.hostcfg_id].regions[regionItem.item_id].vpcs = {
              ...this.rootObject[this.hostcfg_id].regions[regionItem.item_id].vpcs,
              ...this.mapObjectValuesToKeyGenericsByKey<IBMCloudVPC>(
                this.mapObjectValues<IBMCloudVPC>(
                  instances,
                  [
                    ["id"],
                    ["name"],
                    ["bandwidth"],
                    ["confidential_compute_mode"],
                    ["created_at"],
                    ["enable_secure_boot"],
                    ["health_reasons"],
                    ["health_state"],
                    ["image", "id"],
                    ["image", "href"],
                    ["lifecycle_reasons"],
                    ["lifecycle_state"],
                    ["memory"],
                    ["profile", "name"],
                    ["startable"],
                    ["status"],
                    ["status_reasons"],
                    ["total_network_bandwidth"],
                    ["total_volume_bandwidth"],
                    ["vcpu", "architecture"],
                    ["vcpu", "count"],
                    ["vcpu", "manufacturer"]
                  ],
                  [...VPCPropsArray]
                ),
                "item_id"
              )
            }
          }
          nextInstances = next;
        } while (nextInstances);
        const images = [];
        if (!this.rootObject[this.hostcfg_id].regions[regionItem.item_id]) continue;
        for (const key in this.rootObject[this.hostcfg_id].regions[regionItem.item_id].vpcs) {
          const vpc = this.rootObject[this.hostcfg_id].regions[regionItem.item_id].vpcs[key];
          if (!(vpc.image_id in this.rootObject[this.hostcfg_id].vpcimages) && vpc.image_href) {
            images.push(vpc.image_href);
          }
        }
        const resolvedImages = (await Promise.all(images.map((href) => {
          return this.processRequest<IBMCloudVPCImage>({
            url: href + "?&version=2024-10-01&generation=2",
            dataPaths: [
              ["body"],
            ]
          },
            RequestMethod.GET,
          )
        }))).map(im => im[0]);
        this.rootObject[this.hostcfg_id].vpcimages = {
          ...this.rootObject[this.hostcfg_id].vpcimages,
          ...this.mapObjectValuesToKeyGenerics<IBMCloudVPCImage>(
            resolvedImages,
            [
              ["id"],
              ["name"],
              ["minimum_provisioned_size"],
              ["operating_system", "name"],
              ["operating_system", "architecture"],
              ["operating_system", "display_name"],
              ["operating_system", "family"],
              ["operating_system", "vendor"],
              ["operating_system", "version"],
              ["status"],
            ],
            [
              "item_id",
              "label",
              "minimum_provisioned_size",
              "os_name",
              "os_arch",
              "os_display_name",
              "os_family",
              "os_vendor",
              "os_version",
              "status"
            ],
            "item_id"
          )
        }
      }
    }
  }

  async fetchPowerWorkspaces() {
    const result = await this.getWorkspaces();

    if (result && result.workspaces && result.workspaces.length > 0) {
      console.log("Fetched power workspaces: " + result.workspaces.length);
      const workspacesData = this.mapObjectValues<IBMPCloudWorkspace>(
        result.workspaces,
        [
          ["id"],
          ["location", "url"],
          ["details", "crn"],
          ["details", "creationDate"],
          ["location", "region"],
          ["location", "type"],
          ["name"],
          ["status"],
          ["type"]
        ], ["item_id", "regionUrl", "crn", "created_at", "region", "region_type", "label", "status", "type"]);
      this.rootObject[this.hostcfg_id].workspace = this.mapObjectValuesToKeyGenericsByKey<IBMPCloudWorkspace>(
        workspacesData,
        "item_id"
      );
      const workspacesImages = await this.awaitArrayInstancesByItemId(
        workspacesData,
        ":regionUrl:/pcloud/v1/cloud-instances/:item_id:/images",
        [["body", "images"]],
        "item_id",
        RequestMethod.GET,
        null,
        ["regionUrl", "item_id"],
        ["crn"]
      );
      for (const key in workspacesImages) {
        this.rootObject[this.hostcfg_id].workspace[key]["images"] = this.mapObjectValuesToKeyGenerics<IBMPCloudImage>(
          workspacesImages[key],
          [
            ["creationDate"],
            ["imageID"],
            ["name"],
            ["specifications", "architecture"],
            ["specifications", "containerFormat"],
            ["specifications", "diskFormat"],
            ["specifications", "endianness"],
            ["specifications", "hypervisorType"],
            ["specifications", "imageType"],
            ["specifications", "operatingSystem"],
            ["state"]
          ],
          ["created_at", "item_id", "label", "architecture", "container_format", "disk_format", "endianness", "hypervisor_type", "image_type", "os", "state"]
        );
      }
      const workspacesPvms = await this.awaitArrayInstancesByItemId(
        workspacesData,
        ":regionUrl:/pcloud/v1/cloud-instances/:item_id:/pvm-instances",
        [["body", "pvmInstances"]],
        "item_id",
        RequestMethod.GET,
        null,
        ["regionUrl", "item_id"],
        ["crn"]
      );
      for (const key in workspacesPvms) {
        console.log("Fetched power vms for workspace: " + this.rootObject[this.hostcfg_id].workspace[key].label + ", " + workspacesPvms[key].length);
        const url = `${this.rootObject[this.hostcfg_id].workspace[key].regionUrl}/pcloud/v1/cloud-instances/${key}/pvm-instances/`;
        workspacesPvms[key] = workspacesPvms[key].map(instance => (
          //start all the requests await later inside another loop so we use the most out of async cos the promise functions will be all invoked
          this.processRequest({
            url: url + instance.pvmInstanceID,
            dataPaths: [
              ["body"],
            ]
          },
            RequestMethod.GET,
            null,
            {
              crn: this.rootObject[this.hostcfg_id].workspace[key].crn
            }
          )
        ))
      }
      for (const key in workspacesPvms) {
        this.rootObject[this.hostcfg_id].workspace[key].powervm = {};
        for (let i = 0; i < workspacesPvms[key].length; i++) {
          const item = await workspacesPvms[key][i];
          if (item) {
            workspacesPvms[key][i] = item[0];
          }
        }
        this.rootObject[this.hostcfg_id].workspace[key].powervm = this.mapObjectValuesToKeyGenerics<IBMPCloudPVM>(
          workspacesPvms[key],
          [
            ["creationDate"],
            ["diskSize"],
            ["health"],
            ["hostID"],
            ["imageID"],
            ["maxmem"],
            ["maxproc"],
            ["memory"],
            ["migratable"],
            ["minmem"],
            ["minproc"],
            ["networks"],
            ["operatingSystem"],
            ["osType"],
            ["procType"],
            ["processors"],
            ["pvmInstanceID"],
            ["serverName"],
            ["status"],
            ["storagePool"],
            ["storagePoolAffinity"],
            ["storageType"],
            ["virtualCores", "assigned"],
            ["virtualCores", "max"],
            ["virtualCores", "min"],
            ["sysType"]
          ],
          [
            "created_at", "disk_size", "health_status", "host_id", "image_id", "max_mem", "max_proc", "memory", "migratable",
            "min_mem", "min_proc", "networks", "os", "os_type", "proc_type", "proccessors", "item_id", "label", "status",
            "storage_pool", "storage_pool_affinity", "storage_type", "virtual_cores_assigned", "virtual_cores_max", "virtual_cores_min", "sys_type"
          ],
          "item_id"
        );
        for (const pvmId in this.rootObject[this.hostcfg_id].workspace[key].powervm) {
          this.rootObject[this.hostcfg_id].workspace[key].powervm[pvmId] = this.convertMemoryObjectByKey<IBMPCloudPVM>(["memory", "max_mem", "min_mem"], this.rootObject[this.hostcfg_id].workspace[key].powervm[pvmId], "g")
          this.addHealthStatusPVM(this.rootObject[this.hostcfg_id].workspace[key].powervm[pvmId]);
        }
      }
      //TODO: addd item:id slice for linux ids
    }
  }

  async regions(): Promise<IBMCloudVPCRegion[]> {
    await this.setToken();

    const { regions } = await this.processRequest<{ regions: { name: string, endpoint: string }[] }>(
      {
        url: "https://us-south.iaas.cloud.ibm.com/v1/regions?version=2024-10-01&generation=2",
        dataPaths: [["body", "regions"]],
        accessKeys: ["regions"]
      },
      RequestMethod.GET,
    );

    return (regions || []).map(region => ({
      label: region.name,
      name: REGION_DISPLAY_NAMES[region.name] || region.name,
      url: `${region.endpoint}/v1`
    }));
  }

  async getWorkspaces() {
    const result = await this.processRequest<{ workspaces: any[] }>({
      url: "https://eu-de.power-iaas.cloud.ibm.com/v1/workspaces",
      dataPaths: [["body", "workspaces"]],
      accessKeys: ["workspaces"]
    },
      RequestMethod.GET
    );
    return result;
  }

  async test(testManager: TestManager) {
    try {
      await this.setToken();
      testManager.addSection("API Test token", true, "Token test successful.");
    } catch (error) {
      testManager.addSection("API Test token", false, "Token test failed.");
      return false;
    }
    try {
      const { workspaces } = await this.getWorkspaces();
      testManager.addSection("Power Workspaces", true, `Number of Power Workspaces under your account: ${workspaces.length}`);
    } catch (error) {
      testManager.addSection("Power Workspaces", false, `Failed while getting resources power workspaces`);
    }

    return true;
  }

  async setToken() {
    await this.setAccesTokenHeader({
      url: "https://iam.cloud.ibm.com/identity/token",
      dataPaths: [["body", "access_token"]]
    },
      `grant_type=urn:ibm:params:oauth:grant-type:apikey&apikey=${this.taskInfo.data.apiKey}`,
      {
        'Content-Type': 'application/x-www-form-urlencoded'
      }
    )
  }

  addHealthStatusPVM(item: IBMPCloudPVM): void {
    if (item.health_status) {
      console.log(item.health_status);
      const hs: any = {
        item_id: item.item_id,
        status: ["critical", "error"].includes(item.health_status["status"].toLowerCase()) ? "error" : item.health_status["status"].toLowerCase(),
        data: item.health_status["reason"] ? item.health_status["reason"] : item.status,
        type: "health",
      };
      this.addHealthStatus(hs);
      delete item.health_status;
    }
  }
}
