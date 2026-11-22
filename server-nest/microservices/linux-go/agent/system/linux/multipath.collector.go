package linux

import (
	"fmt"
	"myagent/logger"
	"myagent/model"
	"myagent/system/extendables"
	"myagent/system/shared"
	"myagent/utils"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
)

type DiskInfo struct {
	DiskSpace uint64 `json:"disk_space"`
	PathDisk  string `json:"path_disk"`
}

// MultipathEntry mirrors the shape the reporting layer (menu/Linux.ts) already
// expects under the "MULTILIN" property, produced historically by the perl
// agent's multipath_linux().
type MultipathEntry struct {
	WWID       string `json:"wwid"`
	Alias      string `json:"alias"`
	Attributes string `json:"attributes"`
	Paths      string `json:"paths"`
	Status     string `json:"status"`
}

type pathState struct {
	disk         string
	dmState      string // "active" | "failed"
	checker      string // "ready" | "faulty" | "shaky" | "ghost" | "i/o pending" | "i/o timeout" | "delayed" | "undef"
	offlineState string // "running" | "offline"
}

type multipathDevice struct {
	alias       string
	wwid        string
	dmDevice    string
	attributes  string
	groupLines  []string // policy lines with their path lines, in multipath -ll order
	memberDisks []string
	paths       []pathState
}

type MpathInfo struct {
	MpathWWN  string `json:"mpath_wwn"`
	MpathName string `json:"mpath_name"`
	PathInfo  string `json:"path_info"`
}

type DiskWWNEntry struct {
	Filesystem string     `json:"filesystem"`
	WWN        string     `json:"wwn"`
	Mpath      *MpathInfo `json:"mpath,omitempty"`
}

var (
	// e.g. "mpatha (360a98000324663436c2b45666c567942) dm-0 NETAPP,LUN C-Mode",
	// optionally prefixed with the action multipath took ("create: ", "reload: ", "switchpg: ", ...)
	multipathHeaderRe = regexp.MustCompile(`^(?:[a-z]+:\s+)?(\S+)\s+\(([0-9A-Za-z]+)\)\s+(dm-\d+)`)
	// e.g. "360a98000324663436c2b45666c567942 dm-0 NETAPP,LUN C-Mode" (no alias configured)
	multipathHeaderNoAliasRe = regexp.MustCompile(`^(?:[a-z]+:\s+)?([0-9A-Za-z]+)\s+(dm-\d+)`)
	multipathPathRe          = regexp.MustCompile(`\d+:\d+:\d+:\d+\s+(\S+)\s+\d+:\d+(?:\s+(.*))?$`)
)

// multipathCollectInterval is how often MULTILIN and the multipath health status are sent.
const multipathCollectInterval = 20 * time.Minute

type LinuxMultipathCollector struct {
	extendables.SystemUUID
	lastRun          time.Time
	logger           *logger.Logger
	useSudo          bool
	system           *LinuxSystem
	topologyUnusable bool
}

func NewLinuxMultipathCollector(UUID string, system *LinuxSystem) *LinuxMultipathCollector {
	return &LinuxMultipathCollector{
		SystemUUID: extendables.SystemUUID{UUID: UUID},
		logger:     logger.GetLogger("linux_multipath"),
		system:     system,
	}
}

func (c *LinuxMultipathCollector) TryInit() error {
	return nil
}

func runCombinedOutput(command string) (string, error) {
	out, err := exec.Command("bash", "-c", command).CombinedOutput()
	return strings.TrimSpace(string(out)), err
}

func stripStrayTopologyLine(out string) string {
	lines := strings.SplitN(out, "\n", 2)
	if len(lines) < 2 {
		return out
	}
	first := strings.TrimSpace(lines[0])
	if first == "" || multipathHeaderRe.MatchString(first) || multipathHeaderNoAliasRe.MatchString(first) {
		return out
	}
	return lines[1]
}

