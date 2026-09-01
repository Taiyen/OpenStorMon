import { TapeLibraryRepository } from '../../tapelibrary/repositories/TapeLibraryRepository';
import { TapeLibraryConfigurationHelper as Helper } from '../../tapelibrary/helpers/TapeLibraryConfigurationHelper';

/**
 * TS4300-specific loader for robotic accessors
 * Loads flat 1-level properties directly by item_id from item_properties
 */
export class TS4300AccessorDataLoader {
  private repository: TapeLibraryRepository;

  constructor(repository: TapeLibraryRepository) {
    this.repository = repository;
  }

  /**
   * Load raw accessor properties by item_id
   */
  async loadData(itemId: string): Promise<Record<string, string>> {
    const properties = await this.repository.getPropertiesForItem(itemId);
    return properties || {};
  }

  /**
   * Load all accessors by parent device id and return mapped flat objects keyed by item_id
   */
  async loadAllByParentDevice(parentDeviceId: string): Promise<Record<string, any>> {
    const accessorIds = await this.repository.getItemIdsBySubsystem(parentDeviceId, 'accessor');
    if (!accessorIds || accessorIds.length === 0) return {};
    const propsByItem = await this.repository.getPropertiesForItems(accessorIds);
    const mapped: Record<string, any> = {};
    Object.entries(propsByItem).forEach(([id, props]) => {
      mapped[id] = this.parse(id, props);
    });
    return mapped;
  }

  /**
   * Parse raw properties to typed flat accessor object
   */
  private parse(itemId: string, props: Record<string, string>): any {
    const timestamp = props['timestamp'] || props['lastUpdate'] || '';
    const location = props['location'] || '';
    const state = props['state'] || '';
    const moves = Helper.parseNumber(props['moves'], 0) as number;

    return {
      itemId,
      timestamp,
      location,
      state,
      moves
    };
  }
}


