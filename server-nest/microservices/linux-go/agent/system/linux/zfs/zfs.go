package zfs

import (
	"fmt"
	"myagent/model"
	"myagent/utils"
	"strings"
)

type EntityType = model.EntityType

const (
	EntityZFSPool   EntityType = "zfs-pool"
	EntityZFSDisk   EntityType = "zfs-disk"
	EntityZFSVolume EntityType = "zfs-volume"
	EntityServer    EntityType = "server"

	// DefaultIOStatStepSeconds is used when no config is provided.
	DefaultIOStatStepSeconds = 60
)

func zfsInit() string {
	output, err := utils.ExecuteCmdCommand("which zpool")
	if err != nil {
		return ""
	}
	return output
}

func zfsArcstatInit() string {
	_, err := utils.ExecuteCmdCommand("cat /proc/spl/kstat/zfs/arcstats")
	if err != nil {
		return ""
	}
	return "cat /proc/spl/kstat/zfs/arcstats"
}

// ZFSMapping represents the pool→vdev→disk hierarchy parsed from `zpool status`.
type ZFSMapping struct {
	// Table mirrors the Perl %zfs_table: { poolName: { vdevs: { vdevName: [disk1, disk2, ...] } } }
	Table        map[string]map[string][]string
	FaultedDisks map[string]bool
}

