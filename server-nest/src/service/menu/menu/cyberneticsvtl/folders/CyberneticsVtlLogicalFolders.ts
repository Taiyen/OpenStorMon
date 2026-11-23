import { MenuFolder, MenuItem, MenuLink } from "@xormon/common/menuResponse.dto";
import { Request } from "express";
import { TapeLibraryDriveItemsFolder, TapeLibraryDrivesFolder } from "../../tapelibrary";
import { tapeGroupQuery } from "../../tapelibrary/utils/tapeGroupId";
import { CYBERNETICS_VTL } from "../constants";
import { CyberneticsVtlMembershipResolver } from "../resolvers/CyberneticsVtlMembershipResolver";
import { CyberneticsVtlFolder } from "./CyberneticsVtlFolder";

/** VTL maps its API VirtualLibrary objects to the shared Logical Library model. */
export class CyberneticsvtlLogicallibrariesFolder extends CyberneticsVtlFolder {
  public hwType: string = CYBERNETICS_VTL;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  async getChildren(): Promise<MenuItem[]> {
    const gq = tapeGroupQuery(this.group_id);
    const menuItems: MenuItem[] = [
      new MenuLink("Configuration", `${this.hwType}/logical-libraries-configuration?item_id=${this.itemId}${gq}`, "configuration"),
      new MenuLink("Totals", `${this.hwType}/logical-libraries-totals?item_id=${this.itemId}${gq}`, "totals"),
      new MenuLink("Capacity", `${this.hwType}/logical-libraries-capacity?item_id=${this.itemId}${gq}`, "capacity"),
    ];

    try {
      const logicalLibraries = await this.repository.findBySubsystem("logicallibrary", this.itemId || "", this.hwType);
      logicalLibraries
        .sort((a, b) => String(a.label || "").localeCompare(String(b.label || "")))
        .forEach(logicalLibrary => {
          menuItems.push(
            new MenuFolder(
              logicalLibrary.label || logicalLibrary.item_id,
              `${this.hwType}/logical-library?ids=${logicalLibrary.item_id}&parent_id=${this.itemId}${gq}`,
              this.hwType,
              "logicallibrary",
              logicalLibrary.item_id,
              CyberneticsvtlLogicallibraryFolder
            )
          );
        });
    } catch (error) {
      console.error("[CyberneticsvtlLogicallibrariesFolder] Error loading logical libraries:", error);
    }

    this.children = menuItems;
    return menuItems;
  }
}
export class CyberneticsvtlLogicallibraryFolder extends CyberneticsVtlFolder {
  public hwType: string = CYBERNETICS_VTL;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  async getChildren(): Promise<MenuItem[]> {
    const gq = tapeGroupQuery(this.group_id);
    const menuItems: MenuItem[] = [
      new MenuLink("Totals", `${this.hwType}/logical-library-totals?item_id=${this.itemId}${gq}`, "totals"),
      new MenuLink("Capacity", `${this.hwType}/logical-library-capacity?item_id=${this.itemId}${gq}`, "capacity"),
    ];

    menuItems.push(
      new MenuFolder(
        "Virtual Tape Drives",
        `${this.hwType}/drives?ids=${this.itemId}${gq}`,
        this.hwType,
        "drive",
        this.itemId,
        CyberneticsvtlDrivesFolder
      ),
      new MenuFolder(
        "Virtual Tapes",
        `${this.hwType}/logical-library-virtual-tapes?ids=${this.itemId}${gq}`,
        this.hwType,
        "data_cartridge",
        this.itemId,
        CyberneticsvtlLogicallibraryvirtualtapesFolder
      )
    );

    this.children = menuItems;
    return menuItems;
  }
}
export class CyberneticsvtlDrivesFolder extends TapeLibraryDrivesFolder {
  public hwType: string = CYBERNETICS_VTL;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  protected createDriveItemsFolder(): typeof TapeLibraryDriveItemsFolder {
    return CyberneticsvtlDriveitemsFolder;
  }

