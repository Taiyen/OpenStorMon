//go:build ignore

// Standalone multipath debug script. Run on a Linux machine:
//
//	go run multipath_debug.go [test-uuid]
//
// Executes the exact same commands and parsing logic as
// LinuxMultipathCollector (multipath.collector.go): tries `multipathd show
// maps topology` (falling back to `multipath -ll`, then `sudo -n multipath
// -ll`, the same way the collector does), parses it with the same regexes,
// then `lsblk -b -o NAME,SIZE -dn` for disk_table/disk_space/diskWWNs and
// `lsblk -P -o NAME,KNAME,TYPE,MOUNTPOINT,WWN` + sysfs for disk_wwn_topo
// (including multipath). Prints a human-readable trace of every step -
// whether the multipathd/multipath/sudo path is usable, the raw output, and
// how each line was (or wasn't) matched - to stderr, then the exact
// "MULTILIN", "disk_table", "disk_space" and "disk_wwn_topo" JSON payloads
// the real agent would send to stdout, so you can tell why MULTILIN or a
// disk's mpath info isn't showing up before digging further.
package main

import (
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
)

// ---- verbatim copies of the collector's types/regexes (multipath.collector.go) ----

type DiskInfo struct {
	DiskSpace uint64 `json:"disk_space"`
	PathDisk  string `json:"path_disk"`
}

type MultipathEntry struct {
	WWID       string `json:"wwid"`
	Alias      string `json:"alias"`
	Attributes string `json:"attributes"`
	Paths      string `json:"paths"`
	Status     string `json:"status"`
}

type pathState struct {
	disk         string
	dmState      string
	checker      string
	offlineState string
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
	multipathHeaderRe        = regexp.MustCompile(`^(?:[a-z]+:\s+)?(\S+)\s+\(([0-9A-Za-z]+)\)\s+(dm-\d+)`)
	multipathHeaderNoAliasRe = regexp.MustCompile(`^(?:[a-z]+:\s+)?([0-9A-Za-z]+)\s+(dm-\d+)`)
	multipathPathRe          = regexp.MustCompile(`\d+:\d+:\d+:\d+\s+(\S+)\s+\d+:\d+(?:\s+(.*))?$`)

	wwnByIdRe = regexp.MustCompile(`^wwn-(?:0x)?([0-9a-fA-F]+)$`)
	// mirrors lsblkPairRe in lvm.collector.go, needed here since disk_wwn_topo
	// is now built by the multipath collector.
	lsblkPairRe = regexp.MustCompile(`(\w+)="([^"]*)"`)
)

func run(command string) (string, error) {
	out, err := exec.Command("bash", "-c", command).Output()
	if err != nil {
		return "", err
	}
	return strings.TrimSpace(string(out)), nil
}

// runCombinedOutput mirrors runCombinedOutput in multipath.collector.go.
func runCombinedOutput(command string) (string, error) {
	out, err := exec.Command("bash", "-c", command).CombinedOutput()
	return strings.TrimSpace(string(out)), err
}

func parseLsblkPLine(line string) map[string]string {
	out := make(map[string]string)
	for _, m := range lsblkPairRe.FindAllStringSubmatch(line, -1) {
		out[m[1]] = m[2]
	}
	return out
}

