import { MenuItem } from "@xormon/common/menuResponse.dto";
import { AbstractTapeLibraryFolder } from "../../tapelibrary";

export abstract class CyberneticsVtlFolder extends AbstractTapeLibraryFolder {
  async getChildrenAcl(): Promise<MenuItem[]> {
    return this.getChildren();
  }
}
