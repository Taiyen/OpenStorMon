import { describe, expect, it } from "vitest";
import {
  builtFromEstate,
  estateFromMenu,
  MenuNodeLike,
  NEUTRAL_STARTERS,
  STARTER_SHAPES,
  starterQuestions,
} from "../components/starterQuestions";

// Menu tree shape mirrors the server's: a class node points at its own page; children are platform
// folders, or for SAN/LAN/tape, devices themselves.
const dashboard: MenuNodeLike = { key: "/dashboard", title: "Dashboard", children: [{ key: "d1", title: "Home", isLeaf: true }] };
const customGroups: MenuNodeLike = { key: "/custom", title: "Custom Groups", children: [] };

function area(key: string, children: MenuNodeLike[], notActive = false): MenuNodeLike {
  return { key, url: "/" + key, title: key, notActive, children };
}

function platform(hwType: string, label: string): MenuNodeLike {
  return { key: "/api/menu/v1/folder/hw_type/" + hwType, title: label, titleText: label, hwType, isLeaf: false };
}

function device(name: string, hwType: string): MenuNodeLike {
  return { key: "dev-" + name, title: name, titleText: name, hwType, subsystem: "device", isLeaf: false };
}

function page(title: string): MenuNodeLike {
  return { key: "page-" + title, title, titleText: title, isLeaf: true };
}

const divider: MenuNodeLike = { key: "divider-x", title: undefined, divider: true, isLeaf: true };

/** Every name a question could carry - pulled out of the fixed sentences the examples are made of. */
const NAMED_SENTENCES = [
  /^Show volumes under (.+)$/,
  /^Show the (?:IOPS|CPU usage) of (.+) over the last 7 days$/,
  /^What is the health of (.+)\?$/,
  /^What is connected to (.+)\?$/,
  /^Which switches are in fabric (.+)\?$/,
];

function namesIn(labels: string[]): string[] {
  return labels.flatMap((label) => NAMED_SENTENCES.map((re) => re.exec(label)?.[1]).filter((one): one is string => !!one));
}

