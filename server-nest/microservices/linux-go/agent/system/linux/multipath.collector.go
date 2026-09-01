package linux

import (
	"myagent/logger"
	"myagent/model"
	"myagent/system/extendables"
	"myagent/utils"
	"strconv"
	"strings"
	"time"
)

type DiskInfo struct {
	DiskSpace uint64 `json:"disk_space"`
	PathDisk  string `json:"path_disk"`
}

type LinuxMultipathCollector struct {
	extendables.SystemUUID
	lastRun time.Time
	logger  *logger.Logger
}

func NewLinuxMultipathCollector(UUID string) *LinuxMultipathCollector {
	return &LinuxMultipathCollector{
		SystemUUID: extendables.SystemUUID{UUID: UUID},
		logger:     logger.GetLogger("linux_multipath"),
	}
}

func (c *LinuxMultipathCollector) TryInit() error {
	return nil
}

func (c *LinuxMultipathCollector) Collect() (model.ConfigurationMetricsCollection, model.MetricsCollection, []model.Architecture, error) {
	if time.Since(c.lastRun) < time.Hour {
		return model.NewConfigurationMetricsCollection(), nil, nil, nil
	}
	c.lastRun = time.Now()

	out, err := utils.ExecuteCmdCommand("lsblk -b -o NAME,SIZE -dn")
	if err != nil {
		c.logger.Error("Failed to execute lsblk command: %w", err)
		return nil, nil, nil, err
	}

	configurations := model.NewConfigurationMetricsCollection()
	disk_data := make(map[int]DiskInfo)
	lines := strings.Split(strings.TrimSpace(string(out)), "\n")
	disk_total := uint64(0)

	for i, line := range lines {
		parts := strings.Fields(line)
		if len(parts) != 2 {
			continue
		}
		name := parts[0]
		size, err := strconv.ParseUint(parts[1], 10, 64)

		if err != nil {
			continue
		}
		//skip zfs disks, name: zd0, zd16, zd222
		if strings.HasPrefix(name, "zd") || strings.HasPrefix(name, "sr") {
			//we have to check if the rest of the name is a number, because there can be disks with names like sda, sdb, etc.
			if _, err := strconv.Atoi(name[2:]); err == nil {
				continue
			}
		}
		disk_data[i] = DiskInfo{
			DiskSpace: size,
			PathDisk:  name,
		}
		disk_total += size
	}

	configurations.SetJsonValue(c.UUID, "disk_table", disk_data)
	configurations.SetValue(c.UUID, "disk_space", strconv.FormatUint(disk_total, 10))
	c.logger.Debug("Collected Multipath configuration metrics: %v", disk_data)
	c.logger.Debug("Total disk space: %d", disk_total)

	return configurations, nil, nil, nil
}

func (c *LinuxMultipathCollector) Name() string {
	return "linux_multipath"
}

func (c *LinuxMultipathCollector) GetEntityType() model.EntityType {
	return model.EntityType(EntityServer)
}
