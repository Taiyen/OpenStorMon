import { CoreRequestHandler, DataPropsType, KeyTypeGeneric, SubsystemHierarchy } from "../ts-modules/MicroServiceCore/services/coreRequestHandler/CoreRequestHandler";
import { RequestMethod } from "@xormon/request/request.builder";
import { createHash } from "@xormon/util/crypto";
import { TestManager } from "../ts-modules/TestManager";
import { SkytapProps } from "@xormon/common/hostcfgs/skytap.data";

interface SkytapAccount {
  item_id: string;
  label: string;
  environments: KeyTypeGeneric<SkytapEnvironment>;
}

const SkytapEnvironmentPropsArray = [
  "item_id",
  "label",
  "description",
  "runstate",
  "rate_limited",
  "last_run",
  "suspend_on_idle",
  "suspend_at_time",
  "vm_count",
  "licensed_vm_count",
  "storage",
  "network_count",
  "multi_attach_storage_groups_count",
  "multi_attach_storage",
  "created_at",
  "region",
  "region_backend",
  "svms",
  "can_save_as_template",
  "can_copy",
  "can_delete",
  "can_change_state",
  "can_share",
  "can_edit",
  "label_count",
  "label_category_count",
  "can_tag",
  "can_change_owner",
  "tag_list",
  "container_hosts_count",
  "svms_by_architecture",
  "all_vms_support_suspend",
  "shutdown_on_idle",
  "shutdown_at_time",
  "environment_locked",
  "can_lock",
  "environment_lock"
] as const;

const SkytapVMPropsArray = [
  "item_id",
  "label",
  "runstate",
  "rate_limited",
  "policy_cpus_max",
  "policy_cpus_min",
  "policy_memory_max",
  "policy_memory_min",
  "policy_entitled_capacity_max",
  "policy_entitled_capacity_min",
  "settings_cpus_current",
  "settings_memory_current",
  "settings_memory_max",
  "settings_memory_min",
  "live_hardware_updates_enabled",
  "entitled_capacity_current",
  "entitled_capacity_max",
  "entitled_capacity_min",
  "cpus",
  "supports_multicore",
  "cpus_per_socket",
  "memory",
  "svms",
  "guestOS",
  "max_cpus",
  "min_memory",
  "max_memory",
  "vnc_keymap",
  "uuid",
  "disks",
  "disk_mapping_ids",
  "disk_attachments",
  "storage",
  "upgradable",
  "time_sync_enabled",
  "rtc_start_time",
  "copy_paste_enabled",
  "nested_virtualization",
  "architecture",
  "boot_option",
  "entitled_capacity",
  "min_entitled_capacity",
  "max_entitled_capacity",
  "guestOS_version",
  "power_cpu_sharing_mode",
  "pinning_type",
  "power_machine_type",
  "power_model_number",
  "power_serial_number",
  "error",
  "error_details",
  "asset_id",
  "hardware_version",
  "max_hardware_version",
  "interfaces",
  "license_types",
  "desktop_resizable",
  "local_mouse_cursor",
  "maintenance_lock_engaged",
  "region_backend",
  "created_at",
  "supports_suspend",
  "can_change_object_state",
  "containers",
  "environment_locked",
  "ip_address",
] as const;

const memory_metrics_array = [
  "policy_memory_max",
  "policy_memory_min",
  "settings_memory_current",
  "settings_memory_max",
  "settings_memory_min",
  "memory",
  "min_memory",
  "max_memory",
  "storage"
]

type SkytapEnvironmentType = {
  [key in typeof SkytapEnvironmentPropsArray[number]]: string
}

type SkytapVMType = {
  [key in typeof SkytapVMPropsArray[number]]: string
}

interface SkytapEnvironment extends SkytapEnvironmentType {
  vms: KeyTypeGeneric<SkytapVM>;
}

interface SkytapVM extends SkytapVMType { };

//implements the DataPropsType that every ms data needs to implement
export class SkytapDataType extends SkytapProps implements DataPropsType {
  hostcfg_id: string;
  hostalias: string;
  //here you should define your advanced settings:
  //CLOUD_DEBUG?: string;
  //SOME_OTHER_VAR?: string;
}

export class Skytap extends CoreRequestHandler<SkytapDataType, SkytapAccount> {

  private skytapHierarchy: SubsystemHierarchy = {
    subsystem: "account",
    access_key: "account",
    skipConf: true,
    rootItem: true,
    children: [
      {
        subsystem: "environment",
        access_key: "environments",
        confExclude: ["item_id", "label"],
        children: [
          {
            subsystem: "vm",
            access_key: "vms",
            confExclude: ["item_id", "health_status", "label"]
          }
        ]
      }
    ]
  }

  async start() {
    this.rootObject[this.hostcfg_id] = {
      item_id: this.hostcfg_id,
      label: this.hostalias,
      environments: {}
    }

    await this.setToken();
    await this.fetchSkytapEnvironments();

    this.saveConfsByHierarchy(this.rootObject[this.hostcfg_id], this.skytapHierarchy);
    this.addArchitecture(this.rootObject, this.skytapHierarchy);
    await this.sendData();
  }

