package linux

import (
	"fmt"
	"myagent/logger"
	"myagent/model"
	"myagent/system/extendables"
	"myagent/utils"
	"regexp"
	"strconv"
	"strings"
	"time"
)

type LinuxIOStatCollector struct {
	extendables.SystemUUID
	prev *IOStatSnapshot
	logger *logger.Logger
}

func NewLinuxIOStatCollector(UUID string) *LinuxIOStatCollector {
	return &LinuxIOStatCollector{
		SystemUUID: extendables.SystemUUID{UUID: UUID},
		logger:     logger.GetLogger("linux_iostat"),
	}
}

func (c *LinuxIOStatCollector) TryInit() error {
	return nil
}

type IOStatSnapshot struct {
	Timestamp time.Time
	PerDisk   map[string]DiskCounters
}

type DiskCounters struct {
	IOPSRead     float64
	IOPSWrite    float64
	SectorsRead  float64
	SectorsWrite float64
	MSRead       float64
	MSWrite      float64
}

func (beforeDc *DiskCounters) Diff(afterDc *DiskCounters) DiskCounters {
	return DiskCounters{
		IOPSRead:     afterDc.IOPSRead - beforeDc.IOPSRead,
		IOPSWrite:    afterDc.IOPSWrite - beforeDc.IOPSWrite,
		SectorsRead:  afterDc.SectorsRead - beforeDc.SectorsRead,
		SectorsWrite: afterDc.SectorsWrite - beforeDc.SectorsWrite,
		MSRead:       afterDc.MSRead - beforeDc.MSRead,
		MSWrite:      afterDc.MSWrite - beforeDc.MSWrite,
	}
}

func (now *DiskCounters) DidCounterReset(before *DiskCounters) bool {
	return now.IOPSRead < before.IOPSRead ||
		now.IOPSWrite < before.IOPSWrite ||
		now.MSRead < before.MSRead ||
		now.MSWrite < before.MSWrite ||
		now.SectorsRead < before.SectorsRead ||
		now.SectorsWrite < before.SectorsWrite
}

func (c *LinuxIOStatCollector) takeSnapshot() (*IOStatSnapshot, error) {
	stats, err := utils.ExecuteAndParse("vmstat -d", c.FormatVmStatCmd)
	if err != nil {
		c.logger.Error("Failed to execute vmstat -d command: %w", err)
		return nil, err
	}

	snap := &IOStatSnapshot{
		Timestamp: time.Now(),
		PerDisk:   make(map[string]DiskCounters),
	}

	for _, s := range stats {
		snap.PerDisk[s.Device] = DiskCounters{
			IOPSRead:     s.IOPSRead,
			IOPSWrite:    s.IOPSWrite,
			SectorsRead:  s.SectorsRead,
			SectorsWrite: s.SectorsWrite,
			MSRead:       s.MSRead,
			MSWrite:      s.MSWrite,
		}
	}
	c.logger.Debug("Took IO stat snapshot at %s, length: %d", snap.Timestamp.Format(time.RFC3339), len(snap.PerDisk))
	return snap, nil
}

func (c *LinuxIOStatCollector) GetHwSectorSize(diskName string) float64 {
	cmd, err := utils.ExecuteCmdCommand("cat /sys/block/" + diskName + "/queue/hw_sector_size")
	if err != nil {
		return 512
	}
	return parseUint32Sector(cmd)
}

func parseUint32Sector(s string) float64 {
	var value float64
	parsedValue, err := strconv.ParseUint(s, 10, 32)
	if err != nil {
		return 512
	}
	value = float64(uint32(parsedValue))
	return value
}

