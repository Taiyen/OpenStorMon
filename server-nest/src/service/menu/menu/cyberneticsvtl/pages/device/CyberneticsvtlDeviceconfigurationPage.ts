import { Request } from "express";
import { TapeLibraryMenuType } from "../../../tapelibrary";
import { CyberneticsVtlFlatDataLoader } from "../../data-loaders";
import { CyberneticsVtlSchemaConfigurationPage } from "../base/CyberneticsVtlSchemaConfigurationPage";

export class CyberneticsvtlDeviceconfigurationPage extends CyberneticsVtlSchemaConfigurationPage {
  protected readonly subsystem = "device";
  protected readonly viewNames = ["overview", "inventory", "physical", "system", "protection"];
  private readonly dataLoader: CyberneticsVtlFlatDataLoader;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.CONFIGURATION, group_id);
    this.dataLoader = new CyberneticsVtlFlatDataLoader(this.repository);
  }

  protected async loadConfigurationData(): Promise<any> {
    return this.dataLoader.loadOne(this.itemId);
  }

  protected getSectionTitle(): string {
    return "Cybernetics VTL Device Configuration";
  }

  protected getTabTitle(): string {
    return "Device Configuration";
  }
}
