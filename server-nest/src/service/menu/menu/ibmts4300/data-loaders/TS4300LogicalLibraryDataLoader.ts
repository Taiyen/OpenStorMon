import { TapeLibraryRepository } from '../../tapelibrary/repositories/TapeLibraryRepository';
import { TapeLibraryConfigurationHelper as Helper } from '../../tapelibrary/helpers/TapeLibraryConfigurationHelper';

/**
 * TS4300 loader for Logical Library flat configuration by item_id
 */
export class TS4300LogicalLibraryDataLoader {
  private repository: TapeLibraryRepository;

  constructor(repository: TapeLibraryRepository) {
    this.repository = repository;
  }

  async loadByItemId(itemId: string): Promise<any | null> {
    const props = await this.repository.getPropertiesForItem(itemId);
    if (!props || Object.keys(props).length === 0) return null;
    return this.parse(itemId, props);
  }

  private parse(itemId: string, props: Record<string, string>): any {
    const get = (k: string) => props[k];
    const toNum = (v?: string) => Helper.parseNumber(v);
    const toBool = (v?: string) => Helper.parseBoolean(v);

    return {
      item_id: itemId,
      timestamp: get('timestamp'),
      name: get('name') || get('Name'),
      logicalLibraryNumber: toNum(get('logicalLibraryNumber') || get('LogicalLibraryNumber')),
      serialNumber: get('serialNumber') || get('SerialNumber'),
      numDrives: toNum(get('numDrives') || get('NumDrives')),
      numSlots: toNum(get('numSlots') || get('NumSlots')),
      numIOSlots: toNum(get('numIOSlots') || get('NumIOSlots')),
      autoClean: toBool(get('autoClean') || get('AutoClean')),
      barcodeAlign: get('barcodeAlign') || get('BarcodeAlign'),
      barcodeLength: toNum(get('barcodeLength') || get('BarcodeLength')),
      encryptionMode: get('encryptionMode') || get('EncryptionMode'),
      numEthernetPorts: toNum(get('numEthernetPorts') || get('NumEthernetPorts'))
    };
  }
}