func (c *LinuxMultipathCollector) runMultipathdTopology() string {
	if c.topologyUnusable {
		return ""
	}

	out, err := runCombinedOutput("/usr/sbin/multipathd show maps topology")
	if strings.Contains(strings.ToLower(out), "need to be root") {
		c.topologyUnusable = true
		c.logger.Info("multipathd show maps topology requires root; will not retry")
		return ""
	}
	if err != nil {
		c.logger.Debug("multipathd show maps topology failed: %v", err)
		return ""
	}

	return stripStrayTopologyLine(out)
}

// runMultipath returns the multipath topology, readable is false when the multipath
// command exists but could not be run (e.g. no root and no sudo rule).
func (c *LinuxMultipathCollector) runMultipath() (out string, readable bool) {
	if out := c.runMultipathdTopology(); strings.TrimSpace(out) != "" {
		return out, true
	}

	if _, err := exec.LookPath("multipath"); err != nil {
		c.logger.Debug("multipath command not found: %v", err)
		return "", true
	}

	cmdStr := "multipath -ll"
	if c.useSudo {
		cmdStr = "sudo -n multipath -ll"
	}
	out, err := utils.ExecuteCmdCommand(cmdStr)
	if err == nil {
		return out, true
	}
	if c.useSudo {
		c.logger.Warn("Failed to execute '%s': %v", cmdStr, err)
		return "", false
	}

	if _, sudoErr := exec.LookPath("sudo"); sudoErr != nil {
		c.logger.Debug("multipath -ll failed and sudo is not available: %v", err)
		return "", false
	}
	out, err = utils.ExecuteCmdCommand("sudo -n multipath -ll")
	if err != nil {
		c.logger.Debug("multipath -ll failed with and without sudo: %v", err)
		return "", false
	}
	c.useSudo = true
	c.logger.Info("multipath -ll requires sudo, using 'sudo -n multipath -ll' from now on")
	return out, true
}

func parseMultipathOutput(output string) []multipathDevice {
	var devices []multipathDevice
	var current *multipathDevice

	flush := func() {
		if current != nil {
			devices = append(devices, *current)
			current = nil
		}
	}

	for _, line := range strings.Split(output, "\n") {
		trimmed := strings.TrimSpace(line)
		if trimmed == "" {
			continue
		}

		if m := multipathHeaderRe.FindStringSubmatch(trimmed); m != nil {
			flush()
			current = &multipathDevice{alias: m[1], wwid: m[2], dmDevice: m[3]}
			continue
		}
		if m := multipathHeaderNoAliasRe.FindStringSubmatch(trimmed); m != nil {
			flush()
			current = &multipathDevice{alias: m[1], wwid: m[1], dmDevice: m[2]}
			continue
		}
		if current == nil {
			continue
		}

		switch {
		case strings.HasPrefix(trimmed, "size="):
			current.attributes = trimmed
		case strings.Contains(trimmed, "policy="):
			current.groupLines = append(current.groupLines, strings.Trim(trimmed, "|`-+ "))
		default:
			if m := multipathPathRe.FindStringSubmatch(trimmed); m != nil {
				current.groupLines = append(current.groupLines, strings.Trim(trimmed, "|`- "))
				current.memberDisks = append(current.memberDisks, m[1])

				dmState, checker, offlineState := splitPathStatus(m[2])
				current.paths = append(current.paths, pathState{
					disk:         m[1],
					dmState:      dmState,
					checker:      checker,
					offlineState: offlineState,
				})
			}
		}
	}
	flush()

	return devices
}

func splitPathStatus(status string) (dmState, checker, offlineState string) {
	fields := strings.Fields(status)
	switch len(fields) {
	case 0:
		return "", "", ""
	case 1:
		return fields[0], "", ""
	case 2:
		return fields[0], "", fields[1]
	default:
		return fields[0], strings.Join(fields[1:len(fields)-1], " "), fields[len(fields)-1]
	}
}

type pathStatus string

