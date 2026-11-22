package aix

import (
	"fmt"
	"myagent/logger"
	"myagent/model"
	"myagent/system/extendables"
	"myagent/system/shared"
	"strings"
)

// aixPageSize is the AIX memory page size; `vmstat -v` reports counts in 4K pages.
const aixPageSize = 4096

type AIXMemoryCollector struct {
	extendables.SystemUUID
	logger *logger.Logger
}

func NewAIXMemoryCollector(UUID string) *AIXMemoryCollector {
	return &AIXMemoryCollector{
		SystemUUID: extendables.SystemUUID{UUID: UUID},
		logger:     logger.GetLogger("aix_memory"),
	}
}

func (c *AIXMemoryCollector) TryInit() error {
	return nil
}

func (c *AIXMemoryCollector) GetEntityType() model.EntityType {
	return model.EntityType(EntityServer)
}

func (c *AIXMemoryCollector) Name() string {
	return "aix_memory"
}

func (c *AIXMemoryCollector) Collect() (model.MetricsCollection, []model.Architecture, error) {
	collection := model.NewMetricsCollection()
	var architectures []model.Architecture

	output, err := runCmd("vmstat", "-v")
	if err != nil {
		c.logger.Error("failed to run vmstat -v: %v", err)
		return collection, architectures, fmt.Errorf("vmstat -v failed: %w", err)
	}
	total, free, client, pinned, ok := parseAixVmstatV(string(output))
	if !ok || total <= 0 {
		c.logger.Error("failed to parse vmstat -v output: %s", string(output))
		return collection, architectures, fmt.Errorf("could not parse vmstat -v output")
	}

	// Pinned comes from svmon -G (vmstat's pinned excludes large pages); fall back
	if out, err := runCmd("svmon", "-G"); err == nil {
		if _, _, _, pin, ok := parseSvmonMemory(string(out)); ok {
			pinned = pin
		}
	} else {
		c.logger.Debug("svmon -G unavailable, using vmstat pinned pages: %v", err)
	}

	used := total - free - client
	if used < 0 {
		used = 0
	}

	metrics := map[string]float64{
		"mem_total":    total * aixPageSize,
		"mem_free":     free * aixPageSize,
		"mem_fs_cache": client * aixPageSize,
		"mem_used":     used * aixPageSize,
		"mem2":         pinned * aixPageSize, // AIX: mem2 is pinned memory
	}
	if total > 0 {
		metrics["mem_util"] = used / total * 100.0
		shared.SetServerMemUtil(metrics["mem_util"])
	}

	c.logger.Debug("Collected AIX memory metrics: %v", metrics)

	metricSet := model.NewMetricSet()
	for key, value := range metrics {
		metricSet.AddMetricValue(key, fmt.Sprintf("%.2f", value))
	}
	collection.AddEntity(c.UUID, metricSet)

	return collection, architectures, nil
}

func parseAixVmstatV(output string) (total, free, client, pinned float64, ok bool) {
	for _, line := range strings.Split(output, "\n") {
		fields := strings.Fields(line)
		if len(fields) < 2 {
			continue
		}
		switch strings.Join(fields[1:], " ") {
		case "memory pages":
			total = atof(fields[0])
			ok = true
		case "free pages":
			free = atof(fields[0])
		case "client pages":
			client = atof(fields[0])
		case "pinned pages":
			pinned = atof(fields[0])
		}
	}
	return total, free, client, pinned, ok
}

func parseSvmonMemory(output string) (size, inuse, free, pin float64, ok bool) {
	for _, line := range strings.Split(output, "\n") {
		fields := strings.Fields(line)
		if len(fields) >= 5 && fields[0] == "memory" {
			return atof(fields[1]), atof(fields[2]), atof(fields[3]), atof(fields[4]), true
		}
	}
	return 0, 0, 0, 0, false
}
