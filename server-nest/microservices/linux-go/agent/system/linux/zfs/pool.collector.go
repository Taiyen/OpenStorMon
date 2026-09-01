package zfs

import (
	"fmt"
	"myagent/logger"
	"myagent/model"
	"myagent/system/extendables"
	"myagent/utils"
	"strconv"
	"strings"
	"time"
)

type LinuxZFSPoolCollector struct {
	extendables.SystemUUID
	logger      *logger.Logger
	zfsCommand  string
	stepSeconds int
}

func NewLinuxZFSPoolCollector(UUID string, stepSeconds int) *LinuxZFSPoolCollector {
	if stepSeconds <= 0 {
		stepSeconds = DefaultIOStatStepSeconds
	}
	return &LinuxZFSPoolCollector{
		SystemUUID:  extendables.SystemUUID{UUID: UUID},
		logger:      logger.GetLogger("zfs_pool"),
		stepSeconds: stepSeconds,
	}
}

func (c *LinuxZFSPoolCollector) TryInit() error {
	c.zfsCommand = zfsInit()
	if c.zfsCommand != "" {
		return nil
	}
	return fmt.Errorf("zfs command not found, skipping ZFS pool collection")
}

func (c *LinuxZFSPoolCollector) Collect() (model.ConfigurationMetricsCollection, model.MetricsCollection, []model.Architecture, error) {
	c.logger.Debug("Collecting ZFS pool metrics")

	configurations := model.NewConfigurationMetricsCollection()
	collection := model.NewMetricsCollection()

	// Launch iostat in background immediately — it blocks for stepSeconds
	iostatFuture := LaunchPoolIOStat(c.zfsCommand, c.stepSeconds)

	// Do all the non-blocking work while iostat runs
	poolList, err := c.parsePoolList()
	if err != nil {
		c.logger.Debug("Failed to get pool list: %v", err)
		return configurations, collection, nil, nil
	}

	if len(poolList) == 0 {
		c.logger.Debug("No ZFS pools found")
		return configurations, collection, nil, nil
	}

	c.logger.Debug("Found %d ZFS pools", len(poolList))

	// Wait for iostat to finish and parse its output
	var iostatMap map[string]poolIOStatEntry
	iostatResult := <-iostatFuture
	if iostatResult.err != nil {
		c.logger.Debug("Failed to get pool iostat: %v", iostatResult.err)
	} else {
		iostatMap = ParsePoolIOStatOutput(iostatResult.output, len(poolList))
	}

	now := fmt.Sprintf("%d", time.Now().Unix())

	for _, pool := range poolList {
		poolUUID := c.UUID + "." + pool.Name
		metricSet := model.NewMetricSet()

		// From zpool list -Hp
		metricSet.AddMetricValue("memory_size", pool.Size)
		metricSet.AddMetricValue("memory_allocated", pool.Alloc)
		metricSet.AddMetricValue("memory_free", pool.Free)
		metricSet.AddMetricValue("capacity_used_percent", pool.Cap)
		metricSet.AddMetricValue("fragmentation_percent", pool.Frag)

		// From zpool iostat -Hp
		if iostat, ok := iostatMap[pool.Name]; ok {
			metricSet.AddMetricValue("read_iops", iostat.ReadOps)
			metricSet.AddMetricValue("write_iops", iostat.WriteOps)
			metricSet.AddMetricValue("read_data", iostat.ReadBW)
			metricSet.AddMetricValue("write_data", iostat.WriteBW)
		}

		collection.AddEntity(poolUUID, metricSet)
		c.logger.Debug("Pool %s: %v", pool.Name, metricSet)

		// Per-pool configuration
		if sizeGB, err := strconv.ParseFloat(pool.Size, 64); err == nil {
			configurations.SetValue(poolUUID, "size-pool", fmt.Sprintf("%.1f", sizeGB/(1024*1024*1024)))
		}
		if pool.Health != "" {
			configurations.SetValue(poolUUID, "health-pool", pool.Health)
		}
	}

	architectures := make([]model.Architecture, len(poolList))
	for i, pool := range poolList {
		arch := model.NewBasicArchitecture(c.UUID+"."+pool.Name, pool.Name, "linux", "zfs_pool", "linux")
		arch.AddParent(c.UUID)
		architectures[i] = arch
	}

	configurations.SetValue(c.UUID, "zfs-pool", now)

	return configurations, collection, architectures, nil
}

// poolListEntry holds parsed output from `zpool list -Hp`.
type poolListEntry struct {
	Name   string
	Size   string
	Alloc  string
	Free   string
	Frag   string
	Cap    string
	Health string
}

// parsePoolList runs `zpool list -Hp` and returns one entry per pool.
//
// zpool list -Hp columns (tab-separated):
//
//	0:name  1:size  2:alloc  3:free  4:ckpoint  5:expandsz  6:frag  7:cap  8:dedup  9:health  10:altroot
func (c *LinuxZFSPoolCollector) parsePoolList() ([]poolListEntry, error) {
	output, err := utils.ExecuteCmdCommand(c.zfsCommand + " list -Hp 2>/dev/null")
	if err != nil {
		return nil, err
	}

	var pools []poolListEntry
	for _, line := range strings.Split(output, "\n") {
		fields := strings.Fields(line)
		if len(fields) < 10 {
			continue
		}

		pools = append(pools, poolListEntry{
			Name:   fields[0],
			Size:   fields[1],
			Alloc:  fields[2],
			Free:   fields[3],
			Frag:   fields[6],
			Cap:    fields[7],
			Health: fields[9],
		})
		c.logger.Debug("Parsed pool list: %s size=%s alloc=%s free=%s frag=%s cap=%s health=%s",
			fields[0], fields[1], fields[2], fields[3], fields[6], fields[7], fields[9])
	}

	return pools, nil
}

func (c *LinuxZFSPoolCollector) GetEntityType() model.EntityType {
	return model.EntityType(EntityZFSPool)
}

func (c *LinuxZFSPoolCollector) Name() string {
	return "zfs_pool"
}
