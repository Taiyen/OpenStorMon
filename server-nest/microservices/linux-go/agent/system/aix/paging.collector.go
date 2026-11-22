package aix

import (
	"fmt"
	"myagent/logger"
	"myagent/model"
	"myagent/system/extendables"
	"strings"
)

const aixPagingIntervalSeconds = 60.0

type AIXPagingCollector struct {
	extendables.SystemUUID
	logger *logger.Logger

	prevPageIns  float64
	prevPageOuts float64
	havePrev     bool
}

func NewAIXPagingCollector(UUID string) *AIXPagingCollector {
	return &AIXPagingCollector{
		SystemUUID: extendables.SystemUUID{UUID: UUID},
		logger:     logger.GetLogger("aix_paging"),
	}
}

func (c *AIXPagingCollector) TryInit() error {
	return nil
}

func (c *AIXPagingCollector) GetEntityType() model.EntityType {
	return model.EntityType(EntityServer)
}

func (c *AIXPagingCollector) Name() string {
	return "aix_paging"
}

func (c *AIXPagingCollector) Collect() (model.MetricsCollection, []model.Architecture, error) {
	collection := model.NewMetricsCollection()
	var architectures []model.Architecture
	metrics := make(map[string]float64)

	// Total paging space (MB) and percent used.
	if out, err := runCmd("lsps", "-s"); err == nil {
		if spaceMB, percent, ok := parseLspsSummary(string(out)); ok {
			metrics["pgs3"] = spaceMB
			metrics["pgs4"] = percent
		} else {
			c.logger.Error("failed to parse lsps -s output: %s", string(out))
		}
	} else {
		c.logger.Error("failed to run lsps -s: %v", err)
	}

	if out, err := runCmd("vmstat", "-s"); err == nil {
		if pageIns, pageOuts, ok := parseVmstatPagingCounters(string(out)); ok {
			if c.havePrev && pageIns >= c.prevPageIns && pageOuts >= c.prevPageOuts {
				metrics["pgs1"] = (pageIns - c.prevPageIns) / aixPagingIntervalSeconds * aixPageSize
				metrics["pgs2"] = (pageOuts - c.prevPageOuts) / aixPagingIntervalSeconds * aixPageSize
			}
			c.prevPageIns = pageIns
			c.prevPageOuts = pageOuts
			c.havePrev = true
		}
	} else {
		c.logger.Debug("vmstat -s unavailable: %v", err)
	}

	if len(metrics) == 0 {
		return collection, architectures, nil
	}

	c.logger.Debug("Collected AIX paging metrics: %v", metrics)

	metricSet := model.NewMetricSet()
	for key, value := range metrics {
		metricSet.AddMetricValue(key, fmt.Sprintf("%.2f", value))
	}
	collection.AddEntity(c.UUID, metricSet)

	return collection, architectures, nil
}

func parseLspsSummary(output string) (spaceMB, percent float64, ok bool) {
	lines := strings.Split(output, "\n")
	for i, line := range lines {
		if !strings.Contains(line, "Total Paging Space") {
			continue
		}
		for j := i + 1; j < len(lines); j++ {
			fields := strings.Fields(lines[j])
			if len(fields) < 2 {
				continue
			}
			spaceMB = atof(strings.TrimSuffix(fields[0], "MB"))
			percent = atof(strings.TrimSuffix(fields[1], "%"))
			return spaceMB, percent, true
		}
	}
	return 0, 0, false
}

// parseVmstatPagingCounters reads the "paging space page ins/outs" counters
// (in 4K pages) from `vmstat -s`.
func parseVmstatPagingCounters(output string) (pageIns, pageOuts float64, ok bool) {
	gotIn, gotOut := false, false
	for _, line := range strings.Split(output, "\n") {
		fields := strings.Fields(line)
		if len(fields) < 2 {
			continue
		}
		switch strings.Join(fields[1:], " ") {
		case "paging space page ins":
			pageIns = atof(fields[0])
			gotIn = true
		case "paging space page outs":
			pageOuts = atof(fields[0])
			gotOut = true
		}
	}
	return pageIns, pageOuts, gotIn && gotOut
}
