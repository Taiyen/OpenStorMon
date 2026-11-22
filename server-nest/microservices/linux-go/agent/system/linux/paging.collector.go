package linux

import (
	"fmt"
	"myagent/logger"
	"myagent/model"
	"myagent/system/extendables"
	"myagent/system/shared"
	"myagent/utils"
	"os/exec"
	"strconv"
	"strings"
	"time"
)

type LinuxMemoryPagingCollector struct {
	memoryMetricLabelMap map[string]string
	pagingMetricLabelMap map[string]string
	extendables.SystemUUID
	prev   *PgsSnapshot
	logger *logger.Logger
}

func (c *LinuxMemoryPagingCollector) TryInit() error {
	return nil
}

type PgsSnapshot struct {
	Timestamp   time.Time
	CounterVals PgsCounter
}

type PgsCounter struct {
	Pgs1 float64
	Pgs2 float64
}

func (cur *PgsCounter) Diff(prev *PgsCounter) PgsCounter {
	return PgsCounter{
		Pgs1: cur.Pgs1 - prev.Pgs1,
		Pgs2: cur.Pgs2 - prev.Pgs2,
	}
}

func (cur *PgsCounter) DidCounterReset(prev *PgsCounter) bool {
	return cur.Pgs1 < prev.Pgs1 || cur.Pgs2 < prev.Pgs2
}

func (c *LinuxMemoryPagingCollector) Collect() (model.ConfigurationMetricsCollection, model.MetricsCollection, []model.Architecture, error) {
	c.logger.Debug("Collecting Memory and Paging metrics")
	collection := model.NewMetricsCollection()
	configuration := model.NewConfigurationMetricsCollection()
	metrics := make(map[string]float64)

	cmd := exec.Command("cat", "/proc/meminfo")
	output, err := cmd.Output()
	if err == nil {
		lines := strings.Split(string(output), "\n")
		for _, line := range lines {
			linesSplit := strings.Fields(line)
			if len(linesSplit) < 2 {
				continue
			}
			if val, ok := c.memoryMetricLabelMap[linesSplit[0]]; ok {
				stat, err := strconv.ParseFloat(linesSplit[1], 64)
				if err != nil {
					c.logger.Error("failed to parse stat %s: %v", linesSplit[1], err)
					continue
				}
				metrics[val] = stat
			}
		}
	} else {
		c.logger.Error("failed to collect Memory metrics: %v", err)
		return configuration, collection, nil, nil
	}

	c.logger.Debug("Raw Memory metrics: %v", metrics)

	cache := metrics["mem_cached"] + metrics["mem_buffer"]
	metrics["mem2"] = (metrics["mem_total"] - metrics["mem_free"]) * 1024.0
	metrics["mem_used"] = (metrics["mem_total"] - metrics["mem_free"] - cache) * 1024.0
	metrics["mem_fs_cache"] = cache * 1024.0
	metrics["mem_total"] = metrics["mem_total"] * 1024.0
	metrics["mem_free"] = metrics["mem_free"] * 1024.0
	metrics["mem_util"] = (metrics["mem_used"] / metrics["mem_total"]) * 100.0

	shared.SetServerMemUtil(metrics["mem_util"])

	c.logger.Debug("Calculated Memory metrics: %v", metrics)

	if swap_total, ok := metrics["total_swap"]; ok {
		if swap_used, ok2 := metrics["free_swap"]; ok2 {

			c.logger.Debug("Raw Swap metrics: total_swap=%f, free_swap=%f", swap_total, swap_used)
			pg_used := swap_total - swap_used
			metrics["pgs3"] = swap_total / 1024.0
			metrics["pgs4"] = (pg_used * 100.0) / swap_total
			metrics["pg_used"] = pg_used
			c.logger.Debug("Calculated Swap metrics: pgs3=%f, pgs4=%f, pg_used=%f", metrics["pgs3"], metrics["pgs4"], metrics["pg_used"])
		}
	}

	delete(metrics, "mem_buffer")
	delete(metrics, "mem_cached")

	//rest paging metrics
	cmd = exec.Command("cat", "/proc/vmstat")
	output, err = cmd.Output()
	if err == nil {
		lines := strings.Split(string(output), "\n")
		snapshot := PgsSnapshot{
			Timestamp: time.Now(),
		}
		for _, line := range lines {
			linesSplit := strings.Fields(line)
			if len(linesSplit) < 2 {
				continue
			}
			if val, ok := c.pagingMetricLabelMap[linesSplit[0]]; ok {
				stat, err := strconv.ParseFloat(linesSplit[1], 64)
				if err != nil {
					c.logger.Error("failed to parse stat %s: %v", linesSplit[1], err)
					continue
				}
				c.logger.Debug("Parsed paging metric: %s=%f", val, stat)
				if val == "pgs1" {
					snapshot.CounterVals.Pgs1 = stat
				} else if val == "pgs2" {
					snapshot.CounterVals.Pgs2 = stat
				}
			}
		}
		if c.prev != nil {
			if snapshot.CounterVals.DidCounterReset(&c.prev.CounterVals) {
				//skip this interval
			} else {
				diff := snapshot.CounterVals.Diff(&c.prev.CounterVals)
				intervalSeconds := 60.0 //snapshot.Timestamp.Sub(c.prev.Timestamp).Seconds()
				c.logger.Debug("Calculating paging metrics: diff=%v, intervalSeconds=%.2f", diff, intervalSeconds)
				if intervalSeconds > 0 {
					metrics["pgs1"] = (diff.Pgs1 / intervalSeconds) * 4096.0
					metrics["pgs2"] = (diff.Pgs2 / intervalSeconds) * 4096.0
					c.logger.Debug("Calculated paging metrics: pgs1=%f, pgs2=%f", metrics["pgs1"], metrics["pgs2"])
				}
			}
		}
		c.prev = &snapshot
		c.logger.Debug("Saving current paging snapshot: %v", c.prev)
	} else {
		c.logger.Error("failed to collect Memory metrics: %v", err)
	}

	if value, exists := metrics["mem_total"]; exists {
		configuration.SetValue(c.UUID, "mem_total", fmt.Sprintf("%.0f", value))
	}

	if value, exists := metrics["pgs4"]; exists {
		configuration.SetValue(c.UUID, "pgs", fmt.Sprintf("%.2f", value))
	}

	metricSet := model.NewMetricSet()
	for key, value := range metrics {
		metricSet.AddMetricValue(key, fmt.Sprintf("%.2f", value))
	}
	collection.AddEntity(c.UUID, metricSet)

	return configuration, collection, nil, nil
}

