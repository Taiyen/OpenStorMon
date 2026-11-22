import { Request } from "express";
import { TapeLibraryMenuType } from "../../../tapelibrary";
import { CyberneticsVtlFlatDataLoader } from "../../data-loaders";
import { CyberneticsVtlSchemaConfigurationPage } from "../base/CyberneticsVtlSchemaConfigurationPage";

export class CyberneticsvtlPhysicaltapeconfigurationPage extends CyberneticsVtlSchemaConfigurationPage {
  protected readonly subsystem = "physical_tape";
  protected readonly viewNames = ["overview", "protection", "media"];
  private readonly dataLoader: CyberneticsVtlFlatDataLoader;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.CONFIGURATION, group_id);
    this.dataLoader = new CyberneticsVtlFlatDataLoader(this.repository);
  }

  protected async loadConfigurationData(): Promise<any> {
    return this.dataLoader.loadOne(this.itemId);
  }

  protected getSectionTitle(): string {
    return "Cybernetics VTL Physical Tape Configuration";
  }

  protected getTabTitle(): string {
    return "Physical Tape";
  }
}
