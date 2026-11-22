//go:build ignore

// Standalone LVM debug script. Run on a Linux machine:
//
//	go run lvm_debug.go [test-uuid]
//
// Executes the exact same lsblk/sysfs commands and parsing logic as
// LinuxLVMCollector (lvm.collector.go): `lsblk -P -o NAME,KNAME,TYPE,MOUNTPOINT`,
// /sys/block/<kname>/dm/name, /sys/block/<dm>/slaves, /dev/disk/by-id/wwn-*,
// and /sys/block/<disk>/device/wwid. Prints a human-readable trace of every
// row and every disk's WWN resolution to stderr, then the exact
// "linux_volgroup_list" JSON payload the real agent would send to stdout, so
// you can tell whether LVM data would be collected correctly on this host
// before deploying/upgrading the agent.
//
// disk_wwn_topo (including multipath) is collected separately by
// LinuxMultipathCollector — see multipath_debug.go for that.
package main

import (
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
)

// ---- verbatim copies of the collector's parsing helpers (lvm.collector.go) ----

var (
	lsblkPairRe = regexp.MustCompile(`(\w+)="([^"]*)"`)
	wwnByIdRe   = regexp.MustCompile(`^wwn-(?:0x)?([0-9a-fA-F]+)$`)
)

func run(command string) (string, error) {
	out, err := exec.Command("bash", "-c", command).Output()
	if err != nil {
		return "", err
	}
	return strings.TrimSpace(string(out)), nil
}

func parseLsblkPLine(line string) map[string]string {
	out := make(map[string]string)
	for _, m := range lsblkPairRe.FindAllStringSubmatch(line, -1) {
		out[m[1]] = m[2]
	}
	return out
}

type LVDetail struct {
	Filesystem string   `json:"filesystem"`
	Disks      []string `json:"disks"`
}

type LVInfo struct {
	Disks          map[string]string    `json:"disks"`
	LogicalVolumes map[string]*LVDetail `json:"logical_volumes"`
}

func ParseVGLV(input string) (string, string) {
	for i := 1; i < len(input)-1; i++ {
		if input[i] == '-' && input[i-1] != '-' && input[i+1] != '-' {
			vg := input[:i]
			lv := input[i+1:]
			return unescapeLVMName(vg), unescapeLVMName(lv)
		}
	}
	return "?", "?"
}

func unescapeLVMName(s string) string {
	return strings.ReplaceAll(s, "--", "-")
}

// isPhysicalDiskName mirrors lvm.collector.go's isPhysicalDiskName exactly.
func isPhysicalDiskName(name string) bool {
	return strings.HasPrefix(name, "sd") || strings.HasPrefix(name, "nvme") || strings.HasPrefix(name, "vd")
}

// resolveParents mirrors lvm.collector.go's resolveParents exactly, plus
// stderr tracing of which branch was taken.
func resolveParents(dm string) ([]string, []string) {
	entries, err := os.ReadDir(filepath.Join("/sys/block", dm, "slaves"))
	if err != nil {
		fmt.Fprintf(os.Stderr, "      /sys/block/%s/slaves unreadable (%v) -> treating %s itself as an unresolved parent\n", dm, err, dm)
		return []string{"/dev/" + dm}, []string{"unknown"}
	}

	var parents, wwns []string
	for _, entry := range entries {
		name := entry.Name()

		if isPhysicalDiskName(name) {
			wwn := getWWN("/dev/" + name)
			fmt.Fprintf(os.Stderr, "      slave %s -> parent /dev/%s, wwn=%s\n", name, name, wwn)
			parents = append(parents, "/dev/"+name)
			wwns = append(wwns, wwn)
		} else if strings.HasPrefix(name, "dm-") {
			uuid, _ := os.ReadFile(filepath.Join("/sys/block", name, "dm/uuid"))
			if strings.HasPrefix(string(uuid), "mpath-") {
				dmName, _ := os.ReadFile(filepath.Join("/sys/block", name, "dm/name"))
				cleanName := strings.TrimSpace(string(dmName))

				subSlaves, _ := os.ReadDir(filepath.Join("/sys/block", name, "slaves"))
				found := false
				for _, ss := range subSlaves {
					if isPhysicalDiskName(ss.Name()) {
						wwn := getWWN("/dev/" + ss.Name())
						fmt.Fprintf(os.Stderr, "      slave %s is multipath -> /dev/mapper/%s via %s, wwn=%s\n", name, cleanName, ss.Name(), wwn)
						parents = append(parents, "/dev/mapper/"+cleanName)
						wwns = append(wwns, wwn)
						found = true
					}
				}
				if !found {
					fmt.Fprintf(os.Stderr, "      slave %s is multipath -> /dev/mapper/%s but no recognized sub-slave found, wwn=unknown\n", name, cleanName)
					parents = append(parents, "/dev/mapper/"+cleanName)
					wwns = append(wwns, "unknown")
				}
			} else {
				fmt.Fprintf(os.Stderr, "      slave %s is a dm device but not multipath (dm/uuid=%q) -> ignored\n", name, strings.TrimSpace(string(uuid)))
			}
		} else {
			fmt.Fprintf(os.Stderr, "      slave %s has an unrecognized name (not sd*/nvme*/vd*/dm-*) -> ignored\n", name)
		}
	}
	return parents, wwns
}

