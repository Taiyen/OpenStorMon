import { MenuFolder, MenuItem, MenuLink } from "@xormon/common/menuResponse.dto";
import { Request } from "express";
import { tapeGroupQuery } from "../../tapelibrary/utils/tapeGroupId";
import { CYBERNETICS_VTL } from "../constants";
import { queryValue } from "../helpers/CyberneticsVtlMenuHelpers";
import { CyberneticsVtlMembershipResolver } from "../resolvers/CyberneticsVtlMembershipResolver";
import { CyberneticsVtlFolder } from "./CyberneticsVtlFolder";

export class CyberneticsvtlPhysicallibrariesFolder extends CyberneticsVtlFolder {
  public hwType: string = CYBERNETICS_VTL;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  async getChildren(): Promise<MenuItem[]> {
    const gq = tapeGroupQuery(this.group_id);
    this.children = [
      new MenuLink("Configuration", `${this.hwType}/physical-libraries-configuration?item_id=${this.itemId}${gq}`, "configuration"),
      new MenuLink("Inventory", `${this.hwType}/physical-libraries-totals?item_id=${this.itemId}${gq}`, "totals"),
      new MenuFolder(
        "Items",
        `${this.hwType}/physical-library-items?ids=${this.itemId}${gq}`,
        this.hwType,
        "physical_library",
        this.itemId,
        CyberneticsvtlPhysicallibraryitemsFolder
      ),
    ];
    return this.children;
  }
}
export class CyberneticsvtlPhysicallibraryitemsFolder extends CyberneticsVtlFolder {
  public hwType: string = CYBERNETICS_VTL;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  async getChildren(): Promise<MenuItem[]> {
    const gq = tapeGroupQuery(this.group_id);
    try {
      const libraries = await this.repository.findBySubsystem("physical_library", this.itemId || "", this.hwType);
      libraries.sort((a, b) => String(a.label || "").localeCompare(String(b.label || "")));
      this.children = libraries.map(
        library =>
          new MenuFolder(
            library.label || library.item_id,
            `${this.hwType}/physical-library?ids=${library.item_id}&parent_id=${this.itemId}${gq}`,
            this.hwType,
            "physical_library",
            library.item_id,
            CyberneticsvtlPhysicallibraryFolder
          )
      );
    } catch (error) {
      console.error("[CyberneticsvtlPhysicallibraryitemsFolder] Error loading physical libraries:", error);
      this.children = [];
    }
    return this.children;
  }
}
export class CyberneticsvtlPhysicallibraryFolder extends CyberneticsVtlFolder {
  public hwType: string = CYBERNETICS_VTL;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  async getChildren(): Promise<MenuItem[]> {
    const gq = tapeGroupQuery(this.group_id);
    this.children = [
      new MenuLink("Inventory", `${this.hwType}/physical-library-totals?item_id=${this.itemId}${gq}`, "totals"),
      new MenuFolder(
        "Physical Tape Drives",
        `${this.hwType}/physical-library-tape-drives?ids=${this.itemId}${gq}`,
        this.hwType,
        "physical_tape_drive",
        this.itemId,
        CyberneticsvtlPhysicallibrarytapedrivesFolder
      ),
      new MenuFolder(
        "Physical Tapes",
        `${this.hwType}/physical-library-tapes?ids=${this.itemId}${gq}`,
        this.hwType,
        "physical_tape",
        this.itemId,
        CyberneticsvtlPhysicallibrarytapesFolder
      ),
    ];
    return this.children;
  }
}
export class CyberneticsvtlStandalonephysicaltapedrivesFolder extends CyberneticsVtlFolder {
  public hwType: string = CYBERNETICS_VTL;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  async getChildren(): Promise<MenuItem[]> {
    const gq = tapeGroupQuery(this.group_id);
    try {
      const drives = (await new CyberneticsVtlMembershipResolver(this.repository).standalonePhysicalTapeDriveItems(this.itemId || ""))
        .items;
      drives.sort((a, b) => String(a.label || "").localeCompare(String(b.label || "")));
      this.children = drives.map(
        drive =>
          new MenuFolder(
            drive.label || drive.item_id,
            `${this.hwType}/physical-tape-drive?ids=${drive.item_id}&parent_id=${this.itemId}${gq}`,
            this.hwType,
            "physical_tape_drive",
            drive.item_id,
            CyberneticsvtlPhysicaltapedriveFolder
          )
      );
    } catch (error) {
      console.error("[CyberneticsvtlStandalonephysicaltapedrivesFolder] Error loading standalone physical tape drives:", error);
      this.children = [];
    }
    return this.children;
  }
}
export class CyberneticsvtlPhysicaltapedriveFolder extends CyberneticsVtlFolder {
  public hwType: string = CYBERNETICS_VTL;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  async getChildren(): Promise<MenuItem[]> {
    const gq = tapeGroupQuery(this.group_id);
    const parentId = queryValue(this.request, "parent_id");
    let isPhysicalLibraryMember = false;
    try {
      const parent = parentId ? await this.repository.getItemInfo(parentId) : null;
      isPhysicalLibraryMember = parent?.subsystem === "physical_library";
    } catch (error) {
      console.error("[CyberneticsvtlPhysicaltapedriveFolder] Error checking physical library context:", error);
    }

    // A library member is already one row in its parent Physical Tape Drives
    // Configuration page.  Keep its individual Configuration link only when
    // it is standalone (or opened without a library context).
    this.children = [
      ...(isPhysicalLibraryMember
        ? []
        : [new MenuLink("Configuration", `${this.hwType}/physical-tape-drive-configuration?item_id=${this.itemId}${gq}`, "configuration")]),
      new MenuLink("Totals", `${this.hwType}/physical-tape-drive-totals?item_id=${this.itemId}${gq}`, "totals"),
    ];
    return this.children;
  }
}
export class CyberneticsvtlPhysicallibrarytapedrivesFolder extends CyberneticsVtlFolder {
  public hwType: string = CYBERNETICS_VTL;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  async getChildren(): Promise<MenuItem[]> {
    const gq = tapeGroupQuery(this.group_id);
    try {
      const scope = await new CyberneticsVtlMembershipResolver(this.repository).physicalLibraryItems(this.itemId, "physical_tape_drive");
      if (!scope.deviceId) {
        this.children = [];
        return this.children;
      }

      const physicalLibraryQuery = `&physical_library_id=${encodeURIComponent(this.itemId)}`;
      this.children = [
        new MenuLink(
          "Configuration",
          `${this.hwType}/physical-tape-drives-configuration?item_id=${scope.deviceId}${physicalLibraryQuery}${gq}`,
          "configuration"
        ),
        new MenuLink("Totals", `${this.hwType}/physical-tape-drives-totals?item_id=${scope.deviceId}${physicalLibraryQuery}${gq}`, "totals"),
        new MenuFolder(
          "Items",
          `${this.hwType}/physical-library-tape-drive-items?ids=${this.itemId}${gq}`,
          this.hwType,
          "physical_tape_drive",
          this.itemId,
          CyberneticsvtlPhysicallibrarytapedriveitemsFolder
        ),
      ];
    } catch (error) {
      console.error("[CyberneticsvtlPhysicallibrarytapedrivesFolder] Error loading physical tape drive folder structure:", error);
      this.children = [];
    }
    return this.children;
  }
}
export class CyberneticsvtlPhysicallibrarytapedriveitemsFolder extends CyberneticsVtlFolder {
  public hwType: string = CYBERNETICS_VTL;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  async getChildren(): Promise<MenuItem[]> {
    const gq = tapeGroupQuery(this.group_id);
    try {
      const drives = (await new CyberneticsVtlMembershipResolver(this.repository).physicalLibraryItems(this.itemId, "physical_tape_drive"))
        .items;
      drives.sort((a, b) => String(a.label || "").localeCompare(String(b.label || "")));
      // A library member deliberately has no individual Configuration page:
      // that current-state table lives one level above. Its only detail is
      // Performance, so expose the drive as a direct leaf instead of adding
      // a one-child PTD-201 -> Performance folder.
      this.children = drives.map(
        drive =>
          new MenuLink(
            drive.label || drive.item_id,
            `${this.hwType}/physical-tape-drive-totals?item_id=${drive.item_id}${gq}`,
            "totals",
            drive.item_id
          )
      );
    } catch (error) {
      console.error("[CyberneticsvtlPhysicallibrarytapedriveitemsFolder] Error loading physical tape drives:", error);
      this.children = [];
    }
    return this.children;
  }
}
export class CyberneticsvtlPhysicallibrarytapesFolder extends CyberneticsVtlFolder {
  public hwType: string = CYBERNETICS_VTL;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  async getChildren(): Promise<MenuItem[]> {
    const gq = tapeGroupQuery(this.group_id);
    try {
      const scope = await new CyberneticsVtlMembershipResolver(this.repository).physicalLibraryItems(this.itemId, "physical_tape");
      if (!scope.deviceId) {
        this.children = [];
        return this.children;
      }

      const physicalLibraryQuery = `&physical_library_id=${encodeURIComponent(this.itemId)}`;
      this.children = [
        new MenuLink(
          "Configuration",
          `${this.hwType}/physical-tapes-configuration?item_id=${scope.deviceId}${physicalLibraryQuery}${gq}`,
          "configuration"
        ),
        new MenuLink("Capacity", `${this.hwType}/physical-tapes-capacity?item_id=${scope.deviceId}${physicalLibraryQuery}${gq}`, "capacity"),
        new MenuLink(
          "Lifetime Loads",
          `${this.hwType}/physical-tapes-totals?item_id=${scope.deviceId}${physicalLibraryQuery}${gq}`,
          "totals"
        ),
        new MenuFolder(
          "Items",
          `${this.hwType}/physical-library-tape-items?ids=${this.itemId}${gq}`,
          this.hwType,
          "physical_tape",
          this.itemId,
          CyberneticsvtlPhysicallibrarytapeitemsFolder
        ),
      ];
    } catch (error) {
      console.error("[CyberneticsvtlPhysicallibrarytapesFolder] Error loading physical tape folder structure:", error);
      this.children = [];
    }
    return this.children;
  }
}
export class CyberneticsvtlPhysicallibrarytapeitemsFolder extends CyberneticsVtlFolder {
  public hwType: string = CYBERNETICS_VTL;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  async getChildren(): Promise<MenuItem[]> {
    const gq = tapeGroupQuery(this.group_id);
    try {
      const tapes = (await new CyberneticsVtlMembershipResolver(this.repository).physicalLibraryItems(this.itemId, "physical_tape")).items;
      tapes.sort((a, b) => String(a.label || "").localeCompare(String(b.label || "")));
      this.children = tapes.map(
        tape =>
          new MenuFolder(
            tape.label || tape.item_id,
            `${this.hwType}/physical-tape?ids=${tape.item_id}&parent_id=${this.itemId}${gq}`,
            this.hwType,
            "physical_tape",
            tape.item_id,
            CyberneticsvtlPhysicaltapeFolder
          )
      );
    } catch (error) {
      console.error("[CyberneticsvtlPhysicallibrarytapeitemsFolder] Error loading physical tapes:", error);
      this.children = [];
    }
    return this.children;
  }
}
export class CyberneticsvtlPhysicaltapeFolder extends CyberneticsVtlFolder {
  public hwType: string = CYBERNETICS_VTL;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  async getChildren(): Promise<MenuItem[]> {
    const gq = tapeGroupQuery(this.group_id);
    const parentId = queryValue(this.request, "parent_id");
    let isPhysicalLibraryMember = false;
    try {
      const parent = parentId ? await this.repository.getItemInfo(parentId) : null;
      isPhysicalLibraryMember = parent?.subsystem === "physical_library";
    } catch (error) {
      console.error("[CyberneticsvtlPhysicaltapeFolder] Error checking physical library context:", error);
    }

    // A library member is already one row in its parent Physical Tapes
    // Configuration page. Keep its individual Configuration link only for
    // a direct URL outside that library context.
    this.children = [
      ...(isPhysicalLibraryMember
        ? []
        : [new MenuLink("Configuration", `${this.hwType}/physical-tape-configuration?item_id=${this.itemId}${gq}`, "configuration")]),
      new MenuLink("Capacity", `${this.hwType}/physical-tape-capacity?item_id=${this.itemId}${gq}`, "capacity"),
      new MenuLink("Lifetime Loads", `${this.hwType}/physical-tape-totals?item_id=${this.itemId}${gq}`, "totals"),
    ];
    return this.children;
  }
}
