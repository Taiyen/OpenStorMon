import { TapeLibraryRepository } from '../../tapelibrary/repositories/TapeLibraryRepository';
import { TapeLibraryConfigurationHelper as Helper } from '../../tapelibrary/helpers/TapeLibraryConfigurationHelper';

export class TS4500LogicalLibraryDataLoader {
  private repository: TapeLibraryRepository;

  constructor(repository: TapeLibraryRepository) {
    this.repository = repository;
  }

  /**
   * Load all logical libraries config for a device.
   * Returns a record keyed by logical library itemId.
   */
  async loadAllByDevice(deviceId: string): Promise<Record<string, any>> {
    const logicalLibraryIds = await this.repository.getItemIdsBySubsystem(deviceId, 'logicallibrary');
    //console.log('[TS4500AccessorDataLoader] accessorIds', accessorIds);
    if (!logicalLibraryIds || logicalLibraryIds.length === 0) return {};
    const propsByItem = await this.repository.getPropertiesForItems(logicalLibraryIds);

    return Object.entries(propsByItem).map(([id, obj]) => this.parse(id, obj as Record<string, any>));
  }

  /**
   * Load single logical library by its itemId under a device.
   */
  async loadOne(deviceId: string, libraryItemId: string): Promise<any | null> {
    const props = await this.repository.getPropertiesForItem(libraryItemId);
    if (!props || Object.keys(props).length === 0) return null;
    return this.parse(libraryItemId, props as Record<string, any>);
  }

  /**
   * Parse only keys required by Tape.ts and add libraryId for URL generation.
   */
  private parse(itemId: string, obj: Record<string, any>): any {
    const get = (k: string) => obj?.[k];
    const toNum = (v: any, d?: number) => Helper.parseNumber(v, d);

    const name = get('name') ?? get('logicalLibraryName');
    const mediaType = get('mediaType') ?? get('supportedMediaType') ?? 'LTO';
    const drives = toNum(get('drives'));
    const virtualSlots = toNum(get('virtualSlots'));
    const virtualIOSlots = toNum(get('virtualIOSlots'));
    const assignedCartridges = toNum(get('assignedCartridges'));
    const encryptionMethod = get('encryptionMethod');
    const encryptionTypeDescription = get('encryptionTypeDescription') ?? get('encryptionType');

    return {
      item_id: itemId,
      timestamp: get('timestamp'),
      name: name ?? 'N/A',
      mediaType,
      drives: drives,
      virtualSlots,
      virtualIOSlots,
      assignedCartridges,
      encryptionMethod,
      encryptionTypeDescription,
    };
  }
}


