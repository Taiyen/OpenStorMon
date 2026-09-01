import { TapeLibraryRepository } from '../../tapelibrary/repositories/TapeLibraryRepository';
import { TapeLibraryConfigurationHelper as Helper } from '../../tapelibrary/helpers/TapeLibraryConfigurationHelper';

type FrameComponentSubsystem = 'iostation' | 'powersupply' | 'ethernetport';

export class TS4500FrameComponentDataLoader {
  private repository: TapeLibraryRepository;

  constructor(repository: TapeLibraryRepository) {
    this.repository = repository;
  }

  async loadAllByParentDevice(parentDeviceId: string, subsystem: FrameComponentSubsystem): Promise<any[]> {
    const itemIds = await this.repository.getItemIdsBySubsystem(parentDeviceId, subsystem, 'ibmts4500');
    if (!itemIds || itemIds.length === 0) return [];
    const propsById = await this.repository.getPropertiesForItems(itemIds);
    return Object.entries(propsById).map(([id, props]) => this.parse(subsystem, id, props));
  }

  async loadByFrameId(parentDeviceId: string, subsystem: FrameComponentSubsystem, frameId: string): Promise<any[]> {
    const allItems = await this.loadAllByParentDevice(parentDeviceId, subsystem);
    return allItems.filter(item => item.frameId === frameId);
  }

  private parse(subsystem: FrameComponentSubsystem, itemId: string, props: Record<string, string>): any {
    const get = (k: string) => props[k];
    const base = {
      item_id: itemId,
      timestamp: get('timestamp'),
      type: subsystem,
      location: get('location'),
      frameId: get('frameId'),
      state: get('state')
    };

    switch (subsystem) {
      case 'iostation':
        return {
          ...base,
          // Door status
          doorOpened: Helper.parseBoolean(get('doorOpened')),
          doorLastChanged: get('doorLastChanged'),

          // Magazine details
          ioSlots: Helper.parseNumber(get('ioSlots')),
          mediaType: get('mediaType'),
          contentsVolser: this.tryParseArray(get('contentsVolser')),
          contentsInternalAddress: this.tryParseArray(get('contentsInternalAddress'))
        };

      case 'powersupply':
        return base; // Power supplies only have basic fields

      case 'ethernetport':
        return {
          ...base,
          macAddress: get('macAddress'),
          ipv4: this.tryParseObject(get('ipv4')),
          ipv6: this.tryParseObject(get('ipv6'))
        };

      default:
        return base;
    }
  }

  private tryParseArray(v?: string): any[] {
    if (!v) return [];
    try {
      const parsed = JSON.parse(v);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  private tryParseObject(v?: string): any | undefined {
    if (!v) return undefined;
    try { return JSON.parse(v); } catch { return undefined; }
  }
}
