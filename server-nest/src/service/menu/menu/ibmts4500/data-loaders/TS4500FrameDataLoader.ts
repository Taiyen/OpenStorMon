import { TapeLibraryRepository } from '../../tapelibrary/repositories/TapeLibraryRepository';
import { TapeLibraryConfigurationHelper as Helper } from '../../tapelibrary/helpers/TapeLibraryConfigurationHelper';

export class TS4500FrameDataLoader {
  private repository: TapeLibraryRepository;

  constructor(repository: TapeLibraryRepository) {
    this.repository = repository;
  }

  async loadAllByParentDevice(parentDeviceId: string): Promise<any[]> {
    const itemIds = await this.repository.getItemIdsBySubsystem(parentDeviceId, 'frame', 'ibmts4500');
    if (!itemIds || itemIds.length === 0) return [];
    const propsById = await this.repository.getPropertiesForItems(itemIds);
    return Object.entries(propsById).map(([id, props]) => this.parse(id, props));
  }

  async loadByItemId(itemId: string): Promise<any | null> {
    const props = await this.repository.getPropertiesForItem(itemId);
    if (!props || Object.keys(props).length === 0) return null;
    return this.parse(itemId, props);
  }

  private parse(itemId: string, props: Record<string, string>): any {
    const get = (k: string) => props[k];
    const toNum = (v?: string) => Helper.parseNumber(v);

    // Capacity analysis may come as JSON string; attempt parse
    const capacityAnalysis = this.tryParseJson(get('frameCapacityAnalysis')) || {};
    const slotAnalysis = this.tryParseJson(get('capacityAnalysis')) || {};

    return {
      itemId,
      timestamp: get('timestamp'),
      type: get('type') || 'frame',
      location: get('location'),
      frameId: get('frameId') || get('frameIdentifier') || get('location'),
      serialNumber: get('serialNumber'),
      mtm: get('mtm'),
      mediaType: get('mediaType'),
      state: get('state'),
      normalizedStatus: get('normalizedStatus'),
      statusSeverity: get('statusSeverity'),
      statusDescription: get('statusDescription'),
      requiresAttention: Helper.parseBoolean(get('requiresAttention')),
      frameType: get('frameType'),
      frameTypeDescription: get('frameTypeDescription'),
      slots: toNum(get('slots')),
      cartridges: toNum(get('cartridges')),
      drives: toNum(get('drives')),
      ioStations: toNum(get('ioStations')),
      frameCapacityAnalysis: capacityAnalysis,
      capacityAnalysis: slotAnalysis,
      doorStatus: this.tryParseJson(get('doorStatus')) || undefined
    };
  }

  private tryParseJson(v?: string): any | undefined {
    if (!v) return undefined;
    try { return JSON.parse(v); } catch { return undefined; }
  }
}


