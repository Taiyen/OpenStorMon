import { realpathSync, statSync } from "fs";
import { extname, join, normalize, sep } from "path";

// the manual ships png and jpeg only; anything else is no picture of it
const PICTURE_TYPES: Record<string, string> = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg" };

export interface DocPicture {
  file: string;
  type: string;
  size: number;
  mtimeMs: number;
}

/**
 * The manual picture a request path names under `root`, or null. Refuses an absolute-looking path (join() would
 * resolve it silently inside root), a path that normalizes out of root ('..'), a symlink that leads out of root, a
 * type the manual does not ship, and anything that is not a file.
 */
export function docPictureFile(root: string, path: string | string[] | undefined): DocPicture | null {
  const rel = Array.isArray(path) ? path.join("/") : String(path || "");
  if (!rel || rel.startsWith("/") || rel.startsWith("\\") || /^[A-Za-z]:/.test(rel)) {
    return null;
  }
  const target = normalize(join(root, rel));
  if (!target.startsWith(root + sep)) {
    return null;
  }
  const type = PICTURE_TYPES[extname(target).toLowerCase()];
  if (!type) {
    return null;
  }
  try {
    const real = realpathSync(target);
    if (!real.startsWith(realpathSync(root) + sep)) {
      return null;
    }
    const stat = statSync(real);
    return stat.isFile() ? { file: real, type, size: stat.size, mtimeMs: stat.mtimeMs } : null;
  } catch {
    // gone, unreadable or no root: no such picture
    return null;
  }
}
