import { TapeLibraryRepository } from '../../tapelibrary/repositories/TapeLibraryRepository';
import { TapeLibraryConfigurationHelper as Helper } from '../../tapelibrary/helpers/TapeLibraryConfigurationHelper';

type PortSubsystem = 'fcport' | 'sasport' | 'ethernetport';

export class TS4500PortDataLoader {
  private repository: TapeLibraryRepository;

  constructor(repository: TapeLibraryRepository) {
    this.repository = repository;
  }

  async loadAllByParentDevice(parentDeviceId: string, subsystem: PortSubsystem): Promise<any[]> {
    const itemIds = await this.repository.getItemIdsBySubsystem(parentDeviceId, subsystem, 'ibmts4500');
    if (!itemIds || itemIds.length === 0) return [];
    const propsById = await this.repository.getPropertiesForItems(itemIds);
    return Object.entries(propsById).map(([id, props]) => this.parse(subsystem, id, props));
  }

  private parse(subsystem: PortSubsystem, itemId: string, props: Record<string, string>): any {
    const get = (k: string) => props[k];
    const base = {
      item_id: itemId,
      timestamp: get('timestamp'),
      type: subsystem,
      location: get('location'),
      frameId: get('frameId'),
      state: get('state')
    };

    if (subsystem === 'ethernetport') {
      return {
        ...base,
        macAddress: get('macAddress'),
        ipv4: this.tryParse(get('ipv4')),
        ipv6: this.tryParse(get('ipv6'))
      };
    }

    // FC or SAS shared fields - based on handler flattened properties
    return {
      ...base,
      driveLocation: get('driveLocation'),
      driveSn: get('driveSn'),
      portNumber: Helper.parseNumber(get('portNumber')),
      wwpn: get('wwpn'),
      wwnn: get('wwnn'),
      topologyActual: get('topologyActual'),
      topologySetting: get('topologySetting'),
      speedActual: get('speedActual'),
      speedSetting: get('speedSetting'),
      loopId: get('loopId'),
      logicalLibrary: get('logicalLibrary'),
      logicalLibraryId: get('logicalLibraryId')
    };
  }

  private tryParse(v?: string): any | undefined {
    if (!v) return undefined;
    try { return JSON.parse(v); } catch { return undefined; }
  }
}


