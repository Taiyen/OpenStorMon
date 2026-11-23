import { TapeLibraryRepository, TapeLibrarySectionPage } from "../../../tapelibrary";
import { CYBERNETICS_VTL } from "../../constants";
import { queryValue } from "../../helpers/CyberneticsVtlMenuHelpers";
import { CyberneticsVtlMembershipResolver } from "../../resolvers/CyberneticsVtlMembershipResolver";

export abstract class CyberneticsVtlPhysicalTapeHardwareListPage extends TapeLibrarySectionPage {
  protected abstract readonly subsystem: "physical_library" | "physical_tape_drive" | "physical_tape";

  protected async getItemIds(): Promise<string[]> {
    const physicalLibraryItemId = queryValue(this.request, "physical_library_id");
    if (physicalLibraryItemId && this.subsystem !== "physical_library") {
      const scope = await new CyberneticsVtlMembershipResolver(new TapeLibraryRepository()).physicalLibraryItems(
        physicalLibraryItemId,
        this.subsystem
      );
      return scope.items.map(item => item.item_id);
    }

    const items = await new TapeLibraryRepository().findBySubsystem(this.subsystem, this.itemId, CYBERNETICS_VTL);
    return items.map(item => item.item_id);
  }
}
