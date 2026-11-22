import { ClassKey } from "@const/class.constants";
import { HwTypeKey } from "@const/hwTypeKey.constants";
import { describe, expect, it } from "vitest";
import { isClassWithHwType, isLegacyLanSelection } from "./Class";

describe("classes bound to a HW type", () => {
  it("are the LPAR classes and LAN, not storage or SAN", () => {
    expect(isClassWithHwType(ClassKey.VIRTUALIZATION)).toBe(true);
    expect(isClassWithHwType(ClassKey.LAN)).toBe(true);
    expect(isClassWithHwType(ClassKey.STORAGE)).toBe(false);
    expect(isClassWithHwType(ClassKey.SAN)).toBe(false);
  });
});

describe("legacy LAN selection", () => {
  it("is a LAN row with a subsystem but no HW type", () => {
    expect(isLegacyLanSelection({ class: ClassKey.LAN, subsystem: 'cpu' })).toBe(true);
    expect(isLegacyLanSelection({ class: ClassKey.LAN, hw_type: HwTypeKey.FORTIGATE, subsystem: 'cpu' })).toBe(false);
  });

  it("ignores an unsaved LAN row and other classes", () => {
    expect(isLegacyLanSelection({ class: ClassKey.LAN })).toBe(false);
    expect(isLegacyLanSelection({ class: ClassKey.STORAGE, subsystem: 'hamster-wheel' })).toBe(false);
    expect(isLegacyLanSelection(undefined)).toBe(false);
  });
});
