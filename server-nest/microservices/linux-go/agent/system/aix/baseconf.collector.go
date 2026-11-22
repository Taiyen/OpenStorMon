package aix

import (
	"fmt"
	"myagent/logger"
	"myagent/model"
	"myagent/system/extendables"
	"strconv"
	"strings"
	"time"
)

// diskInfo is one entry of the disk_table configuration property.
type diskInfo struct {
	WwnId     string `json:"wwn_id"`
	PathDisk  string `json:"path_disk"`
	DiskSpace int64  `json:"disk_space"`
}

// AIXBaseconfCollector collects AIX configuration properties (hostname, CPU
// frequency, SMT threads, uptime and the physical disk table), mirroring the
// classic lpar2rrd agent. Values are stored under the "server" entity as item
// properties (scalars via SetValue, disk_table as JSON via SetJsonValue).
type AIXBaseconfCollector struct {
	extendables.SystemUUID
	firstRun bool
	logger   *logger.Logger
	system   *AIXSystem
}

func NewAIXBaseconfCollector(UUID string, system *AIXSystem) *AIXBaseconfCollector {
	return &AIXBaseconfCollector{
		SystemUUID: extendables.SystemUUID{UUID: UUID},
		firstRun:   true,
		logger:     logger.GetLogger("aix_baseconf"),
		system:     system,
	}
}

func (c *AIXBaseconfCollector) TryInit() error {
	return nil
}

func (c *AIXBaseconfCollector) GetEntityType() model.EntityType {
	return model.EntityType(EntityServer)
}

func (c *AIXBaseconfCollector) Name() string {
	return "aix_baseconf"
}

func (c *AIXBaseconfCollector) Collect() (model.ConfigurationMetricsCollection, model.MetricsCollection, []model.Architecture, error) {
	configurations := model.NewConfigurationMetricsCollection()

	// configuration rarely changes; collect on start and every 15 minutes
	if c.firstRun || time.Now().Minute()%15 == 0 {
		c.logger.Debug("starting configuration collection (firstRun=%v) for uuid=%s", c.firstRun, c.UUID)
		c.collectHostname(&configurations)
		c.collectCpuMhz(&configurations)
		c.collectSmt(&configurations)
		c.collectUptime(&configurations)
		c.collectDiskTable(&configurations)
		c.collectAdapters(&configurations)
		c.firstRun = false
		c.logger.Debug("finished configuration collection: %v", configurations)
	} else {
		c.logger.Debug("skipping configuration collection this cycle (not firstRun, minute=%d)", time.Now().Minute())
	}

	return configurations, nil, nil, nil
}

func (c *AIXBaseconfCollector) collectHostname(configurations *model.ConfigurationMetricsCollection) {
	if out, err := runCmd("uname", "-n"); err == nil {
		hostname := strings.TrimSpace(string(out))
		configurations.SetValue(c.UUID, "hostname", hostname)
		c.logger.Debug("hostname=%q", hostname)
	} else {
		c.logger.Debug("uname -n failed: %v", err)
	}
}

// collectCpuMhz reads the processor frequency (Hz) from the first processor
// device and stores it as MHz.
func (c *AIXBaseconfCollector) collectCpuMhz(configurations *model.ConfigurationMetricsCollection) {
	proc := "proc0"
	if out, err := runCmd("lsdev", "-Cc", "processor", "-F", "name"); err == nil {
		if fields := strings.Fields(string(out)); len(fields) > 0 {
			proc = fields[0]
		}
	}
	c.logger.Debug("using processor device %q for frequency", proc)

	out, err := runCmd("lsattr", "-El", proc, "-a", "frequency", "-F", "value")
	if err != nil {
		c.logger.Debug("lsattr frequency failed: %v", err)
		return
	}
	hz, err := strconv.ParseFloat(strings.TrimSpace(string(out)), 64)
	if err != nil || hz <= 0 {
		c.logger.Debug("could not parse cpu frequency: %q", string(out))
		return
	}
	mhz := fmt.Sprintf("%.2f", hz/1_000_000.0)
	configurations.SetValue(c.UUID, "cpu_mhz", mhz)
	c.logger.Debug("cpu_mhz=%s (%.0f Hz)", mhz, hz)
}

// collectSmt reads the number of SMT threads per processor from smtctl.
func (c *AIXBaseconfCollector) collectSmt(configurations *model.ConfigurationMetricsCollection) {
	out, err := runCmd("smtctl")
	if err != nil {
		c.logger.Debug("smtctl failed: %v", err)
		return
	}
	text := string(out)

	smt := 0
	for _, line := range strings.Split(text, "\n") {
		// e.g. "proc0 has 8 SMT threads."
		if strings.Contains(line, "SMT threads") {
			fields := strings.Fields(line)
			for i, f := range fields {
				if f == "has" && i+1 < len(fields) {
					if n, err := strconv.Atoi(fields[i+1]); err == nil {
						smt = n
					}
				}
			}
			if smt > 0 {
				break
			}
		}
	}
	if smt == 0 && strings.Contains(text, "SMT is currently disabled") {
		smt = 1
	}
	if smt > 0 {
		configurations.SetValue(c.UUID, "smt", strconv.Itoa(smt))
		c.logger.Debug("smt=%d", smt)
	} else {
		c.logger.Debug("could not determine smt from smtctl output")
	}
}