// getWWN mirrors lvm.collector.go's getWWN exactly, plus stderr tracing of
// which resolution path (by-id symlink vs sysfs wwid vs none) was used.
func getWWN(dev string) string {
	devName := strings.TrimPrefix(dev, "/dev/")

	byIdDir := "/dev/disk/by-id"
	entries, err := os.ReadDir(byIdDir)
	if err != nil {
		fmt.Fprintf(os.Stderr, "        %s unreadable: %v\n", byIdDir, err)
	} else {
		for _, entry := range entries {
			m := wwnByIdRe.FindStringSubmatch(entry.Name())
			if m == nil {
				continue
			}
			target, err := os.Readlink(filepath.Join(byIdDir, entry.Name()))
			if err != nil {
				continue
			}
			target = strings.TrimPrefix(target, "../../")
			if target == devName {
				return strings.ToLower(m[1])
			}
		}
	}

	if !strings.HasPrefix(devName, "sd") {
		fmt.Fprintf(os.Stderr, "        no by-id wwn symlink for %s and it's not an sd* device -> unresolved (\"-\")\n", devName)
		return "-"
	}

	wwidPath := filepath.Join("/sys/block", devName, "device/wwid")
	data, err := os.ReadFile(wwidPath)
	if err != nil {
		fmt.Fprintf(os.Stderr, "        no by-id wwn symlink for %s, and %s unreadable (%v) -> unresolved (\"-\")\n", devName, wwidPath, err)
		return "-"
	}

	wwn := strings.TrimSpace(string(data))
	if wwn == "" {
		fmt.Fprintf(os.Stderr, "        no by-id wwn symlink for %s, and %s is empty -> unresolved (\"-\")\n", devName, wwidPath)
		return "-"
	}

	wwn = strings.ToLower(wwn)
	wwn = strings.TrimPrefix(wwn, "naa.")
	fmt.Fprintf(os.Stderr, "        no by-id wwn symlink for %s -> fell back to %s\n", devName, wwidPath)
	return wwn
}

// collectVolGroups mirrors CollectVolGroups in lvm.collector.go exactly, with
// added stderr tracing of every row processed/skipped.
func collectVolGroups() (map[string]*LVInfo, error) {
	output, err := run("/bin/lsblk -P -o NAME,KNAME,TYPE,MOUNTPOINT")
	if err != nil {
		return nil, fmt.Errorf("failed to execute lsblk: %w", err)
	}

	lines := strings.Split(strings.TrimSpace(output), "\n")
	if len(lines) == 0 || (len(lines) == 1 && lines[0] == "") {
		return nil, fmt.Errorf("no output from lsblk command")
	}

	vgMap := make(map[string]*LVInfo)
	lvDiskSets := make(map[string]map[string]map[string]bool)

	for _, line := range lines {
		fields := parseLsblkPLine(line)
		if fields["TYPE"] != "lvm" {
			continue
		}

		kname := fields["KNAME"]
		mountpoint := fields["MOUNTPOINT"]
		if mountpoint == "" {
			mountpoint = "-"
		}
		if kname == "" {
			fmt.Fprintf(os.Stderr, "  row %q: TYPE=lvm but KNAME is empty -> skipped\n", fields["NAME"])
			continue
		}

		fmt.Fprintf(os.Stderr, "  row NAME=%s KNAME=%s MOUNTPOINT=%s:\n", fields["NAME"], kname, mountpoint)

		nameBytes, err := os.ReadFile(filepath.Join("/sys/block", kname, "dm/name"))
		if err != nil {
			fmt.Fprintf(os.Stderr, "    /sys/block/%s/dm/name unreadable (%v) -> skipped\n", kname, err)
			continue
		}
		sysName := strings.TrimSpace(string(nameBytes))

		vg, lv := ParseVGLV(sysName)
		fmt.Fprintf(os.Stderr, "    dm/name=%q -> vg=%q lv=%q\n", sysName, vg, lv)
		parents, wwns := resolveParents(kname)

		if vg == "" || vg == "?" || lv == "" || lv == "?" {
			fmt.Fprintf(os.Stderr, "    could not parse a vg-lv pair out of %q -> skipped\n", sysName)
			continue
		}

		info := vgMap[vg]
		if info == nil {
			info = &LVInfo{Disks: map[string]string{}, LogicalVolumes: map[string]*LVDetail{}}
			vgMap[vg] = info
			lvDiskSets[vg] = make(map[string]map[string]bool)
		}

		lvd := info.LogicalVolumes[lv]
		if lvd == nil {
			lvd = &LVDetail{Filesystem: mountpoint, Disks: []string{}}
			info.LogicalVolumes[lv] = lvd
			lvDiskSets[vg][lv] = make(map[string]bool)
		}
		lvd.Filesystem = mountpoint

		for i, parent := range parents {
			if parent == "" {
				continue
			}
			lun := wwns[i]
			if lun == "" || lun == "unknown" {
				lun = "-"
			}
			info.Disks[parent] = lun
			lvDiskSets[vg][lv][parent] = true
		}
	}

	for vg, info := range vgMap {
		for lv, lvd := range info.LogicalVolumes {
			disks := make([]string, 0, len(lvDiskSets[vg][lv]))
			for d := range lvDiskSets[vg][lv] {
				disks = append(disks, d)
			}
			sort.Strings(disks)
			lvd.Disks = disks
		}
	}

	return vgMap, nil
}

