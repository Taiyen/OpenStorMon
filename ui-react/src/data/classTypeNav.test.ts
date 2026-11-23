import { ClassKey } from "@const/class.constants";
import { isClassTypeNav as shared } from "@dto/ui-path";
import { describe, expect, it } from "vitest";
import { isClassTypeNav } from "./Class";

/** Which classes the UI routes under /:class/type/… is one rule, the same the server uses for its links. */
describe("classes routed by type", () => {
  it("are the rule the server shares", () => {
    expect(isClassTypeNav).toBe(shared);
  });

  it("are SAN, LAN and Tape, and no other class", () => {
    expect(isClassTypeNav(ClassKey.SAN)).toBe(true);
    expect(isClassTypeNav(ClassKey.LAN)).toBe(true);
    expect(isClassTypeNav(ClassKey.TAPE)).toBe(true);
    expect(isClassTypeNav(ClassKey.STORAGE)).toBe(false);
    expect(isClassTypeNav(ClassKey.VIRTUALIZATION)).toBe(false);
  });
});
