import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { Newable } from "@xormon/common/menuResponse.dto";
import { Box } from "@xormon/common/pageResponse.dto";
import { AbstractFolder } from "../../AbstractMenu";
import { VeeamRepositoryTypeFolder } from '../folders/repository/VeeamRepositoryTypeFolder';


export interface RepositoryConfig {
  subsystem: string;
  displayName: string;
  urlPath: string;
  folderClass: new (itemId?: string) => VeeamRepositoryTypeFolder;
}

export interface JobConfig {
  subsystem: string;
  displayName: string;
  urlPath: string;
  folderClass: any;
}

export interface RenderContext {
  servers: (ObjectItem | ServerWithDevice)[];
  includeDevice: boolean;
  includeServer: boolean;
  isHealthView: boolean;
}

export interface SectionDefinition {
  id: string;            // Section identifier
  title: string;         // Section title
  healthView?: boolean;  // Whether this is a health view
  configView?: boolean;  // Whether this is a config view
  priority?: number;     // Priority for section ordering (lower = earlier)
  renderFn: (context: RenderContext) => Promise<Box>; // Render function
}

export interface ServerWithDevice extends ObjectItem {
  device: string;
  device_item_id: string;
}

/**
 * Mapping of platform types to their display names
 */
export const TypeMappings = {
  proxy: {
    Unknown: "Unknown",
    Vmware: "VMware",
    HyperV: "Hyper-V",
    GeneralPurpose: "General Purpose"
  },
  transport: {
    AutomaticProcessingMode: "Automatic",
    DirectSANAccessProxy: "Direct SAN",
    HotAddProxy: "Hot Add",
    NetworkProxy: "Network",
    OnHostProxy: "On Host"
  },
  platform: {
    VSphere: "VMware vSphere",
    HyperV: "Microsoft Hyper-V",
    Aws: "AWS",
    Azure: "Azure"
  },
  repository: {
    MicrosoftWindows: "Windows",
    Linux: "Linux",
    Cloud: "Cloud Repository"
  }
} as const;


const enum DataType {
  BackupServer = 'backupServer',
  Proxies = 'proxies',
  Jobs = 'jobs',
  Repositories = 'repositories',
  Overall = 'overall',
  Alarms = 'alarms',
  TapeServers = 'tapeServers',
  Conf = 'conf'
}