import { Request } from "express";
import { TapeLibraryMenuType } from "../../../tapelibrary";
import { CyberneticsVtlFlatDataLoader } from "../../data-loaders";
import { CyberneticsVtlSchemaConfigurationPage } from "../base/CyberneticsVtlSchemaConfigurationPage";

export class CyberneticsvtlLogicallibraryconfigurationPage extends CyberneticsVtlSchemaConfigurationPage {
  protected readonly subsystem = "logicallibrary";
  protected readonly viewNames = ["overview"];
  private readonly dataLoader: CyberneticsVtlFlatDataLoader;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.CONFIGURATION, group_id);
    this.dataLoader = new CyberneticsVtlFlatDataLoader(this.repository);
  }

  protected async loadConfigurationData(): Promise<any> {
    return this.dataLoader.loadOne(this.itemId);
  }

  protected getSectionTitle(): string {
    return "Cybernetics VTL Logical Library Configuration";
  }

  protected getTabTitle(): string {
    return "Logical Library";
  }
}
