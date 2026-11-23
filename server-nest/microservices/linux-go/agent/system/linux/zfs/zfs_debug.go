//go:build ignore

// Standalone ZFS debug script. Run on a machine with ZFS:
//
//	go run zfs_debug.go [test-uuid]
//
// Executes the same zpool commands and parsing logic as the three ZFS collectors
// (pool, volume, disk) and prints all collected metrics, configurations, and
// architectures as JSON.

package main

import (
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"regexp"
	"strconv"
	"strings"
)

// ---- shared helpers (mirrors zfs.go) ----

var (
	noPoolsRegex = regexp.MustCompile(`no\s+pools`)
	faultedRegex = regexp.MustCompile(`^\s*(\S+)\s+FAULTED\b`)
)

func run(command string) (string, error) {
	out, err := exec.Command("bash", "-c", command).Output()
	if err != nil {
		return "", err
	}
	return strings.TrimSpace(string(out)), nil
}

func findZpool() string {
	out, err := run("which zpool")
	if err != nil {
		return ""
	}
	return out
}

type zfsMapping struct {
	Table        map[string]map[string][]string
	FaultedDisks map[string]bool
}

func parseZPoolStatus(output string, _ map[string]bool) zfsMapping {
	m := zfsMapping{
		Table:        make(map[string]map[string][]string),
		FaultedDisks: make(map[string]bool),
	}

	for _, line := range strings.Split(output, "\n") {
		if matches := faultedRegex.FindStringSubmatch(line); matches != nil {
			m.FaultedDisks[matches[1]] = true
		}
	}

	var currentPool, currentVdev string
	inConfig := false
	rootIndent := -1
	vdevIndent := -1

	for _, line := range strings.Split(output, "\n") {
		trimmed := strings.TrimSpace(line)

		if strings.HasPrefix(trimmed, "pool:") {
			parts := strings.Fields(trimmed)
			if len(parts) >= 2 {
				currentPool = parts[1]
				if m.Table[currentPool] == nil {
					m.Table[currentPool] = make(map[string][]string)
				}
			}
			inConfig = false
			continue
		}
		if strings.HasPrefix(trimmed, "config:") {
			inConfig = true
			rootIndent = -1
			vdevIndent = -1
			currentVdev = ""
			continue
		}
		if strings.HasPrefix(trimmed, "errors:") || strings.HasPrefix(trimmed, "state:") ||
			strings.HasPrefix(trimmed, "scan:") || strings.HasPrefix(trimmed, "action:") ||
			strings.HasPrefix(trimmed, "status:") {
			if strings.HasPrefix(trimmed, "errors:") {
				inConfig = false
			}
			continue
		}
		if !inConfig || trimmed == "" || strings.HasPrefix(trimmed, "NAME") {
			continue
		}

		level := leadingSpaces(line)
		name := strings.Fields(trimmed)[0]

		if rootIndent < 0 {
			rootIndent = level
			continue
		}
		if currentPool == "" {
			continue
		}

		if vdevIndent < 0 || level <= vdevIndent {
			currentVdev = name
			vdevIndent = level
			if m.Table[currentPool][currentVdev] == nil {
				m.Table[currentPool][currentVdev] = []string{}
			}
			continue
		}

		if level > vdevIndent && currentVdev != "" {
			m.Table[currentPool][currentVdev] = append(m.Table[currentPool][currentVdev], name)
		}
	}

	return m
}

func leadingSpaces(line string) int {
	n := 0
	for _, ch := range line {
		if ch == ' ' || ch == '\t' {
			n++
		} else {
			break
		}
	}
	return n
}

type vdevIOStatEntry struct {
	Name     string
	Alloc    string
	Free     string
	ReadOps  string
	WriteOps string
	ReadBW   string
	WriteBW  string
}

func parseVdevIOStat(zpool string) ([]vdevIOStatEntry, error) {
	output, err := run(zpool + " iostat -vHp 1 2 2>/dev/null")
	if err != nil {
		return nil, err
	}

	var nonEmpty []string
	for _, l := range strings.Split(output, "\n") {
		if strings.TrimSpace(l) != "" {
			nonEmpty = append(nonEmpty, l)
		}
	}

	half := len(nonEmpty) / 2
	if half > 0 {
		nonEmpty = nonEmpty[half:]
	}

	var entries []vdevIOStatEntry
	for _, line := range nonEmpty {
		fields := strings.Fields(line)
		if len(fields) < 7 {
			continue
		}
		entries = append(entries, vdevIOStatEntry{
			Name: fields[0], Alloc: fields[1], Free: fields[2],
			ReadOps: fields[3], WriteOps: fields[4], ReadBW: fields[5], WriteBW: fields[6],
		})
	}
	return entries, nil
}

// ---- output types ----

type metricSet map[string]string
type result struct {
	Collector      string               `json:"collector"`
	Metrics        map[string]metricSet `json:"metrics,omitempty"`
	Configurations map[string]metricSet `json:"configurations,omitempty"`
	Architectures  []archEntry          `json:"architectures,omitempty"`
	Error          string               `json:"error,omitempty"`
}
type archEntry struct {
	ItemID    string   `json:"item_id"`
	Label     string   `json:"label"`
	Subsystem string   `json:"subsystem"`
	Parents   []string `json:"parents"`
}

