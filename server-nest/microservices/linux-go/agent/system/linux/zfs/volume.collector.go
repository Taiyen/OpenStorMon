package zfs

import (
	"encoding/json"
	"fmt"
	"myagent/logger"
	"myagent/model"
	"myagent/system/extendables"
	"myagent/utils"
	"strconv"
	"strings"
	"time"
)

type LinuxZFSVolumeCollector struct {
	extendables.SystemUUID
	logger      *logger.Logger
	zfsCommand  string
	stepSeconds int
}

func NewLinuxZFSVolumeCollector(UUID string, stepSeconds int) *LinuxZFSVolumeCollector {
	if stepSeconds <= 0 {
		stepSeconds = DefaultIOStatStepSeconds
	}
	return &LinuxZFSVolumeCollector{
		SystemUUID:  extendables.SystemUUID{UUID: UUID},
		logger:      logger.GetLogger("zfs_volume"),
		stepSeconds: stepSeconds,
	}
}

func (c *LinuxZFSVolumeCollector) TryInit() error {
	c.zfsCommand = zfsInit()
	if c.zfsCommand != "" {
		return nil
	}
	return fmt.Errorf("zfs command not found, skipping ZFS volume collection")
}

func (c *LinuxZFSVolumeCollector) Collect() (model.ConfigurationMetricsCollection, model.MetricsCollection, []model.Architecture, error) {
	c.logger.Debug("Collecting ZFS volume metrics")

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
	c.logger.Debug("Parsed ZFS mapping: %d pools", len(mapping.Table))

	// Store ZFS table as JSON config (mirrors Perl: $conf{uuid}{'ZFS'} = encode_json(\%zfs_table))
	if len(mapping.Table) > 0 {
		zfsTable := make(map[string]map[string]map[string][]string)
		for pool, vdevs := range mapping.Table {
			zfsTable[pool] = map[string]map[string][]string{
				"vdevs": vdevs,
			}
		}
		if jsonData, err := json.Marshal(zfsTable); err == nil {
			configurations.SetValue(c.UUID, "ZFS", string(jsonData))
			c.logger.Debug("ZFS table config: %s", string(jsonData))
		}
	}

	// Get per-vdev size from zpool list -vHp (fast, non-blocking)
	vdevSizeMap := c.parseVdevSizes()
	c.logger.Debug("Parsed vdev sizes: %d entries", len(vdevSizeMap))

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

	// Build architectures and metrics for each volume (vdev)
	var architectures []model.Architecture
	now := fmt.Sprintf("%d", time.Now().Unix())

	for pool, vdevs := range mapping.Table {
		poolUUID := c.UUID + "." + pool

		for vdev, disks := range vdevs {
			vdevUUID := c.UUID + "." + pool + "." + vdev

			// Architecture: volume is child of pool
			arch := model.NewBasicArchitecture(vdevUUID, vdev, "linux", "zfs_volume", "linux")
			arch.AddParent(poolUUID)
			architectures = append(architectures, arch)

			// Metrics from iostat
			if iostat, ok := iostatByName[vdev]; ok {
				metricSet := model.NewMetricSet()
				metricSet.AddMetricValue("memory_allocated", iostat.Alloc)
				metricSet.AddMetricValue("memory_free", iostat.Free)
				metricSet.AddMetricValue("read_iops", iostat.ReadOps)
				metricSet.AddMetricValue("write_iops", iostat.WriteOps)
				metricSet.AddMetricValue("read_data", iostat.ReadBW)
				metricSet.AddMetricValue("write_data", iostat.WriteBW)
				collection.AddEntity(vdevUUID, metricSet)
				c.logger.Debug("Volume %s (pool %s): %v", vdev, pool, metricSet)
			} else {
				c.logger.Debug("No iostat data for volume %s (pool %s)", vdev, pool)
			}

			// Per-volume configuration: size
			if size, ok := vdevSizeMap[vdev]; ok {
				configurations.SetValue(vdevUUID, "size-volume", size)
			}

			_ = disks // disks handled by disk collector
		}
	}

	if len(architectures) > 0 {
		configurations.SetValue(c.UUID, "zfs-volume", now)
	}

	return configurations, collection, architectures, nil
}

// parseVdevSizes runs `zpool list -vHp` and returns a map of vdev name → size in GB (as string).
func (c *LinuxZFSVolumeCollector) parseVdevSizes() map[string]string {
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
		name := fields[0]
		sizeBytes, err := strconv.ParseFloat(fields[1], 64)
		if err != nil {
			continue
		}
		result[name] = fmt.Sprintf("%.1f", sizeBytes/(1024*1024*1024))
		c.logger.Debug("Vdev size: %s = %s GB", name, result[name])
	}
	return result
}

// getPoolNames returns the set of pool names from `zpool list -H`.
func (c *LinuxZFSVolumeCollector) getPoolNames() (map[string]bool, error) {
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

func (c *LinuxZFSVolumeCollector) GetEntityType() model.EntityType {
	return model.EntityType(EntityZFSVolume)
}

func (c *LinuxZFSVolumeCollector) Name() string {
	return "zfs_volume"
}