func (c *LinuxIOStatCollector) Collect() (model.ConfigurationMetricsCollection, model.MetricsCollection, []model.Architecture, error) {
	//iostat data now minus iostat data 60 seconds ago

	if c.prev == nil {
		snap, err := c.takeSnapshot()
		if err != nil {
			c.logger.Error("Failed to take initial IO stat snapshot: %w", err)
			return nil, nil, nil, err
		}
		c.prev = snap
		//return empty collection on first run
		return model.NewConfigurationMetricsCollection(), model.NewMetricsCollection(), nil, nil
	}

	//take current snapshot
	currentSnap, err := c.takeSnapshot()
	if err != nil {
		c.logger.Error("Failed to take current IO stat snapshot: %w", err)
		return nil, nil, nil, err
	}

	var total_iops_read, total_iops_write float64 = 0, 0
	var data_read_res, latency_read_res, data_write_res, latency_write_res, data_total_read, data_total_write float64 = 0, 0, 0, 0, 0, 0

	//calculate deltas
	collection := model.NewMetricsCollection()
	configurations := model.NewConfigurationMetricsCollection()

	intervalSeconds := currentSnap.Timestamp.Sub(c.prev.Timestamp).Seconds()
	for device, currCounters := range currentSnap.PerDisk {
		if prevCounters, exists := c.prev.PerDisk[device]; exists {
			if currCounters.DidCounterReset(&prevCounters) {
				c.logger.Debug("Counter reset detected for device %s, skipping this interval", device)
				//skip this device for this interval
				continue
			}
			diff := prevCounters.Diff(&currCounters)
			c.logger.Debug("Device: %s, Diff: %+v", device, diff)
			hwSectorSize := c.GetHwSectorSize(device)
			data_read_res = diff.SectorsRead * float64(hwSectorSize)
			data_write_res = diff.SectorsWrite * float64(hwSectorSize)

			//iops * ms latency
			//iops_readxms_read := diff.IOPSRead * diff.MSRead
			//iops_writexms_write := diff.IOPSWrite * diff.MSWrite

			//latency counting
			//total_read += iops_readxms_read
			//total_write += iops_writexms_write
			data_total_read += data_read_res
			data_total_write += data_write_res

			//add to res
			total_iops_read += diff.IOPSRead
			total_iops_write += diff.IOPSWrite
			latency_read_res += diff.MSRead
			latency_write_res += diff.MSWrite
		}
	}

	c.logger.Debug("Total IOPS Read: %f, Total IOPS Write: %f", total_iops_read, total_iops_write)
	c.logger.Debug("Total Latency Read: %f, Total Latency Write: %f", latency_read_res, latency_write_res)

	if total_iops_read > 0 {
    latency_read_res = latency_read_res / total_iops_read
	}

	if total_iops_write > 0 {
			latency_write_res = latency_write_res / total_iops_write
	}

	c.logger.Debug("Average Latency Read: %f ms, Average Latency Write: %f ms", latency_read_res, latency_write_res)

	metricSet := model.NewMetricSet()
	metricSet.AddMetricValue("read_data", strconv.FormatFloat(data_total_read/float64(intervalSeconds), 'f', 2, 64))
	metricSet.AddMetricValue("write_data", strconv.FormatFloat(data_total_write/float64(intervalSeconds), 'f', 2, 64))
	metricSet.AddMetricValue("read_iops", strconv.FormatFloat(total_iops_read/float64(intervalSeconds), 'f', 2, 64))
	metricSet.AddMetricValue("write_iops", strconv.FormatFloat(total_iops_write/float64(intervalSeconds), 'f', 2, 64))
	metricSet.AddMetricValue("read_latency", strconv.FormatFloat(latency_read_res, 'f', -1, 64))
	metricSet.AddMetricValue("write_latency", strconv.FormatFloat(latency_write_res, 'f', -1, 64))
	collection.AddEntity(c.UUID, metricSet)

	//update previous snapshot
	c.prev = currentSnap

	configurations.SetValue(c.UUID, "disk-total", fmt.Sprintf("%d", time.Now().Unix()))

	c.logger.Debug("Collected IO stat metrics: %v", metricSet)
	return configurations, collection, nil, nil
}

type ParsedIOStat struct {
	Device       string
	IOPSRead     float64
	IOPSWrite    float64
	SectorsRead  float64
	SectorsWrite float64
	MSRead       float64
	MSWrite      float64
}

func parsefloat64(s string) float64 {
	var value float64
	value, err := strconv.ParseFloat(s, 64)
	if err != nil {
		return 0
	}
	return value
}

func (c *LinuxIOStatCollector) FormatVmStatCmd(output string) ([]ParsedIOStat, error) {
	diskNameRegex := regexp.MustCompile(`^(?:[hsv]d[a-z]{1,2}|nvme\d+n\d{1,2}|xvd[a-z]{1,2})`)

	var stats []ParsedIOStat
	lines := strings.Split(output, "\n")
	for _, line := range lines {
		fields := strings.Fields(line)
		if len(fields) < 9 {
			continue
		}
		if !diskNameRegex.MatchString(fields[0]) {
			continue
		}

		stats = append(stats, ParsedIOStat{
			Device:       fields[0],
			IOPSRead:     parsefloat64(fields[1]),
			IOPSWrite:    parsefloat64(fields[5]),
			SectorsRead:  parsefloat64(fields[3]),
			SectorsWrite: parsefloat64(fields[7]),
			MSRead:       parsefloat64(fields[4]),
			MSWrite:      parsefloat64(fields[8]),
		})
	}
	return stats, nil
}

func (c *LinuxIOStatCollector) GetEntityType() model.EntityType {
	return model.EntityType(EntityServer)
}

func (c *LinuxIOStatCollector) Name() string {
	return "linux_io"
}
