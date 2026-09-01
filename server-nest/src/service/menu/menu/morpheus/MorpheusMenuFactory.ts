import { Request } from 'express'; 
import { MorpheusRootFolder } from './folders/MorpheusRootFolder';
import { MorpheusDeviceFolder } from './folders/MorpheusDeviceFolder';
import { MorpheusSubsystemFolder } from './folders/MorpheusSubsystemFolder';
import { MorpheusClusterFolder } from './folders/MorpheusClusterFolder';
import { MorpheusHostFolder } from './folders/MorpheusHostFolder';
import { MorpheusCloudFolder } from './folders/MorpheusCloudFolder';
import { MorpheusInstanceFolder } from './folders/MorpheusInstanceFolder';
import { morpheusFolderTypes, morpheusPageTypes } from './config/menu.config';
import { MorpheusFolder } from './base/MorpheusFolder';

export class MorpheusMenuFactory {
  static createFolder(urlPath: string, itemId: string, request?: Request, groupId?: string): MorpheusFolder {
    const FolderClass = morpheusFolderTypes[urlPath] as new (...a: unknown[]) => MorpheusFolder;
    if (FolderClass) {
      return new FolderClass(itemId, request, groupId);
    }
    const map: Record<string, (id: string) => MorpheusFolder> = {
      cloud: id => new MorpheusCloudFolder(id, request, groupId),
      instances: id => new MorpheusSubsystemFolder(`${id}_instances`, request, groupId, 'instance'),
      storage: id => new MorpheusSubsystemFolder(`${id}_storage`, request, groupId, 'volume'),
      clusters: id => new MorpheusSubsystemFolder(`${id}_clusters`, request, groupId, 'cluster'),
      instance: id => new MorpheusInstanceFolder(id, request, groupId),
      cluster: id => new MorpheusClusterFolder(id, request, groupId),
      hosts: id => new MorpheusSubsystemFolder(`${id}_hosts`, request, groupId, 'host'),
      host: id => new MorpheusHostFolder(id, request, groupId),
      vms: id => new MorpheusSubsystemFolder(`${id}_vms`, request, groupId, 'vm'),
      volumes: id => new MorpheusSubsystemFolder(`${id}_volumes`, request, groupId, 'volume'),
      datastores: id => new MorpheusSubsystemFolder(`${id}_datastores`, request, groupId, 'datastore'),
      networks: id => new MorpheusSubsystemFolder(`${id}_networks`, request, groupId, 'network'),
    };
    const builder = map[urlPath];
    if (builder) {
      return builder(itemId);
    }
    return new MorpheusSubsystemFolder(itemId, request, groupId);
  }

  static createPage(type: string, itemId?: string, request?: Request, groupId?: string) {
    const PageClass = morpheusPageTypes[type] as new (...a: unknown[]) => unknown;
    return PageClass ? new PageClass(itemId, request, groupId) : null;
  }
}