// getWWN mirrors lvm.collector.go's getWWN exactly (used by the real
// collector to populate diskWWNs / SetDiskWWNs).
func getWWN(dev string) string {
	devName := strings.TrimPrefix(dev, "/dev/")

	byIdDir := "/dev/disk/by-id"
	entries, err := os.ReadDir(byIdDir)
	if err == nil {
		for _, entry := range entries {
			m := wwnByIdRe.FindStringSubmatch(entry.Name())
			if m == nil {
				continue
			}
			target, err := os.Readlink(byIdDir + "/" + entry.Name())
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
		return "-"
	}

	data, err := os.ReadFile("/sys/block/" + devName + "/device/wwid")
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

// resolveDiskMpath mirrors resolveDiskMpath in multipath.collector.go
// exactly, plus stderr tracing of the holders it inspects.
func resolveDiskMpath(kname string) (wwn string, name string, ok bool) {
	holdersDir := filepath.Join("/sys/block", kname, "holders")
	holders, err := os.ReadDir(holdersDir)
	if err != nil {
		fmt.Fprintf(os.Stderr, "      %s unreadable (%v) -> not on multipath\n", holdersDir, err)
		return "", "", false
	}
	for _, h := range holders {
		holder := h.Name()
		if !strings.HasPrefix(holder, "dm-") {
			fmt.Fprintf(os.Stderr, "      holder %s is not a dm-* device -> ignored\n", holder)
			continue
		}
		uuidPath := filepath.Join("/sys/block", holder, "dm/uuid")
		uuid, err := os.ReadFile(uuidPath)
		if err != nil {
			fmt.Fprintf(os.Stderr, "      %s unreadable (%v) -> ignored\n", uuidPath, err)
			continue
		}
		wwid, isMpath := strings.CutPrefix(strings.TrimSpace(string(uuid)), "mpath-")
		if !isMpath || wwid == "" {
			fmt.Fprintf(os.Stderr, "      holder %s is a dm device but not multipath (dm/uuid=%q) -> ignored\n", holder, strings.TrimSpace(string(uuid)))
			continue
		}
		dmName, _ := os.ReadFile(filepath.Join("/sys/block", holder, "dm/name"))
		cleanName := strings.TrimSpace(string(dmName))
		if cleanName != "" {
			cleanName = "/dev/mapper/" + cleanName
		}
		fmt.Fprintf(os.Stderr, "      holder %s is multipath, wwid=%s name=%s\n", holder, wwid, cleanName)
		return strings.ToLower(wwid), cleanName, true
	}
	return "", "", false
}

// stripStrayTopologyLine mirrors stripStrayTopologyLine in
// multipath.collector.go.
func stripStrayTopologyLine(out string) string {
	lines := strings.SplitN(out, "\n", 2)
	if len(lines) < 2 {
		return out
	}
	first := strings.TrimSpace(lines[0])
	if first == "" || multipathHeaderRe.MatchString(first) || multipathHeaderNoAliasRe.MatchString(first) {
		return out
	}
	fmt.Fprintf(os.Stderr, "  stray leading line dropped from multipathd topology output: %q\n", first)
	return lines[1]
}

// runMultipathdTopology mirrors runMultipathdTopology in
// multipath.collector.go, plus stderr tracing.
func runMultipathdTopology() string {
	fmt.Fprintln(os.Stderr, "  trying: /usr/sbin/multipathd show maps topology")
	out, err := runCombinedOutput("/usr/sbin/multipathd show maps topology")
	if strings.Contains(strings.ToLower(out), "need to be root") {
		fmt.Fprintln(os.Stderr, "  'multipathd show maps topology' reports it needs root -> the real collector would stop retrying this for good")
		return ""
	}
	if err != nil {
		fmt.Fprintf(os.Stderr, "  'multipathd show maps topology' failed: %v\n", err)
		return ""
	}
	fmt.Fprintf(os.Stderr, "  'multipathd show maps topology' succeeded (%d bytes of output)\n", len(out))
	return stripStrayTopologyLine(out)
}

// runMultipath mirrors LinuxMultipathCollector.runMultipath exactly, plus
// stderr tracing of which branch was taken.
func runMultipath() (string, bool) {
	if out := runMultipathdTopology(); strings.TrimSpace(out) != "" {
		return out, true
	}

	if _, err := exec.LookPath("multipath"); err != nil {
		fmt.Fprintf(os.Stderr, "  'multipath' binary not found in PATH: %v -> MULTILIN will always be empty on this host\n", err)
		return "", true
	}
	fmt.Fprintln(os.Stderr, "  'multipath' binary found in PATH")

	fmt.Fprintln(os.Stderr, "  trying: multipath -ll")
	out, err := run("multipath -ll")
	if err == nil {
		fmt.Fprintf(os.Stderr, "  'multipath -ll' succeeded (%d bytes of output)\n", len(out))
		return out, true
	}
	fmt.Fprintf(os.Stderr, "  'multipath -ll' failed: %v\n", err)

	if _, sudoErr := exec.LookPath("sudo"); sudoErr != nil {
		fmt.Fprintf(os.Stderr, "  'sudo' binary not found either: %v -> giving up, MULTILIN will be empty\n", sudoErr)
		return "", false
	}

	fmt.Fprintln(os.Stderr, "  trying: sudo -n multipath -ll (non-interactive sudo)")
	out, err = run("sudo -n multipath -ll")
	if err != nil {
		fmt.Fprintf(os.Stderr, "  'sudo -n multipath -ll' also failed: %v\n", err)
		fmt.Fprintln(os.Stderr, "  -> most likely cause: this user needs a NOPASSWD sudo rule for multipath, e.g.:")
		fmt.Fprintln(os.Stderr, "       <agent_user> ALL=(root) NOPASSWD: /usr/sbin/multipath")
		fmt.Fprintln(os.Stderr, "     in /etc/sudoers.d/, otherwise 'sudo -n' refuses to prompt and errors out.")
		return "", false
	}
	fmt.Fprintf(os.Stderr, "  'sudo -n multipath -ll' succeeded (%d bytes of output) - the real collector will remember to use sudo from now on\n", len(out))
	return out, true
}

// parseMultipathOutput mirrors multipath.collector.go's parseMultipathOutput
// exactly, plus stderr tracing of every line's classification.
func parseMultipathOutput(output string) []multipathDevice {
	var devices []multipathDevice
	var current *multipathDevice

	flush := func() {
		if current != nil {
			fmt.Fprintf(os.Stderr, "    flushing device alias=%q wwid=%q dm=%q (%d path line(s), %d policy line(s))\n",
				current.alias, current.wwid, current.dmDevice, len(current.paths), len(current.groupLines)-len(current.paths))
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
			fmt.Fprintf(os.Stderr, "    %q -> new device header (aliased): alias=%s wwid=%s dm=%s\n", trimmed, m[1], m[2], m[3])
			current = &multipathDevice{alias: m[1], wwid: m[2], dmDevice: m[3]}
			continue
		}
		if m := multipathHeaderNoAliasRe.FindStringSubmatch(trimmed); m != nil {
			flush()
			fmt.Fprintf(os.Stderr, "    %q -> new device header (no alias): wwid=alias=%s dm=%s\n", trimmed, m[1], m[2])
			current = &multipathDevice{alias: m[1], wwid: m[1], dmDevice: m[2]}
			continue
		}
		if current == nil {
			fmt.Fprintf(os.Stderr, "    %q -> not a device header and no device open yet -> ignored\n", trimmed)
			continue
		}

		switch {
		case strings.HasPrefix(trimmed, "size="):
			fmt.Fprintf(os.Stderr, "    %q -> attributes line\n", trimmed)
			current.attributes = trimmed
		case strings.Contains(trimmed, "policy="):
			fmt.Fprintf(os.Stderr, "    %q -> policy line\n", trimmed)
			current.groupLines = append(current.groupLines, strings.Trim(trimmed, "|`-+ "))
		default:
			if m := multipathPathRe.FindStringSubmatch(trimmed); m != nil {
				current.groupLines = append(current.groupLines, strings.Trim(trimmed, "|`- "))
				current.memberDisks = append(current.memberDisks, m[1])

				dmState, checker, offlineState := splitPathStatus(m[2])
				status := classifyPathStatus(dmState, checker, offlineState)
				fmt.Fprintf(os.Stderr, "    %q -> path line, member disk=%s dm_state=%q checker=%q offline_state=%q -> %s\n",
					trimmed, m[1], dmState, checker, offlineState, status)
				current.paths = append(current.paths, pathState{
					disk:         m[1],
					dmState:      dmState,
					checker:      checker,
					offlineState: offlineState,
				})
			} else {
				fmt.Fprintf(os.Stderr, "    %q -> unrecognized line under an open device -> ignored (this is a common cause of missing paths if your multipath-tools version formats lines differently)\n", trimmed)
			}
		}
	}
	flush()

	return devices
}

// splitPathStatus mirrors splitPathStatus in multipath.collector.go.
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

// classifyPathStatus mirrors classifyPathStatus in multipath.collector.go.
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

// pathStatusDisplay mirrors pathStatusDisplay in multipath.collector.go.
func pathStatusDisplay(status pathStatus) string {
	if status == pathStatusOKActive || status == pathStatusOKStandby {
		return "OK"
	}
	return string(status)
}

// buildDiskMpathInfo mirrors buildDiskMpathInfo in multipath.collector.go.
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

// classifyMultipathStatus mirrors classifyMultipathStatus in
// multipath.collector.go.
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
		return "ERROR"
	}
	if allGood {
		return "OK"
	}
	return "WARNING"
}