const (
	pathStatusOKActive  pathStatus = "OK_ACTIVE"
	pathStatusOKStandby pathStatus = "OK_STANDBY"
	pathStatusError     pathStatus = "ERROR"
	pathStatusUnknown   pathStatus = "UNKNOWN"
)

const (
	multipathHSOK      string = "OK"
	multipathHSError   string = "ERROR"
	multipathHSWarning string = "WARNING"
)

func classifyPathStatus(dmState, checker, offlineState string) pathStatus {
	dmState = strings.ToLower(strings.TrimSpace(dmState))
	checker = strings.ToLower(strings.TrimSpace(checker))
	offlineState = strings.ToLower(strings.TrimSpace(offlineState))

	switch {
	case offlineState == "offline":
		return pathStatusError
	case dmState == "failed":
		return pathStatusError
	case checker == "faulty" || checker == "shaky" || checker == "i/o timeout" || checker == "delayed":
		return pathStatusError
	case checker == "i/o pending" || checker == "undef" || checker == "":
		return pathStatusUnknown
	case dmState == "active" && checker == "ready" && offlineState == "running":
		return pathStatusOKActive
	case dmState == "active" && checker == "ghost" && offlineState == "running":
		return pathStatusOKStandby
	default:
		return pathStatusUnknown
	}
}

func pathStatusDisplay(status pathStatus) string {
	if status == pathStatusOKActive || status == pathStatusOKStandby {
		return "OK"
	}
	return string(status)
}

func buildDiskMpathInfo(devices []multipathDevice) map[string]*MpathInfo {
	out := make(map[string]*MpathInfo)
	for _, d := range devices {
		wwid := d.wwid
		if wwid == "" {
			wwid = d.dmDevice
		}

		for _, p := range d.paths {
			out[p.disk] = &MpathInfo{
				MpathWWN:  wwid,
				MpathName: d.alias,
				PathInfo:  pathStatusDisplay(classifyPathStatus(p.dmState, p.checker, p.offlineState)),
			}
		}
	}
	return out
}

func classifyMultipathStatus(statuses []pathStatus) string {
	hasActive := false
	allGood := true
	for _, s := range statuses {
		if s == pathStatusOKActive {
			hasActive = true
		}
		if s != pathStatusOKActive && s != pathStatusOKStandby {
			allGood = false
		}
	}
	if !hasActive {
		return multipathHSError
	}
	if allGood {
		return multipathHSOK
	}
	return multipathHSWarning
}

// buildMultipathHealth is the multipath health component of the server, the same as
// save_multipath_hs in linux-service.pl: any Critical device -> error, any Warning device
// -> warning, otherwise ok. Devices without parsed paths are skipped, ok when no device is
// left (no multipath on the server), unknown when the multipath topology could not be read.
func buildMultipathHealth(devices []multipathDevice, readable bool) *shared.HealthComponent {
	if !readable {
		return &shared.HealthComponent{Status: shared.HealthUnknown, Reason: "cannot read multipath topology"}
	}
	var critical, warning []string
	count := 0
	for _, d := range devices {
		if len(d.paths) == 0 {
			continue
		}
		count++
		name := d.alias
		if name == "" {
			name = d.wwid
		}
		switch multipathDeviceStatus(d.paths) {
		case "Critical":
			critical = append(critical, name)
		case "Warning":
			warning = append(warning, name)
		}
	}
	if count == 0 {
		return &shared.HealthComponent{Status: shared.HealthOK, Reason: "no multipath devices"}
	}

	if len(critical) == 0 && len(warning) == 0 {
		return &shared.HealthComponent{Status: shared.HealthOK, Reason: fmt.Sprintf("all %d disks OK", count)}
	}
	sort.Strings(critical)
	sort.Strings(warning)
	var parts []string
	if len(critical) > 0 {
		parts = append(parts, "Critical: "+strings.Join(critical, ", "))
	}
	if len(warning) > 0 {
		parts = append(parts, "Warning: "+strings.Join(warning, ", "))
	}
	status := shared.HealthWarning
	if len(critical) > 0 {
		status = shared.HealthError
	}
	return &shared.HealthComponent{Status: status, Reason: strings.Join(parts, "; ")}
}