func (c *LinuxMemoryPagingCollector) GetEntityType() model.EntityType {
	return model.EntityType(EntityServer)
}

func (c *LinuxMemoryPagingCollector) Name() string {
	return "linux_memory_paging"
}

func NewLinuxMemoryPagingCollector(UUID string) *LinuxMemoryPagingCollector {
	collector := new(LinuxMemoryPagingCollector)
	collector.UUID = UUID
	collector.memoryMetricLabelMap = map[string]string{
		"MemTotal:":     "mem_total",
		"MemFree:":      "mem_free",
		"MemAvailable:": "mem_available",
		"Buffers:":      "mem_buffer",
		"Cached:":       "mem_cached",
		"Shmem:":        "mem_shared",
		"SwapTotal:":    "total_swap",
		"SwapFree:":     "free_swap",
	}
	collector.pagingMetricLabelMap = map[string]string{
		"pswpin":  "pgs1",
		"pswpout": "pgs2",
	}
	collector.logger = logger.GetLogger("linux_memory_paging")
	return collector
}

// LinuxPgsDeviceCollector collects per-device swap (paging) usage. Each swap device
// becomes its own architecture item (subsystem "pgs_device") parented to the server,
// mirroring the old Perl agent's pgs_usage_device handling.
type LinuxPgsDeviceCollector struct {
	extendables.SystemUUID
	logger           *logger.Logger
	unavailableSince time.Time // zero when available; set on first swapon failure
}

func NewLinuxPgsDeviceCollector(UUID string) *LinuxPgsDeviceCollector {
	return &LinuxPgsDeviceCollector{
		SystemUUID: extendables.SystemUUID{UUID: UUID},
		logger:     logger.GetLogger("linux_pgs_device"),
	}
}

func (c *LinuxPgsDeviceCollector) TryInit() error {
	return nil
}

func (c *LinuxPgsDeviceCollector) GetEntityType() model.EntityType {
	return model.EntityType(EntityPgsDevice)
}

func (c *LinuxPgsDeviceCollector) Name() string {
	return "linux_pgs_device"
}

func (c *LinuxPgsDeviceCollector) Collect() (model.ConfigurationMetricsCollection, model.MetricsCollection, []model.Architecture, error) {
	configuration := model.NewConfigurationMetricsCollection()
	collection := model.NewMetricsCollection()
	var architectures []model.Architecture

	// columns: NAME TYPE SIZE USED PRIO (sizes in bytes, no header)
	// swapon may not be installed on all devices — suppress after first failure, retry once per day
	if !c.unavailableSince.IsZero() && time.Since(c.unavailableSince) < 24*time.Hour {
		return configuration, collection, architectures, nil
	}

	output, err := utils.ExecuteCmdCommand("swapon --show --bytes --noheadings")
	if err != nil {
		if c.unavailableSince.IsZero() {
			c.logger.Error("swapon not available on this device, will retry in 24h: %v", err)
		} else {
			c.logger.Info("swapon still not available on this device, will retry in 24h")
		}
		c.unavailableSince = time.Now()
		return configuration, collection, architectures, nil
	}
	c.unavailableSince = time.Time{} // reset if it becomes available again

	for _, line := range strings.Split(output, "\n") {
		fields := strings.Fields(line)
		if len(fields) < 4 {
			continue
		}
		dev := fields[0]
		size, errSize := strconv.ParseFloat(fields[2], 64)
		used, errUsed := strconv.ParseFloat(fields[3], 64)
		if errSize != nil || errUsed != nil || size == 0 {
			continue
		}

		usagePercent := (used / size) * 100.0
		if usagePercent < 0 {
			usagePercent = 0
		}

		// unique item id per device, matching the old agent: <serverUUID>_<md5("Linux"+dev)[:10]>
		uuid := fmt.Sprintf("%s_%s", c.UUID, strings.ToLower(utils.CreateHashKey("Linux"+dev)))

		metricSet := model.NewMetricSet()
		metricSet.AddMetricValue("paging_usage_percent", fmt.Sprintf("%.2f", usagePercent))
		collection.AddEntity(uuid, metricSet)

		configuration.SetValue(uuid, "pgs_device", dev)

		arch := model.NewBasicArchitecture(uuid, dev, "linux", "pgs_device", "linux")
		arch.AddParent(c.UUID)
		architectures = append(architectures, arch)
	}

	return configuration, collection, architectures, nil
}
