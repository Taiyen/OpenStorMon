import { TapeLibraryRepository } from '../../tapelibrary/repositories/TapeLibraryRepository';
import { TapeLibraryConfigurationHelper as Helper } from '../../tapelibrary/helpers/TapeLibraryConfigurationHelper';

/**
 * TS4300 loader for cartridges.
 * Note: Only UNASSIGNED cartridges exist as flat items (others remain grouped in configuration).
 */
export class TS4300CartridgeDataLoader {
  private repository: TapeLibraryRepository;

  constructor(repository: TapeLibraryRepository) {
    this.repository = repository;
  }

  /**
   * Load flat UNASSIGNED cartridges by parent device id.
   * Returns array of flat cartridge objects.
   */
  async loadUnassignedFlat(parentDeviceId: string): Promise<any[]> {
    const itemIds = await this.repository.getItemIdsBySubsystem(parentDeviceId, 'unassigned_cartridge');
    if (!itemIds || itemIds.length === 0) return [];
    const propsByItem = await this.repository.getPropertiesForItems(itemIds);
    return Object.entries(propsByItem).map(([id, props]) => this.mapFlatUnassigned(id, props));
  }

  /**
   * Map flat cartridge properties to normalized object
   */
  private mapFlatUnassigned(itemId: string, props: Record<string, string>): any {
    const get = (k: string) => props[k];
    const toNum = (v?: string) => Helper.parseNumber(v);

    const barcode = get('barcode');
    const mediaType = get('mediaType') || get('generation');
    const location = get('location');
    const elementAddress = toNum(get('elementAddress'));
    const locationType = get('LocationType') || get('locationType');
    const nativeCapacityTB = toNum(get('nativeCapacityTB')) || 0;
    const compressedCapacityTB = toNum(get('compressedCapacityTB')) || 0;
    const usedCapacityTB = toNum(get('usedCapacityTB')) || 0;
    const freeCapacityTB = toNum(get('freeCapacityTB')) || 0;
    const encrypted = get('encrypted');
    const usageCount = toNum(get('usageCount')) || 0;
    const lastAccess = get('lastAccess');
    // Parse mount history from JSON string if available
    const mountHistoryStr = get('mountHistory');
    let mountHistory: any[] = [];
    if (mountHistoryStr) {
      try {
        mountHistory = JSON.parse(mountHistoryStr);
      } catch (e) {
        // If parsing fails, keep empty array
        mountHistory = [];
      }
    }

    return {
      itemId,
      barcode,
      mediaType,
      location,
      elementAddress,
      LocationType: locationType,
      logicalLibrary: null,
      logicalLibraryName: 'Unassigned',
      logicalLibraryHashId: null,
      nativeCapacityTB,
      compressedCapacityTB,
      usedCapacityTB,
      freeCapacityTB,
      encrypted,
      usageCount,
      lastAccess,
      mountHistory
    };
  }
}