func resolveDiskMpath(kname string) (wwn string, name string, ok bool) {
	holders, err := os.ReadDir(filepath.Join("/sys/block", kname, "holders"))
	if err != nil {
		return "", "", false
	}
	for _, h := range holders {
		holder := h.Name()
		if !strings.HasPrefix(holder, "dm-") {
			continue
		}
		uuid, err := os.ReadFile(filepath.Join("/sys/block", holder, "dm/uuid"))
		if err != nil {
			continue
		}
		wwid, isMpath := strings.CutPrefix(strings.TrimSpace(string(uuid)), "mpath-")
		if !isMpath || wwid == "" {
			continue
		}
		dmName, _ := os.ReadFile(filepath.Join("/sys/block", holder, "dm/name"))
		name := strings.TrimSpace(string(dmName))
		if name != "" {
			name = "/dev/mapper/" + name
		}
		return strings.ToLower(wwid), name, true
	}
	return "", "", false
}

func buildDiskWWNTopo(mpathInfo map[string]*MpathInfo) (map[string]*DiskWWNEntry, error) {
	output, err := utils.ExecuteCmdCommand("/bin/lsblk -P -o NAME,KNAME,TYPE,MOUNTPOINT,WWN")
	if err != nil {
		return nil, fmt.Errorf("failed to execute lsblk: %w", err)
	}

	diskWWNTopo := make(map[string]*DiskWWNEntry)
	for _, line := range strings.Split(strings.TrimSpace(output), "\n") {
		fields := parseLsblkPLine(line)
		if fields["TYPE"] != "disk" {
			continue
		}
		kname := fields["KNAME"]
		if kname == "" {
			continue
		}

		wwn := strings.TrimPrefix(strings.ToLower(fields["WWN"]), "0x")
		if wwn == "" {
			wwn = "-"
		}
		mountpoint := fields["MOUNTPOINT"]
		if mountpoint == "" {
			mountpoint = "-"
		}

		entry := &DiskWWNEntry{Filesystem: mountpoint, WWN: wwn}
		if mpathWWN, mpathName, ok := resolveDiskMpath(kname); ok {
			mp := &MpathInfo{MpathWWN: mpathWWN, MpathName: mpathName}
			if info := mpathInfo[kname]; info != nil {
				mp.PathInfo = info.PathInfo
			}
			entry.Mpath = mp
		}
		diskWWNTopo["/dev/"+kname] = entry
	}

	return diskWWNTopo, nil
}

// multipathPathsField keeps each path under its own path group (policy line), the way
// the perl agent sends it: "policy/path/.../policy/path/.../".
func multipathPathsField(groupLines []string) string {
	if len(groupLines) == 0 {
		return ""
	}
	return strings.Join(groupLines, "/") + "/"
}

// multipathDeviceStatus is the per-device MULTILIN status, named like the perl agent:
// no OK_ACTIVE path -> Critical, all paths OK_ACTIVE/OK_STANDBY -> OK, otherwise Warning.
func multipathDeviceStatus(paths []pathState) string {
	statuses := make([]pathStatus, 0, len(paths))
	for _, p := range paths {
		statuses = append(statuses, classifyPathStatus(p.dmState, p.checker, p.offlineState))
	}
	switch classifyMultipathStatus(statuses) {
	case multipathHSOK:
		return "OK"
	case multipathHSWarning:
		return "Warning"
	default:
		return "Critical"
	}
}

func buildMultipathData(devices []multipathDevice) (map[string]MultipathEntry, map[string]bool) {
	entries := make(map[string]MultipathEntry, len(devices))
	members := make(map[string]bool)

	for _, d := range devices {
		key := d.wwid
		if key == "" {
			key = d.dmDevice
		}
		entries[key] = MultipathEntry{
			WWID:       d.wwid,
			Alias:      d.alias,
			Attributes: d.attributes,
			Paths:      multipathPathsField(d.groupLines),
			Status:     multipathDeviceStatus(d.paths),
		}
		for _, disk := range d.memberDisks {
			members[disk] = true
		}
	}

	return entries, members
}

