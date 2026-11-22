import { TapeLibraryRepository, TapeLibrarySectionPage } from "../../../tapelibrary";
import { CYBERNETICS_VTL } from "../../constants";

export abstract class CyberneticsVtlPhysicalStorageListPage extends TapeLibrarySectionPage {
  protected abstract readonly subsystem: "raid" | "storage_disk";

  protected async getItemIds(): Promise<string[]> {
    const items = await new TapeLibraryRepository().findBySubsystem(this.subsystem, this.itemId, CYBERNETICS_VTL);
    return items.map(item => item.item_id);
  }
}