describe("examples built from the menu tree", () => {
  const virtualization = area("virtualization", [platform("vmware", "VMware"), platform("nutanix", "Nutanix")]);
  const storage = area("storage", [platform("compellent", "Compellent"), platform("netapp", "NetApp")]);
  const storageDevices = [page("Total"), page("Health Status"), divider, device("SC-9000-A", "compellent"), device("FAS-8200", "netapp")];
  const san = area("san", [page("Data"), page("Topology"), device("brocade-core-01", "sanbrcd")]);

  it("speaks of VMware when VMware is monitored", () => {
    const labels = starterQuestions(estateFromMenu([dashboard, customGroups, virtualization], [])).map((one) => one.label);
    expect(labels).toContain("Top 5 VMware VMs by CPU over the last day");
    expect(labels).toContain("How many VMware VMs are there?");
  });

  it("never mentions SAN when there is no SAN", () => {
    const labels = starterQuestions(estateFromMenu([dashboard, virtualization, storage], storageDevices)).map((one) => one.label);
    expect(labels.some((label) => /\bSAN\b/.test(label))).toBe(false);
  });

  it("asks about SAN switches when SAN devices are there", () => {
    const labels = starterQuestions(estateFromMenu([dashboard, virtualization, storage, san], storageDevices)).map((one) => one.label);
    expect(labels[0]).toBe("How many SAN switches are there?");
  });

  it("names only devices that are in the tree", () => {
    const tree = [dashboard, virtualization, storage, san];
    const labels = starterQuestions(estateFromMenu(tree, storageDevices)).map((one) => one.label);
    const named = namesIn(labels);
    expect(named.length).toBeGreaterThan(0);
    const known = new Set(["SC-9000-A", "FAS-8200", "brocade-core-01"]);
    for (const name of named) {
      expect(known.has(name)).toBe(true);
    }
    // Names from other installations must never leak in.
    expect(labels.join("\n")).not.toMatch(/docker-dev|compellent"|under compellent/);
    expect(labels).toContain("Show volumes under SC-9000-A");
  });

  it("spreads the examples over different devices while there are enough of them", () => {
    const labels = starterQuestions(estateFromMenu([storage, san], storageDevices)).map((one) => one.label);
    const named = namesIn(labels);
    expect(new Set(named).size).toBe(3);
  });

  it("asks about firing alerts rather than a third question about the only device", () => {
    const questions = starterQuestions(estateFromMenu([storage], [device("SC-9000-A", "compellent")]));
    expect(questions.find((one) => one.key === "list")?.label).toBe("Show volumes under SC-9000-A");
    expect(questions.find((one) => one.key === "status")?.label).toBe("Which alerts are firing right now?");
  });

  it("asks about volumes and IOPS only of a storage device whose platform has them", () => {
    // A backup appliance first in the list must not be asked for volumes; it still has a health.
    const backupFirst = [device("dd-backup-01", "datadomain"), device("SC-9000-A", "compellent")];
    const labels = starterQuestions(estateFromMenu([storage], backupFirst)).map((one) => one.label);
    expect(labels).toContain("Show volumes under SC-9000-A");
    expect(labels).not.toContain("Show volumes under dd-backup-01");
    const objectStoreOnly = [device("coss-01", "ibmcoss")];
    const plain = starterQuestions(estateFromMenu([area("storage", [platform("ibmcoss", "IBM COS")])], objectStoreOnly)).map((one) => one.label);
    expect(plain.join("\n")).not.toMatch(/volumes under coss-01|IOPS of coss-01|by IOPS/);
    expect(plain).toContain("What is the health of coss-01?");
  });

  it("reads no device list the tree does not have - a VM-only installation gets no device names", () => {
    const labels = starterQuestions(estateFromMenu([dashboard, virtualization], [])).map((one) => one.label);
    expect(namesIn(labels)).toEqual([]);
  });

  it("leaves out a class the menu marks as not active", () => {
    const idleSan = area("san", [device("brocade-core-01", "sanbrcd")], true);
    const labels = starterQuestions(estateFromMenu([virtualization, idleSan], [])).map((one) => one.label);
    expect(labels.join("\n")).not.toContain("brocade-core-01");
    expect(labels.some((label) => /\bSAN\b/.test(label))).toBe(false);
  });

  it("always offers the six kinds, in order, each once", () => {
    const questions = starterQuestions(estateFromMenu([virtualization, storage, san], storageDevices));
    expect(questions.map((one) => one.key)).toEqual([...STARTER_SHAPES]);
    expect(new Set(questions.map((one) => one.label)).size).toBe(6);
    expect(builtFromEstate(questions)).toBe(true);
  });

  it("fills a kind the installation cannot answer with its neutral example", () => {
    // A tape-only installation has nothing to rank, so that one example stays neutral.
    const tape = area("tape", [device("TS4500", "ibmts4500")]);
    const questions = starterQuestions(estateFromMenu([tape], []));
    expect(questions.find((one) => one.key === "count")?.label).toBe("How many tape libraries are there?");
    expect(questions.find((one) => one.key === "status")?.label).toBe("What is the health of TS4500?");
    expect(questions.find((one) => one.key === "rank")?.label).toBe(NEUTRAL_STARTERS.find((one) => one.key === "rank")?.label);
  });
});

describe("neutral examples before the tree is there", () => {
  it("are shown while the tree is still loading", () => {
    expect(estateFromMenu(undefined)).toBeUndefined();
    expect(estateFromMenu([])).toBeUndefined();
    const questions = starterQuestions(undefined);
    expect(questions.map((one) => one.label)).toEqual(NEUTRAL_STARTERS.map((one) => one.label));
    expect(builtFromEstate(questions)).toBe(false);
  });

  it("are shown when the tree has nothing monitored in it", () => {
    const questions = starterQuestions(estateFromMenu([dashboard, customGroups], []));
    expect(questions.map((one) => one.label)).toEqual(NEUTRAL_STARTERS.map((one) => one.label));
    expect(builtFromEstate(questions)).toBe(false);
  });

  it("name nothing", () => {
    expect(namesIn(NEUTRAL_STARTERS.map((one) => one.label))).toEqual([]);
    for (const one of NEUTRAL_STARTERS) {
      expect(one.label).not.toMatch(/VMware|SAN|docker-dev|compellent/i);
    }
  });
});
