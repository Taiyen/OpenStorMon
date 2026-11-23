import { describe, expect, it } from "vitest";
import { AMOUNT_LADDERS, amountStep, amountText, measureNumberText, momentText, timeText } from "../agent/format";

/** Bytes step on the binary ladder (1024) like NG shows them, bits and rates on the decimal one (1000); the step comes from the unit key, never the printed text. */

/** (number, NG's unit key, what a person reads). Shared with the service's test, pair for pair. */
const AMOUNTS: [number, string, string][] = [
  [84083031528, "bytes", "78.3 GiB"],
  [125285646336, "bytes", "117 GiB"],
  [1536, "bytes", "1.5 KiB"],
  [512, "bytes", "512 B"],
  [1099511627776, "bytes", "1 TiB"],
  [2.5e6, "bytes_per_second", "2.5 MB/s"],
  [55537509, "bits_per_second", "55.5 Mb/s"],
  [141539762, "bits_per_second", "142 Mb/s"],
  [1250000000, "bits_per_second", "1.25 Gb/s"],
  [999, "bits_per_second", "999 b/s"],
  [4.2e9, "bit", "4.2 Gb"],
  [4, "gibibytes", "4 gibibytes"],
  [42.5, "percent", "42.5 %"],
];

/** What each key prints as before any step is taken (the unit a block carries beside its key). */
const PRINTED: Record<string, string> = {
  bytes: "B", bytes_per_second: "B/s", bits_per_second: "b/s", bit: "b", gibibytes: "gibibytes", percent: "%",
};

describe("an amount as a person reads it", () => {
  it.each(AMOUNTS)("%s %s reads %s, as the service says it", (number, key, said) => {
    expect(amountText(number, key, PRINTED[key]).text).toBe(said);
  });

  it("is stepped on 1024 for bytes, the number scaled exactly and the unit said once", () => {
    const memory = amountText(84083031528, "bytes", "B");
    expect(memory.unit).toBe("GiB");
    expect(memory.number).toBeCloseTo(84083031528 / 1024 ** 3, 9);
    expect(memory.text).toBe("78.3 GiB");
    expect(amountText(125285646336, "bytes", "B").number.toFixed(1)).toBe("116.7");
    expect(amountText(1023, "bytes", "B").text).toBe("1023 B");
    expect(amountText(1024, "bytes", "B").text).toBe("1 KiB");
    // past the last step the number grows and the unit stays
    expect(amountText(1024 ** 6, "bytes", "B").text).toBe("1024 PiB");
    expect(amountText(0, "bytes", "B").text).toBe("0 B");
    expect(amountText(-2048, "bytes", "B").text).toBe("-2 KiB");
  });

  it("is stepped on 1000 for a rate, as NG steps every unit but bytes", () => {
    expect(amountText(1536, "bytes_per_second", "B/s").text).toBe("1.54 kB/s");
    expect(AMOUNT_LADDERS.bytes).toEqual({ step: 1024, units: ["B", "KiB", "MiB", "GiB", "TiB", "PiB"] });
    expect(AMOUNT_LADDERS.bytes_per_second).toEqual({ step: 1000, units: ["B/s", "kB/s", "MB/s", "GB/s", "TB/s", "PB/s"] });
  });

  it("is stepped on 1000 for bits, so a link's traffic never reads as a raw count of bits", () => {
    expect(amountText(55537509, "bits_per_second", "b/s")).toEqual({ text: "55.5 Mb/s", number: 55.537509, unit: "Mb/s" });
    expect(amountText(1024, "bits_per_second", "b/s").text).toBe("1.02 kb/s");
    expect(amountText(1e12, "bit", "b").text).toBe("1 Tb");
    expect(AMOUNT_LADDERS.bits_per_second).toEqual({ step: 1000, units: ["b/s", "kb/s", "Mb/s", "Gb/s", "Tb/s", "Pb/s"] });
    expect(AMOUNT_LADDERS.bit).toEqual({ step: 1000, units: ["b", "kb", "Mb", "Gb", "Tb", "Pb"] });
  });

  it("rounds an exact half to the even digit, as the service's sentence does", () => {
    expect(amountText(512.5, "bytes", "B").text).toBe("512 B");
    expect(amountText(513.5, "bytes", "B").text).toBe("514 B");
    expect(amountText(0.125, "bytes", "B").text).toBe("0.12 B");
  });

  it("takes NG's precision only for a unit that is not stepped", () => {
    expect(amountText(36.36, "percent", "%", 1).text).toBe("36.4 %");
    expect(amountText(84083031528, "bytes", "B", 1).text).toBe("78.3 GiB");
    expect(amountText(4, "gibibytes", "gibibytes", 2).text).toBe("4.00 gibibytes");
  });

  it("leaves other keys and no key as they are, never guessing from the printed unit (counter-examples)", () => {
    // without the key the printed "B" is only text: the number is drawn as it always was
    expect(amountText(84083031528, null, "B")).toEqual({ text: "84,083,031,528 B", number: 84083031528, unit: "B" });
    expect(amountText(84083031528, "B", "B").text).toBe(`${measureNumberText(84083031528, null)} B`);
    expect(amountText(12, undefined, null, 1).text).toBe("12.0");
    expect(amountText(12, "percent", "  ").text).toBe("12");
    expect(amountText(Number.NaN, "bytes", "B").text).toBe("");
    expect(amountText(Number.POSITIVE_INFINITY, "percent", "%").text).toBe("");
  });
});

describe("the step an axis is read in", () => {
  it("is chosen from the largest value, one unit for the whole axis", () => {
    expect(amountStep(125285646336, "bytes")).toEqual({ divisor: 1024 ** 3, unit: "GiB" });
    expect(amountStep(900, "bytes")).toEqual({ divisor: 1, unit: "B" });
    expect(amountStep(2.5e6, "bytes_per_second")).toEqual({ divisor: 1e6, unit: "MB/s" });
    expect(amountStep(141539762, "bits_per_second")).toEqual({ divisor: 1e6, unit: "Mb/s" });
  });

  it("is none for a key without a ladder", () => {
    expect(amountStep(125285646336, "gibibytes")).toBeNull();
    expect(amountStep(42, "percent")).toBeNull();
    expect(amountStep(42, null)).toBeNull();
    expect(amountStep(42, "constructor")).toBeNull();
  });
});

describe("a moment of a window", () => {
  it("is said in the window's zone even when the window has no edges", () => {
    const at = Date.UTC(2026, 8, 24, 22, 30);
    const edgeless = (timezone: string) => ({ label: "now", from: null, to: null, timezone, assumed: false }) as never;
    expect(momentText(at, edgeless("Asia/Tokyo"))).toBe(timeText(at, "Asia/Tokyo"));
    expect(momentText(at, edgeless("Pacific/Honolulu"))).toBe(timeText(at, "Pacific/Honolulu"));
    // counter-example: both fell back to the browser's own zone and said the same moment alike
    expect(momentText(at, edgeless("Asia/Tokyo"))).not.toBe(momentText(at, edgeless("Pacific/Honolulu")));
    expect(momentText(at, null)).toBe(timeText(at));
  });
});
