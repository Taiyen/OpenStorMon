import { Request } from "express";
import { URL } from "../../../URL";
import { TapeLibraryMenuType } from "../../../tapelibrary";
import { loadScopedPhysicalLibraryConfiguration, queryValue } from "../../helpers/CyberneticsVtlMenuHelpers";
import { CyberneticsVtlFlatDataLoader } from "../../data-loaders";
import { CyberneticsVtlSchemaConfigurationPage } from "../base/CyberneticsVtlSchemaConfigurationPage";

export class CyberneticsvtlPhysicaltapesconfigurationPage extends CyberneticsVtlSchemaConfigurationPage {
  protected readonly subsystem = "physical_tape";
  protected readonly viewNames = ["overview", "protection", "media"];
  private readonly dataLoader: CyberneticsVtlFlatDataLoader;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.CONFIGURATION, group_id);
    this.dataLoader = new CyberneticsVtlFlatDataLoader(this.repository);
  }

  protected async loadConfigurationData(): Promise<any> {
    const physicalLibraryItemId = queryValue(this.request, "physical_library_id");
    if (physicalLibraryItemId) {
      return loadScopedPhysicalLibraryConfiguration(this.repository, physicalLibraryItemId, "physical_tape");
    }
    return this.dataLoader.loadBySubsystem(this.itemId, "physical_tape");
  }

  protected getRowUrl(item: any): string | null {
    return item?.item_id ? URL.generate(this.hwType, "physical_tape", item.item_id, undefined, undefined, this.group_id) : null;
  }

  protected getSectionTitle(): string {
    return "Cybernetics VTL Physical Tapes Configuration";
  }

  protected getTabTitle(): string {
    return "Physical Tapes";
  }
}
