import { Request } from "express";
import { DriveDataLoader, UnifiedDrivesConfigurationPage } from "../../../tapelibrary";
import { CYBERNETICS_VTL } from "../../constants";
import { CyberneticsVtlDriveDataLoader } from "../../data-loaders";

export class CyberneticsvtlDrivesconfigurationPage extends UnifiedDrivesConfigurationPage {
  protected dataLoader: DriveDataLoader;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(CYBERNETICS_VTL, itemId, request, group_id);
    this.dataLoader = new CyberneticsVtlDriveDataLoader(this.repository);
  }

  protected getSectionTitle(): string {
    return "Cybernetics VTL Drives Configuration";
  }

  protected getTabTitle(): string {
    return "Drives";
  }
}