// HealthComponent and the health values mirror myagent/system/shared/health.go.
type HealthComponent struct {
	Status string `json:"status"`
	Reason string `json:"reason"`
}

const (
	HealthOK      = "ok"
	HealthWarning = "warning"
	HealthError   = "error"
	HealthUnknown = "unknown"
)

// buildMultipathHealth mirrors buildMultipathHealth in multipath.collector.go.
// buildMultipathHealth is the multipath health component of the server, the same as
// save_multipath_hs in linux-service.pl: any Critical device -> error, any Warning device
// -> warning, otherwise ok. Devices without parsed paths are skipped, ok when no device is
// left (no multipath on the server), unknown when the multipath topology could not be read.
func buildMultipathHealth(devices []multipathDevice, readable bool) *HealthComponent {
	if !readable {
		return &HealthComponent{Status: HealthUnknown, Reason: "cannot read multipath topology"}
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
		return &HealthComponent{Status: HealthOK, Reason: "no multipath devices"}
	}

	if len(critical) == 0 && len(warning) == 0 {
		return &HealthComponent{Status: HealthOK, Reason: fmt.Sprintf("all %d disks OK", count)}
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
	status := HealthWarning
	if len(critical) > 0 {
		status = HealthError
	}
	return &HealthComponent{Status: status, Reason: strings.Join(parts, "; ")}
}

// buildDiskWWNTopo mirrors buildDiskWWNTopo in multipath.collector.go, plus
// stderr tracing of every disk row.
func buildDiskWWNTopo(mpathInfo map[string]*MpathInfo) (map[string]*DiskWWNEntry, error) {
	output, err := run("/bin/lsblk -P -o NAME,KNAME,TYPE,MOUNTPOINT,WWN")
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

		fmt.Fprintf(os.Stderr, "  disk row NAME=%s KNAME=%s MOUNTPOINT=%s WWN=%s -> disk_wwn_topo[/dev/%s]\n", fields["NAME"], kname, mountpoint, wwn, kname)
		entry := &DiskWWNEntry{Filesystem: mountpoint, WWN: wwn}
		if mpathWWN, mpathName, ok := resolveDiskMpath(kname); ok {
			mp := &MpathInfo{MpathWWN: mpathWWN, MpathName: mpathName}
			if info := mpathInfo[kname]; info != nil {
				mp.PathInfo = info.PathInfo
			}
			fmt.Fprintf(os.Stderr, "    %s is on multipath, mpath_wwn=%s mpath_name=%s path_info=%q\n", kname, mp.MpathWWN, mp.MpathName, mp.PathInfo)
			entry.Mpath = mp
		}
		diskWWNTopo["/dev/"+kname] = entry
	}

	return diskWWNTopo, nil
}

