import { Box } from "@xormon/common/pageResponse.dto";
import { Request } from "express";
import { Table } from "../../Table";
import { URL } from "../../URL";
import { TapeLibraryRepository } from "../../tapelibrary";
import { CYBERNETICS_VTL } from "../constants";
import { mapFlatProperties } from "../data-loaders/CyberneticsVtlFlatDataLoader";
import { CyberneticsVtlMembershipResolver } from "../resolvers/CyberneticsVtlMembershipResolver";
import { hasCurrentVtlRelation } from "./CyberneticsVtlFreshness";

export type CyberneticsVtlPhysicalLibrarySubsystem = "physical_tape_drive" | "physical_tape";

export function queryValue(request: Request | undefined, key: string): string | undefined {
  const value = request?.query?.[key];
  if (typeof value === "string" && value.trim()) return value;
  if (Array.isArray(value) && typeof value[0] === "string" && value[0].trim()) return value[0];
  return undefined;
}

export async function loadScopedPhysicalLibraryConfiguration(
  repository: TapeLibraryRepository,
  physicalLibraryItemId: string,
  subsystem: CyberneticsVtlPhysicalLibrarySubsystem
): Promise<Record<string, any>[]> {
  const scope = await new CyberneticsVtlMembershipResolver(repository).physicalLibraryScope(physicalLibraryItemId, subsystem);
  return scope.rows;
}

function currentInventoryNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string" || value.trim() === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function currentInventoryValue(value: unknown): string | number {
  const numericValue = currentInventoryNumber(value);
  if (numericValue !== null) return numericValue;
  return typeof value === "string" && value.trim() ? value.trim() : "N/A";
}

function currentInventoryPercent(usedValue: unknown, totalValue: unknown): string | number {
  const used = currentInventoryNumber(usedValue);
  const total = currentInventoryNumber(totalValue);
  if (used === null || total === null || total <= 0) return "N/A";
  return Math.round((used / total) * 10_000) / 100;
}

/** Build a current-state inventory table; historical changes remain in graphs. */
export async function createPhysicalLibraryInventoryTable(
  repository: TapeLibraryRepository,
  itemIds: string[],
  groupId?: string
): Promise<Box> {
  const propertiesByItem = await repository.getPropertiesForItems(itemIds);
  const libraries = itemIds
    .map(itemId => mapFlatProperties(itemId, propertiesByItem[itemId] || {}))
    .sort((left, right) => String(left.name || left.item_id).localeCompare(String(right.name || right.item_id)));

  const table = new Table();
  table.setLabel("Current Inventory");
  table.addHeader({ value: "Physical Tape Library" });
  table.addHeader({ value: "Health" });
  table.addHeader({ value: "Normal Slots", number: true });
  table.addHeader({ value: "I/E Slots", number: true });
  table.addHeader({ value: "Total Slots", number: true });
  table.addHeader({ value: "Occupied", number: true });
  table.addHeader({ value: "Occupied %", number: true, decimal: 2 });
  table.addHeader({ value: "Physical Tapes", number: true });
  table.addHeader({ value: "Physical Tape Drives", number: true });

  libraries.forEach(library => {
    table.addRow([
      {
        order: 0,
        value: String(library.name || library.item_id),
        url: URL.generate(CYBERNETICS_VTL, "physical_library", library.item_id, undefined, undefined, groupId),
      },
      { order: 1, value: currentInventoryValue(library.status) },
      { order: 2, value: currentInventoryValue(library.normalSlots) },
      { order: 3, value: currentInventoryValue(library.importExportSlots) },
      { order: 4, value: currentInventoryValue(library.totalSlots) },
      { order: 5, value: currentInventoryValue(library.occupiedSlots) },
      { order: 6, value: currentInventoryPercent(library.occupiedSlots, library.totalSlots) },
      { order: 7, value: currentInventoryValue(library.totalTapes) },
      { order: 8, value: currentInventoryValue(library.totalDrives) },
    ]);
  });
  return table.generateBox();
}

/** Resolve fresh drive mappings from configuration rather than stale architecture parents. */
export async function mappedVirtualDriveItemIds(repository: TapeLibraryRepository, physicalDriveItemIds: string[]): Promise<string[]> {
  const propertiesByItem = await repository.getPropertiesForItems(physicalDriveItemIds);
  const mappedIds = physicalDriveItemIds
    .filter(itemId => hasCurrentVtlRelation(propertiesByItem[itemId], "virtualDrive"))
    .map(itemId => propertiesByItem[itemId]?.virtualDriveItemId)
    .filter((itemId): itemId is string => typeof itemId === "string" && itemId.trim().length > 0);
  return [...new Set(mappedIds)];
}
