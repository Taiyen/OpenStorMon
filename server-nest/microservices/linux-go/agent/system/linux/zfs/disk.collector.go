package zfs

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

var (
	noPoolsRegexCheck     = regexp.MustCompile(`no\s+pools`)
	faultedDiskRegexCheck = regexp.MustCompile(`^\s*(\S+)\s+FAULTED\b`)
)

type LinuxZFSDiskCollector struct {
	extendables.SystemUUID
	logger      *logger.Logger
	zfsCommand  string
	stepSeconds int
}

func NewLinuxZFSDiskCollector(UUID string, stepSeconds int) *LinuxZFSDiskCollector {
	if stepSeconds <= 0 {
		stepSeconds = DefaultIOStatStepSeconds
	}
	return &LinuxZFSDiskCollector{
		SystemUUID:  extendables.SystemUUID{UUID: UUID},
		logger:      logger.GetLogger("zfs_disk"),
		stepSeconds: stepSeconds,
	}
}

func (c *LinuxZFSDiskCollector) TryInit() error {
	c.zfsCommand = zfsInit()
	if c.zfsCommand != "" {
		return nil
	}
	return fmt.Errorf("zfs command not found, skipping ZFS disk collection")
}

func (c *LinuxZFSDiskCollector) Collect() (model.ConfigurationMetricsCollection, model.MetricsCollection, []model.Architecture, error) {
	c.logger.Debug("Collecting ZFS disk metrics")

	configurations := model.NewConfigurationMetricsCollection()
	collection := model.NewMetricsCollection()

	// Launch iostat in background immediately — it blocks for stepSeconds
	iostatFuture := LaunchVdevIOStat(c.zfsCommand, c.stepSeconds)

	// Do all the non-blocking work while iostat runs
	poolNames, err := c.getPoolNames()
	if err != nil {
		c.logger.Debug("Failed to get pool names: %v", err)
		return configurations, collection, nil, nil
	}
	if len(poolNames) == 0 {
		c.logger.Debug("No ZFS pools found")
		return configurations, collection, nil, nil
	}

	// Parse zpool status for the pool→vdev→disk mapping
	statusOutput, err := utils.ExecuteCmdCommand(c.zfsCommand + " status 2>/dev/null")
	if err != nil {
		c.logger.Debug("Failed to get zpool status: %v", err)
		return configurations, collection, nil, nil
	}

	if noPoolsRegexCheck.MatchString(statusOutput) {
		c.logger.Debug("No ZFS pools found in status")
		return configurations, collection, nil, nil
	}

	mapping := ParseZPoolStatus(statusOutput, poolNames)
	c.logger.Debug("Parsed ZFS mapping: %d pools, %d faulted disks", len(mapping.Table), len(mapping.FaultedDisks))

	// Get per-disk sizes from zpool list -vHp (fast, non-blocking)
	diskSizeMap := c.parseDiskSizes()
	c.logger.Debug("Parsed disk sizes: %d entries", len(diskSizeMap))

	// Now wait for iostat to finish and parse
	var iostatByName map[string]VdevIOStatEntry
	iostatResult := <-iostatFuture
	if iostatResult.err != nil {
		c.logger.Debug("Failed to get vdev iostat: %v", iostatResult.err)
	} else {
		iostatByName = make(map[string]VdevIOStatEntry)
		for _, entry := range ParseVdevIOStatOutput(iostatResult.output) {
			iostatByName[entry.Name] = entry
		}
	}

	var architectures []model.Architecture
	now := fmt.Sprintf("%d", time.Now().Unix())
	found := false

	for pool, vdevs := range mapping.Table {
		for vdev, disks := range vdevs {
			vdevUUID := c.UUID + "." + pool + "." + vdev

			for _, disk := range disks {
				diskUUID := c.UUID + "." + disk

				// Architecture: disk is child of volume (vdev)
				arch := model.NewBasicArchitecture(diskUUID, disk, "linux", "zfs_disk", "linux")
				arch.AddParent(vdevUUID)
				architectures = append(architectures, arch)

				metricSet := model.NewMetricSet()

				// Metrics from iostat
				if iostat, ok := iostatByName[disk]; ok {
					metricSet.AddMetricValue("read_iops", iostat.ReadOps)
					metricSet.AddMetricValue("write_iops", iostat.WriteOps)
					metricSet.AddMetricValue("read_data", iostat.ReadBW)
					metricSet.AddMetricValue("write_data", iostat.WriteBW)
				}

				collection.AddEntity(diskUUID, metricSet)
				found = true

				// Per-disk configuration: size from zpool list -vHp, health from status
				if size, ok := diskSizeMap[disk]; ok {
					configurations.SetValue(diskUUID, "size-disk", size)
				}
				if mapping.FaultedDisks[disk] {
					configurations.SetValue(diskUUID, "health-disk", "FAULTED")
				} else {
					configurations.SetValue(diskUUID, "health-disk", "ONLINE")
				}

				c.logger.Debug("Disk %s (vdev %s, pool %s): faulted=%v", disk, vdev, pool, mapping.FaultedDisks[disk])
			}
		}
	}

	if found {
		configurations.SetValue(c.UUID, "zfs-disk", now)
	}

	return configurations, collection, architectures, nil
}

// parseDiskSizes runs `zpool list -vHp` and returns a map of disk name → size in GB (as string).
func (c *LinuxZFSDiskCollector) parseDiskSizes() map[string]string {
	output, err := utils.ExecuteCmdCommand(c.zfsCommand + " list -vHp 2>/dev/null")
	if err != nil {
		c.logger.Debug("Failed to run zpool list -vHp: %v", err)
		return nil
	}

	result := make(map[string]string)
	for _, line := range strings.Split(output, "\n") {
		if !strings.HasPrefix(line, "\t") && !strings.HasPrefix(line, " ") {
			continue
		}
		fields := strings.Fields(line)
		if len(fields) < 2 {
			continue
		}
		if sizeBytes, err := strconv.ParseFloat(fields[1], 64); err == nil {
			result[fields[0]] = fmt.Sprintf("%.1f", sizeBytes/(1024*1024*1024))
		}
	}
	return result
}

// getPoolNames returns the set of pool names from `zpool list -H`.
func (c *LinuxZFSDiskCollector) getPoolNames() (map[string]bool, error) {
	output, err := utils.ExecuteCmdCommand(c.zfsCommand + " list -H 2>/dev/null")
	if err != nil {
		return nil, err
	}

	poolNames := make(map[string]bool)
	for _, line := range strings.Split(output, "\n") {
		fields := strings.Fields(line)
		if len(fields) > 0 {
			poolNames[fields[0]] = true
		}
	}
	return poolNames, nil
}

func (c *LinuxZFSDiskCollector) GetEntityType() model.EntityType {
	return model.EntityType(EntityZFSDisk)
}

func (c *LinuxZFSDiskCollector) Name() string {
	return "zfs_disk"
}