// buildMultipathData mirrors multipath.collector.go's buildMultipathData exactly.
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
	case "OK":
		return "OK"
	case "WARNING":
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
	fmt.Fprintf(os.Stderr, "=== Multipath Collector Debug (uuid=%s) ===\n\n", uuid)

	fmt.Fprintln(os.Stderr, "Step 1: resolving multipath output (mirrors runMultipath in multipath.collector.go)...")
	rawOutput, readable := runMultipath()
	fmt.Fprintln(os.Stderr, "")

	if strings.TrimSpace(rawOutput) == "" {
		fmt.Fprintln(os.Stderr, "=== raw multipath topology output ===")
		fmt.Fprintln(os.Stderr, "(empty)")
	} else {
		fmt.Fprintln(os.Stderr, "=== raw multipath topology output ===")
		fmt.Fprintln(os.Stderr, rawOutput)
	}
	fmt.Fprintln(os.Stderr, "")

	fmt.Fprintln(os.Stderr, "Step 2: parsing multipath output line by line (mirrors parseMultipathOutput)...")
	devices := parseMultipathOutput(rawOutput)
	fmt.Fprintln(os.Stderr, "")

	multipathEntries, multipathMembers := buildMultipathData(devices)
	diskMpathInfo := buildDiskMpathInfo(devices)

	fmt.Fprintln(os.Stderr, "=== Multipath summary ===")
	fmt.Fprintf(os.Stderr, "Devices parsed:         %d\n", len(devices))
	fmt.Fprintf(os.Stderr, "MULTILIN entries:       %d\n", len(multipathEntries))
	fmt.Fprintf(os.Stderr, "Member disks (excluded from disk_table): %d -> %v\n", len(multipathMembers), keysOf(multipathMembers))
	if len(multipathEntries) == 0 {
		fmt.Fprintln(os.Stderr, "")
		fmt.Fprintln(os.Stderr, "WARNING: MULTILIN would NOT be set by the real collector (it only calls")
		fmt.Fprintln(os.Stderr, "SetJsonValue(\"MULTILIN\", ...) when len(multipathEntries) > 0). Common causes:")
		fmt.Fprintln(os.Stderr, "  - 'multipathd'/'multipath' binaries missing on this host (see Step 1 above)")
		fmt.Fprintln(os.Stderr, "  - 'multipath -ll' needs root and sudo isn't configured NOPASSWD for it")
		fmt.Fprintln(os.Stderr, "  - no multipath devices actually configured on this host (empty output is correct/expected then)")
		fmt.Fprintln(os.Stderr, "  - output was produced but in a format the header/path regexes above didn't match")
		fmt.Fprintln(os.Stderr, "    (check the 'unrecognized line' traces above for lines that should have matched)")
		fmt.Fprintln(os.Stderr, "  note: even with no MULTILIN, disk_wwn_topo's mpath_wwn/mpath_name below still come from")
		fmt.Fprintln(os.Stderr, "  sysfs directly and don't depend on this - only path_info needs this step to have worked.")
	}

	multipathHealth := buildMultipathHealth(devices, readable)
	if multipathHealth != nil {
		fmt.Fprintf(os.Stderr, "health_status Multipath component: %s (%s)\n", multipathHealth.Status, multipathHealth.Reason)
	} else {
		fmt.Fprintln(os.Stderr, "health_status: Multipath component not set (no paths parsed this cycle)")
	}
	fmt.Fprintln(os.Stderr, "")

	fmt.Fprintln(os.Stderr, "Step 3: resolving disk_table/disk_space/diskWWNs (mirrors the rest of Collect())...")
	lsblkOut, err := run("lsblk -b -o NAME,SIZE -dn")
	if err != nil {
		fmt.Fprintf(os.Stderr, "ERROR: failed to run 'lsblk -b -o NAME,SIZE -dn': %v\n", err)
		os.Exit(1)
	}

	diskData := make(map[int]DiskInfo)
	lines := strings.Split(strings.TrimSpace(lsblkOut), "\n")
	diskTotal := uint64(0)
	var diskWWNs []string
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
		if strings.HasPrefix(name, "zd") || strings.HasPrefix(name, "sr") {
			if _, err := strconv.Atoi(name[2:]); err == nil {
				fmt.Fprintf(os.Stderr, "  %s -> zfs/optical device, skipped\n", name)
				continue
			}
		}
		if multipathMembers[name] {
			fmt.Fprintf(os.Stderr, "  %s -> is a multipath member disk, excluded from disk_table\n", name)
			continue
		}
		diskData[i] = DiskInfo{DiskSpace: size, PathDisk: name}
		diskTotal += size

		if wwn := getWWN("/dev/" + name); wwn != "" && wwn != "-" && wwn != "unknown" && !seenWWN[wwn] {
			seenWWN[wwn] = true
			diskWWNs = append(diskWWNs, wwn)
		}
		fmt.Fprintf(os.Stderr, "  %s -> disk_table[%d], size=%d\n", name, i, size)
	}

	fmt.Fprintln(os.Stderr, "")
	fmt.Fprintln(os.Stderr, "=== Summary ===")
	fmt.Fprintf(os.Stderr, "disk_table entries: %d\n", len(diskData))
	fmt.Fprintf(os.Stderr, "disk_space total:   %d\n", diskTotal)
	fmt.Fprintf(os.Stderr, "diskWWNs (SetDiskWWNs): %d -> %v\n", len(diskWWNs), diskWWNs)

	fmt.Fprintln(os.Stderr, "")
	fmt.Fprintln(os.Stderr, "Step 4: resolving disk_wwn_topo (mirrors buildDiskWWNTopo in multipath.collector.go)...")
	diskWWNTopo, err := buildDiskWWNTopo(diskMpathInfo)
	if err != nil {
		fmt.Fprintf(os.Stderr, "ERROR: %v\n", err)
		os.Exit(1)
	}
	var onMpath []string
	for disk, entry := range diskWWNTopo {
		if entry.Mpath != nil {
			onMpath = append(onMpath, disk)
		}
	}
	fmt.Fprintf(os.Stderr, "disk_wwn_topo entries: %d, on multipath: %d -> %v\n", len(diskWWNTopo), len(onMpath), onMpath)

	fmt.Fprintln(os.Stderr, "")
	fmt.Fprintln(os.Stderr, "=== MULTILIN (exact payload the agent would send, only if non-empty) ===")
	if len(multipathEntries) > 0 {
		printJSON(multipathEntries)
	} else {
		fmt.Fprintln(os.Stderr, "(not sent - empty)")
	}

	fmt.Fprintln(os.Stderr, "")
	fmt.Fprintln(os.Stderr, "=== disk_table (exact payload the agent would send) ===")
	printJSON(diskData)

	fmt.Fprintln(os.Stderr, "")
	fmt.Fprintln(os.Stderr, "=== disk_wwn_topo (exact payload the agent would send) ===")
	printJSON(diskWWNTopo)

	fmt.Fprintln(os.Stderr, "")
	fmt.Fprintln(os.Stderr, "=== health_status (payload the agent would send when multipath is the only component) ===")
	if multipathHealth != nil {
		printJSON(map[string]any{
			"status":     multipathHealth.Status,
			"data":       "Multipath: " + multipathHealth.Reason,
			"components": map[string]HealthComponent{"Multipath": *multipathHealth},
		})
	} else {
		fmt.Fprintln(os.Stderr, "(not sent - no paths parsed this cycle)")
	}
}

func keysOf(m map[string]bool) []string {
	out := make([]string, 0, len(m))
	for k := range m {
		out = append(out, k)
	}
	return out
}
