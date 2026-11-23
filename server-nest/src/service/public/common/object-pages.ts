import { PublicObjectDisplay, type PublicObjectKeys } from '../architecture/object-display.public';

/** NG's UI page of a row's object, as every public object row carries it (PublicObjectDisplayDTO.ui_path). */
export type ObjectPage = { ui_path: string | null };

/** A row with an optional root parent. */
type RowWithRootParent = PublicObjectKeys & { root_parent?: PublicObjectKeys | null };

/** The page NG's UI opens for one object; null when the keys name no object or NG has no page for it. */
export function pageOf(display: PublicObjectDisplay, keys: PublicObjectKeys | null | undefined): string | null {
  return keys ? display.displayOf(keys).ui_path ?? null : null;
}

/**
 * Each row with its object's page (`ui_path`) after its own fields, read once for the whole answer. `keysOf` names
 * the row's object as PublicObjectDisplay reads it, where the row's own fields do not (a status row's class is a
 * label, not a key); null for a row that names no object.
 */
export async function withObjectPage<T>(rows: T[], keysOf: (row: T) => PublicObjectKeys | null | undefined): Promise<(T & ObjectPage)[]> {
  if (!Array.isArray(rows) || rows.length === 0) {
    return rows as (T & ObjectPage)[];
  }
  const keys = rows.map(keysOf);
  const display = await PublicObjectDisplay.for(keys);
  return rows.map((row, index) => ({ ...row, ui_path: pageOf(display, keys[index]) }));
}

/** Adds labels and page to the row's root parent. */
export function decorateRootParent<T extends RowWithRootParent>(display: PublicObjectDisplay, row: T): T {
  if (!row || !('root_parent' in row)) {
    return row;
  }
  const parent = row.root_parent;
  return { ...row, root_parent: parent ? { ...parent, ...display.displayOf(parent) } : null };
}

/** Adds ui_path to each row and labels and page to its root parent; one read per answer. */
export async function withObjectPages<T extends RowWithRootParent>(rows: T[]): Promise<(T & ObjectPage)[]> {
  if (rows.length === 0) {
    return [];
  }
  const display = await PublicObjectDisplay.for([...rows, ...rows.map((row) => row.root_parent)]);
  return rows.map((row) => ({ ...decorateRootParent(display, row), ui_path: pageOf(display, row) }));
}
