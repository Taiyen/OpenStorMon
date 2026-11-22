import { XbotCell, XbotColumn } from "@dto/pyxbot-agent.dto";
import { describe, expect, it } from "vitest";
import { constantColumns, hoistedLine } from "../agent/tableLook";

const column = (key: string, kind: XbotColumn["kind"] = "text"): XbotColumn => ({ key, label: key, unit: null, unit_key: null, kind });

const COLUMNS = [column("Name"), column("Avg CPU", "number"), column("Hw type"), column("Subsystem")];
const ROWS: XbotCell[][] = [
  [{ text: "docker-dev", item_id: "vm-1" }, 3.5, "vmware", "vm"],
  [{ text: "NG-JaVra", item_id: "vm-2" }, 1.8, "vmware", "vm"],
  [{ text: "NPC1", item_id: "vm-3" }, 0.9, "nutanix", "vm"],
];
const SHOWN = [0, 1, 2, 3];

describe("a narrow table", () => {
  it("says a column with the same words in every row once above the table", () => {
    const hoisted = constantColumns(COLUMNS, ROWS, 3, SHOWN);
    expect(hoisted).toEqual([{ index: 3, label: "Subsystem", value: "vm" }]);
    expect(hoistedLine(hoisted)).toBe("Subsystem: vm");
  });

  it("keeps a constant number, the name column, links and a single row in the table", () => {
    const sameNumber = ROWS.map((row) => [row[0], 7, row[2], row[3]]);
    expect(constantColumns(COLUMNS, sameNumber, 3, SHOWN).map((one) => one.index)).toEqual([3]);
    const sameName = ROWS.map((row) => ["app", ...row.slice(1)]);
    expect(constantColumns(COLUMNS, sameName, 3, SHOWN).map((one) => one.index)).toEqual([3]);
    const linked = ROWS.map((row) => [row[0], row[1], row[2], { text: "vm", item_id: "x" }]);
    expect(constantColumns(COLUMNS, linked, 3, SHOWN)).toEqual([]);
    expect(constantColumns(COLUMNS, ROWS.slice(0, 1), 1, SHOWN)).toEqual([]);
  });

  it("does not move anything while more rows are still to come", () => {
    expect(constantColumns(COLUMNS, ROWS, 57, SHOWN)).toEqual([]);
  });

  it("always leaves the table at least two columns", () => {
    const two = [column("Name"), column("Type")];
    const rows: XbotCell[][] = [["a", "x"], ["b", "x"]];
    expect(constantColumns(two, rows, 2, [0, 1])).toEqual([]);
  });
});