// ParseZPoolStatus parses `zpool status` output and builds the pool→vdev→disk mapping.
// Uses relative indentation (matching the Perl agent logic):
//   - First indented name in a config section = pool root → record rootIndent
//   - Next deeper line = vdev → record vdevIndent
//   - Any subsequent line at <= vdevIndent = new vdev (mirror, raidz, spares, cache, …)
//   - Any line deeper than vdevIndent = disk under current vdev
func ParseZPoolStatus(output string, _ map[string]bool) ZFSMapping {
	mapping := ZFSMapping{
		Table:        make(map[string]map[string][]string),
		FaultedDisks: make(map[string]bool),
	}

	// Detect faulted disks
	for _, line := range strings.Split(output, "\n") {
		if matches := faultedDiskRegexCheck.FindStringSubmatch(line); matches != nil {
			mapping.FaultedDisks[matches[1]] = true
		}
	}

	// Parse config sections to build pool→vdev→disk tree
	var currentPool string
	var currentVdev string
	inConfig := false
	rootIndent := -1 // indent of pool root line (first data line after NAME header)
	vdevIndent := -1 // indent of the first vdev line

	for _, line := range strings.Split(output, "\n") {
		trimmed := strings.TrimSpace(line)

		// Detect pool name from "pool: <name>" line
		if strings.HasPrefix(trimmed, "pool:") {
			parts := strings.Fields(trimmed)
			if len(parts) >= 2 {
				currentPool = parts[1]
				if mapping.Table[currentPool] == nil {
					mapping.Table[currentPool] = make(map[string][]string)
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
		if !inConfig {
			continue
		}
		if trimmed == "" || strings.HasPrefix(trimmed, "NAME") {
			continue
		}

		level := leadingSpaces(line)
		name := strings.Fields(trimmed)[0]

		// First data line in config = pool root, skip it (just records indent)
		if rootIndent < 0 {
			rootIndent = level
			continue
		}

		if currentPool == "" {
			continue
		}

		// New vdev: first vdev ever, or indent <= previous vdev indent
		if vdevIndent < 0 || level <= vdevIndent {
			currentVdev = name
			vdevIndent = level
			if mapping.Table[currentPool][currentVdev] == nil {
				mapping.Table[currentPool][currentVdev] = []string{}
			}
			continue
		}

		// Deeper than vdev = disk under current vdev
		if level > vdevIndent && currentVdev != "" {
			mapping.Table[currentPool][currentVdev] = append(
				mapping.Table[currentPool][currentVdev], name,
			)
		}
	}

	return mapping
}

// leadingSpaces returns the number of leading whitespace characters in a line.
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

// VdevIOStatEntry holds parsed per-line output from `zpool iostat -vHp`.
type VdevIOStatEntry struct {
	Name     string
	Alloc    string
	Free     string
	ReadOps  string
	WriteOps string
	ReadBW   string
	WriteBW  string
}

// iostatResult is the value delivered through a future channel.
type iostatResult struct {
	output string
	err    error
}

// LaunchPoolIOStat starts `zpool iostat -Hp <step> 2` in a background goroutine
// and returns a channel that will deliver the raw output once the command
// finishes. The caller can do other work in the meantime.
func LaunchPoolIOStat(zfsCommand string, stepSeconds int) <-chan iostatResult {
	ch := make(chan iostatResult, 1)
	go func() {
		cmd := fmt.Sprintf("%s iostat -Hp %d 2 2>/dev/null", zfsCommand, stepSeconds)
		output, err := utils.ExecuteCmdCommand(cmd)
		ch <- iostatResult{output, err}
	}()
	return ch
}

// LaunchVdevIOStat starts `zpool iostat -vHp <step> 2` in a background goroutine
// and returns a channel that will deliver the raw output once the command
// finishes. Both the volume and disk collectors share this result.
func LaunchVdevIOStat(zfsCommand string, stepSeconds int) <-chan iostatResult {
	ch := make(chan iostatResult, 1)
	go func() {
		cmd := fmt.Sprintf("%s iostat -vHp %d 2 2>/dev/null", zfsCommand, stepSeconds)
		output, err := utils.ExecuteCmdCommand(cmd)
		ch <- iostatResult{output, err}
	}()
	return ch
}

// ParsePoolIOStatOutput parses the raw output of `zpool iostat -Hp <step> 2`.
// It keeps only the second block (last poolCount lines) which contains interval
// data rather than since-boot aggregates.
func ParsePoolIOStatOutput(output string, poolCount int) map[string]poolIOStatEntry {
	var nonEmpty []string
	for _, l := range strings.Split(output, "\n") {
		if strings.TrimSpace(l) != "" {
			nonEmpty = append(nonEmpty, l)
		}
	}

	if len(nonEmpty) >= poolCount {
		nonEmpty = nonEmpty[len(nonEmpty)-poolCount:]
	}

	result := make(map[string]poolIOStatEntry)
	for _, line := range nonEmpty {
		fields := strings.Fields(line)
		if len(fields) < 7 {
			continue
		}
		result[fields[0]] = poolIOStatEntry{
			ReadOps:  fields[3],
			WriteOps: fields[4],
			ReadBW:   fields[5],
			WriteBW:  fields[6],
		}
	}
	return result
}

// poolIOStatEntry holds parsed output from `zpool iostat -Hp`.
type poolIOStatEntry struct {
	ReadOps  string
	WriteOps string
	ReadBW   string
	WriteBW  string
}

// ParseVdevIOStatOutput parses the raw output of `zpool iostat -vHp <step> 2`.
// The output contains two blocks; we keep only the second block (interval data).
func ParseVdevIOStatOutput(output string) []VdevIOStatEntry {
	var nonEmpty []string
	for _, l := range strings.Split(output, "\n") {
		if strings.TrimSpace(l) != "" {
			nonEmpty = append(nonEmpty, l)
		}
	}

	// Take second half (interval data, not since-boot)
	half := len(nonEmpty) / 2
	if half > 0 {
		nonEmpty = nonEmpty[half:]
	}

	var entries []VdevIOStatEntry
	for _, line := range nonEmpty {
		fields := strings.Fields(line)
		if len(fields) < 7 {
			continue
		}
		entries = append(entries, VdevIOStatEntry{
			Name:     fields[0],
			Alloc:    fields[1],
			Free:     fields[2],
			ReadOps:  fields[3],
			WriteOps: fields[4],
			ReadBW:   fields[5],
			WriteBW:  fields[6],
		})
	}

	return entries
}

// ParseVdevIOStat is a synchronous convenience wrapper kept for backward
// compatibility. Prefer LaunchVdevIOStat + ParseVdevIOStatOutput for async use.
func ParseVdevIOStat(zfsCommand string, stepSeconds int) ([]VdevIOStatEntry, error) {
	cmd := fmt.Sprintf("%s iostat -vHp %d 2 2>/dev/null", zfsCommand, stepSeconds)
	output, err := utils.ExecuteCmdCommand(cmd)
	if err != nil {
		return nil, err
	}
	return ParseVdevIOStatOutput(output), nil
}
