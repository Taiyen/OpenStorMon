package linux

import (
	"fmt"
	"myagent/logger"
	"myagent/model"
	"myagent/system/extendables"
	"myagent/utils"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"time"
)

// lsblkPairRe matches one KEY="VALUE" pair from `lsblk -P` output. Values
// may legally contain spaces (e.g. mountpoints) so position-based parsing
// is unsafe — match the pairs explicitly like the Perl agent does.
var (
	lsblkPairRe = regexp.MustCompile(`(\w+)="([^"]*)"`)
	// wwnByIdRe matches filenames like "wwn-0x600508..." or "wwn-600508..."
	// in /dev/disk/by-id/. The 0x prefix is optional.
	wwnByIdRe = regexp.MustCompile(`^wwn-(?:0x)?([0-9a-fA-F]+)$`)
)

// parseLsblkPLine parses one `lsblk -P` line into a map of field -> value.
func parseLsblkPLine(line string) map[string]string {
	out := make(map[string]string)
	for _, m := range lsblkPairRe.FindAllStringSubmatch(line, -1) {
		out[m[1]] = m[2]
	}
	return out
}

// LVDetail describes a single logical volume: the filesystem mounted on it
// and the sorted list of physical disks backing it.
type LVDetail struct {
	Filesystem string   `json:"filesystem"`
	Disks      []string `json:"disks"`
}

// LVInfo is the per-volume-group payload. Disks maps each physical disk to its
// LUN/WWN ("-" when unknown); LogicalVolumes maps each LV name to its detail.
type LVInfo struct {
	Disks          map[string]string    `json:"disks"`
	LogicalVolumes map[string]*LVDetail `json:"logical_volumes"`
}

type LinuxLVMCollector struct {
	extendables.SystemUUID
	firstRun    bool
	lastRunTime time.Time
	logger      *logger.Logger
	system      *LinuxSystem
}

func (c *LinuxLVMCollector) TryInit() error {
	return nil
}

func NewLinuxLVMCollector(UUID string, system *LinuxSystem) *LinuxLVMCollector {
	collector := new(LinuxLVMCollector)
	collector.UUID = UUID
	collector.firstRun = true
	collector.logger = logger.GetLogger("linux_lvm")
	collector.system = system
	return collector
}

func ParseVGLV(input string) (string, string) {
	// A single hyphen (-) is the delimiter, but we must ignore double hyphens (--).
	// We look for a hyphen that isn't preceded or followed by another hyphen.
	for i := 1; i < len(input)-1; i++ {
		if input[i] == '-' && input[i-1] != '-' && input[i+1] != '-' {
			vg := input[:i]
			lv := input[i+1:]

			return unescapeLVMName(vg), unescapeLVMName(lv)
		}
	}

	return "?", "?"
}

// unescapeLVMName converts double hyphens back to single hyphens.
func unescapeLVMName(s string) string {
	return strings.ReplaceAll(s, "--", "-")
}

func isPhysicalDiskName(name string) bool {
	return strings.HasPrefix(name, "sd") || strings.HasPrefix(name, "nvme") || strings.HasPrefix(name, "vd")
}

func resolveParents(dm string) ([]string, []string) {
	entries, err := os.ReadDir(filepath.Join("/sys/block", dm, "slaves"))
	if err != nil {
		return []string{"/dev/" + dm}, []string{"unknown"}
	}

	var parents, wwns []string
	for _, entry := range entries {
		name := entry.Name()

		if isPhysicalDiskName(name) {
			parents = append(parents, "/dev/"+name)
			wwns = append(wwns, getWWN("/dev/"+name))
		} else if strings.HasPrefix(name, "dm-") {
			uuid, _ := os.ReadFile(filepath.Join("/sys/block", name, "dm/uuid"))
			if strings.HasPrefix(string(uuid), "mpath-") {
				dmName, _ := os.ReadFile(filepath.Join("/sys/block", name, "dm/name"))
				cleanName := strings.TrimSpace(string(dmName))

				// Check for sub-slaves (recursively or directly)
				subSlaves, _ := os.ReadDir(filepath.Join("/sys/block", name, "slaves"))
				found := false
				for _, ss := range subSlaves {
					if isPhysicalDiskName(ss.Name()) {
						parents = append(parents, "/dev/mapper/"+cleanName)
						wwns = append(wwns, getWWN("/dev/"+ss.Name()))
						found = true
					}
				}
				if !found {
					parents = append(parents, "/dev/mapper/"+cleanName)
					wwns = append(wwns, "unknown")
				}
			}
		}
	}
	return parents, wwns
}

