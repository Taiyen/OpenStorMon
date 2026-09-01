package linux

import (
	"bufio"
	"fmt"
	"myagent/logger"
	"myagent/model"
	"myagent/system/extendables"
	"os"
	"regexp"
	"strings"
	"time"
)

var psiAvg60Re = regexp.MustCompile(`avg60=([\d.]+)`)

type LinuxPressureCollector struct {
	extendables.SystemUUID
	logger *logger.Logger
}

func (c *LinuxPressureCollector) TryInit() error {
	return nil
}

func (c *LinuxPressureCollector) Collect() (model.ConfigurationMetricsCollection, model.MetricsCollection, []model.Architecture, error) {
	c.logger.Debug("Collecting PSI pressure metrics")

	configurations := model.NewConfigurationMetricsCollection()
	collection := model.NewMetricsCollection()
	metricSet := model.NewMetricSet()

	psiFound := false

	psiFiles := []struct {
		path       string
		someMetric string
		fullMetric string
	}{
		{"/proc/pressure/cpu", "psi_cpu_some", "psi_cpu_full"},
		{"/proc/pressure/io", "psi_io_some", "psi_io_full"},
		{"/proc/pressure/memory", "psi_memory_some", "psi_memory_full"},
	}

	for _, psi := range psiFiles {
		some, full, err := c.parsePSIFile(psi.path)
		if err != nil {
			c.logger.Debug("Skipping PSI file %s: %v", psi.path, err)
			continue
		}

		c.logger.Debug("Parsed %s: some=%s, full=%s", psi.path, some, full)

		if some != "" {
			metricSet.AddMetricValue(psi.someMetric, some)
			psiFound = true
		}
		if full != "" {
			metricSet.AddMetricValue(psi.fullMetric, full)
			psiFound = true
		}
	}

	if psiFound {
		collection.AddEntity(c.UUID, metricSet)
		configurations.SetValue(c.UUID, "psi-stat", fmt.Sprintf("%d", time.Now().Unix()))
		c.logger.Debug("Collected PSI pressure metrics: %v", metricSet)
	} else {
		c.logger.Debug("No PSI pressure data found")
	}

	return configurations, collection, nil, nil
}

func (c *LinuxPressureCollector) parsePSIFile(path string) (some string, full string, err error) {
	file, err := os.Open(path)
	if err != nil {
		return "", "", err
	}
	defer file.Close()

	scanner := bufio.NewScanner(file)
	for scanner.Scan() {
		line := scanner.Text()
		match := psiAvg60Re.FindStringSubmatch(line)
		if match == nil {
			continue
		}

		if strings.HasPrefix(line, "some") {
			some = match[1]
		} else if strings.HasPrefix(line, "full") {
			full = match[1]
		}
	}

	return some, full, scanner.Err()
}

func (c *LinuxPressureCollector) GetEntityType() model.EntityType {
	return model.EntityType(EntityServer)
}

func (c *LinuxPressureCollector) Name() string {
	return "linux_pressure"
}

func NewLinuxPressureCollector(UUID string) *LinuxPressureCollector {
	collector := new(LinuxPressureCollector)
	collector.UUID = UUID
	collector.logger = logger.GetLogger("linux_pressure")
	return collector
}
