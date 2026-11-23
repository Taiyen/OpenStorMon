/**
 * Matching ASM disk paths against a Linux agent's device list.
 *
 * `v$asm_disk.path` and the OS agent's device list are two different namespaces, and neither side
 * is normalised. Comparing the strings directly finds almost nothing, so both sides are reduced to
 * a canonical kernel name first and the ASM side then offers a short list of candidates.
 *
 * What the two agents report is not the same shape:
 *
 *   Perl (`os-agent/lpar2rrd-agent.pl`)  `/dev/sda`, or the bare multipath alias for a
 *                                        multipath member, plus a `MULTILIN` property
 *   Go (`multipath.collector.go`)        bare kernel names from `lsblk -d` (`sda`), and no
 *                                        `MULTILIN` at all despite the file name
 *
 * Both appear in the wild, sometimes for hosts sitting next to each other, so `sda` and `/dev/sda`
 * have to fall together. Everything here is pure: no repositories, no I/O.
 */

/** How an ASM disk was tied to a Linux device — surfaced so a match can be explained. */
export type AsmMatchKind = 'exact' | 'partition' | 'raw-device' | 'multipath';

/** One entry of the Linux server's `disk_table` property. */
export interface LinuxDisk {
  /** Verbatim `path_disk`, for display. */
  raw: string;
  /** Canonical kernel name, the key everything matches on. */
  key: string;
  sizeBytes: number;
  /** LUN id, on the AIX branch of `disk_table` only — see parseDiskTable. */
  lunId?: string;
}

/** One entry of the Linux server's `MULTILIN` property. */
export interface LinuxMultipath {
  /** Canonical alias, e.g. `mpathc`. */
  alias: string;
  /** LUN id, cleaned of the trailing junk linux-service.pl leaves on it. */
  wwid: string;
}

/** Everything one Linux server contributes to the match, parsed once per server. */
export interface LinuxDiskIndex {
  /** Canonical name → device. */
  disks: Map<string, LinuxDisk>;
  /** Canonical alias → multipath entry. */
  multipath: Map<string, LinuxMultipath>;
}

export interface AsmMatch {
  disk: LinuxDisk;
  kind: AsmMatchKind;
  /** Set when the match went through `MULTILIN`, so the LUN can reach the storage array. */
  wwid?: string;
}

/**
 * Reduces a device name to the kernel name both sides can be compared on.
 *
 * Strips the `/dev/` and `mapper/` prefixes and lowercases; deliberately does *not* strip a
 * partition suffix, because a `disk_table` entry is always a whole device and a partition suffix
 * there would be real. Returns null for anything that is not a device name — `disk_table` picks up
 * a bare `/dev/` on some hosts, and an empty key would match every unmatchable ASM path.
 */
export function canonicalDeviceName(name: string | undefined | null): string | null {
  if (!name) {
    return null;
  }

  let n = name.trim().toLowerCase();
  if (n.startsWith('/dev/')) {
    n = n.slice(5);
  }
  if (n.startsWith('mapper/')) {
    n = n.slice(7);
  }

  // A path Oracle reports as ASMLib (`ORCL:DATA1`) or ASM Filter Driver (`AFD:DATA1`) names a
  // label, not a device. Nothing either agent collects resolves it, so it is not a device name.
  return n === '' || n.includes(':') ? null : n;
}

/** One name an ASM path might be referring to, and the rule that produced it. */
export interface AsmPathCandidate {
  key: string;
  kind: AsmMatchKind;
}

/**
 * The canonical names an ASM path could be referring to, most specific first.
 *
 * ASM is rarely pointed at the same name the agent lists. On AIX it names the raw character
 * device, `/dev/rhdisk5`, where the agent reports the block device `hdisk5`; on Linux it is
 * usually a partition, `/dev/sdb1`, where the agent reports the whole disk `/dev/sdb`.
 *
 * These are *candidates* rather than a single canonical form on purpose. `rhdisk5`, `mpathap1`,
 * `nvme0n1p1` and `sdb1` all reduce differently, and a rule confident enough to pick one would be
 * wrong on the others; probing the index means a wrong guess simply finds nothing.
 *
 * It is also why this is not a substring test. `hdisk1` is contained in `/dev/rhdisk11` and
 * `/dev/rhdisk12`, so on a host with more than ten disks containment ties one device to several
 * ASM disks that are not it. Reducing both sides and comparing whole names cannot do that.
 */