  async getChildren(): Promise<MenuItem[]> {
    const gq = tapeGroupQuery(this.group_id);
    const menuItems: MenuItem[] = [
      new MenuLink("Configuration", `${this.hwType}/drives-configuration?item_id=${this.itemId}${gq}`, "configuration"),
      new MenuLink("Totals", `${this.hwType}/drives-totals?item_id=${this.itemId}${gq}`, "totals"),
    ];

    try {
      const parent = this.itemId ? await this.repository.getItemInfo(this.itemId) : null;
      const isDeviceScope = parent?.subsystem === "device";
      // The global branch is an aggregate view. Individual assigned drives live
      // only under their Logical Library, while a device-level list remains for
      // genuinely unassigned drives.
      const DriveItemsFolderClass = this.createDriveItemsFolder();
      const membership = isDeviceScope
        ? await new CyberneticsVtlMembershipResolver(this.repository).virtualDriveMembershipScopes(this.itemId || "")
        : undefined;
      const driveItems = membership
        ? membership.unassigned.items
        : await new DriveItemsFolderClass(this.itemId, this.request, this.group_id).getChildren();
      if (driveItems.length > 0) {
        menuItems.push(
          new MenuFolder(
            isDeviceScope ? "Unassigned Drives" : "Items",
            `${this.hwType}/drive-items?ids=${this.itemId}${gq}`,
            this.hwType,
            "drive-items",
            this.itemId,
            DriveItemsFolderClass
          )
        );
      }

      if (membership && membership.unresolved.items.length > 0) {
        menuItems.push(
          new MenuFolder(
            "Membership Unavailable",
            `${this.hwType}/unresolved-drive-items?ids=${this.itemId}${gq}`,
            this.hwType,
            "drive",
            this.itemId,
            CyberneticsvtlUnresolveddriveitemsFolder
          )
        );
      }
    } catch (error) {
      console.error("[CyberneticsvtlDrivesFolder] Error loading drives folder structure:", error);
    }

    this.children = menuItems;
    return menuItems;
  }
}
export class CyberneticsvtlDriveitemsFolder extends TapeLibraryDriveItemsFolder {
  public hwType: string = CYBERNETICS_VTL;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  /**
   * Assigned drives are filtered from the current configuration snapshot,
   * rather than from persistent architecture parents. This makes a drive
   * move visible immediately and prevents an old library from retaining it.
   */
  async getChildren(): Promise<MenuItem[]> {
    const gq = tapeGroupQuery(this.group_id);
    try {
      const parent = this.itemId ? await this.repository.getItemInfo(this.itemId) : null;
      const resolver = new CyberneticsVtlMembershipResolver(this.repository);
      const scope =
        parent?.subsystem === "logicallibrary"
          ? await resolver.virtualDriveItems(this.itemId)
          : await resolver.unassignedVirtualDriveItems(this.itemId || "");

      scope.items.sort((a, b) => String(a.label || "").localeCompare(String(b.label || ""), undefined, { numeric: true }));
      this.children = scope.items.map(
        drive => new MenuLink(drive.label || drive.item_id, `${this.hwType}/drive?item_id=${drive.item_id}${gq}`, "drive", drive.item_id)
      );
    } catch (error) {
      console.error("[CyberneticsvtlDriveitemsFolder] Error loading VTL drives:", error);
      this.children = [];
    }
    return this.children;
  }
}

export class CyberneticsvtlUnresolveddriveitemsFolder extends CyberneticsVtlFolder {
  public hwType: string = CYBERNETICS_VTL;

  async getChildren(): Promise<MenuItem[]> {
    const gq = tapeGroupQuery(this.group_id);
    try {
      const scope = await new CyberneticsVtlMembershipResolver(this.repository).unresolvedVirtualDriveItems(this.itemId || "");
      this.children = scope.items
        .sort((a, b) => String(a.label || "").localeCompare(String(b.label || ""), undefined, { numeric: true }))
        .map(
          drive => new MenuLink(drive.label || drive.item_id, `${this.hwType}/drive?item_id=${drive.item_id}${gq}`, "drive", drive.item_id)
        );
    } catch (error) {
      console.error("[CyberneticsvtlUnresolveddriveitemsFolder] Error loading unresolved virtual drives:", error);
      this.children = [];
    }
    return this.children;
  }
}
export class CyberneticsvtlLogicallibraryvirtualtapesFolder extends CyberneticsVtlFolder {
  public hwType: string = CYBERNETICS_VTL;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  async getChildren(): Promise<MenuItem[]> {
    const gq = tapeGroupQuery(this.group_id);
    try {
      const scope = await new CyberneticsVtlMembershipResolver(this.repository).virtualTapeScope(this.itemId);
      if (!scope.deviceId) {
        this.children = [];
        return this.children;
      }

      const logicalLibraryQuery = `&logical_library_id=${encodeURIComponent(this.itemId)}`;
      const dataCartridgesId = `data_cartridges_${scope.deviceId}_id`;
      this.children = [
        new MenuLink(
          "Configuration",
          `${this.hwType}/virtual-tapes-configuration?item_id=${dataCartridgesId}${logicalLibraryQuery}${gq}`,
          "configuration"
        ),
        new MenuLink("Capacity", `${this.hwType}/virtual-tapes-capacity?item_id=${scope.deviceId}${logicalLibraryQuery}${gq}`, "capacity"),
        new MenuFolder(
          "Items",
          `${this.hwType}/logical-library-virtual-tape-items?ids=${this.itemId}${gq}`,
          this.hwType,
          "data_cartridge",
          this.itemId,
          CyberneticsvtlLogicallibraryvirtualtapeitemsFolder
        ),
      ];
    } catch (error) {
      console.error("[CyberneticsvtlLogicallibraryvirtualtapesFolder] Error loading virtual tape folder structure:", error);
      this.children = [];
    }
    return this.children;
  }
}
export class CyberneticsvtlLogicallibraryvirtualtapeitemsFolder extends CyberneticsVtlFolder {
  public hwType: string = CYBERNETICS_VTL;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  async getChildren(): Promise<MenuItem[]> {
    const gq = tapeGroupQuery(this.group_id);
    try {
      const tapes = (await new CyberneticsVtlMembershipResolver(this.repository).virtualTapeItems(this.itemId)).items;
      tapes.sort((a, b) => String(a.label || "").localeCompare(String(b.label || "")));
      this.children = tapes.map(
        tape =>
          new MenuLink(
            tape.label || tape.item_id,
            `${this.hwType}/virtual-tape?item_id=${tape.item_id}${gq}`,
            "data_cartridge",
            tape.item_id
          )
      );
    } catch (error) {
      console.error("[CyberneticsvtlLogicallibraryvirtualtapeitemsFolder] Error loading virtual tapes:", error);
      this.children = [];
    }
    return this.children;
  }
}