func (c *LinuxMultipathCollector) Collect() (model.ConfigurationMetricsCollection, model.MetricsCollection, []model.Architecture, error) {
	if time.Since(c.lastRun) < multipathCollectInterval {
		return model.NewConfigurationMetricsCollection(), nil, nil, nil
	}
	c.lastRun = time.Now()

	out, err := utils.ExecuteCmdCommand("lsblk -b -o NAME,SIZE -dn")
	if err != nil {
		c.logger.Error("Failed to execute lsblk command: %v", err)
		return nil, nil, nil, err
	}

	multipathOutput, multipathReadable := c.runMultipath()
	multipathDevices := parseMultipathOutput(multipathOutput)
	multipathEntries, multipathMembers := buildMultipathData(multipathDevices)
	diskMpathInfo := buildDiskMpathInfo(multipathDevices)

	configurations := model.NewConfigurationMetricsCollection()
	disk_data := make(map[int]DiskInfo)
	lines := strings.Split(strings.TrimSpace(string(out)), "\n")
	disk_total := uint64(0)
	diskWWNs := make([]string, 0, len(lines))
	seenWWN := make(map[string]bool)

	for i, line := range lines {
		parts := strings.Fields(line)
		if len(parts) != 2 {
			continue
		}
		name := parts[0]
		size, err := strconv.ParseUint(parts[1], 10, 64)

		if err != nil {
			continue
		}
		//skip zfs disks, name: zd0, zd16, zd222
		if strings.HasPrefix(name, "zd") || strings.HasPrefix(name, "sr") {
			//we have to check if the rest of the name is a number, because there can be disks with names like sda, sdb, etc.
			if _, err := strconv.Atoi(name[2:]); err == nil {
				continue
			}
		}

		if multipathMembers[name] {
			continue
		}
		disk_data[i] = DiskInfo{
			DiskSpace: size,
			PathDisk:  name,
		}
		disk_total += size

		if wwn := getWWN("/dev/" + name); wwn != "" && wwn != "-" && wwn != "unknown" && !seenWWN[wwn] {
			seenWWN[wwn] = true
			diskWWNs = append(diskWWNs, wwn)
		}
	}

	configurations.SetJsonValue(c.UUID, "disk_table", disk_data)
	configurations.SetValue(c.UUID, "disk_space", strconv.FormatUint(disk_total, 10))
	c.logger.Debug("Collected Multipath configuration metrics: %v", disk_data)
	c.logger.Debug("Total disk space: %d", disk_total)

	if len(multipathEntries) > 0 {
		configurations.SetJsonValue(c.UUID, "MULTILIN", multipathEntries)
		c.logger.Debug("Collected multipath device metrics: %v", multipathEntries)
	}

	if c.system != nil {
		if health := c.system.Health.Set("Multipath", buildMultipathHealth(multipathDevices, multipathReadable)); health != nil {
			configurations.SetJsonValue(c.UUID, shared.HealthStatusKey, health)
			c.logger.Debug("Server health status: %+v", health)
		}
	}

	if diskWWNTopo, err := buildDiskWWNTopo(diskMpathInfo); err != nil {
		c.logger.Error("disk_wwn_topo collection failed: %v", err)
	} else {
		configurations.SetJsonValue(c.UUID, "disk_wwn_topo", diskWWNTopo)
	}

	if c.system != nil {
		c.system.SetDiskWWNs(diskWWNs)
	}

	return configurations, nil, nil, nil
}

func (c *LinuxMultipathCollector) Name() string {
	return "linux_multipath"
}

func (c *LinuxMultipathCollector) GetEntityType() model.EntityType {
	return model.EntityType(EntityServer)
}