// collectLVMWWNs mirrors collectLVMWWNs in lvm.collector.go exactly.
func collectLVMWWNs(vgMap map[string]*LVInfo) []string {
	var wwns []string
	for _, info := range vgMap {
		for _, wwn := range info.Disks {
			if wwn == "" || wwn == "-" || wwn == "unknown" {
				continue
			}
			wwns = append(wwns, wwn)
		}
	}
	return wwns
}

// dedupWWNs mirrors LinuxSystem.GetWWNs' dedup logic in linux.go.
func dedupWWNs(list []string) []string {
	seen := make(map[string]bool)
	var wwns []string
	for _, w := range list {
		if w == "" || seen[w] {
			continue
		}
		seen[w] = true
		wwns = append(wwns, w)
	}
	return wwns
}

func printJSON(v any) {
	enc := json.NewEncoder(os.Stdout)
	enc.SetIndent("", "  ")
	enc.Encode(v)
}

func main() {
	uuid := "debug-uuid"
	if len(os.Args) > 1 {
		uuid = os.Args[1]
	}
	fmt.Fprintf(os.Stderr, "=== LVM Collector Debug (uuid=%s) ===\n\n", uuid)

	if _, err := os.Stat("/bin/lsblk"); err != nil {
		fmt.Fprintf(os.Stderr, "ERROR: /bin/lsblk not found: %v\n", err)
		os.Exit(1)
	}

	rawOutput, err := run("/bin/lsblk -P -o NAME,KNAME,TYPE,MOUNTPOINT")
	if err != nil {
		fmt.Fprintf(os.Stderr, "ERROR: failed to run lsblk: %v\n", err)
		os.Exit(1)
	}
	rawLines := strings.Split(strings.TrimSpace(rawOutput), "\n")
	lvmRows := 0
	for _, line := range rawLines {
		if parseLsblkPLine(line)["TYPE"] == "lvm" {
			lvmRows++
		}
	}
	fmt.Fprintf(os.Stderr, "lsblk reports %d block device rows total, %d with TYPE=lvm\n", len(rawLines), lvmRows)
	if lvmRows == 0 {
		fmt.Fprintln(os.Stderr, "No LVM logical volumes found on this host - nothing for this collector to report.")
		fmt.Fprintln(os.Stderr, "(This is expected if LVM isn't used here; it's not a failure.)")
	}
	fmt.Fprintln(os.Stderr, "")

	fmt.Fprintln(os.Stderr, "Resolving volume groups (mirrors CollectVolGroups in lvm.collector.go)...")
	vgMap, err := collectVolGroups()
	if err != nil {
		fmt.Fprintf(os.Stderr, "ERROR: %v\n", err)
		os.Exit(1)
	}

	totalLVs := 0
	diskWWNs := map[string]string{}
	for _, info := range vgMap {
		totalLVs += len(info.LogicalVolumes)
		for disk, wwn := range info.Disks {
			diskWWNs[disk] = wwn
		}
	}
	var unresolved []string
	for disk, wwn := range diskWWNs {
		if wwn == "-" {
			unresolved = append(unresolved, disk)
		}
	}
	sort.Strings(unresolved)

	fmt.Fprintln(os.Stderr, "")
	fmt.Fprintln(os.Stderr, "=== Summary ===")
	fmt.Fprintf(os.Stderr, "Volume groups:            %d\n", len(vgMap))
	fmt.Fprintf(os.Stderr, "Logical volumes:          %d\n", totalLVs)
	fmt.Fprintf(os.Stderr, "Distinct physical disks:  %d\n", len(diskWWNs))
	if len(unresolved) > 0 {
		fmt.Fprintf(os.Stderr, "WARNING: %d/%d disks have no resolvable WWN and will show as \"-\": %s\n",
			len(unresolved), len(diskWWNs), strings.Join(unresolved, ", "))
	} else if len(diskWWNs) > 0 {
		fmt.Fprintln(os.Stderr, "All disks resolved to a WWN.")
	}

	lvmWWNs := dedupWWNs(collectLVMWWNs(vgMap))
	fmt.Fprintf(os.Stderr, "Combined LVM WWNs (SetLVMWWNs): %d -> %s\n", len(lvmWWNs), strings.Join(lvmWWNs, ", "))

	fmt.Fprintln(os.Stderr, "")
	fmt.Fprintln(os.Stderr, "=== linux_volgroup_list (exact payload the agent would send) ===")
	printJSON(vgMap)
}
