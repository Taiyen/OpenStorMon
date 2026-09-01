package zfs

import (
	"fmt"
	"myagent/logger"
	"myagent/model"
	"myagent/system/extendables"
	"os"
	"strconv"
	"strings"
)

// arcCounters holds the raw counter values we read from /proc/spl/kstat/zfs/arcstats.
type arcCounters struct {
	Hits            int64
	IOHits          int64
	Misses          int64
	L2Hits          int64
	L2Misses        int64
	L2Asize         int64 // current total L2ARC allocated size in bytes (gauge)
	L2PrefetchAsize int64 // current prefetch portion of L2ARC in bytes (gauge)
	// HasL2 is true when l2_hits/l2_misses lines were present in the file.
	HasL2 bool
}

type LinuxZFSArcstatCollector struct {
	extendables.SystemUUID
	logger *logger.Logger
	// prev holds the snapshot from the previous collection cycle.
	// nil on first run.
	prev *arcCounters
}

func NewLinuxZFSArcstatCollector(UUID string) *LinuxZFSArcstatCollector {
	return &LinuxZFSArcstatCollector{
		SystemUUID: extendables.SystemUUID{UUID: UUID},
		logger:     logger.GetLogger("zfs_arcstat"),
	}
}

func (c *LinuxZFSArcstatCollector) TryInit() error {
	cmd := zfsArcstatInit()
	if cmd != "" {
		return nil
	}
	return fmt.Errorf("/proc/spl/kstat/zfs/arcstats not available, skipping ZFS arcstat collection")
}

func (c *LinuxZFSArcstatCollector) Collect() (model.ConfigurationMetricsCollection, model.MetricsCollection, []model.Architecture, error) {
	c.logger.Debug("Collecting ZFS arcstat metrics")

	configurations := model.NewConfigurationMetricsCollection()
	collection := model.NewMetricsCollection()

	current, err := readArcCounters()
	if err != nil {
		c.logger.Error("Failed to read arcstats: %v", err)
		return configurations, collection, nil, nil
	}

	prev := c.prev
	c.prev = current

	if prev == nil {
		c.logger.Info("First run — storing baseline, no metrics emitted")
		return configurations, collection, nil, nil
	}

	// Detect counter reset: if any current counter is less than its
	// previous value the kernel module was reloaded or the machine rebooted.
	if current.Hits < prev.Hits || current.IOHits < prev.IOHits || current.Misses < prev.Misses {
		c.logger.Warn("ARC counters reset detected (hits %d→%d), skipping this cycle",
			prev.Hits, current.Hits)
		return configurations, collection, nil, nil
	}
	if current.HasL2 && prev.HasL2 {
		if current.L2Hits < prev.L2Hits || current.L2Misses < prev.L2Misses {
			c.logger.Warn("L2ARC counters reset detected, skipping this cycle")
			return configurations, collection, nil, nil
		}
	}

	// Compute deltas
	dHits := current.Hits - prev.Hits
	dIOHits := current.IOHits - prev.IOHits
	dMisses := current.Misses - prev.Misses
	total := dHits + dIOHits + dMisses

	metricSet := model.NewMetricSet()

	if total > 0 {
		hitPct := float64(dHits) / float64(total) * 100.0
		iohPct := float64(dIOHits) / float64(total) * 100.0
		missPct := float64(dMisses) / float64(total) * 100.0

		metricSet.AddMetricValue("hit_percent", fmt.Sprintf("%.2f", hitPct))
		metricSet.AddMetricValue("ioh_percent", fmt.Sprintf("%.2f", iohPct))
		metricSet.AddMetricValue("miss_percent", fmt.Sprintf("%.2f", missPct))

		c.logger.Debug("ARC: hits=%d iohits=%d misses=%d → hit=%.1f%% ioh=%.1f%% miss=%.1f%%",
			dHits, dIOHits, dMisses, hitPct, iohPct, missPct)
	} else {
		c.logger.Debug("ARC: no activity this interval (total delta = 0)")
		metricSet.AddMetricValue("hit_percent", "0")
		metricSet.AddMetricValue("ioh_percent", "0")
		metricSet.AddMetricValue("miss_percent", "0")
	}

	if current.HasL2 && prev.HasL2 {
		dL2Hits := current.L2Hits - prev.L2Hits
		dL2Misses := current.L2Misses - prev.L2Misses
		l2Total := dL2Hits + dL2Misses

		if l2Total > 0 {
			l2HitPct := float64(dL2Hits) / float64(l2Total) * 100.0
			l2MissPct := float64(dL2Misses) / float64(l2Total) * 100.0

			metricSet.AddMetricValue("l2hit_percent", fmt.Sprintf("%.2f", l2HitPct))
			metricSet.AddMetricValue("l2miss_percent", fmt.Sprintf("%.2f", l2MissPct))

			c.logger.Debug("L2ARC: hits=%d misses=%d → hit=%.1f%% miss=%.1f%%",
				dL2Hits, dL2Misses, l2HitPct, l2MissPct)
		} else {
			metricSet.AddMetricValue("l2hit_percent", "100")
			metricSet.AddMetricValue("l2miss_percent", "0")
		}

		// l2miss_pref: percentage of L2ARC occupied by prefetch data.
		// l2_asize and l2_prefetch_asize are gauges (current byte sizes),
		// so this is a point-in-time ratio, not a delta.
		if current.L2Asize > 0 {
			l2MissPref := float64(current.L2PrefetchAsize) / float64(current.L2Asize) * 100.0
			metricSet.AddMetricValue("l2miss_pref", fmt.Sprintf("%.2f", l2MissPref))
			c.logger.Debug("L2ARC prefetch ratio: %d / %d = %.1f%%",
				current.L2PrefetchAsize, current.L2Asize, l2MissPref)
		} else {
			metricSet.AddMetricValue("l2miss_pref", "0")
		}
	}

	collection.AddEntity(c.UUID, metricSet)

	return configurations, collection, nil, nil
}

// readArcCounters reads /proc/spl/kstat/zfs/arcstats and extracts the
// counters we need. The file format is:
//
//	name                            type data
//	hits                            4    25392975
//	iohits                          4    51
//	misses                          4    3866540
//	l2_hits                         4    0
//	l2_misses                       4    0
func readArcCounters() (*arcCounters, error) {
	data, err := os.ReadFile("/proc/spl/kstat/zfs/arcstats")
	if err != nil {
		return nil, fmt.Errorf("failed to read arcstats: %w", err)
	}

	counters := &arcCounters{}
	foundL2Hits := false
	foundL2Misses := false

	for _, line := range strings.Split(string(data), "\n") {
		fields := strings.Fields(line)
		if len(fields) < 3 {
			continue
		}
		name := fields[0]
		valStr := fields[2]

		val, err := strconv.ParseInt(valStr, 10, 64)
		if err != nil {
			continue
		}

		switch name {
		case "hits":
			counters.Hits = val
		case "iohits":
			counters.IOHits = val
		case "misses":
			counters.Misses = val
		case "l2_hits":
			counters.L2Hits = val
			foundL2Hits = true
		case "l2_misses":
			counters.L2Misses = val
			foundL2Misses = true
		case "l2_asize":
			counters.L2Asize = val
		case "l2_prefetch_asize":
			counters.L2PrefetchAsize = val
		}
	}

	counters.HasL2 = foundL2Hits && foundL2Misses

	return counters, nil
}

func (c *LinuxZFSArcstatCollector) GetEntityType() model.EntityType {
	return model.EntityType(EntityServer)
}

func (c *LinuxZFSArcstatCollector) Name() string {
	return "zfs_arcstat"
}