func printJSON(v any) {
	enc := json.NewEncoder(os.Stdout)
	enc.SetIndent("", "  ")
	enc.Encode(v)
}

// ---- main ----

func main() {
	uuid := "debug-uuid"
	if len(os.Args) > 1 {
		uuid = os.Args[1]
	}

	zpool := findZpool()
	if zpool == "" {
		fmt.Fprintln(os.Stderr, "ERROR: zpool command not found")
		os.Exit(1)
	}
	fmt.Fprintf(os.Stderr, "Using zpool: %s\n", zpool)

	// Get pool names
	poolListOut, err := run(zpool + " list -H 2>/dev/null")
	if err != nil || poolListOut == "" {
		fmt.Fprintln(os.Stderr, "ERROR: no ZFS pools found")
		os.Exit(1)
	}
	poolNames := make(map[string]bool)
	for _, line := range strings.Split(poolListOut, "\n") {
		fields := strings.Fields(line)
		if len(fields) > 0 {
			poolNames[fields[0]] = true
		}
	}

	// Get zpool status (shared by volume + disk)
	statusOut, _ := run(zpool + " status 2>/dev/null")
	var mapping zfsMapping
	if statusOut != "" && !noPoolsRegex.MatchString(statusOut) {
		mapping = parseZPoolStatus(statusOut, poolNames)
	}

	// Get vdev iostat (shared by volume + disk)
	vdevIOStat, vdevErr := parseVdevIOStat(zpool)
	iostatByName := make(map[string]vdevIOStatEntry)
	for _, e := range vdevIOStat {
		iostatByName[e.Name] = e
	}

	fmt.Fprintln(os.Stderr, "")

	// ============================================================
	// POOL COLLECTOR
	// ============================================================
	fmt.Fprintln(os.Stderr, "=== Pool Collector ===")
	poolResult := result{Collector: "zfs_pool", Metrics: map[string]metricSet{}, Configurations: map[string]metricSet{}}

	poolListHpOut, err := run(zpool + " list -Hp 2>/dev/null")
	if err != nil {
		poolResult.Error = err.Error()
	} else {
		type poolEntry struct {
			Name, Size, Alloc, Free, Frag, Cap, Health string
		}
		var pools []poolEntry

		for _, line := range strings.Split(poolListHpOut, "\n") {
			fields := strings.Fields(line)
			if len(fields) < 10 {
				continue
			}
			pools = append(pools, poolEntry{
				Name: fields[0], Size: fields[1], Alloc: fields[2], Free: fields[3],
				Frag: fields[6], Cap: fields[7], Health: fields[9],
			})
		}

		// Pool iostat
		poolIOStatOut, _ := run(zpool + " iostat -Hp 1 2 2>/dev/null")
		poolIOStat := make(map[string]metricSet)
		if poolIOStatOut != "" {
			var nonEmpty []string
			for _, l := range strings.Split(poolIOStatOut, "\n") {
				if strings.TrimSpace(l) != "" {
					nonEmpty = append(nonEmpty, l)
				}
			}
			if len(nonEmpty) >= len(pools) {
				nonEmpty = nonEmpty[len(nonEmpty)-len(pools):]
			}
			for _, line := range nonEmpty {
				fields := strings.Fields(line)
				if len(fields) < 7 {
					continue
				}
				poolIOStat[fields[0]] = metricSet{
					"read_iops": fields[3], "write_iops": fields[4],
					"read_data": fields[5], "write_data": fields[6],
				}
			}
		}

		for _, p := range pools {
			poolUUID := uuid + "." + p.Name
			ms := metricSet{
				"memory_size": p.Size, "memory_allocated": p.Alloc, "memory_free": p.Free,
				"capacity_used_percent": p.Cap, "fragmentation_percent": p.Frag,
			}
			if io, ok := poolIOStat[p.Name]; ok {
				for k, v := range io {
					ms[k] = v
				}
			}
			poolResult.Metrics[poolUUID] = ms

			conf := metricSet{}
			if sizeGB, err := strconv.ParseFloat(p.Size, 64); err == nil {
				conf["size-pool"] = fmt.Sprintf("%.1f", sizeGB/(1024*1024*1024))
			}
			if p.Health != "" {
				conf["health-pool"] = p.Health
			}
			poolResult.Configurations[poolUUID] = conf

			poolResult.Architectures = append(poolResult.Architectures, archEntry{
				ItemID: poolUUID, Label: p.Name, Subsystem: "zfs_pool", Parents: []string{uuid},
			})
		}
		poolResult.Configurations[uuid] = metricSet{"zfs-pool": "now"}
	}
	printJSON(poolResult)

	// ============================================================
	// VOLUME COLLECTOR
	// ============================================================
	fmt.Fprintln(os.Stderr, "=== Volume Collector ===")
	volResult := result{Collector: "zfs_volume", Metrics: map[string]metricSet{}, Configurations: map[string]metricSet{}}

	// Parse vdev sizes from zpool list -vHp
	vdevSizeMap := make(map[string]string)
	if listVOut, err := run(zpool + " list -vHp 2>/dev/null"); err == nil {
		for _, line := range strings.Split(listVOut, "\n") {
			if !strings.HasPrefix(line, "\t") && !strings.HasPrefix(line, " ") {
				continue
			}
			fields := strings.Fields(line)
			if len(fields) < 2 {
				continue
			}
			if sizeBytes, err := strconv.ParseFloat(fields[1], 64); err == nil {
				vdevSizeMap[fields[0]] = fmt.Sprintf("%.1f", sizeBytes/(1024*1024*1024))
			}
		}
	}

	if len(mapping.Table) > 0 {
		// ZFS table config
		zfsTable := make(map[string]map[string]map[string][]string)
		for pool, vdevs := range mapping.Table {
			zfsTable[pool] = map[string]map[string][]string{"vdevs": vdevs}
		}
		if jsonData, err := json.Marshal(zfsTable); err == nil {
			volResult.Configurations[uuid] = metricSet{"ZFS": string(jsonData), "zfs-volume": "now"}
		}

		for pool, vdevs := range mapping.Table {
			poolUUID := uuid + "." + pool
			for vdev := range vdevs {
				vdevUUID := uuid + "." + pool + "." + vdev

				volResult.Architectures = append(volResult.Architectures, archEntry{
					ItemID: vdevUUID, Label: vdev, Subsystem: "zfs_volume", Parents: []string{poolUUID},
				})

				if iostat, ok := iostatByName[vdev]; ok {
					volResult.Metrics[vdevUUID] = metricSet{
						"memory_allocated": iostat.Alloc, "memory_free": iostat.Free,
						"read_iops": iostat.ReadOps, "write_iops": iostat.WriteOps,
						"read_data": iostat.ReadBW, "write_data": iostat.WriteBW,
					}
				}

				// Per-volume size config from zpool list -vHp
				if size, ok := vdevSizeMap[vdev]; ok {
					if volResult.Configurations[vdevUUID] == nil {
						volResult.Configurations[vdevUUID] = metricSet{}
					}
					volResult.Configurations[vdevUUID]["size-volume"] = size
				}
			}
		}
	} else {
		volResult.Error = "no mapping data from zpool status"
	}
	if vdevErr != nil {
		volResult.Error = fmt.Sprintf("vdev iostat error: %v", vdevErr)
	}
	printJSON(volResult)

	// ============================================================
	// DISK COLLECTOR
	// ============================================================
	fmt.Fprintln(os.Stderr, "=== Disk Collector ===")
	diskResult := result{Collector: "zfs_disk", Metrics: map[string]metricSet{}, Configurations: map[string]metricSet{}}

	// Parse disk sizes from zpool list -vHp (same source as vdevSizeMap)
	// vdevSizeMap already has all indented entries including disks
	diskSizeMap := make(map[string]string)
	if listVOut, err := run(zpool + " list -vHp 2>/dev/null"); err == nil {
		for _, line := range strings.Split(listVOut, "\n") {
			if !strings.HasPrefix(line, "\t") && !strings.HasPrefix(line, " ") {
				continue
			}
			fields := strings.Fields(line)
			if len(fields) < 2 {
				continue
			}
			if sizeBytes, err := strconv.ParseFloat(fields[1], 64); err == nil {
				diskSizeMap[fields[0]] = fmt.Sprintf("%.1f", sizeBytes/(1024*1024*1024))
			}
		}
	}

	if len(mapping.Table) > 0 {
		for pool, vdevs := range mapping.Table {
			for vdev, disks := range vdevs {
				vdevUUID := uuid + "." + pool + "." + vdev

				for _, disk := range disks {
					diskUUID := uuid + "." + disk

					diskResult.Architectures = append(diskResult.Architectures, archEntry{
						ItemID: diskUUID, Label: disk, Subsystem: "zfs_disk", Parents: []string{vdevUUID},
					})

					ms := metricSet{}
					if iostat, ok := iostatByName[disk]; ok {
						ms["read_iops"] = iostat.ReadOps
						ms["write_iops"] = iostat.WriteOps
						ms["read_data"] = iostat.ReadBW
						ms["write_data"] = iostat.WriteBW
					}
					diskResult.Metrics[diskUUID] = ms

					conf := metricSet{}
					if size, ok := diskSizeMap[disk]; ok {
						conf["size-disk"] = size
					}
					if mapping.FaultedDisks[disk] {
						conf["health-disk"] = "FAULTED"
					} else {
						conf["health-disk"] = "ONLINE"
					}
					diskResult.Configurations[diskUUID] = conf
				}
			}
		}
		diskResult.Configurations[uuid] = metricSet{"zfs-disk": "now"}
	} else {
		diskResult.Error = "no mapping data from zpool status"
	}
	printJSON(diskResult)
}
