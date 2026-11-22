package aix

import (
	"fmt"
	"myagent/logger"
	"myagent/model"
	"myagent/system/extendables"
	"myagent/system/shared"
	"sort"
	"strings"
	"time"
)

const multipathCollectInterval = 20 * time.Minute

type lsdiskPath struct {
	PathStat string `json:"path_stat"`
	PathInfo string `json:"path_info"`
	DiskSize string `json:"disk_size"`
	Label    string `json:"label"`
	Status   string `json:"status"`
	PathProp string `json:"path_prop"`
}

type lsdiskLine struct {
	name       string
	pathID     string
	connection string
	parent     string
	pathStatus string
	status     string
}

type AIXMultipathCollector struct {
	extendables.SystemUUID
	lastRun time.Time
	logger  *logger.Logger
	system  *AIXSystem
}

func NewAIXMultipathCollector(UUID string, system *AIXSystem) *AIXMultipathCollector {
	return &AIXMultipathCollector{
		SystemUUID: extendables.SystemUUID{UUID: UUID},
		logger:     logger.GetLogger("aix_multipath"),
		system:     system,
	}
}

func (c *AIXMultipathCollector) TryInit() error {
	return nil
}

func (c *AIXMultipathCollector) GetEntityType() model.EntityType {
	return model.EntityType(EntityServer)
}

func (c *AIXMultipathCollector) Name() string {
	return "aix_multipath"
}

func (c *AIXMultipathCollector) Collect() (model.ConfigurationMetricsCollection, model.MetricsCollection, []model.Architecture, error) {
	configurations := model.NewConfigurationMetricsCollection()

	if time.Since(c.lastRun) < multipathCollectInterval {
		return configurations, nil, nil, nil
	}
	c.lastRun = time.Now()

	out, err := runCmd("lspath", "-F", "name|path_id|connection|parent|path_status|status")
	if err != nil {
		c.logger.Debug("[aix_multipath] lspath failed: %v", err)
		c.setHealth(configurations, &shared.HealthComponent{Status: shared.HealthUnknown, Reason: "cannot read multipath paths (lspath failed)"})
		return configurations, nil, nil, nil
	}

	// group paths by disk (hdisk), preserving order
	byDisk := make(map[string][]lsdiskLine)
	var order []string
	for _, raw := range strings.Split(string(out), "\n") {
		raw = strings.TrimSpace(raw)
		if raw == "" {
			continue
		}
		f := strings.Split(raw, "|")
		if len(f) < 6 {
			c.logger.Debug("[aix_multipath] unexpected lspath line %q", raw)
			continue
		}
		line := lsdiskLine{
			name:       f[0],
			pathID:     f[1],
			connection: f[2],
			parent:     f[3],
			pathStatus: f[4],
			status:     f[5],
		}
		if _, ok := byDisk[line.name]; !ok {
			order = append(order, line.name)
		}
		byDisk[line.name] = append(byDisk[line.name], line)
	}

	entries := make(map[string]lsdiskPath)
	diskStatus := make(map[string]string, len(order))
	for _, name := range order {
		paths := byDisk[name]

		// disk size in MB
		diskSize := ""
		if s := cachedDiskSizeMB(name); isAllDigits(s) {
			diskSize = s
		} else {
			c.logger.Debug("[aix_multipath] %s: getconf DISK_SIZE failed or unparsable: %q", name, s)
		}

		final := aggregateDiskStatus(paths)
		diskStatus[name] = final

		for _, p := range paths {
			key := c.pathKey(p.parent, p.pathID, entries)
			entries[key] = lsdiskPath{
				PathStat: p.pathStatus,
				PathInfo: p.status,
				DiskSize: diskSize,
				Label:    p.name,
				Status:   final,
				PathProp: p.connection + " , " + p.parent,
			}
			c.logger.Debug("[aix_multipath] %s path %s via %s: key=%s stat=%s info=%s status=%s",
				name, p.pathID, p.parent, key, p.pathStatus, p.status, final)
		}
	}

	if len(entries) > 0 {
		configurations.SetJsonValue(c.UUID, "LSDISK", entries)
		c.logger.Debug("[aix_multipath] LSDISK has %d path entries", len(entries))
	} else {
		c.logger.Debug("[aix_multipath] no paths found for LSDISK")
	}

	c.setHealth(configurations, buildMultipathHealth(diskStatus))

	return configurations, nil, nil, nil
}

