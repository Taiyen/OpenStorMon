import { Request } from "express";
import { GenericTapeLibraryDeviceOverviewPage } from "../../../tapelibrary";
import { CYBERNETICS_VTL } from "../../constants";

export class CyberneticsvtlDeviceoverviewPage extends GenericTapeLibraryDeviceOverviewPage {
  constructor(itemId: string, request: Request, group_id?: string) {
    super(CYBERNETICS_VTL, itemId, request, group_id);
  }
}