func (c *AIXBaseconfCollector) collectUptime(configurations *model.ConfigurationMetricsCollection) {
	out, err := runCmd("uptime")
	if err != nil {
		c.logger.Debug("uptime failed: %v", err)
		return
	}
	text := string(out)
	idx := strings.Index(text, "up ")
	if idx == -1 {
		c.logger.Debug("uptime output has no 'up ' marker: %q", strings.TrimSpace(text))
		return
	}
	rest := text[idx+len("up "):]
	if comma := strings.Index(rest, ","); comma != -1 {
		rest = rest[:comma]
	}
	if uptime := strings.TrimSpace(rest); uptime != "" {
		configurations.SetValue(c.UUID, "uptime", uptime)
		c.logger.Debug("uptime=%q", uptime)
	}
}

func (c *AIXBaseconfCollector) collectDiskTable(configurations *model.ConfigurationMetricsCollection) {
	out, err := runCmd("lsdev", "-C", "-c", "disk")
	if err != nil {
		c.logger.Debug("lsdev -Cc disk failed: %v", err)
		return
	}

	disks := make(map[string]diskInfo)
	seenWWN := make(map[string]bool)
	var diskWWNs []string
	for _, line := range strings.Split(string(out), "\n") {
		fields := strings.Fields(line)
		if len(fields) == 0 {
			continue
		}
		name := fields[0]
		if !strings.HasPrefix(name, "hdisk") {
			continue
		}
		if strings.Contains(line, "SAS Disk Drive") || strings.Contains(line, "Virtual SCSI") {
			c.logger.Debug("skipping local/virtual disk %q", name)
			continue
		}

		info := diskInfo{PathDisk: name}

		// size: getconf DISK_SIZE returns MB
		size := cachedDiskSizeMB(name)
		if mb, err := strconv.ParseInt(size, 10, 64); err == nil {
			info.DiskSpace = mb * 1024 * 1024
		} else {
			c.logger.Debug("%s: getconf DISK_SIZE failed or unparsable: %q", name, size)
		}

		// wwn / volume id via the classic get_uuid cascade (lscfg + odmget)
		if uuid, _ := cachedDiskUUID(name); uuid != "" {
			info.WwnId = uuid
			if !seenWWN[uuid] {
				seenWWN[uuid] = true
				diskWWNs = append(diskWWNs, uuid)
			}
		} else {
			c.logger.Debug("%s: could not resolve volume id", name)
		}

		key := c.diskKey(name)
		disks[key] = info
		c.logger.Debug("disk %s: key=%s wwn_id=%q disk_space=%d", name, key, info.WwnId, info.DiskSpace)
	}

	if c.system != nil {
		c.system.SetBaseconfDiskWWNs(diskWWNs)
	}

	if len(disks) > 0 {
		configurations.SetJsonValue(c.UUID, "disk_table", disks)
		c.logger.Debug("disk_table has %d entries", len(disks))
	} else {
		c.logger.Debug("no disks found for disk_table")
	}
}

func (c *AIXBaseconfCollector) collectAdapters(configurations *model.ConfigurationMetricsCollection) {
	out, err := runCmd("lscfg")
	if err != nil {
		c.logger.Debug("lscfg failed: %v", err)
		return
	}

	adapters := make(map[string]string)
	for _, line := range strings.Split(string(out), "\n") {
		fields := strings.Fields(line)

		// find the "entN" field, the location code is the field right after it
		entIdx := -1
		for i, f := range fields {
			if isEntName(f) {
				entIdx = i
				break
			}
		}
		if entIdx == -1 || entIdx+1 >= len(fields) {
			continue
		}
		ent := fields[entIdx]
		location := fields[entIdx+1]
		// location codes look like "U78DB.ND0.WZS04UU-P0-C7-T0"
		if !strings.Contains(location, "-") {
			continue
		}
		adapters[location] = ent
		c.logger.Debug("adapter %s -> %s", location, ent)
	}

	if len(adapters) > 0 {
		configurations.SetJsonValue(c.UUID, "adapter", adapters)
		c.logger.Debug("adapter map has %d entries", len(adapters))
	} else {
		c.logger.Debug("no ethernet adapters found for adapter map")
	}
}

// isEntName reports whether s is an ethernet adapter name like "ent0".
func isEntName(s string) bool {
	if !strings.HasPrefix(s, "ent") || len(s) == 3 {
		return false
	}
	for _, r := range s[3:] {
		if r < '0' || r > '9' {
			return false
		}
	}
	return true
}

// diskKey returns the device minor number of /dev/<name> as the disk_table key,
// falling back to the disk name if it cannot be determined.
func (c *AIXBaseconfCollector) diskKey(name string) string {
	if minor := deviceMinor(name); minor != "" {
		return minor
	}
	return name
}