  async fetchSkytapEnvironments(current_offset = 0) {
    try {

      const environments = await this.getEnvironments(current_offset);
      if (environments && environments.environments && environments.environments.length) {
        const mappedEnvironments = this.mapObjectValues<SkytapEnvironment>(environments.environments,
          [
            ["id"],
            ["name"],
            ["description"],
            ["runstate"],
            ["rate_limited"],
            ["last_run"],
            ["suspend_on_idle"],
            ["suspend_at_time"],
            ["vm_count"],
            ["licensed_vm_count"],
            ["storage"],
            ["network_count"],
            ["multi_attach_storage_groups_count"],
            ["multi_attach_storage"],
            ["created_at"],
            ["region"],
            ["region_backend"],
            ["svms"],
            ["can_save_as_template"],
            ["can_copy"],
            ["can_delete"],
            ["can_change_state"],
            ["can_share"],
            ["can_edit"],
            ["label_count"],
            ["label_category_count"],
            ["can_tag"],
            ["can_change_owner"],
            ["tag_list"],
            ["container_hosts_count"],
            ["svms_by_architecture"],
            ["all_vms_support_suspend"],
            ["shutdown_on_idle"],
            ["shutdown_at_time"],
            ["environment_locked"],
            ["can_lock"],
            ["environment_lock"]
          ], ["item_id", "label", "description", "runstate", "rate_limited", "last_run", "suspend_on_idle", "suspend_at_time", "vm_count", "licensed_vm_count", "storage", "network_count", "multi_attach_storage_groups_count", "multi_attach_storage", "created_at", "region", "region_backend", "svms", "can_save_as_template", "can_copy", "can_delete", "can_change_state", "can_share", "can_edit", "label_count", "label_category_count", "can_tag", "can_change_owner", "tag_list", "container_hosts_count", "svms_by_architecture", "all_vms_support_suspend", "shutdown_on_idle", "shutdown_at_time", "environment_locked", "can_lock", "environment_lock"]
        );

        for (const environment of mappedEnvironments) {
          const environmentId = this.createMd5Hash(environment.item_id + this.hostcfg_id);
          const old_id = environment.item_id;
          environment.item_id = environmentId;
          for (const key in environment) {
            if (typeof environment[key] === "object" && environment[key] !== null) {
              environment[key] = JSON.stringify(environment[key]);
            }
          }
          this.rootObject[this.hostcfg_id].environments[environmentId] = environment;
          try {
            await this.getVMs(environmentId, old_id);
          } catch (error) {
            console.error(error);
          }
        }
      }
      if (environments.environments && environments.environments.length === 100) {
        try {
          await this.fetchSkytapEnvironments(current_offset + 100);
        } catch (error) {
          console.error(error);
        }
      }
    } catch (error) {
      console.error(error);
    }
  }
  async getEnvironments(offset = 0, count = 100) {
    const result = await this.processRequest<{ environments: any[] }>({
      url: `https://cloud.skytap.com/v2/configurations?count=${count}&offset=${offset}`,
      dataPaths: [["body"]],
      accessKeys: ["environments"]
    },
      RequestMethod.GET,
      undefined,
      {
        accept: "application/json",
      }
    );
    return result;
  }

