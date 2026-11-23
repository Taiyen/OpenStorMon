import { DriveDataLoader, TapeLibraryRepository } from "../../tapelibrary";
import { CyberneticsVtlMembershipResolver } from "../resolvers/CyberneticsVtlMembershipResolver";
import { CyberneticsVtlFlatDataLoader } from "./CyberneticsVtlFlatDataLoader";

export class CyberneticsVtlDriveDataLoader implements DriveDataLoader {
  private readonly flatLoader: CyberneticsVtlFlatDataLoader;

  constructor(private readonly repository: TapeLibraryRepository) {
    this.flatLoader = new CyberneticsVtlFlatDataLoader(repository);
  }

  async loadData(itemId: string): Promise<any> {
    try {
      const item = await this.repository.getItemInfo(itemId);
      if (item?.subsystem === "logicallibrary") {
        const rows = (await new CyberneticsVtlMembershipResolver(this.repository).virtualDriveScope(itemId)).rows;
        return rows.reduce(
          (acc, drive) => {
            acc[drive.item_id] = drive;
            return acc;
          },
          {} as Record<string, any>
        );
      }

      const drives = await this.flatLoader.loadBySubsystem(itemId, "drive");
      return drives.reduce(
        (acc, drive) => {
          acc[drive.item_id] = drive;
          return acc;
        },
        {} as Record<string, any>
      );
    } catch (error) {
      console.error("[CyberneticsVtlDriveDataLoader] Error loading drives:", error);
      return {};
    }
  }

  parseData(data: any): any {
    return data && typeof data === "object" ? data : {};
  }
}