func (c *AIXMultipathCollector) setHealth(configurations model.ConfigurationMetricsCollection, component *shared.HealthComponent) {
	if c.system == nil {
		return
	}
	if health := c.system.Health.Set("Multipath", component); health != nil {
		configurations.SetJsonValue(c.UUID, shared.HealthStatusKey, health)
		c.logger.Debug("[aix_multipath] server health status: %+v", health)
	}
}

func buildMultipathHealth(diskStatus map[string]string) *shared.HealthComponent {
	if len(diskStatus) == 0 {
		return &shared.HealthComponent{Status: shared.HealthOK, Reason: "no multipath devices"}
	}
	var critical, warning []string
	for name, status := range diskStatus {
		switch status {
		case "Critical":
			critical = append(critical, name)
		case "Warning":
			warning = append(warning, name)
		}
	}
	if len(critical) == 0 && len(warning) == 0 {
		return &shared.HealthComponent{Status: shared.HealthOK, Reason: fmt.Sprintf("all %d disks OK", len(diskStatus))}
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

func aggregateDiskStatus(paths []lsdiskLine) string {
	okPath, nokPath, okStat, nokStat := 0, 0, 0, 0
	for _, p := range paths {
		if isPathUp(p.pathStatus) {
			okPath++
		}
		if isPathDown(p.pathStatus) {
			nokPath++
		}
		if isPathUp(p.status) {
			okStat++
		}
		if isPathDown(p.status) {
			nokStat++
		}
	}
	switch {
	case okPath >= 1 && okStat >= 1 && nokPath == 0 && nokStat == 0:
		return "OK"
	case okPath == 0 && okStat == 0:
		return "Critical"
	case okPath == nokPath && okStat == nokStat:
		return "Critical"
	case okPath >= 1 && nokPath == 0 && nokStat >= 1:
		return "Critical"
	default:
		return "Warning"
	}
}

func isPathUp(s string) bool {
	return s == "Available" || s == "Enabled"
}

func isPathDown(s string) bool {
	switch s {
	case "Failed", "Disabled", "N/A", "Missing":
		return true
	}
	return false
}

func (c *AIXMultipathCollector) pathKey(parent, pathID string, existing map[string]lsdiskPath) string {
	key := deviceMinor(parent)
	if key == "" {
		key = parent + "_" + pathID
	}
	if _, clash := existing[key]; clash {
		key = key + "_" + pathID
	}
	return key
}

var deviceMinorCache = newTTLCache[string](diskLookupTTL)

// deviceMinor returns the minor number of /dev/<name>, or "". Multipath asks
// for the same few parent adapters once per path, so results are cached.
func deviceMinor(name string) string {
	return deviceMinorCache.get(name, func() string { return readDeviceMinor(name) })
}

func readDeviceMinor(name string) string {
	out, err := runCmd("ls", "-l", "/dev/"+name)
	if err != nil {
		return ""
	}
	line := string(out)
	idx := strings.Index(line, ",")
	if idx == -1 {
		return ""
	}
	rest := strings.TrimSpace(line[idx+1:])
	minor := ""
	for _, r := range rest {
		if r < '0' || r > '9' {
			break
		}
		minor += string(r)
	}
	return minor
}

func isAllDigits(s string) bool {
	if s == "" {
		return false
	}
	for _, r := range s {
		if r < '0' || r > '9' {
			return false
		}
	}
	return true
}