  async getVMs(env_item_id: string, environmentId: string, offset = 0, count = 100) {
    const result = await this.processRequest<{ vms: any[] }>({
      url: `https://cloud.skytap.com/v2/configurations/${environmentId}/vms?count=${count}&offset=${offset}`,
      dataPaths: [["body"]],
      accessKeys: ["vms"]
    },
      RequestMethod.GET,
      undefined,
      {
        accept: "application/json",
      }
    );
    const mappedVMs = this.mapObjectValues<SkytapVM>(result.vms,
      [
        ["id"],
        ["name"],
        ["runstate"],
        ["rate_limited"],
        ["hardware", "policy", "cpus", "max"],
        ["hardware", "policy", "cpus", "min"],
        ["hardware", "policy", "ram", "max"],
        ["hardware", "policy", "ram", "min"],
        ["hardware", "policy", "entitled_capacity", "max"],
        ["hardware", "policy", "entitled_capacity", "min"],
        ["hardware", "settings", "cpus", "current"],
        ["hardware", "settings", "ram", "current"],
        ["hardware", "settings", "ram", "max"],
        ["hardware", "settings", "ram", "min"],
        ["hardware", "settings", "live_hardware_updates_enabled"],
        ["hardware", "settings", "entitled_capacity", "current"],
        ["hardware", "settings", "entitled_capacity", "max"],
        ["hardware", "settings", "entitled_capacity", "min"],
        ["hardware", "cpus"],
        ["hardware", "supports_multicore"],
        ["hardware", "cpus_per_socket"],
        ["hardware", "ram"],
        ["hardware", "svms"],
        ["hardware", "guestOS"],
        ["hardware", "max_cpus"],
        ["hardware", "min_ram"],
        ["hardware", "max_ram"],
        ["hardware", "vnc_keymap"],
        ["hardware", "uuid"],
        ["hardware", "disks"],
        ["hardware", "disk_attachments"],
        ["hardware", "storage"],
        ["hardware", "upgradable"],
        ["hardware", "time_sync_enabled"],
        ["hardware", "rtc_start_time"],
        ["hardware", "copy_paste_enabled"],
        ["hardware", "nested_virtualization"],
        ["hardware", "architecture"],
        ["hardware", "boot_option"],
        ["hardware", "entitled_capacity"],
        ["hardware", "min_entitled_capacity"],
        ["hardware", "max_entitled_capacity"],
        ["hardware", "guestOS_version"],
        ["hardware", "power_cpu_sharing_mode"],
        ["hardware", "pinning_type"],
        ["hardware", "power_machine_type"],
        ["hardware", "power_model_number"],
        ["hardware", "power_serial_number"],
        ["error"],
        ["error_details"],
        ["asset_id"],
        ["hardware_version"],
        ["max_hardware_version"],
        ["interfaces"],
        ["license_types"],
        ["desktop_resizable"],
        ["local_mouse_cursor"],
        ["maintenance_lock_engaged"],
        ["region_backend"],
        ["created_at"],
        ["supports_suspend"],
        ["can_change_object_state"],
        ["containers"],
        ["environment_locked"],
      ], ["item_id", "label", "runstate", "rate_limited", "policy_cpus_max", "policy_cpus_min", "policy_memory_max", "policy_memory_min", "policy_entitled_capacity_max", "policy_entitled_capacity_min", "settings_cpus_current", "settings_memory_current", "settings_memory_max", "settings_memory_min", "live_hardware_updates_enabled", "entitled_capacity_current", "entitled_capacity_max", "entitled_capacity_min", "cpus", "supports_multicore", "cpus_per_socket", "memory", "svms", "guestOS", "max_cpus", "min_memory", "max_memory", "vnc_keymap", "uuid", "disks", "disk_attachments", "storage", "upgradable", "time_sync_enabled", "rtc_start_time", "copy_paste_enabled", "nested_virtualization", "architecture", "boot_option", "entitled_capacity", "min_entitled_capacity", "max_entitled_capacity", "guestOS_version", "power_cpu_sharing_mode", "pinning_type", "power_machine_type", "power_model_number", "power_serial_number", "error", "error_details", "asset_id", "hardware_version", "max_hardware_version", "interfaces", "license_types", "desktop_resizable", "local_mouse_cursor", "maintenance_lock_engaged", "region_backend", "created_at", "supports_suspend", "can_change_object_state", "containers", "environment_locked"]
    );
    for (const vm of mappedVMs) {
      const vmId = this.createMd5Hash(vm.item_id + environmentId + this.hostcfg_id);
      vm.item_id = vmId;

      const disk_mapping_ids = vm.disks && Array.isArray(vm.disks) ? vm.disks.map((disk: any) => disk.id).join(",") : "";
      vm.disk_mapping_ids = disk_mapping_ids;

      //convert mb memories to bytes
      for (const key of memory_metrics_array) {
        if (vm[key]) {
          vm[key] = (parseInt(vm[key]) * 1024 * 1024).toString();
        }
      }

      const ip_adresses = [];
      if (vm.interfaces && Array.isArray(vm.interfaces)) {
        for (const iface of vm.interfaces) {
          if (iface.ip) {
            ip_adresses.push(iface.ip);
          }
          if (iface.public_ips && Array.isArray(iface.public_ips)) {
            ip_adresses.push(...iface.public_ips.map((ip: any) => ip.address));
          }
        }
      }
      vm.ip_address = ip_adresses.join(",");

      for (const key in vm) {
        if (typeof vm[key] === "object" && vm[key] !== null) {
          vm[key] = JSON.stringify(vm[key]);
        }
      }

      this.rootObject[this.hostcfg_id].environments[env_item_id].vms ??= {};
      this.rootObject[this.hostcfg_id].environments[env_item_id].vms[vmId] = vm;
    }
    if (result.vms && result.vms.length === 100) {
      try {
        await this.getVMs(env_item_id, environmentId, offset + 100);
      } catch (error) {
        console.error(error);
      }
    }
  }


  async test(testManager: TestManager) {
    try {
      this.setToken();
      await this.getEnvironments();
      testManager.addSection("API Test token", true, "Token test successful.");
    } catch (error) {
      testManager.addSection("API Test token", false, "Token test failed.");
      return false;
    }
    try {
      const { environments } = await this.getEnvironments();
      if (environments && environments.length) {
        testManager.addSection("Environments", true, `Environments fetched successfuly`);
      } else {
        testManager.addSection("Environments", false, `No environments fetched`);
        return false;
      }
    } catch (error) {
      testManager.addSection("Environments", false, `Failed while getting environments`);
      return false;
    }

    return true;
  }

  async setToken() {
    this.accessToken = `Basic ${Buffer.from(`${this.taskInfo.data.username}:${this.taskInfo.data.apiKey}`).toString("base64")}`;
    this.requestHeader.authorization = this.accessToken;
  }
}