func getWWN(dev string) string {
	devName := strings.TrimPrefix(dev, "/dev/")

	// 1) Primary: scan /dev/disk/by-id/ for wwn- symlinks pointing to this device
	byIdDir := "/dev/disk/by-id"
	entries, err := os.ReadDir(byIdDir)
	if err == nil {
		for _, entry := range entries {
			m := wwnByIdRe.FindStringSubmatch(entry.Name())
			if m == nil {
				continue
			}

			target, err := os.Readlink(filepath.Join(byIdDir, entry.Name()))
			if err != nil {
				continue
			}
			// Symlinks look like ../../sda or ../../sda5 — strip the ../../ prefix
			target = strings.TrimPrefix(target, "../../")
			if target == devName {
				return strings.ToLower(m[1])
			}
		}
	}

	// 2) Fallback: sysfs wwid (only for sd* devices)
	if !strings.HasPrefix(devName, "sd") {
		return "-"
	}

	data, err := os.ReadFile(filepath.Join("/sys/block", devName, "device/wwid"))
	if err != nil {
		return "-"
	}

	wwn := strings.TrimSpace(string(data))
	if wwn == "" {
		return "-"
	}

	wwn = strings.ToLower(wwn)
	wwn = strings.TrimPrefix(wwn, "naa.")
	return wwn
}

func CollectVolGroups() (map[string]*LVInfo, error) {
	output, err := utils.ExecuteCmdCommand("/bin/lsblk -P -o NAME,KNAME,TYPE,MOUNTPOINT")
	if err != nil {
		return nil, fmt.Errorf("failed to execute lsblk: %w", err)
	}

	lines := strings.Split(strings.TrimSpace(output), "\n")
	if len(lines) == 0 || (len(lines) == 1 && lines[0] == "") {
		return nil, fmt.Errorf("no output from lsblk command")
	}

	vgMap := make(map[string]*LVInfo)

	// Per VG, per LV: set of disks backing the LV, deduplicated here and
	// flattened to a sorted slice once all rows are processed.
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
			continue
		}

		nameBytes, err := os.ReadFile(filepath.Join("/sys/block", kname, "dm/name"))
		if err != nil {
			continue
		}
		sysName := strings.TrimSpace(string(nameBytes))

		vg, lv := ParseVGLV(sysName)
		parents, wwns := resolveParents(kname)

		// Skip incomplete rows, mirroring the Perl agent's `next unless`.
		if vg == "" || vg == "?" || lv == "" || lv == "?" {
			continue
		}

		info := vgMap[vg]
		if info == nil {
			info = &LVInfo{
				Disks:          map[string]string{},
				LogicalVolumes: map[string]*LVDetail{},
			}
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

	// Flatten each LV's disk set into a sorted slice.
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

func (c *LinuxLVMCollector) Collect() (model.ConfigurationMetricsCollection, model.MetricsCollection, []model.Architecture, error) {

	//if not first run or 60 minutes passed since last run, skip
	if !c.firstRun && time.Since(c.lastRunTime) < 60*time.Minute {
		return nil, nil, nil, nil
	}
	c.logger.Debug("Collecting LVM configuration metrics")
	c.firstRun = false
	c.lastRunTime = time.Now()

	configurations := model.NewConfigurationMetricsCollection()

	vgMap, err := CollectVolGroups()
	if err != nil {
		c.logger.Error("LVM collection failed: %v", err)
		return nil, nil, nil, err
	}

	configurations.SetJsonValue(c.UUID, "linux_volgroup_list", vgMap)

	if c.system != nil {
		c.system.SetLVMWWNs(collectLVMWWNs(vgMap))
	}

	return configurations, nil, nil, nil
}

func (c *LinuxLVMCollector) Name() string {
	return "linux_lvm"
}

func (c *LinuxLVMCollector) GetEntityType() model.EntityType {
	return model.EntityType(EntityServer)
}