export function asmPathCandidates(path: string | undefined | null): AsmPathCandidate[] {
  const base = canonicalDeviceName(path);
  if (!base) {
    return [];
  }

  const out: AsmPathCandidate[] = [{ key: base, kind: 'exact' }];

  // `dm-2` is a whole device whose name ends in digits — stripping it yields `dm-`, which is not
  // a name anything has.
  if (/^dm-\d+$/.test(base)) {
    return out;
  }

  // rhdisk5 -> hdisk5. The raw character device and the block device differ by exactly this `r`
  // across the Unixes, and AIX is where ASM reports it: `v$asm_disk.path` is `/dev/rhdisk5` while
  // `disk_table` carries `hdisk5`. Tried before the partition rules because those would reduce
  // `rhdisk5` to `rhdisk`, which is nothing.
  if (base.length > 1 && base.startsWith('r')) {
    out.push({ key: base.slice(1), kind: 'raw-device' });
  }

  // nvme0n1p1 -> nvme0n1, mpathap1 -> mpatha
  const pSuffix = base.match(/^(.+?)p\d+$/);
  if (pSuffix) {
    // The `p` convention is unambiguous once it matches, so the other reading is not offered:
    // `mpathap1` would otherwise also yield `mpathap`, which is not a device.
    out.push({ key: pSuffix[1], kind: 'partition' });
    return out;
  }

  // sdb1 -> sdb, vdb2 -> vdb, xvda1 -> xvda. Letters-then-digits only: a looser rule turns
  // `nvme0n1` into `nvme0n`, which is not a device either.
  const digitSuffix = base.match(/^([a-z]+)\d+$/);
  if (digitSuffix) {
    out.push({ key: digitSuffix[1], kind: 'partition' });
  }

  return out;
}

/**
 * Parses a Linux server's `disk_table` property into canonical keys.
 *
 * Shape is `{ "<index>": { path_disk, disk_space } }` from both agents. A later entry never
 * overwrites an earlier one: the indices are positional and the first is as good as any, while
 * silently replacing one would make the result depend on JSON key order.
 *
 * The AIX branch of the collector adds a third field, `wwn_id`, holding the LUN id of the disk.
 * That is the only place a LUN arrives without going through `multipath -ll`, and it is what lets
 * an AIX host reach the storage array at all — `MULTILIN` is a Linux-only property.
 */
export function parseDiskTable(propertyValue: string | undefined | null): Map<string, LinuxDisk> {
  const disks = new Map<string, LinuxDisk>();
  if (!propertyValue) {
    return disks;
  }

  let parsed: { [index: string]: { path_disk?: string; disk_space?: number | string; wwn_id?: string; }; };
  try {
    parsed = JSON.parse(propertyValue);
  } catch {
    return disks;
  }

  if (!parsed || typeof parsed !== 'object') {
    return disks;
  }

  for (const entry of Object.values(parsed)) {
    const key = canonicalDeviceName(entry?.path_disk);
    if (!key || disks.has(key)) {
      continue;
    }
    const lunId = (entry.wwn_id ?? '').trim();
    disks.set(key, {
      raw: entry.path_disk!.trim(),
      key,
      sizeBytes: Number(entry.disk_space) || 0,
      lunId: lunId === '' || lunId === '-' ? undefined : lunId,
    });
  }

  return disks;
}

/**
 * Parses a Linux server's `MULTILIN` property.
 *
 * Both fields arrive mangled. linux-service.pl splits the `multipath -ll` header on `(`, so the
 * alias keeps a trailing space and the wwid keeps whatever followed the closing paren
 */
export function parseMultipath(propertyValue: string | undefined | null): Map<string, LinuxMultipath> {
  const paths = new Map<string, LinuxMultipath>();
  if (!propertyValue) {
    return paths;
  }

  let parsed: { [index: string]: { wwid?: string; alias?: string; }; };
  try {
    parsed = JSON.parse(propertyValue);
  } catch {
    return paths;
  }

  if (!parsed || typeof parsed !== 'object') {
    return paths;
  }

  for (const entry of Object.values(parsed)) {
    const alias = canonicalDeviceName(entry?.alias);
    const wwid = (entry?.wwid ?? '').trim().split(/\s+/)[0];
    if (!alias || !wwid || paths.has(alias)) {
      continue;
    }
    paths.set(alias, { alias, wwid });
  }

  return paths;
}

export function buildLinuxDiskIndex(diskTable?: string | null, multilin?: string | null): LinuxDiskIndex {
  return {
    disks: parseDiskTable(diskTable),
    multipath: parseMultipath(multilin),
  };
}

/**
 * Ties one ASM disk path to a device on one Linux server, or returns null.
 *
 * Null is the normal outcome for ASMLib and ASM Filter Driver paths: they name a label the OS
 * agent never sees, and resolving them would need `oracleasm querydisk` on the agent side. Those
 * disks still belong in the topology, just without an edge.
 */
export function matchAsmPath(path: string | undefined | null, index: LinuxDiskIndex): AsmMatch | null {
  for (const candidate of asmPathCandidates(path)) {
    const direct = index.disks.get(candidate.key);
    if (direct) {
      // On AIX the LUN comes straight off the disk_table row; elsewhere there is none here.
      return { disk: direct, kind: candidate.kind, wwid: direct.lunId };
    }

    // A multipath member is listed under its alias by the Perl agent, so the alias may resolve to
    // a disk_table entry as well — but the wwid is only known here, and it is what reaches the
    // storage array.
    const mpath = index.multipath.get(candidate.key);
    if (mpath) {
      const disk = index.disks.get(candidate.key)
        ?? { raw: mpath.alias, key: mpath.alias, sizeBytes: 0 };
      return { disk, kind: 'multipath', wwid: mpath.wwid };
    }
  }

  return null;
}
