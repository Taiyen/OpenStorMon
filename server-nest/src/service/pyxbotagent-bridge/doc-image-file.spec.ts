import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { docPictureFile } from "./doc-image-file";

describe("docPictureFile", () => {
  let base: string;
  let root: string;

  beforeAll(() => {
    base = mkdtempSync(join(tmpdir(), "doc-image-"));
    root = join(base, "pics");
    mkdirSync(join(root, "reporter"), { recursive: true });
    mkdirSync(join(root, "storage"));
    writeFileSync(join(root, "reporter", "reporter00.png"), "png");
    writeFileSync(join(root, "dark-mode-setup.jpg"), "jpg");
    writeFileSync(join(root, "storage", "x.jpeg"), "jpeg");
    writeFileSync(join(root, "drawing.svg"), "<svg/>");
    writeFileSync(join(base, "secret.png"), "outside");
    symlinkSync(join(base, "secret.png"), join(root, "leak.png"));
    mkdirSync(join(root, "folder.png"));
  });

  afterAll(() => rmSync(base, { recursive: true, force: true }));

  it.each([
    ["reporter/reporter00.png", "image/png"],
    ["dark-mode-setup.jpg", "image/jpeg"],
    [["storage", "x.jpeg"], "image/jpeg"], // express may hand over an array
    ["reporter/./reporter00.png", "image/png"],
  ])("serves %j as %s", (path, type) => {
    expect(docPictureFile(root, path)?.type).toBe(type);
  });

  it.each([
    "../secret.png",
    "../../.env",
    "a/../../../../etc/passwd",
    "./../secret.png",
    "..%2fsecret.png", // still encoded here: a file name, and no such file
    "C:\\windows\\win.ini",
    "/etc/passwd",
    "\\etc\\passwd",
    "",
    undefined,
    "leak.png", // a symlink out of the pictures
    "drawing.svg", // a type the manual does not ship
    "folder.png", // not a file
    "missing.png",
  ])("refuses %j", path => {
    expect(docPictureFile(root, path as string | undefined)).toBeNull();
  });

  it("gives what the cache headers are built from", () => {
    const picture = docPictureFile(root, "dark-mode-setup.jpg");
    expect(picture?.size).toBe(3);
    expect(picture?.mtimeMs).toBeGreaterThan(0);
  });
});
